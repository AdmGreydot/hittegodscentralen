import { NextResponse, type NextRequest } from "next/server";

// Links from Supabase's own auth e-mails used to land here with a one-time code. Since login moved
// to the backend those can no longer be swapped for a session (the browser's code verifier is
// gone), so they go to the reset page, which explains and offers a new link.
export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/nulstil-adgangskode?fejl=1", request.nextUrl.origin));
}
