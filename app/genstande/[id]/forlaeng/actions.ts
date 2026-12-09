"use server";

import { redirect } from "next/navigation";
import { api, UUID_RE } from "../../../../lib/api";

// Extends an item from the link in the "udløber snart" mail. No login needed: the signed token
// is the proof (checked by the backend). An item that already expired comes back up.
export async function extendItem(itemId: string, token: string) {
  const back = `/genstande/${itemId}/forlaeng?token=${encodeURIComponent(token)}`;
  if (!UUID_RE.test(itemId)) redirect(back);

  const result = await api(`/web/items/${itemId}/extend`, { method: "POST", body: { token }, auth: false });
  if (!result.ok) {
    console.error("extendItem failed", result.status, result.data.message);
    // A link that no longer fits shows "Linket virker ikke længere"; anything else asks to retry.
    redirect(result.status === 400 && result.data.message?.startsWith("Linket") ? back : `${back}&fejl=1`);
  }
  redirect(`/genstande/${itemId}?forlaenget=1`);
}
