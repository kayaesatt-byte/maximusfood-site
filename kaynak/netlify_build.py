# -*- coding: utf-8 -*-
"""
EUROPETAXI24 — Netlify paketi (build.py + vercel_build.py'den SONRA calisir).

    python3 kaynak/build.py
    python3 kaynak/vercel_build.py --test-ucu-yok
    python3 kaynak/netlify_build.py            # -> netlify-out/

netlify-out/
    public/                    statik site (www/) + _headers + _redirects
    netlify/functions/*.js     create, webhook, success, orders  (Vercel isleyicilerine ince sarmalayici)
    netlify/api/               Vercel api/ kodu (degistirilmeden)
    netlify.toml
Dagitim: cd netlify-out && npx netlify-cli deploy --prod   (surukle-birak fonksiyon yayinlamaz)
"""
import argparse
import json
import shutil
import sys
from pathlib import Path

KAYNAK = Path(__file__).resolve().parent
KOK = KAYNAK.parent

ap = argparse.ArgumentParser()
ap.add_argument("--vercel-out", default=str(KOK / "vercel-out"))
ap.add_argument("--out", default=str(KOK / "netlify-out"))
ARG = ap.parse_args()
V = Path(ARG.vercel_out)
OUT = Path(ARG.out)

if not (V / "api" / "create.js").is_file():
    sys.exit("HATA: once build.py ve vercel_build.py calistirin (vercel-out/api/create.js yok)")
if OUT.exists():
    if OUT.name != "netlify-out":
        sys.exit("HATA: cikti dizini 'netlify-out' adli degil, silinmez")
    shutil.rmtree(OUT)
(OUT / "public").mkdir(parents=True)
(OUT / "netlify" / "functions").mkdir(parents=True)

# statik
for oge in V.iterdir():
    if oge.name in ("api", "package.json", "vercel.json"):
        continue
    if oge.is_dir():
        shutil.copytree(oge, OUT / "public" / oge.name)
    else:
        shutil.copy2(oge, OUT / "public" / oge.name)

# api kodu + sarmalayicilar
shutil.copytree(V / "api", OUT / "netlify" / "api")
shutil.copy2(KAYNAK / "netlify" / "_adapter.js", OUT / "netlify" / "functions" / "_adapter.js")
(OUT / "package.json").write_text(json.dumps({
    "name": "europetaxi24-odeme", "version": "1.0.0", "private": True, "type": "commonjs",
    "engines": {"node": ">=18"},
}, indent=2) + "\n", encoding="utf-8")
FONKSIYONLAR = ["create", "webhook", "success", "orders"]
if (OUT / "netlify" / "api" / "test.js").is_file():
    FONKSIYONLAR.append("test")
for ad in FONKSIYONLAR:
    (OUT / "netlify" / "functions" / f"{ad}.js").write_text(
        "'use strict';\n"
        "const { adapt } = require('./_adapter');\n"
        f"exports.handler = adapt(require('../api/{ad}.js'));\n", encoding="utf-8")

# vercel.json basliklarini _headers'a cevir
vj = json.loads((KAYNAK / "vercel" / "vercel.json").read_text(encoding="utf-8"))
hd = ["/*"]
for kural in vj["headers"][:1]:
    for h in kural["headers"]:
        hd.append(f"  {h['key']}: {h['value']}")
hd += [
    "/assets/site.css", "  Cache-Control: public, max-age=31536000, immutable",
    "/assets/app.js", "  Cache-Control: public, max-age=31536000, immutable",
    "/assets/kok.css", "  Cache-Control: public, max-age=31536000, immutable",
    "/assets/kok.js", "  Cache-Control: public, max-age=31536000, immutable",
    "/assets/config.js", "  Cache-Control: no-cache, must-revalidate",
    "/assets/fonts/*", "  Cache-Control: public, max-age=31536000, immutable",
    "/assets/icons/*", "  Cache-Control: public, max-age=31536000, immutable",
    "/manifest.webmanifest", "  Content-Type: application/manifest+json",
]
(OUT / "public" / "_headers").write_text("\n".join(hd) + "\n", encoding="utf-8")

red = []
for ad in FONKSIYONLAR:
    red.append(f"/pay/{ad}.php  /.netlify/functions/{ad}  200")
red += ["/index.html  /  301!"] + [f"/{d}/index.html  /{d}/  301!" for d in ("fr", "nl", "en", "tr")]
(OUT / "public" / "_redirects").write_text("\n".join(red) + "\n", encoding="utf-8")

(OUT / "netlify.toml").write_text(
    '[build]\n  publish = "public"\n\n'
    '[functions]\n  directory = "netlify/functions"\n  node_bundler = "esbuild"\n'
    '  included_files = ["netlify/api/**"]\n\n'
    '[functions."*"]\n  # create/webhook Mollie ve Google cagrilari icin\n', encoding="utf-8")
print("✓ netlify-out/ hazir:", ", ".join(FONKSIYONLAR))
