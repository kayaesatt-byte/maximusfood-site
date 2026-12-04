import { sendText, isConfigured } from "@/server/whatsapp/cloudapi";
import { sendMail, mailConfigured } from "@/server/mail";
import type { CustomerRecord } from "@/server/store";
import { site } from "@/lib/site";

/** Yeni kayıt e-postasının varsayılan alıcısı; REGISTRATION_NOTIFY_EMAIL ile değiştirilebilir. */
export const DEFAULT_NOTIFY_EMAIL = "maximus.ofis@gmail.com";

/** Bildirim metni (WhatsApp ve e-posta aynı metni kullanır). */
export function registrationText(c: CustomerRecord): string {
  return [
    `🆕 Nieuwe klantregistratie — wacht op goedkeuring`,
    `Zaak: ${c.company}${c.vat ? ` (${c.vat})` : ""}`,
    `Contact: ${c.firstName} ${c.lastName}`,
    `Tel: ${c.phone}`,
    `E-mail: ${c.email}`,
    c.sells ? `Verkoopt: ${c.sells}` : null,
    c.heardFrom ? `Via: ${c.heardFrom}${c.heardFromDetail ? ` (${c.heardFromDetail})` : ""}` : null,
    c.city ? `Adres: ${[c.street, [c.postcode, c.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}` : null,
    `Goedkeuren: ${site.url}/beheer`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Yeni kayıt bildirimi sahibe iki yoldan gider; ikisi birbirinden bağımsızdır:
 * - E-posta: SMTP_USER ve SMTP_PASS tanımlıysa REGISTRATION_NOTIFY_EMAIL adresine (varsayılan maximus.ofis@gmail.com).
 * - WhatsApp: ADMIN_WHATSAPP tanımlı ve Cloud API yapılandırılmışsa.
 * İkisi de yapılandırılmamışsa sunucu günlüğüne yazar. Onay yönetim panelinden (/beheer) yapılır.
 */
export async function notifyOwnerNewRegistration(c: CustomerRecord): Promise<void> {
  const text = registrationText(c);
  let sent = false;

  if (mailConfigured()) {
    try {
      sent = await sendMail({
        to: process.env.REGISTRATION_NOTIFY_EMAIL || DEFAULT_NOTIFY_EMAIL,
        subject: `Nieuwe klantregistratie: ${c.company}`,
        text,
        replyTo: c.email,
      });
    } catch (err) {
      console.error("[notify] e-posta bildirimi gönderilemedi", err);
    }
  }

  const to = process.env.ADMIN_WHATSAPP;
  if (to && isConfigured()) {
    try {
      await sendText(to, text);
      sent = true;
    } catch (err) {
      console.error("[notify] WhatsApp bildirimi gönderilemedi", err);
    }
  }

  if (!sent) console.info(`[notify] ${text.replace(/\n/g, " | ")}`);
}
