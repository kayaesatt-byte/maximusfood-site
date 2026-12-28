'use strict';
// ============================================================
// EUROPA TAXI — SumUp Hosted Checkout istemcisi (yalniz global fetch).
// SUMUP_API_KEY + SUMUP_MERCHANT_CODE ikisi de ayarliysa Mollie yerine kullanilir.
//
// SumUp checkout'unda metadata alani YOKTUR. Siparis verisi AES-256-GCM ile sifrelenip return_url'in
// (webhook adresi) ?s= parametresinde tasinir; kisisel veri adreste/loglarda okunamaz, degistirilemez.
// Donen checkout, Mollie odemesi bicimine cevrilir: webhook/success ayni kontrolleri kullanir.
// ============================================================

const crypto = require('node:crypto');
const { cfg } = require('./config');
const { kayit } = require('./log');

const CHECKOUT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISARET = ' [mail ok]';
const DURUM = { PENDING: 'open', PAID: 'paid', FAILED: 'failed', EXPIRED: 'expired' };

function sumupAktif() {
  const c = cfg();
  return !!(c.sumupKey && c.sumupMerchant);
}

// ---------------------------------------------------------------- sifreli siparis belirteci

function anahtar() {
  const s = cfg().signingSecret;
  return s ? crypto.createHash('sha256').update('et-siparis|' + s).digest() : null;
}

/** metadata -> base64url(iv | etiket | sifreli). Sir yoksa null. */
function siparisSifrele(metadata) {
  const k = anahtar();
  if (!k) return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const veri = Buffer.concat([c.update(JSON.stringify(metadata), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), veri]).toString('base64url');
}

/** Belirtec -> metadata; bozuk/degistirilmis ise null. */
function siparisCoz(belirtec) {
  const k = anahtar();
  if (!k || typeof belirtec !== 'string' || !/^[A-Za-z0-9_-]{40,4000}$/.test(belirtec)) return null;
  try {
    const b = Buffer.from(belirtec, 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    const m = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    return m && typeof m === 'object' ? m : null;
  } catch (_) {
    return null;
  }
}

function adrestenBelirtec(adres) {
  try { return new URL(String(adres), 'http://x').searchParams.get('s') || ''; } catch (_) { return ''; }
}

// ---------------------------------------------------------------- API

/** Doner: { kod, veri }; kod=0 ag/ayar hatasi. Anahtar ve yanit govdesi loglanmaz. */
async function sumup(yontem, yol, govde) {
  const c = cfg();
  if (!c.sumupBase || !c.sumupKey) return { kod: 0, veri: {} };
  const ayar = {
    method: yontem,
    headers: { Authorization: 'Bearer ' + c.sumupKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  };
  if (govde) {
    ayar.headers['Content-Type'] = 'application/json';
    ayar.body = JSON.stringify(govde);
  }
  try {
    const r = await fetch(c.sumupBase + '/v0.1/checkouts' + yol, ayar);
    let veri = {};
    try { veri = JSON.parse(await r.text()) || {}; } catch (_) { /* JSON degil */ }
    if (r.status >= 400) {
      // yalniz SumUp'in hata kodu (kisisel veri/anahtar icermez)
      const hk = String(veri.error_code || veri.error_message || veri.title || '').replace(/[^A-Za-z0-9_ .-]/g, '').slice(0, 60);
      kayit('uyari', 'SumUp HTTP ' + r.status + ' (' + yontem + ') ' + hk);
    }
    return { kod: r.status, veri };
  } catch (e) {
    kayit('uyari', 'SumUp ag hatasi (' + yontem + '): ' + (e && (e.name || e.code)));
    return { kod: 0, veri: {} };
  }
}

/** Checkout + siparis metadata'si -> Mollie odemesi bicimi. Siparis bu checkout'a ait degilse metadata null. */
function odemeBicimi(ck, metadata) {
  const islemler = Array.isArray(ck.transactions) ? ck.transactions : [];
  const basarili = islemler.find((i) => i && i.status === 'SUCCESSFUL');
  const iadeli = islemler.find((i) => i && i.status === 'REFUNDED');
  const bizim = metadata && metadata.n === ck.checkout_reference && ck.merchant_code === cfg().sumupMerchant;
  const m = bizim ? Object.assign({}, metadata) : null;
  if (m && String(ck.description || '').endsWith(ISARET)) m.m = 1;
  const tutar = Number(ck.amount);
  const odeme = {
    id: ck.id,
    status: DURUM[ck.status] || 'open',
    amount: { currency: ck.currency, value: Number.isFinite(tutar) ? tutar.toFixed(2) : '' },
    createdAt: ck.date,
    metadata: m,
  };
  if (odeme.status === 'paid') odeme.paidAt = (basarili || iadeli || {}).timestamp || ck.date;
  if (iadeli) odeme.amountRefunded = { currency: ck.currency, value: Number(iadeli.amount || tutar).toFixed(2) };
  return odeme;
}

/** Doner: { kod, odeme, checkoutUrl } */
async function sumupOlustur({ no, tutar, metadata, site, dil }) {
  const s = siparisSifrele(metadata);
  if (!s) return { kod: 0, odeme: null, checkoutUrl: null };
  const { kod, veri } = await sumup('POST', '', {
    checkout_reference: no,
    amount: Number(tutar),
    currency: 'EUR',
    merchant_code: cfg().sumupMerchant,
    description: 'EuropaTaxi24 ' + no,
    return_url: site + '/pay/webhook.php?s=' + s,
    redirect_url: site + '/pay/success.php?order=' + no + '&dil=' + dil,
    hosted_checkout: { enabled: true },
  });
  if (kod !== 201 || !CHECKOUT_ID.test(String(veri.id))) return { kod, odeme: null, checkoutUrl: null };
  return { kod, odeme: odemeBicimi(veri, metadata), checkoutUrl: veri.hosted_checkout_url, belirtec: s };
}

/** belirtec verilmezse checkout'un kendi return_url'inden okunur. */
async function sumupGetir(id, belirtec) {
  if (!CHECKOUT_ID.test(String(id))) return { kod: 400, veri: {} };
  const { kod, veri } = await sumup('GET', '/' + id);
  if (kod !== 200) return { kod, veri: {} };
  return { kod, veri: odemeBicimi(veri, siparisCoz(belirtec || adrestenBelirtec(veri.return_url))) };
}

/** Siparis numarasiyla arama (cerezsiz donus). Doner: { kod, veri: odeme|null } */
async function sumupBul(no) {
  const { kod, veri } = await sumup('GET', '?checkout_reference=' + encodeURIComponent(no));
  if (kod !== 200 || !Array.isArray(veri)) return { kod: kod === 200 ? 0 : kod, veri: null };
  const ck = veri.find((x) => x && x.checkout_reference === no);
  return { kod, veri: ck ? odemeBicimi(ck, siparisCoz(adrestenBelirtec(ck.return_url))) : null };
}

/** E-posta gonderildi isareti (en-iyi-caba): tekrarlanan bildirimde ikinci e-postayi onler. */
function sumupIsaretle(id, no) {
  return sumup('PATCH', '/' + id, { description: 'EuropaTaxi24 ' + no + ISARET });
}

module.exports = {
  sumupAktif, sumupOlustur, sumupGetir, sumupBul, sumupIsaretle, siparisSifrele, siparisCoz, adrestenBelirtec, CHECKOUT_ID,
};
