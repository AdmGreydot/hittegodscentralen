import { NextResponse, type NextRequest } from "next/server";
import { api, setSession, type Session } from "../../../lib/api";

const TYPES = ["signup", "recovery", "email"];

// Links in our auth e-mails (confirm sign-up, reset password) land here with a one-time token. The
// backend verifies it, which logs the user in (and sends the welcome mail); then continue to `next`.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const nextParam = searchParams.get("next") ?? "/";
  // Only same-site paths, so the link can't be used to send people elsewhere.
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

  if (tokenHash && type && TYPES.includes(type)) {
    const result = await api<Session>("/auth/verify", {
      method: "POST",
      body: { tokenHash, type },
      auth: false,
    });
    if (result.ok) {
      await setSession(result.data);
      return NextResponse.redirect(new URL(next, origin));
    }
    console.error("auth confirm failed", result.status, result.data.message);
  }

  // Expired or already used link. The reset page explains and offers a new link; for a sign-up
  // link the profile page lets them log in (or sign up again to get a new link).
  const failed = type === "recovery" ? "/nulstil-adgangskode?fejl=1" : "/profil";
  return NextResponse.redirect(new URL(failed, origin));
}
