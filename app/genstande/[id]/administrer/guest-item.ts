import "server-only";
import { api, UUID_RE } from "../../../../lib/api";
import type { ItemResolution, ItemStatus, ItemType } from "../../../../lib/item-card";

export type GuestItem = {
  id: string;
  title: string;
  type: ItemType;
  status: ItemStatus;
  resolution: ItemResolution | null;
  expiresAt: string;
};

// An item posted without an account, if the token is the one from its mails. The backend checks
// the signed token.
export async function guestItem(itemId: string, token: string): Promise<GuestItem | null> {
  if (!UUID_RE.test(itemId) || !token) return null;
  const result = await api<GuestItem>(
    `/web/items/${itemId}/manage?token=${encodeURIComponent(token)}`,
    { auth: false },
  );
  return result.ok ? result.data : null;
}
