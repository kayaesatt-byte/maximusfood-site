'use strict';
// ============================================================
// EUROPETAXI24 — Netlify Functions koprusu.
// Vercel tarzi (req, res) isleyicilerini Netlify'in (event) => yanit arayuzune uyarlar.
// Sifir bagimlilik; yalniz Node yerlesikleri. Isleyici kodu DEGISTIRILMEZ.
// ============================================================
const { Readable } = require('node:stream');

function adapt(isleyici) {
  return async function handler(event) {
    const basliklar = {};
    for (const [k, v] of Object.entries(event.headers || {})) {
      if (typeof v === 'string') basliklar[k.toLowerCase()] = v;
    }
    // Gercek istemci IP'sini Netlify verir; sahte x-forwarded-for'a guvenme.
    const ip = basliklar['x-nf-client-connection-ip'];
    if (ip) basliklar['x-forwarded-for'] = ip;

    let url = event.rawUrl ? new URL(event.rawUrl) : null;
    const yol = url ? url.pathname + url.search : (event.path || '/');

    const govde = event.body
      ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8')
      : Buffer.alloc(0);

    const req = new Readable({ read() {} });
    req.push(govde.length ? govde : null);
    if (govde.length) req.push(null);
    req.method = (event.httpMethod || 'GET').toUpperCase();
    req.url = yol;
    req.headers = basliklar;
    if (govde.length && basliklar['content-length'] === undefined) req.headers['content-length'] = String(govde.length);
    req.socket = { remoteAddress: ip || '' };

    const parcalar = [];
    const cikis = { statusCode: 200, basliklar: {} };
    let bitti;
    const bitisi = new Promise((coz) => { bitti = coz; });
    const res = {
      statusCode: 200,
      headersSent: false,
      writableEnded: false,
      setHeader(ad, deger) { cikis.basliklar[String(ad).toLowerCase()] = { ad: String(ad), deger }; return this; },
      getHeader(ad) { const h = cikis.basliklar[String(ad).toLowerCase()]; return h ? h.deger : undefined; },
      removeHeader(ad) { delete cikis.basliklar[String(ad).toLowerCase()]; },
      writeHead(kod, baslik) {
        this.statusCode = kod;
        if (baslik && typeof baslik === 'object') for (const k of Object.keys(baslik)) this.setHeader(k, baslik[k]);
        return this;
      },
      write(parca) { if (parca != null) parcalar.push(Buffer.isBuffer(parca) ? parca : Buffer.from(String(parca))); this.headersSent = true; return true; },
      end(parca) {
        if (this.writableEnded) return this;
        if (parca != null && parca !== '') parcalar.push(Buffer.isBuffer(parca) ? parca : Buffer.from(String(parca)));
        this.headersSent = true;
        this.writableEnded = true;
        bitti();
        return this;
      },
      on() { return this; },
      once() { return this; },
    };

    try {
      await isleyici(req, res);
    } catch (_) {
      if (!res.writableEnded) { res.statusCode = 500; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('hata'); }
    }
    if (!res.writableEnded) res.end();
    await bitisi;

    const tek = {};
    const cok = {};
    for (const h of Object.values(cikis.basliklar)) {
      const d = h.deger;
      if (Array.isArray(d)) cok[h.ad] = d.map(String);
      else if (d !== undefined) tek[h.ad] = String(d);
    }
    delete tek['Content-Length']; delete tek['content-length'];
    const yanit = {
      statusCode: res.statusCode,
      headers: tek,
      body: Buffer.concat(parcalar).toString('base64'),
      isBase64Encoded: true,
    };
    if (Object.keys(cok).length) yanit.multiValueHeaders = cok;
    return yanit;
  };
}

module.exports = { adapt };
