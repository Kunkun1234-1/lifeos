import { signIn } from "@/auth";
import { NextRequest, NextResponse } from "next/server";

const isDev = process.env.NODE_ENV !== "production";
const hasGoogle =
  !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
const hasApple =
  !!process.env.APPLE_ID &&
  !!process.env.APPLE_TEAM_ID &&
  !!process.env.APPLE_KEY_ID &&
  !!process.env.APPLE_PRIVATE_KEY;

/**
 * Entry point of the iOS OAuth hand-off. The app opens this URL in an
 * ASWebAuthenticationSession; we redirect into the provider's normal OAuth
 * flow with redirectTo pointed back at /api/native-auth/finish.
 * `cb` selects how finish bounces back to the app — "https" (first-party
 * webcredentials URL) or "scheme" (custom scheme, dev only); it is validated
 * here and forwarded so finish can re-validate it.
 * signIn() throws a redirect — let it propagate.
 */
export async function GET(req: NextRequest) {
  const provider = req.nextUrl.searchParams.get("provider") ?? "";
  const state = req.nextUrl.searchParams.get("state") ?? "";
  const cb = req.nextUrl.searchParams.get("cb");

  const configured =
    (provider === "google" && hasGoogle) ||
    (provider === "apple" && hasApple) ||
    (provider === "dev" && isDev);
  if (!configured) {
    return NextResponse.json({ error: "invalid provider" }, { status: 400 });
  }
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(state)) {
    return NextResponse.json({ error: "invalid state" }, { status: 400 });
  }
  if (cb !== "https" && cb !== "scheme") {
    return NextResponse.json({ error: "invalid cb" }, { status: 400 });
  }

  await signIn(provider, {
    redirectTo: `/api/native-auth/finish?state=${encodeURIComponent(state)}&cb=${cb}`,
  });
}
