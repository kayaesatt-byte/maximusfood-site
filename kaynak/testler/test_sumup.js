'use strict';
// SumUp akisi: Netlify paketi (netlify-out) + sahte SumUp/Brevo sunucusu. Calistir: node kaynak/testler/test_sumup.js
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const F = path.join(__dirname, '..', '..', 'netlify-out', 'netlify');
let gecen = 0, kalan = 0;
const ok = (k, ad) => { if (k) gecen++; else { kalan++; console.log('✗', ad); } };
const ck = new Map(); const mailler = []; let sonIstek = null; let returnGizle = false; let mailHata = false;

const sv = http.createServer((q, r) => {
  let g = ''; q.on('data', (p) => { g += p; }); q.on('end', () => {
    const yaz = (kod, v) => { r.writeHead(kod, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(v)); };
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/v3/smtp/email') { if (mailHata) return yaz(500, {}); mailler.push(JSON.parse(g)); return yaz(201, { messageId: 'x' }); }
    if (q.headers.authorization !== 'Bearer sup_sk_test') return yaz(401, {});
    const goster = (c) => { const k = { ...c }; if (returnGizle) delete k.return_url; return k; };
    if (u.pathname === '/v0.1/checkouts' && q.method === 'POST') {
      const b = JSON.parse(g); sonIstek = b;
      if ([...ck.values()].some((c) => c.checkout_reference === b.checkout_reference)) return yaz(409, {});
      const id = crypto.randomUUID();
      const c = { ...b, id, status: 'PENDING', date: new Date().toISOString(), transactions: [], hosted_checkout_url: 'https://checkout.sumup.com/pay/' + id };
      ck.set(id, c); return yaz(201, c);
    }
    if (u.pathname === '/v0.1/checkouts') return yaz(200, [...ck.values()].filter((c) => c.checkout_reference === u.searchParams.get('checkout_reference')).map(goster));
    const c = ck.get(u.pathname.split('/').pop());
    if (!c) return yaz(404, {});
    if (q.method === 'PATCH') Object.assign(c, JSON.parse(g));
    yaz(200, goster(c));
  });
});

