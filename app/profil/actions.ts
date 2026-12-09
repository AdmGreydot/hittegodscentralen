"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { api, UUID_RE } from "../../lib/api";
import { getCurrentUserId } from "../../lib/auth";

// Chat goes through the backend (/conversations), which also mails the other participant.

const MAX_MESSAGE_LENGTH = 2000;
const SEND_FAILED = "Beskeden kunne ikke sendes. Prøv igen om lidt.";

export type MessageResult = { error?: string };

function cleanBody(body: string) {
  const text = body.trim();
  if (!text) return { error: "Skriv en besked først." };
  if (text.length > MAX_MESSAGE_LENGTH) {
    return { error: `Beskeden må højst være ${MAX_MESSAGE_LENGTH} tegn.` };
  }
  return { text };
}

// First message about an item, from the item page. Reuses the conversation if the user has
// written about this item before.
export async function startConversation(itemId: string, body: string): Promise<MessageResult> {
  if (!(await getCurrentUserId())) return { error: "Du skal være logget ind for at sende en besked." };
  if (!UUID_RE.test(itemId)) return { error: "Genstanden findes ikke." };
  const { text, error } = cleanBody(body);
  if (!text) return { error };

  const started = await api<{ id: string }>("/conversations", { method: "POST", body: { itemId } });
  if (!started.ok) {
    if (started.data.message === "Det er dit eget opslag") return { error: "Du kan ikke skrive til dig selv." };
    if (started.status === 404) return { error: "Genstanden findes ikke." };
    return { error: started.data.message ?? SEND_FAILED };
  }

  const sent = await api(`/conversations/${started.data.id}/messages`, { method: "POST", body: { body: text } });
  if (!sent.ok) return { error: sent.data.message ?? SEND_FAILED };

  redirect(`/profil?fane=beskeder&samtale=${started.data.id}`);
}

// A reply in an existing conversation. Only participants can write.
export async function sendMessage(conversationId: string, body: string): Promise<MessageResult> {
  if (!UUID_RE.test(conversationId)) return { error: "Samtalen findes ikke." };
  const { text, error } = cleanBody(body);
  if (!text) return { error };

  const result = await api(`/conversations/${conversationId}/messages`, { method: "POST", body: { body: text } });
  if (!result.ok) {
    if (result.status === 401) return { error: "Du er blevet logget ud. Log ind igen for at sende beskeden." };
    return { error: result.data.message ?? SEND_FAILED };
  }

  refresh();
  return {};
}

export async function markConversationRead(conversationId: string) {
  if (!UUID_RE.test(conversationId)) return;
  const result = await api(`/conversations/${conversationId}/read`, { method: "POST" });
  if (!result.ok) console.error("markConversationRead failed", result.status);
  refresh();
}
