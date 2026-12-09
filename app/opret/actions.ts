"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth";
import { api, UUID_RE } from "../../lib/api";
import type { ItemResolution } from "../../lib/item-card";
import {
  EMPTY_DRAFT,
  HONEYPOT_FIELD,
  CONTACT_STEP,
  STEPS,
  validateStep,
  type DraftErrors,
  type ItemDraft,
} from "../components/item-wizard/draft";

// The wizard's form goes to the backend (/web/items), which validates it again, saves it with the
// image and sends the confirmation mail.

export type CreateItemResult = { errors?: DraftErrors; message?: string };

function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

// The same checks as in the browser, so obvious mistakes don't need a trip to the backend.
// Logged-in users skip the contact step, so their e-mail isn't required.
function checkDraft(form: FormData, loggedIn: boolean): DraftErrors {
  const type = text(form, "type");
  const draft: ItemDraft = {
    ...EMPTY_DRAFT,
    type: type === "lost" || type === "found" ? type : null,
    title: text(form, "title"),
    description: text(form, "description"),
    region: text(form, "region"),
    city: text(form, "city"),
    postalCode: text(form, "postalCode"),
    address: text(form, "address"),
    occurredOn: text(form, "occurredOn"),
    email: text(form, "email").toLowerCase(),
  };
  const errors: DraftErrors = {};
  for (let step = 0; step < STEPS.length - 1; step++) {
    if (loggedIn && step === CONTACT_STEP) continue;
    Object.assign(errors, validateStep(step, draft));
  }
  return errors;
}

// The form as the backend expects it. An empty file input is left out.
function forBackend(form: FormData) {
  const body = new FormData();
  for (const [key, value] of form.entries()) {
    if (value instanceof File && value.size === 0) continue;
    body.append(key, value);
  }
  return body;
}

function failure(result: { status: number; data: { errors?: Record<string, string>; message?: string } }, fallback: string) {
  if (result.data.errors) return { errors: result.data.errors as DraftErrors };
  return { message: result.data.message ?? fallback };
}

// Creates an item from the wizard. Logged in: the item belongs to the user. Not logged in: contact
// goes to the e-mail given.
export async function createItem(form: FormData): Promise<CreateItemResult> {
  // Honeypot filled in: a bot. Act as if it worked, without saving anything.
  if (text(form, HONEYPOT_FIELD)) {
    console.warn("createItem: honeypot filled, not saved");
    redirect("/genstande");
  }

  const user = await getCurrentUser();
  const errors = checkDraft(form, Boolean(user));
  if (Object.keys(errors).length) return { errors };

  const result = await api<{ id: string }>("/web/items", { method: "POST", body: forBackend(form) });
  if (!result.ok) return failure(result, "Opslaget kunne ikke oprettes. Prøv igen om lidt.");

  redirect(`/genstande/${result.data.id}?oprettet=1`);
}

// Saves the edit wizard. `keepImage` is set when the existing image wasn't removed; a new file
// replaces the old images.
export async function updateItem(itemId: string, form: FormData): Promise<CreateItemResult> {
  if (!UUID_RE.test(itemId)) return { message: "Du kan kun rette dine egne opslag." };
  const errors = checkDraft(form, true);
  if (Object.keys(errors).length) return { errors };

  const result = await api(`/web/items/${itemId}`, { method: "PUT", body: forBackend(form) });
  if (!result.ok) {
    if (result.status === 401) return { message: "Du kan kun rette dine egne opslag." };
    return failure(result, "Ændringerne kunne ikke gemmes. Prøv igen om lidt.");
  }

  redirect(`/genstande/${itemId}`);
}

// Simple actions on the user's own items. The backend checks ownership.
async function ownItemAction(path: string, fallback: string, body?: unknown): Promise<{ error?: string }> {
  const result = await api(path, { method: "POST", body });
  if (!result.ok) return { error: result.status === 401 ? fallback : (result.data.message ?? fallback) };
  refresh();
  return {};
}

// Deletes one of the user's own items with its images. The backend mails the confirmation and tells
// the people the poster wrote with.
export async function deleteItem(itemId: string): Promise<{ error?: string }> {
  if (!UUID_RE.test(itemId)) return { error: "Du kan kun slette dine egne opslag." };
  const result = await api(`/web/items/${itemId}`, { method: "DELETE" });
  if (!result.ok) {
    return { error: result.status === 401 ? "Du kan kun slette dine egne opslag." : (result.data.message ?? "Opslaget kunne ikke slettes. Prøv igen om lidt.") };
  }
  refresh();
  return {};
}

// The poster marks their item as done ("afleveret", "fundet", "opgivet"). It then disappears from
// /genstande but stays under "Mine genstande", where it can be reopened.
export async function resolveItem(
  itemId: string,
  input: { resolution: ItemResolution; conversationId: string | null; note: string },
): Promise<{ error?: string }> {
  if (!UUID_RE.test(itemId)) return { error: "Du kan kun afslutte dine egne opslag." };
  if (input.conversationId && !UUID_RE.test(input.conversationId)) return { error: "Samtalen findes ikke." };
  return ownItemAction(`/web/items/${itemId}/resolve`, "Opslaget kunne ikke opdateres. Prøv igen om lidt.", input);
}

// Puts a resolved, archived or expired item back up, e.g. if it was marked by mistake. It gets a
// fresh expiry period.
export async function reopenItem(itemId: string): Promise<{ error?: string }> {
  if (!UUID_RE.test(itemId)) return { error: "Du kan kun genåbne dine egne opslag." };
  return ownItemAction(`/web/items/${itemId}/reopen`, "Opslaget kunne ikke genåbnes. Prøv igen om lidt.");
}
