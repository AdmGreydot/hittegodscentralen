import "server-only";
import { cookies, headers } from "next/headers";

// Everything the site reads and changes goes through the backend (backend/HittegodsApi). The
// session is two httpOnly cookies with the tokens the backend's /auth/login and /auth/refresh give;
// proxy.ts refreshes them before they run out.

export const API_URL = process.env.HITTEGODS_API_URL ?? "https://api.hittegodscentralen.dk";

export const ACCESS_COOKIE = "hg_access";
export const REFRESH_COOKIE = "hg_refresh";

// Browsers cap cookie lifetimes at 400 days. The refresh token decides how long you stay logged in.
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: COOKIE_MAX_AGE,
};

export type Session = { accessToken: string; refreshToken: string };

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; data: ApiProblem };

// What the backend answers with when something isn't right: field errors or one message.
export type ApiProblem = {
  errors?: Record<string, string>;
  message?: string;
  code?: string;
};

type Options = {
  method?: string;
  // An object is sent as JSON, FormData as multipart.
  body?: unknown;
  // Send the visitor's access token (if logged in). Default true.
  auth?: boolean;
};

// Calls the backend. Never throws on an HTTP error; network errors become status 0.
export async function api<T>(path: string, { method = "GET", body, auth = true }: Options = {}): Promise<ApiResult<T>> {
  const requestHeaders: Record<string, string> = {};

  if (auth) {
    const token = (await cookies()).get(ACCESS_COOKIE)?.value;
    if (token) requestHeaders.Authorization = `Bearer ${token}`;
  }

  // The backend rate-limits the forms per visitor, so it needs their IP rather than ours.
  const forwarded = (await headers()).get("x-forwarded-for");
  if (forwarded) requestHeaders["X-Forwarded-For"] = forwarded;

  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    payload = JSON.stringify(body);
    requestHeaders["Content-Type"] = "application/json";
  }

  try {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: requestHeaders,
      body: payload,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text };
    }
    if (response.ok) return { ok: true, status: response.status, data: data as T };
    return { ok: false, status: response.status, data: (data ?? {}) as ApiProblem };
  } catch (error) {
    console.error(`api ${method} ${path} failed`, error);
    return { ok: false, status: 0, data: {} };
  }
}

// For reads the page can't do without: throws on anything but success.
export async function apiOrThrow<T>(path: string, options?: Options): Promise<T> {
  const result = await api<T>(path, options);
  if (!result.ok) throw new Error(`API ${options?.method ?? "GET"} ${path}: ${result.status} ${result.data.message ?? ""}`);
  return result.data;
}

// Only in Server Actions and Route Handlers (cookies can't be set while rendering a page).
export async function setSession(session: Session) {
  const store = await cookies();
  store.set(ACCESS_COOKIE, session.accessToken, cookieOptions);
  store.set(REFRESH_COOKIE, session.refreshToken, cookieOptions);
}

export async function clearSession() {
  const store = await cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
