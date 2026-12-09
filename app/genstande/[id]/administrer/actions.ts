"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { api, UUID_RE } from "../../../../lib/api";
import type { ItemResolution } from "../../../../lib/item-card";

// What a poster without an account can do from the link in their mails. The backend checks the
// signed token on every call.

type Result = { error?: string };
const NOT_FOUND = "Linket virker ikke længere. Opslaget er måske slettet.";
const FAILED = "Opslaget kunne ikke opdateres. Prøv igen om lidt.";

async function manage(itemId: string, action: string, body: Record<string, string>): Promise<Result> {
  if (!UUID_RE.test(itemId)) return { error: NOT_FOUND };
  const result = await api(`/web/items/${itemId}/manage/${action}`, { method: "POST", body, auth: false });
  if (!result.ok) return { error: result.data.message ?? FAILED };
  return {};
}

export async function resolveGuestItem(itemId: string, token: string, resolution: ItemResolution) {
  const result = await manage(itemId, "resolve", { token, resolution });
  if (!result.error) refresh();
  return result;
}

export async function extendGuestItem(itemId: string, token: string) {
  const result = await manage(itemId, "extend", { token });
  if (!result.error) refresh();
  return result;
}

export async function reopenGuestItem(itemId: string, token: string) {
  const result = await manage(itemId, "reopen", { token });
  if (!result.error) refresh();
  return result;
}

// The backend mails the poster a confirmation.
export async function deleteGuestItem(itemId: string, token: string): Promise<Result> {
  const result = await manage(itemId, "delete", { token });
  if (result.error) return result;
  redirect(`/genstande/${itemId}/administrer?slettet=1`);
}
