'use strict';
// ============================================================
// EUROPATAXI24 — WhatsApp bildirimi (Meta WhatsApp Cloud API).
// Yeni rezervasyon is emrini sirketin WhatsApp numarasina gonderir.
// Ortam degiskenleri (Netlify): WA_TOKEN, WA_PHONE_ID, WA_TO  [+ WA_TEMPLATE, WA_TEMPLATE_LANG]
//  - WA_TEMPLATE verilirse sablon mesaji (is yeri baslatimli mesaj icin ZORUNLU; govdede 1 degisken {{1}})
//  - verilmezse duz metin (yalniz son 24 saatte o numara size yazdiysa teslim edilir)
// ============================================================
const { kayit } = require('./log');

function ortam(ad) {
  const v = process.env[ad];
  return typeof v === 'string' ? v.trim() : '';
}

function whatsappAktif() {
  return !!(ortam('WA_TOKEN') && ortam('WA_PHONE_ID') && ortam('WA_TO'));
}

/** Doner: { ok, hata } */
async function whatsappGonder(metin) {
  const to = ortam('WA_TO').replace(/\D/g, '');
  const kimlik = ortam('WA_PHONE_ID').replace(/\D/g, '');
  if (!to || !kimlik) return { ok: false, hata: 'WA ayarlari gecersiz' };
  const sablon = ortam('WA_TEMPLATE');
  let govde;
  if (sablon) {
    // sablon parametresinde satir sonu / sekme olamaz
    const tek = String(metin).split('\n').map((x) => x.trim()).filter((x) => x && !/^[=-]{5,}$/.test(x)).join(' | ').replace(/\s{4,}/g, '   ').slice(0, 1000);
    govde = {
      messaging_product: 'whatsapp', to, type: 'template',
      template: { name: sablon, language: { code: ortam('WA_TEMPLATE_LANG') || 'tr' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: tek }] }] },
    };
  } else {
    govde = { messaging_product: 'whatsapp', to, type: 'text', text: { body: String(metin).slice(0, 4000) } };
  }
  try {
    const r = await fetch('https://graph.facebook.com/v21.0/' + kimlik + '/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + ortam('WA_TOKEN'), 'Content-Type': 'application/json' },
      body: JSON.stringify(govde),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
    await r.arrayBuffer().catch(() => null);
    if (r.status >= 200 && r.status < 300) return { ok: true, hata: null };
    kayit('hata', 'WhatsApp hatasi (HTTP ' + r.status + ')');
    return { ok: false, hata: 'HTTP ' + r.status };
  } catch (e) {
    kayit('hata', 'WhatsApp ag hatasi: ' + (e && (e.name || e.code)));
    return { ok: false, hata: String(e && e.name) };
  }
}

module.exports = { whatsappAktif, whatsappGonder };
