import "server-only";

// Join links for organisations, e.g. /join/K7Q2-9XPA. The codes live in the app's backend, which
// uses its own database, so the website asks the backend instead of Supabase.
const API_URL = process.env.HITTEGODS_API_URL ?? "https://api.hittegodscentralen.dk";

export type JoinPreview =
  | { status: "found"; name: string; logoUrl: string | null }
  // The code is malformed, replaced by a new one, or turned off.
  | { status: "invalid" }
  // The backend didn't answer, so we can't tell. The code may still work in the app.
  | { status: "unknown" };

// "k7q2 9xpa" and "K7Q2-9XPA" are the same code. Returns null unless it has 8 letters and digits.
export function normalizeJoinCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === 8 ? code : null;
}

export function formatJoinCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export async function joinPreview(code: string): Promise<JoinPreview> {
  try {
    const response = await fetch(`${API_URL}/join/${code}`, {
      // A link stops working the moment the organisation replaces it or turns it off.
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const body: unknown = await response.json().catch(() => null);
    if (typeof body !== "object" || body === null) return { status: "unknown" };
    // The backend answers an unknown code with 404 and a message. A 404 without one means the
    // endpoint itself is missing (an older backend), which says nothing about the code.
    if (response.status === 404 && "message" in body) return { status: "invalid" };
    if (!response.ok) return { status: "unknown" };

    const { name, logoUrl } = body as { name?: unknown; logoUrl?: unknown };
    if (typeof name !== "string" || name.trim() === "") return { status: "unknown" };

    return {
      status: "found",
      name,
      logoUrl: typeof logoUrl === "string" && logoUrl.startsWith("https://") ? logoUrl : null,
    };
  } catch {
    return { status: "unknown" };
  }
}