sv.listen(0, '127.0.0.1', async () => {
  const taban = 'http://127.0.0.1:' + sv.address().port;
  for (const k of ['MOLLIE_API_KEY', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'WA_TOKEN', 'GOOGLE_SERVER_KEY']) delete process.env[k];
  Object.assign(process.env, {
    SUMUP_API_BASE: taban, SUMUP_API_KEY: 'sup_sk_test', SUMUP_MERCHANT_CODE: 'MTEST1', BREVO_API_BASE: taban + '/v3', BREVO_API_KEY: 'k',
    SIGNING_SECRET: 'x'.repeat(40), SITE_URL: 'https://europetaxi24.be', COMPANY_EMAIL: 'sirket@example.com', MAIL_FROM: 'no@example.com',
  });
  const fn = (ad) => require(path.join(F, 'functions', ad + '.js')).handler;
  const cagir = async (ad, m, yol, govde, bas) => {
    const y = await fn(ad)({ httpMethod: m, rawUrl: 'https://europetaxi24.be' + yol, body: govde || null, headers: { host: 'europetaxi24.be', 'x-nf-client-connection-ip': '10.0.0.' + (++cagir.n % 250), ...bas } });
    return { kod: y.statusCode, h: Object.fromEntries(Object.entries({ ...y.headers, ...y.multiValueHeaders }).map(([k, v]) => [k.toLowerCase(), v])), b: Buffer.from(y.body, 'base64').toString() };
  };
  cagir.n = 0;
  const yarin = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const form = (ek) => new URLSearchParams({ dil: 'fr', alis: 'Bruxelles', varis: 'Charleroi', tarih: yarin, saat: '10:00', km: '55', yolcu: '2', buyuk: '1', kucuk: '0', arac: 'eco', ad: 'Demo Müşteri', eposta: 'demo@example.com', telefon: '+32470000000', iptal: '1', ...ek }).toString();
  const olustur = (ek) => cagir('create', 'POST', '/pay/create.php', form(ek), { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://europetaxi24.be' });
  const bildir = (id, s) => cagir('webhook', 'POST', '/pay/webhook.php?s=' + s, JSON.stringify({ event_type: 'CHECKOUT_STATUS_CHANGED', id }), { 'content-type': 'application/json' });
  const son = () => [...ck.values()].pop();
  const belirtec = (c) => new URL(c.return_url).searchParams.get('s');
  const ode = (c) => { c.status = 'PAID'; c.transactions = [{ status: 'SUCCESSFUL', amount: c.amount, currency: 'EUR', timestamp: new Date().toISOString() }]; };

  let y = await olustur({});
  ok(y.kod === 303, 'create 303 (' + y.kod + ') ' + y.b.replace(/<[^>]+>/g, ' ').slice(-200));
  ok(/^https:\/\/checkout\.sumup\.com\/pay\//.test(y.h.location), 'SumUp sayfasina yonlenir');
  const a = son(); const toplam = 15 + (55 - 3) * 2.5;
  ok(a.amount === Math.round(toplam * 20) / 100 && typeof sonIstek.amount === 'number', 'kapora %20: ' + a.amount);
  ok(a.currency === 'EUR' && a.merchant_code === 'MTEST1' && a.hosted_checkout.enabled === true, 'istek alanlari');
  ok(!/demo|Demo|3247/.test(a.return_url + Buffer.from(belirtec(a), 'base64url').toString('latin1')), 'adreste kisisel veri okunamaz');
  const cerez = [].concat(y.h['set-cookie']).map((x) => String(x).split(';')[0]).join('; ');
  const don = (c, bas) => cagir('success', 'GET', '/pay/success.php?order=' + c.checkout_reference + '&dil=fr', null, bas);

  y = await don(a, { cookie: cerez }); ok(y.kod === 200 && /refresh/i.test(y.b + JSON.stringify(y.h)), 'beklerken isleniyor sayfasi');
  await bildir(a.id, belirtec(a)); ok(mailler.length === 0, 'odenmeden e-posta yok');
  ode(a);
  const bozuk = belirtec(a).slice(0, -3) + 'AAA';
  y = await bildir(a.id, bozuk); ok(y.kod === 200 && mailler.length === 0, 'degistirilmis belirtec reddedilir');
  y = await olustur({ odeme: 'tam' }); const b = son();
  ok(b.amount === toplam, 'tamamini ode: ' + b.amount);
  y = await bildir(a.id, belirtec(b)); ok(mailler.length === 0, 'baska siparisin belirteci reddedilir');
  a.amount = 1; await bildir(a.id, belirtec(a)); ok(mailler.length === 0, 'yanlis tutar reddedilir'); a.amount = Math.round(toplam * 20) / 100;
  a.merchant_code = 'BASKA'; await bildir(a.id, belirtec(a)); ok(mailler.length === 0, 'baska isyeri reddedilir'); a.merchant_code = 'MTEST1';
  mailHata = true; y = await bildir(a.id, belirtec(a)); ok(y.kod === 500, 'e-posta hatasinda 500 (SumUp yeniden dener)'); mailHata = false;
  y = await bildir(a.id, belirtec(a)); ok(y.kod === 200 && mailler.length === 2, 'musteri + sirket e-postasi: ' + mailler.length);
  ok(mailler[0].to[0].email === 'demo@example.com' && mailler[1].to[0].email === 'sirket@example.com', 'alicilar');
  ok(/Charleroi/.test(mailler[1].textContent) && /Demo Müşteri/.test(mailler[1].textContent), 'is emri icerigi');
  await bildir(a.id, belirtec(a)); ok(mailler.length === 2, 'tekrar bildirimde ikinci e-posta yok');
  for (const k of Object.keys(require.cache)) if (k.startsWith(F)) delete require.cache[k];
  await bildir(a.id, belirtec(a)); ok(mailler.length === 2, 'yeni surecte de isaret korur');
  y = await don(a, { cookie: cerez }); ok(/confirm/i.test(y.b) && !/refresh/i.test(y.b), 'odendi sayfasi (cerez)');
  y = await don(a, {}); ok(/confirm/i.test(y.b) && !/refresh/i.test(y.b), 'odendi sayfasi (cerezsiz arama)');
  returnGizle = true; ode(b);
  y = await bildir(b.id, belirtec(b)); ok(mailler.length === 4, 'yanitta return_url olmasa da e-posta gider'); returnGizle = false;
  returnGizle = true; y = await don(a, { cookie: cerez }); ok(/confirm/i.test(y.b) && !/refresh/i.test(y.b), 'return_url donmese de odendi sayfasi'); returnGizle = false;
  await olustur({}); const c = son(); ode(c); c.transactions[0].status = 'REFUNDED';
  await bildir(c.id, belirtec(c)); ok(mailler.length === 4, 'iade edilende e-posta yok');
  c.status = 'FAILED'; y = await don(c, {}); ok(y.kod === 200 && /wa\.me/.test(y.b), 'basarisiz sayfasi');
  y = await cagir('webhook', 'POST', '/pay/webhook.php', 'bozuk', {}); ok(y.kod === 200, 'bozuk bildirim 200');
  y = await olustur({ alis: 'Xyz bilinmeyen 1', varis: 'Qwe bilinmeyen 2' }); ok(y.kod === 422, 'dogrulanamayan km reddi');
  process.env.SUMUP_API_KEY = 'yanlis'; y = await olustur({}); ok(y.kod === 502, 'yanlis anahtar 502');
  // en uzun siparis: adres boyu
  process.env.SUMUP_API_KEY = 'sup_sk_test';
  await olustur({ ad: 'Ğ'.repeat(70), eposta: 'a'.repeat(60) + '@example.com' }); console.log('en uzun return_url:', son().return_url.length);
  console.log(kalan ? `✗ ${kalan} hata, ${gecen} gecti` : `✓ SumUp: ${gecen} kontrol gecti`);
  sv.close(); process.exit(kalan ? 1 : 0);
});
