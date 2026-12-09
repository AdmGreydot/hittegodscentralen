import { NextResponse, type NextRequest } from "next/server";

// Used by proxy.ts. Can't use lib/api.ts, which reads cookies through next/headers.
const API_URL = process.env.HITTEGODS_API_URL ?? "https://api.hittegodscentralen.dk";
const ACCESS_COOKIE = "hg_access";
const REFRESH_COOKIE = "hg_refresh";
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 400 * 24 * 60 * 60,
};

// Renew this long before the access token runs out, so it doesn't expire mid-request.
const MARGIN_SECONDS = 60;

// Seconds since 1970 when the token runs out, read from its payload. Not verified: the backend
// verifies every token it gets; this only decides when to ask for a new one.
function expiresAt(token: string) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? payload.exp : 0;
  } catch {
    return 0;
  }
}

// Swaps the refresh token for new tokens when the access token is about to run out, and writes
// them both to the request (so pages rendered now see them) and to the response.
export async function updateSession(request: NextRequest) {
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refresh) return NextResponse.next({ request });
  if (access && expiresAt(access) - MARGIN_SECONDS > Date.now() / 1000) return NextResponse.next({ request });

  let session: { accessToken: string; refreshToken: string } | null = null;
  let rejected = false;
  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: refresh }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) session = await response.json();
    // 401: the refresh token is used up or revoked, so the visitor is logged out.
    else rejected = response.status === 401;
  } catch (error) {
    // The backend didn't answer. Keep the cookies and try again on the next request.
    console.error("session refresh failed", error);
  }

  if (session?.accessToken && session.refreshToken) {
    request.cookies.set(ACCESS_COOKIE, session.accessToken);
    request.cookies.set(REFRESH_COOKIE, session.refreshToken);
    const response = NextResponse.next({ request });
    response.cookies.set(ACCESS_COOKIE, session.accessToken, COOKIE_OPTIONS);
    response.cookies.set(REFRESH_COOKIE, session.refreshToken, COOKIE_OPTIONS);
    return response;
  }

  if (rejected) {
    request.cookies.delete(ACCESS_COOKIE);
    request.cookies.delete(REFRESH_COOKIE);
    const response = NextResponse.next({ request });
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
    return response;
  }

  return NextResponse.next({ request });
}
