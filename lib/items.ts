import { cache } from "react";
import { api, apiOrThrow, UUID_RE } from "./api";
import { PLACEHOLDER_IMAGE, type ItemCard, type ItemStatus, type ItemType } from "./item-card";
import type { ItemFilters } from "./item-filters";

// Items as the backend gives them (/web/items). Images without a URL get the placeholder.
type ApiCard = Omit<ItemCard, "imageUrl"> & { imageUrl: string | null };

function toCard(card: ApiCard): ItemCard {
  return { ...card, imageUrl: card.imageUrl ?? PLACEHOLDER_IMAGE };
}

// Latest active items, newest first, optionally filtered by type.
export async function getLatestItems(limit: number, type?: ItemType) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (type) params.set("type", type);
  const cards = await apiOrThrow<ApiCard[]>(`/web/items/latest?${params}`, { auth: false });
  return cards.map(toCard);
}

// Filtered, paginated active items for /genstande, newest first by the date shown on the cards
// (when it was lost or found); items from the same day by when they were posted.
export async function searchItems(filters: ItemFilters) {
  const params = new URLSearchParams({ page: String(filters.page), perPage: String(filters.perPage) });
  if (filters.q) params.set("q", filters.q);
  if (filters.type) params.set("type", filters.type);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  filters.regions.forEach((r) => params.append("regions", r));
  filters.municipalities.forEach((m) => params.append("municipalities", m));

  const page = await apiOrThrow<{ items: ApiCard[]; total: number }>(`/web/items/search?${params}`, {
    auth: false,
  });
  return { items: page.items.map(toCard), total: page.total };
}

export type FacetOption = {
  value: string;
  label: string;
  count: number;
  hint?: string; // e.g. postal code range, shown next to the label
  keywords?: string; // extra text the option can be searched by
};

export type ItemFacets = {
  total: number;
  lastCreatedAt: string | null;
  regions: FacetOption[];
  municipalities: FacetOption[];
};

// Filter options with counts across all active items.
export async function getItemFacets(): Promise<ItemFacets> {
  const facets = await apiOrThrow<ItemFacets>("/web/items/facets", { auth: false });
  // The backend sends null for "no hint"; the filter components expect it left out.
  const clean = (options: FacetOption[]) =>
    options.map((o) => ({ ...o, hint: o.hint ?? undefined, keywords: o.keywords ?? undefined }));
  return { ...facets, regions: clean(facets.regions), municipalities: clean(facets.municipalities) };
}

export type ItemDetail = {
  id: string;
  type: ItemType;
  status: ItemStatus;
  title: string;
  brand: string | null;
  description: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  // True when the point is the exact spot; false when it's just the postal code's centre.
  locationExact: boolean;
  occurredAt: string;
  category: { id: number; name: string } | null;
  images: { url: string; name: string | null }[];
  ownerId: string | null;
  // Public profile of the user who posted it; null when the item wasn't posted by a user.
  owner: {
    fullName: string;
    avatarUrl: string | null;
    memberSince: string;
  } | null;
};

// One item, or null if it doesn't exist or the visitor may not see it. Wrapped in cache() so the
// page and its metadata share one request.
export const getItem = cache(async (id: string): Promise<ItemDetail | null> => {
  if (!UUID_RE.test(id)) return null;
  const result = await api<ItemDetail>(`/web/items/${id}`);
  if (result.ok) return result.data;
  if (result.status === 404) return null;
  throw new Error(`Genstanden kunne ikke hentes (${result.status})`);
});

// Newest active items in the same category as the given item, excluding it.
export async function getSimilarItems(itemId: string, limit = 3) {
  const cards = await apiOrThrow<ApiCard[]>(`/web/items/${itemId}/similar?limit=${limit}`, { auth: false });
  return cards.map(toCard);
}

export type MyItem = ItemCard & {
  status: ItemStatus;
  createdAt: string;
};

// All of the logged-in user's own items, every status, newest first, for the profile page.
export async function getMyItems(): Promise<MyItem[]> {
  const items = await apiOrThrow<(ApiCard & { status: ItemStatus; createdAt: string })[]>("/web/me/items");
  return items.map((item) => ({ ...toCard(item), status: item.status, createdAt: item.createdAt }));
}

// The logged-in user's own profile.
export async function getOwnProfile() {
  const result = await api<{ fullName: string | null; createdAt: string }>("/me/profile");
  if (!result.ok) return null;
  return { full_name: result.data.fullName ?? "", created_at: result.data.createdAt };
}
