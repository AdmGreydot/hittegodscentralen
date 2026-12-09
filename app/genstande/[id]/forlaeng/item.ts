import "server-only";
import { api, UUID_RE } from "../../../../lib/api";

// `valid`: the token is the one in the latest expiry mail for this item.
export type ExtendableItem = { id: string; title: string; expiresAt: string; valid: boolean };

// The item if it can be extended: still up, or archived because it expired (no resolution).
// Items the poster marked as done can't be brought back this way.
export async function extendableItem(itemId: string, token: string): Promise<ExtendableItem | null> {
  if (!UUID_RE.test(itemId)) return null;
  const result = await api<ExtendableItem>(
    `/web/items/${itemId}/extend?token=${encodeURIComponent(token)}`,
    { auth: false },
  );
  return result.ok ? result.data : null;
}
