import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSells } from "../src/server/sells";
import { registrationText, notifyOwnerNewRegistration, DEFAULT_NOTIFY_EMAIL } from "../src/server/notify";
import { mailConfigured, sendMail } from "../src/server/mail";
import type { CustomerRecord } from "../src/server/store";

const customer = {
  id: "c1", email: "klant@example.com", company: "Frituur Test", vat: "BE0123456789", firstName: "Jan", lastName: "Peeters", contact: "Jan Peeters",
  phone: "+32470112233", street: "Leuvensestraat 1", postcode: "3200", city: "Aarschot", country: "BE", sells: "döner, frieten, sauzen",
  heardFrom: "salesperson", heardFromDetail: "Kadir", status: "pending", createdAt: "2026-12-04T10:00:00.000Z", consentAt: "2026-12-04T10:00:00.000Z", lang: "nl", passwordHash: "x",
} as unknown as CustomerRecord;

test("sells: whitespace collapsed, empty or non-text rejected, at most 300 characters", () => {
  assert.equal(parseSells("  döner,\n  pizza  "), "döner, pizza");
  assert.equal(parseSells(""), "");
  assert.equal(parseSells(undefined), "");
  assert.equal(parseSells(42), "");
  assert.equal(parseSells("x".repeat(500)).length, 300);
});

test("registration text: contains what the business sells, contact and full address", () => {
  const text = registrationText(customer);
  assert.match(text, /Verkoopt: döner, frieten, sauzen/);
  assert.match(text, /Tel: \+32470112233/);
  assert.match(text, /Adres: Leuvensestraat 1, 3200 Aarschot/);
  assert.match(text, /Via: salesperson \(Kadir\)/);
});

test("mail: not configured without SMTP_USER/SMTP_PASS, sends nothing and notify does not throw", async () => {
  const saved = { u: process.env.SMTP_USER, p: process.env.SMTP_PASS, w: process.env.ADMIN_WHATSAPP };
  delete process.env.SMTP_USER; delete process.env.SMTP_PASS; delete process.env.ADMIN_WHATSAPP;
  try {
    assert.equal(mailConfigured(), false);
    assert.equal(await sendMail({ to: DEFAULT_NOTIFY_EMAIL, subject: "x", text: "y" }), false);
    await notifyOwnerNewRegistration(customer);
  } finally {
    if (saved.u !== undefined) process.env.SMTP_USER = saved.u;
    if (saved.p !== undefined) process.env.SMTP_PASS = saved.p;
    if (saved.w !== undefined) process.env.ADMIN_WHATSAPP = saved.w;
  }
});

test("mail: default recipient is the office mailbox", () => {
  assert.equal(DEFAULT_NOTIFY_EMAIL, "maximus.ofis@gmail.com");
});
