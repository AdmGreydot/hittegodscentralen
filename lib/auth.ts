import { cache } from "react";
import { cookies } from "next/headers";
import { ACCESS_COOKIE, api } from "./api";

export type CurrentUser = { id: string; email: string; fullName: string };

// The logged-in user, or null. The backend verifies the token. Wrapped in cache() so the layout and
// the page share one check per request.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!(await cookies()).get(ACCESS_COOKIE)) return null;
  const result = await api<CurrentUser>("/auth/me");
  return result.ok ? result.data : null;
});

// The logged-in user's id, or null.
export async function getCurrentUserId() {
  return (await getCurrentUser())?.id ?? null;
}
