import { api, apiOrThrow } from "./api";
import type { ItemStatus, ItemType } from "./item-card";

export type ConversationSummary = {
  id: string;
  itemId: string;
  itemTitle: string;
  itemType: ItemType;
  itemStatus: ItemStatus;
  iOwnItem: boolean; // the user posted the item (and can mark it as handed over)
  otherName: string;
  lastBody: string | null;
  lastFromMe: boolean;
  lastMessageAt: string;
  unread: number;
};

export type Message = {
  id: string;
  body: string;
  fromMe: boolean;
  createdAt: string;
};

// The logged-in user's conversations, newest first.
export async function getConversations(): Promise<ConversationSummary[]> {
  const rows = await apiOrThrow<(ConversationSummary & { lastMessageAt: string | null })[]>("/conversations");
  return rows.map((c) => ({ ...c, lastMessageAt: c.lastMessageAt ?? "" }));
}

// All messages in one conversation, oldest first. Only the two participants get them.
export async function getMessages(conversationId: string): Promise<Message[]> {
  const result = await api<{ messages: Message[] }>(`/conversations/${conversationId}`);
  return result.ok ? result.data.messages : [];
}
