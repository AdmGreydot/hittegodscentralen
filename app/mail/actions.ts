"use server";

import { api, UUID_RE } from "../../lib/api";
import { HONEYPOT_FIELD } from "../../lib/honeypot";

// The contact form and the mail to whoever posted an item. The backend validates, rate-limits and
// sends them; the poster's e-mail never leaves it.

type Field = "name" | "email" | "phone" | "message";
export type MailResult = { errors?: Partial<Record<Field, string>>; message?: string; sent?: boolean };

const SEND_FAILED = "Beskeden kunne ikke sendes. Prøv igen om lidt.";

function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function fields(form: FormData) {
  return {
    name: text(form, "name"),
    email: text(form, "email"),
    phone: text(form, "phone"),
    message: text(form, "message"),
    [HONEYPOT_FIELD]: text(form, HONEYPOT_FIELD),
  };
}

async function send(path: string, form: FormData): Promise<MailResult> {
  const result = await api(path, { method: "POST", body: fields(form), auth: false });
  if (result.ok) return { sent: true };
  if (result.data.errors) return { errors: result.data.errors as MailResult["errors"] };
  return { message: result.data.message ?? SEND_FAILED };
}

// The contact form on /kontakt.
export async function sendContactMail(form: FormData): Promise<MailResult> {
  return send("/web/contact", form);
}

// A message by e-mail to whoever posted an item, so the sender doesn't need an account.
export async function sendItemMail(itemId: string, form: FormData): Promise<MailResult> {
  if (!UUID_RE.test(itemId)) return { message: "Genstanden findes ikke." };
  return send(`/web/items/${itemId}/mail`, form);
}
