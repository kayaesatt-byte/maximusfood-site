# -*- coding: utf-8 -*-
"""EuropaTaxi24 logosu: assets/logo.svg + logo-ic.svg (sablona gomulen, currentColor) uretir.
Yazi, Archivo (wght 800) govde cizgilerinden SVG yoluna cevrilir: yazi tipi olmadan da ayni gorunur.
Calistir: python3 kaynak/gorsel-kaynak/logo_uret.py"""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

KAYNAK = Path(__file__).resolve().parent.parent
AMBER, INK = "#F7B32B", "#121110"

f = TTFont(KAYNAK / "assets" / "fonts" / "archivo-latin.woff2")
f = instantiateVariableFont(f, {"wght": 800})
gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f["hmtx"]
upm = f["head"].unitsPerEm
cap = f["OS/2"].sCapHeight or 0.7 * upm


def yaz(metin, x0, taban, yukseklik, aralik=0.015):
    """metni (x0, taban) noktasindan baslayarak yola cevirir; (yol, bitis_x) doner."""
    olcek = yukseklik / cap
    x, parcalar = x0, []
    for ch in metin:
        ad = cmap[ord(ch)]
        pen = SVGPathPen(gs)
        tp = TransformPen(pen, (olcek, 0, 0, -olcek, x, taban))
        gs[ad].draw(tp)
        parcalar.append(pen.getCommands())
        x += hmtx[ad][0] * olcek + aralik * upm * olcek
    return " ".join(p for p in parcalar if p), x


def yer(metin, yukseklik, aralik=0.015):
    return yaz(metin, 0, 0, yukseklik, aralik)[1]


# ---- isaret (100x100): amber kare + tavan lambasi + 'E' seritleri
def isaret(x=0, y=0, boy=100):
    """Simge: amber daire + A noktasindan B noktasina giden yol (rota)."""
    t = f'transform="translate({x} {y}) scale({boy / 100})"'
    return (f'<g {t}><circle cx="50" cy="50" r="50" fill="{AMBER}"/>'
            f'<g transform="translate(6 -1)"><path d="M26 70V56h16V44h16V32" fill="none" stroke="{INK}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<circle cx="26" cy="72" r="7" fill="{INK}"/><circle cx="62" cy="30" r="7" fill="{INK}"/></g></g>')


H = 44            # buyuk harf yuksekligi
G = 116           # metin baslangici
yol_ana, x_son = yaz("EUROPATAXI", G, 60, H)
yol_24, x_24 = yaz("24", x_son + 12, 60, H)
genislik = x_24 + 4


def kilit(renk_metin, cls="", etiket="EuropaTaxi24"):
    """Yatay logo: simge + EUROPATAXI (renk_metin) + 24 (amber) + noktali yol cizgisi."""
    return (f'<svg {cls}xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {genislik:.0f} 100" role="img" aria-label="{etiket}">'
            f'{isaret(0, 0, 100)}'
            f'<path d="{yol_ana}" fill="{renk_metin}"/>'
            f'<path d="{yol_24}" fill="{AMBER}"/>'
            f'<path d="M{G} 82h{genislik - G - 4:.0f}" stroke="{renk_metin}" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 9" fill="none"/></svg>')


(KAYNAK / "assets" / "logo.svg").write_text(kilit(INK) + "\n", encoding="utf-8")
# sablona gomulen sembol: sayfada BIR kez tanimlanir, baslikta ve altbilgide <use> ile cagrilir (currentColor)
_sembol = kilit("currentColor").replace('<svg xmlns="http://www.w3.org/2000/svg" ', '<symbol id="et-logo" ', 1).replace("</svg>", "</symbol>")
(KAYNAK / "logo-ic.svg").write_text('<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">' + _sembol + "</svg>\n", encoding="utf-8")
# favicon: tek simge (daire)
(KAYNAK / "assets" / "favicon.svg").write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' + isaret()[len('<g transform="translate(0 0) scale(1.0)">'):-4] + '</svg>\n', encoding="utf-8")
# PNG ikonlar icin kaynaklar (tam kare amber, simge guvenli alanda): maskable + apple-touch
(KAYNAK / "gorsel-kaynak" / "ikon-kare.svg").write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="{AMBER}"/>'
    f'<g transform="translate(12.5 12.5) scale(.75)"><g transform="translate(6 -1)"><path d="M26 70V56h16V44h16V32" fill="none" stroke="{INK}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>'
    f'<circle cx="26" cy="72" r="7" fill="{INK}"/><circle cx="62" cy="30" r="7" fill="{INK}"/></g></g></svg>\n', encoding="utf-8")
print("logo hazir:", round(genislik), "x 100")
