import { NextResponse, type NextRequest } from "next/server";
import { API_URL } from "../../../../lib/api";

// Expires items and clears old rate-limit entries. Called once a day by Vercel Cron (see vercel.json),
// which sends `Authorization: Bearer <CRON_SECRET>`. The work is done by the backend, which gets
// the same header (its Cron:Secret must be the same value).
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const response = await fetch(`${API_URL}/cron/item-expiry`, {
    method: "POST",
    headers: { Authorization: authorization },
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return NextResponse.json({ error: "Failed" }, { status: 500 });
  return NextResponse.json(await response.json());
}
