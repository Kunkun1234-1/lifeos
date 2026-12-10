import { signIn } from "@/auth";
import {
  hasAppleAuth,
  hasGoogleAuth,
  isLocalDevAuthEnabled,
} from "@/lib/auth-env";
import { NextRequest, NextResponse } from "next/server";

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
    (provider === "google" && hasGoogleAuth()) ||
    (provider === "apple" && hasAppleAuth()) ||
    (provider === "dev" && isLocalDevAuthEnabled());
  if (!configured) {
    return NextResponse.json({ error: "invalid provider" }, { status: 400 });
  }
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(state)) {
    return NextResponse.json({ error: "invalid state" }, { status: 400 });
  }
  if (cb !== "https" && cb !== "app" && cb !== "scheme") {
    return NextResponse.json({ error: "invalid cb" }, { status: 400 });
  }

  await signIn(provider, {
    redirectTo: `/api/native-auth/finish?state=${encodeURIComponent(state)}&cb=${cb}`,
  });
}
