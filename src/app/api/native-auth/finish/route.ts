import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { callbackUrlFor } from "@/lib/native-auth-callback";
import { isLocalDevAuthEnabled } from "@/lib/auth-env";
import { NextRequest, NextResponse } from "next/server";

const TICKET_TTL_MS = 2 * 60 * 1000;

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input)
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Landing point of the iOS OAuth hand-off, reached inside the
 * ASWebAuthenticationSession once the provider redirects back. If the OAuth
 * flow produced a session we mint a one-time ticket (sha256 stored in the
 * VerificationToken table) and bounce to the callback chosen by `cb` — an
 * https URL only our app can claim in production, or the custom scheme in dev.
 */
export async function GET(req: NextRequest) {
  const state = req.nextUrl.searchParams.get("state") ?? "";
  const cb = req.nextUrl.searchParams.get("cb");
  const isProd = !isLocalDevAuthEnabled();
  const origin = req.nextUrl.origin;
  const query = (kv: string) => `${kv}&state=${encodeURIComponent(state)}`;

  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) {
    const target = callbackUrlFor({
      cb,
      origin,
      isProd,
      query: query("error=unauthenticated"),
    });
    if (!target) {
      return NextResponse.json({ error: "invalid cb" }, { status: 400 });
    }
    return NextResponse.redirect(target);
  }

  const ticket = randomToken();
  await prisma.verificationToken.create({
    data: {
      identifier: `native-auth:${userId}`,
      token: await sha256Hex(ticket),
      expires: new Date(Date.now() + TICKET_TTL_MS),
    },
  });

  const target = callbackUrlFor({
    cb,
    origin,
    isProd,
    query: query(`ticket=${encodeURIComponent(ticket)}`),
  });
  if (!target) {
    return NextResponse.json({ error: "invalid cb" }, { status: 400 });
  }
  return NextResponse.redirect(target);
}
