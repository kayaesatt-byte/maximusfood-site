import nodemailer from "nodemailer";

/**
 * E-posta gönderimi (SMTP). SMTP_USER ve SMTP_PASS tanımlı değilse hiçbir şey göndermez, false döner.
 * Gmail için: SMTP_USER=adres, SMTP_PASS=Google "uygulama şifresi" (2 adımlı doğrulama açıkken oluşturulur).
 */
export function mailConfigured(): boolean {
  return !!process.env.SMTP_USER && !!process.env.SMTP_PASS;
}

export type MailMessage = { to: string; subject: string; text: string; replyTo?: string };

export async function sendMail(msg: MailMessage): Promise<boolean> {
  if (!mailConfigured()) return false;
  const port = Number(process.env.SMTP_PORT) || 465;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: msg.to,
    subject: msg.subject.replace(/\s+/g, " ").trim(),
    text: msg.text,
    ...(msg.replyTo ? { replyTo: msg.replyTo } : {}),
  });
  return true;
}
