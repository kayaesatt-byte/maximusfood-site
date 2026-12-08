# EuropaTaxi24 — Netlify (site + ödeme)

Sürükle-bırak yükleme fonksiyonları yayınlamaz; bu yüzden CLI ile yükleyin (bir kez, 3 komut):

    cd netlify-out
    npx netlify-cli login
    npx netlify-cli deploy --prod --site <SITE_ID>     # mevcut proje: inspiring-cuchufli-c7459d

Netlify > Site configuration > Environment variables (değerleri SADECE oraya girin):
- SITE_URL = https://europetaxi24.be
- MOLLIE_API_KEY = test_… (canlıda live_…)
- SIGNING_SECRET = uzun rastgele metin
- COMPANY_EMAIL, MAIL_FROM, BREVO_API_KEY (e-posta)
- GOOGLE_SERVER_KEY (mesafe, opsiyonel)
- ADMIN_PASSWORD (sipariş listesi)
Girdikten sonra yeniden deploy edin.
Mollie webhook adresi: https://europetaxi24.be/pay/webhook.php
