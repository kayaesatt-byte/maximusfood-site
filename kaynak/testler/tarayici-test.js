/* Adim 2 tarayici oz-testi: konsol, fiyat motoru, dogrulama, mobil */
const { chromium } = require('playwright');

const TABAN = 'http://127.0.0.1:8201';
const hatalar = [];
function kontrol(kosul, mesaj){ if (!kosul) hatalar.push(mesaj); }

(async () => {
  const b = await chromium.launch();
  /* canli config.js'te gercek Google anahtari var: aksi belirtilmedikce testler anahtarsiz (dahili mod) calissin */
  const yeniSayfa = b.newPage.bind(b);
  b.newPage = async (o) => {
    const p = await yeniSayfa(o);
    await p.route('**/assets/config.js', r => r.fulfill({ contentType: 'application/javascript', body: 'window.EUROPA_CONFIG={googleMapsKey:""};' }));
    return p;
  };

  /* ---------- masaustu ---------- */
  const sayfa = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const konsolHatalari = [];
  const disKopmalar = [];  // sandbox proxy'sinin kestigi harici istekler (wa.me vb.)
  const hariciIstekler = [];  // sayfa yuklenirken TABAN disina giden her istek (yazi tipi dahil) YASAK
  sayfa.on('request', r => { if (!r.url().startsWith(TABAN) && !r.url().startsWith('data:')) hariciIstekler.push(r.url()); });
  sayfa.on('requestfailed', r => {
    const u = r.url();
    if (u.includes('wa.me')) disKopmalar.push(u);
    else konsolHatalari.push('requestfailed: ' + u);
  });
  sayfa.on('console', m => {
    if (m.type() === 'error' && !m.text().includes('ERR_CONNECTION_RESET')) konsolHatalari.push(m.text());
  });
  sayfa.on('pageerror', e => konsolHatalari.push('pageerror: ' + e.message));

  await sayfa.goto(TABAN + '/fr/', { waitUntil: 'networkidle' });
  await sayfa.waitForTimeout(600);

  // 1. Konsolda hata olmamali (uyari serbest)
  kontrol(konsolHatalari.length === 0, 'FR konsol hatalari: ' + JSON.stringify(konsolHatalari));

  // 1b. Hicbir istek fonts.googleapis.com / fonts.gstatic.com'a (veya baska harice) gitmemeli
  kontrol(hariciIstekler.length === 0, 'Sayfa harici istek yapmamali (yazi tipi yerel): ' + JSON.stringify(hariciIstekler));
  // 1c. Yazi tipi gercekten yerel Archivo ile yuklendi mi?
  const fontDurumu = await sayfa.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/['"]/g, ''));
  });
  kontrol(fontDurumu.includes('Archivo'), 'Archivo yazi tipi yerel dosyadan yuklenmeli: ' + JSON.stringify(fontDurumu));

  // 2. Anahtar bos -> dahili mod, datalist acik
  const listAttr = await sayfa.getAttribute('#f-alis', 'list');
  kontrol(listAttr === 'yer-listesi', 'Dahili modda datalist acilmali, bulunan: ' + listAttr);

  // 2b. Hizli baslat sekmesi: tek dokunusla form dolar ve fiyat aninda gorunur
  await sayfa.$eval('.hizli-sekme[data-alis="brussels"][data-varis="crl"]', e => e.click()); // masaustunde gorunmez (musteri istegi)
  await sayfa.waitForTimeout(400);
  kontrol((await sayfa.inputValue('#f-alis')).length > 0 && (await sayfa.inputValue('#f-varis')).includes('Charleroi'),
    'Hizli sekme alis/varis alanlarini doldurmali');
  kontrol((await sayfa.textContent('#p-fiyat')).includes('145,00'), 'Hizli sekme fiyati aninda gostermeli (145,00)');
  kontrol((await sayfa.getAttribute('.hizli-sekme[data-varis="crl"]', 'aria-pressed')) === 'true', 'Secili sekme aria-pressed=true olmali');
  await sayfa.fill('#f-alis', 'Gent');
  kontrol((await sayfa.getAttribute('.hizli-sekme[data-varis="crl"]', 'aria-pressed')) === 'false', 'Elle yazinca sekme secimi kalkmali');

  // 3. Bruxelles -> Zaventem : 13 km, 40,00 EUR
  await sayfa.fill('#f-alis', 'Bruxelles');
  await sayfa.fill('#f-varis', 'Zaventem');
  await sayfa.waitForTimeout(600);
  let fiyat = await sayfa.textContent('#p-fiyat');
  let mesafe = await sayfa.textContent('#p-mesafe');
  kontrol(mesafe.trim() === '13 km', 'Bruxelles->Zaventem 13 km bekleniyordu: ' + mesafe);
  kontrol(fiyat.includes('40,00'), 'Bruxelles->Zaventem 40,00 EUR bekleniyordu: ' + fiyat);

  // 4. Taninmayan adres -> fiyat YOK + uyari
  await sayfa.fill('#f-varis', 'qwertyasdf sokagi 12');
  await sayfa.waitForTimeout(600);
  fiyat = await sayfa.textContent('#p-fiyat');
  const durumSinif = await sayfa.getAttribute('#p-durum', 'class');
  kontrol(fiyat.trim() === '—', 'Taninmayan adreste fiyat kalmamali: ' + fiyat);
  kontrol(durumSinif.includes('hata'), 'Taninmayan adreste uyari gorunmeli');

  // 5. Chip: Gand -> Aeroport (kesin 56 km, 147,50 EUR)
  await sayfa.click('.chip[data-alis="gent"][data-varis="bru"]');
  await sayfa.waitForTimeout(600);
  fiyat = await sayfa.textContent('#p-fiyat');
  const kapora = await sayfa.textContent('#p-kapora');
  kontrol(fiyat.includes('147,50'), 'Gent->BRU 147,50 EUR bekleniyordu: ' + fiyat);
  kontrol(kapora.includes('29,50'), 'Gent->BRU kapora 29,50 EUR bekleniyordu: ' + kapora);

  // 6. Adim 1: tarih yokken "Continuer" engellenmeli (hata adim 1'de gorunur)
  await sayfa.click('#btn-ileri-1');
  await sayfa.waitForTimeout(200);
  kontrol(await sayfa.isVisible('[data-adim-hata="1"]'), 'Tarih bosken adim 1 ilerlememeli (hata gorunmeli)');
  kontrol(await sayfa.isHidden('.adim[data-adim="2"]'), 'Hata varken adim 2 acilmamali');

  // 7. Tarih + saat -> adim 2 (arac + iletisim); sonra adim 3 (ozet + odeme)
  const yarin = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await sayfa.fill('#f-tarih', yarin);
  await sayfa.fill('#f-saat', '14:30');
  await sayfa.click('#btn-ileri-1');
  await sayfa.waitForTimeout(250);
  kontrol(await sayfa.isVisible('.adim[data-adim="2"] .arac-kart'), 'Adim 2 (arac secimi) acilmali');
  kontrol((await sayfa.textContent('.adim[data-adim="2"] [data-v="toplam"]')).includes('147,50'), 'Adim 2 toplam satiri fiyati gostermeli');
  await sayfa.click('.arac-kart[data-arac="wagon"]');
  kontrol((await sayfa.getAttribute('.arac-kart[data-arac="wagon"]', 'aria-pressed')) === 'true', 'Arac karti secilebilmeli');
  await sayfa.click('#btn-ileri-2');
  await sayfa.waitForTimeout(250);
  kontrol(await sayfa.isVisible('#ozet'), 'Adim 3 ozeti acilmali');
  kontrol((await sayfa.textContent('#o-varis')).includes('Brussels Airport'), 'Ozet varis adresini gostermeli');
  kontrol((await sayfa.textContent('#o-arac')).includes('Tesla Model Y'), 'Ozet secilen araci gostermeli');
  kontrol((await sayfa.textContent('.ozet-fiyat .on [data-v="kapora"]')).includes('29,50'), 'Ozet kaporayi gostermeli (29,50)');
  await sayfa.click('.adim[data-adim="3"] .btn-geri');
  await sayfa.waitForTimeout(200);
  kontrol(await sayfa.isVisible('.adim[data-adim="2"] .arac-kart'), 'Geri dugmesi adim 2yi acmali');
  await sayfa.click('#btn-ileri-2');
  await sayfa.waitForTimeout(200);

  // 8. Iptal onayi yokken online ode -> engellenmeli; sonra onay + iletisimsiz online -> iletisim adimina doner
  await sayfa.click('#btn-online');
  await sayfa.waitForTimeout(200);
  kontrol(await sayfa.isVisible('#hata-kutu'), 'Iptal onayi yokken online odeme engellenmeli');
  await sayfa.check('#f-iptal');
  await sayfa.click('#btn-online');
  await sayfa.waitForTimeout(300);
  kontrol(await sayfa.isVisible('.adim[data-adim="2"] [data-adim-hata="2"]'), 'Iletisimsiz online odeme: iletisim adimina donup hata gostermeli');
  kontrol((await sayfa.evaluate(() => document.activeElement && document.activeElement.id)) === 'f-ad', 'Hatali iletisim alanina odaklanmali');
  await sayfa.click('#btn-ileri-2');
  await sayfa.waitForTimeout(200);

  // 9. Odeme adiminda WhatsApp ile onay yolu yok (musteri istegi); yalniz online odeme
  kontrol((await sayfa.$$('#btn-wa')).length === 0, 'WhatsApp ile onayla butonu kalkmis olmali');
  kontrol(await sayfa.isVisible('#btn-online'), 'Online ode butonu gorunmeli');
  // adim 1'e don (sihirbaz basina)
  await sayfa.click('.adim[data-adim="3"] .btn-geri');
  await sayfa.click('.adim[data-adim="2"] .btn-geri');
  await sayfa.waitForTimeout(200);

  // 10. Sayac sinirlari: yolcu 6'da + pasif (5 tik: 1 -> 6)
  for (let i = 0; i < 5; i++) await sayfa.click('[data-sayac="yolcu"][data-yon="1"]');
  await sayfa.waitForTimeout(150);
  const deger = await sayfa.textContent('#s-yolcu');
  kontrol(deger.trim() === '6', 'Yolcu sayaci 6 ile sinirli olmali: ' + deger);
  const artiKapali = await sayfa.getAttribute('[data-sayac="yolcu"][data-yon="1"]', 'class');
  kontrol(artiKapali.includes('kapali'), 'Sinirda + butonu pasif gorunmeli');

  // 12. Swap
  await sayfa.click('#btn-swap');
  const yeniAlis = await sayfa.inputValue('#f-alis');
  kontrol(yeniAlis.includes('Brussels Airport'), 'Swap alis/varisi degistirmeli: ' + yeniAlis);

  await sayfa.screenshot({ path: 'ekran-masa.jpg', fullPage: true, quality: 70, type: 'jpeg' });

  // 13. Diger 3 dil: konsol temiz + fiyat calisiyor
  for (const dil of ['nl', 'en', 'tr']) {
    const s2 = await b.newPage({ viewport: { width: 1280, height: 900 } });
    const kh = [];
    s2.on('console', m => { if (m.type() === 'error' && !m.text().includes('ERR_CONNECTION_RESET')) kh.push(m.text()); });
    s2.on('pageerror', e => kh.push('pageerror: ' + e.message));
    await s2.goto(TABAN + '/' + dil + '/', { waitUntil: 'networkidle' });
    await s2.fill('#f-alis', 'Brussel');
    await s2.fill('#f-varis', 'Antwerpen');
    await s2.waitForTimeout(600);
    const f2 = await s2.textContent('#p-fiyat');
    kontrol(f2.includes('120'), '[' + dil + '] Brussel->Antwerpen 120,00 bekleniyordu: ' + f2);
    kontrol(kh.length === 0, '[' + dil + '] konsol hatalari: ' + JSON.stringify(kh));
    await s2.close();
  }

  /* ---------- acilis animasyonu: <= 1.6 sn, perde yok, icerik JS'siz gorunur ---------- */
  const ac = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await ac.goto(TABAN + '/fr/', { waitUntil: 'networkidle' });
  const acilis = await ac.evaluate(() => {
    const sonlu = document.getAnimations().filter(a => a.timeline && a.timeline.constructor.name === 'DocumentTimeline')
      .map(a => a.effect.getComputedTiming()).filter(t => t.iterations !== Infinity);
    const bitis = sonlu.reduce((m, t) => Math.max(m, t.delay + t.activeDuration + t.endDelay), 0);
    return { sayi: sonlu.length, bitis };
  });
  kontrol(acilis.sayi >= 6, 'Acilis animasyonlari CSS ile calismali: ' + acilis.sayi);
  kontrol(acilis.bitis <= 1600, 'Acilis animasyonu 1.6 sn\'yi gecmemeli: ' + acilis.bitis + ' ms');
  const tamEkranOrtu = await ac.evaluate(() => {
    // tam ekran, opak, tiklamayi tutan perde/preloader var mi? (tarama isigi saydam ve pointer-events:none olmali)
    return [...document.querySelectorAll('body > *')].filter(e => {
      const cs = getComputedStyle(e), r = e.getBoundingClientRect();
      return cs.position === 'fixed' && r.width >= innerWidth - 2 && r.height >= innerHeight - 2 && cs.pointerEvents !== 'none';
    }).length;
  });
  kontrol(tamEkranOrtu === 0, 'Tam ekran, tiklamayi engelleyen perde/preloader olmamali');
  await ac.close();
  // JS KAPALI: icerik yine gorunur (ilerici gelistirme)
  const jsyiz = await b.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  const jp = await jsyiz.newPage();
  await jp.goto(TABAN + '/fr/', { waitUntil: 'load' });
  await jp.waitForTimeout(2200);
  // ekranin ustundeki icerik hemen gorunur; asagidaki bolumler kaydirinca gorunur (CSS animation-timeline, JS'siz)
  for (const q of ['h1', '#rezervasyon', '.rez']) {
    const g = await jp.evaluate((s) => { const cs = getComputedStyle(document.querySelector(s)); return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.99; }, q);
    kontrol(g, 'JS kapaliyken ekran ustundeki ' + q + ' gorunur olmali');
  }
  for (const q of ['.hava-izgara', '.kart-adim', '.neden', '.kart-filo', '.chip', '.sss details', '.kapanis h2', 'footer.alt']) {
    await jp.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), q);
    await jp.waitForTimeout(250);
    const g = await jp.evaluate((s) => { const cs = getComputedStyle(document.querySelector(s)); return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.99; }, q);
    kontrol(g, 'JS kapaliyken ' + q + ' kaydirinca gorunur olmali');
  }
  await jsyiz.close();
  // HAREKET AZALT: tum animasyon kapali, nihai durum gorunur
  const azalt = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const ap = await azalt.newPage();
  await ap.goto(TABAN + '/fr/', { waitUntil: 'networkidle' });
  const az = await ap.evaluate(() => ({
    anim: document.getAnimations().length,
    kart: getComputedStyle(document.querySelector('.rez')).opacity,
    baslik: getComputedStyle(document.querySelector('h1')).opacity
  }));
  kontrol(az.anim === 0, 'reduced-motion: hicbir animasyon calismamali: ' + az.anim);
  kontrol(az.kart === '1' && az.baslik === '1', 'reduced-motion: nihai durum gorunur olmali');
  // CANLI dinleme: acikken reduce'a gecilirse animasyonlar hemen durur
  const canli = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await canli.goto(TABAN + '/fr/', { waitUntil: 'networkidle' });
  await canli.waitForTimeout(1800);
  await canli.emulateMedia({ reducedMotion: 'reduce' });
  await canli.waitForTimeout(300);
  kontrol((await canli.evaluate(() => document.getAnimations().length)) === 0, 'reduced-motion canli acilinca animasyonlar durmali');
  await canli.close(); await azalt.close();

  /* ---------- mobil 360px ---------- */
  const mobil = await b.newPage({ viewport: { width: 360, height: 780 } });
  const mkh = [];
  mobil.on('console', m => { if (m.type() === 'error' && !m.text().includes('ERR_CONNECTION_RESET')) mkh.push(m.text()); });
  mobil.on('pageerror', e => mkh.push('pageerror: ' + e.message));
  await mobil.goto(TABAN + '/nl/', { waitUntil: 'networkidle' });
  await mobil.waitForTimeout(500);
  kontrol(mkh.length === 0, 'Mobil konsol hatalari: ' + JSON.stringify(mkh));
  // yatay tasma yok
  const tasma = await mobil.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
  kontrol(tasma <= 0, 'Mobilde yatay tasma var: ' + tasma + 'px');
  // FAB butonlari footer linklerini kapatmasin: alt bosluk >= 92px (sartname §10)
  const altBosluk = await mobil.evaluate(() =>
    parseFloat(getComputedStyle(document.querySelector('footer.alt')).paddingBottom));
  kontrol(altBosluk >= 92, 'Footer alt boslugu >= 92px olmali: ' + altBosluk);
  await mobil.screenshot({ path: 'ekran-mobil.jpg', fullPage: true, quality: 70, type: 'jpeg' });

  // 390px de kontrol (sartname §14-F)
  await mobil.setViewportSize({ width: 390, height: 844 });
  await mobil.waitForTimeout(300);
  const tasma390 = await mobil.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
  kontrol(tasma390 <= 0, '390px yatay tasma: ' + tasma390 + 'px');

  // 320px (en dar gercek cihazlar) da tasmasin
  await mobil.setViewportSize({ width: 320, height: 700 });
  await mobil.waitForTimeout(300);
  const tasma320 = await mobil.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
  kontrol(tasma320 <= 0, '320px yatay tasma: ' + tasma320 + 'px');
  // 360/412 px + Android "buyuk yazi" (%130): tum yazi boyutlari 1.3 katina cikarilir; gorunen oge sayfadan tasmamali
  const OLCEK = (k) => { const el = [...document.querySelectorAll('body, body *')]; const bs = el.map(e => parseFloat(getComputedStyle(e).fontSize)); el.forEach((e, i) => e.style.setProperty('font-size', (bs[i] * k) + 'px', 'important')); };
  const DISARI = () => {
    const W = innerWidth, kotu = [];
    document.querySelectorAll('body *').forEach(e => {
      if (e.closest('.kaydir,.hizli-liste,.hero-sahne,.atlama,.fab,.menu-panel,.dil-menu ul,datalist,script,[hidden]')) return;
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = e.getBoundingClientRect(); if (!r.width && !r.height) return;
      if (r.right > W + 0.5 || r.left < -0.5) kotu.push(e.tagName + '.' + (typeof e.className === 'string' ? e.className : '') + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
    });
    return kotu;
  };
  for (const gen of [320, 360, 390, 412]) {
    for (const dil of ['fr', 'nl', 'tr']) {
      const bctx = await b.newContext({ viewport: { width: gen, height: 800 }, isMobile: true, hasTouch: true });   // dokunmatik: 44 px hedefler devrede
      const bp = await bctx.newPage();
      await bp.goto(TABAN + '/' + dil + '/', { waitUntil: 'networkidle' });
      await bp.evaluate(() => document.fonts.ready);
      await bp.waitForTimeout(1700);
      await bp.evaluate(OLCEK, 1.3);
      await bp.waitForTimeout(250);
      const t = await bp.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
      const d = await bp.evaluate(DISARI);
      kontrol(t <= 0 && d.length === 0, '[' + dil + '] ' + gen + 'px + %130 yazi: yatay tasma ' + t + 'px, disari tasan: ' + JSON.stringify(d.slice(0, 3)));
      await bctx.close();
    }
  }

  /* ---------- D. Google dayanikliligi: gm_authFailure simulasyonu ---------- */
  const g1 = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const g1h = [];
  g1.on('console', m => { if (m.type() === 'error' && !m.text().includes('ERR_CONNECTION_RESET')) g1h.push(m.text()); });
  g1.on('pageerror', e => g1h.push('pageerror: ' + e.message));
  await g1.goto(TABAN + '/fr/', { waitUntil: 'load' });
  await g1.waitForTimeout(400);
  // Google'in sayfaya enjekte ettigi hata katmanini taklit et, sonra auth hatasi tetikle
  await g1.evaluate(() => {
    for (const sinif of ['gm-err-container', 'pac-container', 'gm-style-moc']) {
      const el = document.createElement('div');
      el.className = sinif;
      el.textContent = 'Oops! Something went wrong.';
      document.body.appendChild(el);
    }
    window.gm_authFailure();
  });
  await g1.waitForTimeout(300);
  const kalinti = await g1.evaluate(() =>
    document.querySelectorAll('.gm-err-container,.pac-container,.gm-style-moc').length);
  kontrol(kalinti === 0, 'gm_authFailure sonrasi Google DOM kalintisi temizlenmeli, kalan: ' + kalinti);
  const oops = await g1.evaluate(() => document.body.textContent.includes('Oops!'));
  kontrol(!oops, '"Oops!" kutusu gorunmemeli');
  kontrol((await g1.getAttribute('#f-alis', 'list')) === 'yer-listesi',
    'authFailure sonrasi dahili liste (datalist) geri acilmali');
  await g1.fill('#f-alis', 'Bruxelles');
  await g1.fill('#f-varis', 'Anvers');
  await g1.waitForTimeout(600);
  kontrol((await g1.textContent('#p-fiyat')).includes('120,00'),
    'authFailure sonrasi fiyat yine hesaplanmali (120,00 EUR)');
  // kalan sayac sinirlari: buyuk 6, kucuk 4 (sartname §14-C); valiz sayaclari adim 2'dedir
  await g1.fill('#f-tarih', new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  await g1.fill('#f-saat', '09:00');
  await g1.click('#btn-ileri-1');
  await g1.waitForTimeout(250);
  for (let i = 0; i < 6; i++) await g1.click('[data-sayac="buyuk"][data-yon="1"]');
  for (let i = 0; i < 4; i++) await g1.click('[data-sayac="kucuk"][data-yon="1"]');
  await g1.waitForTimeout(150);
  kontrol((await g1.textContent('#s-buyuk')).trim() === '6', 'Buyuk valiz 6 ile sinirli olmali');
  kontrol((await g1.textContent('#s-kucuk')).trim() === '4', 'Kucuk valiz 4 ile sinirli olmali');
  kontrol((await g1.getAttribute('[data-sayac="buyuk"][data-yon="1"]', 'class')).includes('kapali'),
    'Buyuk valiz sinirinda + pasif olmali');
  kontrol((await g1.getAttribute('[data-sayac="kucuk"][data-yon="1"]', 'class')).includes('kapali'),
    'Kucuk valiz sinirinda + pasif olmali');
  kontrol(g1h.length === 0, 'authFailure simulasyonunda konsol hatasi: ' + JSON.stringify(g1h));
  await g1.close();

  /* ---------- D. Google dayanikliligi: GECERSIZ anahtar + betik yukleme hatasi ---------- */
  const g2 = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const g2h = [];
  g2.on('console', m => {
    const metin = m.text();
    if (m.type() === 'error' && !metin.includes('ERR_CONNECTION_RESET') && !metin.includes('ERR_FAILED')) g2h.push(metin);
  });
  g2.on('pageerror', e => g2h.push('pageerror: ' + e.message));
  // config.js'e sahte anahtar koy; Google betigini agda engelle -> site yine calismali
  await g2.route('**/assets/config.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: 'window.EUROPA_CONFIG={googleMapsKey:"GECERSIZ_ANAHTAR_TESTI"};',
  }));
  await g2.route('**maps.googleapis.com**', r => r.abort());
  await g2.goto(TABAN + '/nl/', { waitUntil: 'load' });
  await g2.waitForTimeout(800);
  kontrol((await g2.getAttribute('#f-alis', 'list')) === 'yer-listesi',
    'Gecersiz anahtar + betik hatasi: dahili moda dusulmeli');
  await g2.fill('#f-alis', 'Gent');
  await g2.fill('#f-varis', 'Zaventem');
  await g2.waitForTimeout(600);
  kontrol((await g2.textContent('#p-fiyat')).includes('147,50'),
    'Gecersiz anahtarla site TAM islevsel kalmali (147,50 EUR)');
  const tasmaG2 = await g2.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
  kontrol(tasmaG2 <= 0, 'Gecersiz anahtar durumunda form bozulmamali (yatay tasma yok)');
  kontrol(g2h.length === 0, 'Gecersiz anahtar testinde konsol hatasi: ' + JSON.stringify(g2h));
  await g2.close();

  /* ---------- D3. Google MUTLU YOL (sahte google.maps): gecerli anahtarla Autocomplete + Directions kullanilir ---------- */
  const g3 = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const g3h = [];
  g3.on('console', m => { if (m.type() === 'error' && !m.text().includes('ERR_CONNECTION_RESET')) g3h.push(m.text()); });
  g3.on('pageerror', e => g3h.push('pageerror: ' + e.message));
  await g3.route('**/assets/config.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: 'window.EUROPA_CONFIG={googleMapsKey:"TEST_ANAHTAR"};',
  }));
  let g3Url = '';
  await g3.route('**maps.googleapis.com/**', r => {
    g3Url = r.request().url();
    r.fulfill({ contentType: 'application/javascript', body: `
      window.__sug = [];
      var mk = function(adres, lat){ var pl = { fetchFields: function(){ return Promise.resolve(); }, formattedAddress: adres, location: { lat: lat, lng: 4.4 }, types: ['street_address'] };
        return { placePrediction: { text: { toString: function(){ return adres; } }, toPlace: function(){ return pl; } } }; };
      var rue = mk('Rue de la Loi 16, 1000 Bruxelles', 50.8), gent = mk('Sint-Baafsplein, 9000 Gent', 51.0);
      window.google = { maps: {
        importLibrary: function(n){
          if (n === 'places') return Promise.resolve({});
          return Promise.resolve({ Route: { computeRoutes: function(){ return Promise.resolve({ routes: [{ distanceMeters: 56000, durationMillis: 3300000 }] }); } } });
        },
        places: { AutocompleteSessionToken: function(){}, AutocompleteSuggestion: { fetchAutocompleteSuggestions: function(o){
          window.__sug.push(o); return Promise.resolve({ suggestions: [/rue|loi|bruxelles/i.test(o.input) ? rue : gent] }); } } }
      } };
      if (window.initGoogleMaps) window.initGoogleMaps();` });
  });
  await g3.goto(TABAN + '/fr/', { waitUntil: 'networkidle' });
  await g3.waitForTimeout(800);
  kontrol(g3Url.includes('key=TEST_ANAHTAR') && g3Url.includes('callback=initGoogleMaps'),
    'Anahtar varken Google betigi dogru parametrelerle yuklenmeli: ' + g3Url);
  kontrol((await g3.getAttribute('#f-alis', 'list')) === null, 'Google aktifken datalist kapali olmali');
  await g3.click('#f-alis'); await g3.type('#f-alis', 'Rue de la Loi', { delay: 20 });
  await g3.waitForTimeout(700);
  await g3.locator('.gm-oneri:not([hidden]) li').first().dispatchEvent('pointerdown');
  await g3.click('#f-varis'); await g3.type('#f-varis', 'Gent', { delay: 20 });
  await g3.waitForTimeout(700);
  await g3.locator('.gm-oneri:not([hidden]) li').first().dispatchEvent('pointerdown');
  await g3.waitForTimeout(600);
  kontrol((await g3.evaluate(() => JSON.stringify(window.__sug[window.__sug.length - 1].includedRegionCodes))) === '["be","de","fr","lu","nl"]',
    'Places API (New) ulke kisitlamasi be,de,fr,lu,nl olmali');
  kontrol((await g3.textContent('#p-fiyat')).includes('147,50'), 'Google mesafesi (56 km) fiyata yansimali: 147,50');
  kontrol((await g3.textContent('#p-mesafe')).trim() === '56 km', 'Google mesafesi 56 km gorunmeli');
  kontrol((await g3.textContent('#p-durum')).includes('Google'), 'Google durum satiri gorunmeli');
  /* otomatik doldurma: listeden secilmeden yazilan tam adres kendiliginden taninir */
  await g3.fill('#f-alis', ''); await g3.waitForTimeout(500);
  await g3.fill('#f-alis', 'rue de la loi 16'); await g3.locator('#f-alis').blur(); await g3.waitForTimeout(1100);
  kontrol((await g3.inputValue('#f-alis')) === 'Rue de la Loi 16, 1000 Bruxelles', 'Otomatik doldurulan adres taninmali: ' + await g3.inputValue('#f-alis'));
  kontrol((await g3.textContent('#p-fiyat')).includes('147,50'), 'Otomatik taninan adresle fiyat cikmali');
  kontrol(await g3.locator('.gm-oneri:not([hidden])').count() === 0, 'Tanindiktan sonra oneri listesi kapali olmali');
  /* numara uymuyorsa tahmin edilmez, liste gosterilir */
  await g3.fill('#f-alis', 'rue de la loi 99'); await g3.locator('#f-alis').blur(); await g3.waitForTimeout(900);
  kontrol((await g3.inputValue('#f-alis')) === 'rue de la loi 99' && await g3.locator('.gm-oneri:not([hidden]) li').count() === 1, 'Uymayan numarada adres degistirilmemeli, liste gosterilmeli');
  kontrol(g3h.length === 0, 'Google mutlu yol konsol hatasi: ' + JSON.stringify(g3h));
  await g3.close();

  /* ---------- D4. Online odeme KAPALI modu (config.js onlineOdeme:false): WhatsApp ile rezervasyon ---------- */
  const w4 = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const w4h = [];
  w4.on('pageerror', e => w4h.push('pageerror: ' + e.message));
  await w4.route('**/assets/config.js', r => r.fulfill({ contentType: 'application/javascript', body: 'window.EUROPA_CONFIG={googleMapsKey:"",onlineOdeme:false};' }));
  await w4.goto(TABAN + '/tr/', { waitUntil: 'networkidle' });
  kontrol(await w4.locator('#odeme-kapali-ust').isVisible(), 'Kapali modda ust uyari gorunmeli');
  await w4.fill('#f-alis', 'Gent'); await w4.fill('#f-varis', 'Zaventem'); await w4.waitForTimeout(600);
  const gun4 = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  await w4.fill('#f-tarih', gun4); await w4.fill('#f-saat', '10:00');
  await w4.locator('.adim[data-adim="1"] button:has-text("Devam")').first().click();
  await w4.fill('#f-ad', 'Test Kisi'); await w4.fill('#f-eposta', 'a@b.be'); await w4.fill('#f-telefon', '+32 470 00 00 00');
  await w4.click('#btn-ileri-2'); await w4.waitForTimeout(400);
  kontrol(!(await w4.locator('#btn-online').isVisible()), 'Kapali modda "Online ode" gizli olmali');
  kontrol(!(await w4.locator('.odeme-secim').isVisible()), 'Kapali modda kapora/tam secimi gizli olmali');
  kontrol(!(await w4.locator('.onay-satir').isVisible()), 'Kapali modda iptal onay kutusu gizli olmali');
  kontrol(await w4.locator('#btn-wa-rez').isVisible(), 'Kapali modda WhatsApp ile rezervasyon dugmesi gorunmeli');
  await w4.evaluate(() => document.getElementById('btn-wa-rez').addEventListener('click', e => e.preventDefault()));
  await w4.click('#btn-wa-rez');
  const href4 = await w4.getAttribute('#btn-wa-rez', 'href');
  const metin4 = decodeURIComponent((href4.split('?text=')[1] || ''));
  kontrol(href4.startsWith('https://wa.me/32493839898?text='), 'WhatsApp baglantisi wa.me/32493839898 olmali: ' + href4.slice(0, 50));
  kontrol(metin4.includes('Gent → Zaventem') && metin4.includes('Test Kisi') && metin4.includes('+32 470 00 00 00') && metin4.includes('147,50'),
    'WhatsApp mesaji guzergah, ad, telefon ve fiyat icermeli: ' + metin4);
  kontrol(w4h.length === 0, 'Kapali mod konsol hatasi: ' + JSON.stringify(w4h));
  await w4.close();

  await b.close();

  console.log('');
  if (hatalar.length) {
    console.log('✗ ' + hatalar.length + ' HATA:');
    hatalar.forEach(h => console.log('   - ' + h));
    process.exit(1);
  }
  console.log('✓ Tarayici testleri gecti');
})();
