// How long an item stays up before it expires. The backend (ItemRules.cs) uses the same numbers and
// signs the links in the expiry mails; the site only shows the dates.
export const ITEM_LIFETIME_MONTHS = 6;
export const EXPIRY_WARNING_DAYS = 14;

export function newExpiryDate(from = new Date()) {
  const date = new Date(from);
  date.setMonth(date.getMonth() + ITEM_LIFETIME_MONTHS);
  return date.toISOString();
}
