'use strict';
// ============================================================
// EUROPATAXI24 — SMTP ile e-posta (mevcut posta kutusu: Combell, Gmail uygulama sifresi vb.)
// Ortam degiskenleri: SMTP_HOST, SMTP_USER, SMTP_PASS  [+ SMTP_PORT (varsayilan 465, TLS)]
// Sifir bagimlilik: node:tls ile en kucuk SMTP istemcisi (AUTH LOGIN, dolayli TLS).
// ============================================================
const tls = require('node:tls');
const { kayit } = require('./log');

function ortam(ad) {
  const v = process.env[ad];
  return typeof v === 'string' ? v.trim() : '';
}

function smtpAktif() {
  return !!(ortam('SMTP_HOST') && ortam('SMTP_USER') && ortam('SMTP_PASS'));
}

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const parcala = (s) => (b64(s).match(/.{1,76}/g) || ['']).join('\r\n');
const temiz = (s) => String(s).replace(/[\r\n]+/g, ' ');

function mesajOlustur(gonderen, kime, yanitAdresi, konu, html, duz) {
  const sinir = '=_et24_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const bas = [
    'From: =?UTF-8?B?' + b64('EuropaTaxi24') + '?= <' + temiz(gonderen) + '>',
    'To: <' + temiz(kime) + '>',
    yanitAdresi ? 'Reply-To: <' + temiz(yanitAdresi) + '>' : null,
    'Subject: =?UTF-8?B?' + b64(temiz(konu)) + '?=',
    'Date: ' + new Date().toUTCString(),
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + sinir + '"',
  ].filter(Boolean).join('\r\n');
  const parcalar = [];
  if (duz) parcalar.push('--' + sinir + '\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + parcala(duz));
  parcalar.push('--' + sinir + '\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + parcala(html));
  return bas + '\r\n\r\n' + parcalar.join('\r\n') + '\r\n--' + sinir + '--\r\n';
}

/** Doner: { ok, hata } */
function smtpGonder(kime, konu, html, duz, yanitAdresi) {
  const host = ortam('SMTP_HOST');
  const port = Number(ortam('SMTP_PORT')) || 465;
  const kullanici = ortam('SMTP_USER');
  const gonderen = ortam('MAIL_FROM') || kullanici;
  return new Promise((coz) => {
    let bitti = false;
    const son = (ok, hata) => { if (!bitti) { bitti = true; try { soket.destroy(); } catch (_) { /* kapali */ } coz({ ok, hata }); } };
    const soket = tls.connect({ host, port, servername: host, rejectUnauthorized: true });
    soket.setTimeout(15000, () => son(false, 'zaman asimi'));
    soket.on('error', (e) => { kayit('hata', 'SMTP ag hatasi: ' + (e && (e.code || e.name))); son(false, 'ag'); });

    let tampon = '';
    let bekleyen = null;
    soket.on('data', (p) => {
      tampon += p.toString('utf8');
      for (;;) {
        const satirlar = tampon.split('\r\n');
        // tam bir yanit: son satir "NNN " ile baslar (tire degil) ve tamponun sonu \r\n
        if (satirlar.length < 2) return;
        const tamSatirlar = satirlar.slice(0, -1);
        const sonSatir = tamSatirlar[tamSatirlar.length - 1];
        if (!/^\d{3} /.test(sonSatir) && !/^\d{3}$/.test(sonSatir)) return;
        tampon = satirlar[satirlar.length - 1];
        const kod = Number(sonSatir.slice(0, 3));
        const fn = bekleyen; bekleyen = null;
        if (fn) fn(kod);
        if (!tampon) return;
      }
    });
    const bekle = () => new Promise((c) => { bekleyen = c; });
    const yaz = (s) => soket.write(s + '\r\n');
    const komut = async (s, beklenen) => {
      const b = bekle(); yaz(s); const kod = await b;
      if (!beklenen.includes(kod)) throw new Error('SMTP ' + kod);
    };

    (async () => {
      try {
        let kod = await bekle();
        if (kod !== 220) throw new Error('SMTP ' + kod);
        await komut('EHLO europetaxi24.be', [250]);
        await komut('AUTH LOGIN', [334]);
        await komut(b64(kullanici), [334]);
        await komut(b64(ortam('SMTP_PASS')), [235]);
        await komut('MAIL FROM:<' + temiz(gonderen) + '>', [250]);
        await komut('RCPT TO:<' + temiz(kime) + '>', [250, 251]);
        await komut('DATA', [354]);
        const govde = mesajOlustur(gonderen, kime, yanitAdresi, konu, html, duz).replace(/^\./gm, '..');
        const b = bekle(); soket.write(govde + '\r\n.\r\n'); kod = await b;
        if (kod !== 250) throw new Error('SMTP ' + kod);
        yaz('QUIT');
        son(true, null);
      } catch (e) {
        kayit('hata', 'SMTP hatasi: ' + (e && e.message));
        son(false, e && e.message);
      }
    })();
  });
}

module.exports = { smtpAktif, smtpGonder };
