import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Apple from "next-auth/providers/apple";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { importPKCS8, SignJWT } from "jose";
import { prisma } from "@/lib/prisma";
import { provisionUserDefaults, ensureDevTestCurrency } from "@/lib/provision";
import {
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  verifyPassword,
} from "@/lib/password";
import { rateLimit } from "@/lib/rate-limit";

const isDev = process.env.NODE_ENV !== "production";
const hasGoogle =
  !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
const hasApple =
  !!process.env.APPLE_ID &&
  !!process.env.APPLE_TEAM_ID &&
  !!process.env.APPLE_KEY_ID &&
  !!process.env.APPLE_PRIVATE_KEY;

/**
 * Sign in with Apple's client secret is a short-lived ES256 JWT rather than a
 * static secret. Generated at runtime with jose, cached in module scope and
 * regenerated once it has less than a day of validity left.
 * APPLE_PRIVATE_KEY is the .p8 contents; literal "\n" escapes are accepted.
 */
let cachedAppleSecret: { jwt: string; expiresAtMs: number } | null = null;

async function appleClientSecret(): Promise<string> {
  if (
    cachedAppleSecret &&
    cachedAppleSecret.expiresAtMs - Date.now() > 24 * 60 * 60 * 1000
  ) {
    return cachedAppleSecret.jwt;
  }
  const key = await importPKCS8(
    process.env.APPLE_PRIVATE_KEY!.replace(/\\n/g, "\n"),
    "ES256"
  );
  const exp = Math.floor(Date.now() / 1000) + 180 * 24 * 60 * 60;
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: process.env.APPLE_KEY_ID! })
    .setIssuer(process.env.APPLE_TEAM_ID!)
    .setSubject(process.env.APPLE_ID!)
    .setAudience("https://appleid.apple.com")
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
  cachedAppleSecret = { jwt, expiresAtMs: exp * 1000 };
  return jwt;
}

function sha256Hex(input: string): Promise<string> {
  return crypto.subtle
    .digest("SHA-256", new TextEncoder().encode(input))
    .then((buf) =>
      Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
    );
}

/**
 * Auth.js v5 (next-auth) configuration.
 *
 * Strategy:
 * - Username + password accounts (provider id "password", no email involved).
 * - Production / multi-user: Google and Apple OAuth.
 * - iOS app hand-off: provider id "native-ticket" redeems a one-time ticket
 *   minted by /api/native-auth/finish after a system-browser OAuth flow.
 * - Local dev: a Credentials "magic dev login" that always logs you in as the
 *   first user (id taken from env or auto-created). No password.
 *
 * Sessions are JWT (not DB sessions) so the Prisma adapter is only used for
 * the OAuth account/user upserts.
 *
 * The config is lazy (NextAuth accepts `() => Awaitable<NextAuthConfig>`) so
 * the Apple client secret can be generated asynchronously.
 */
export const { handlers, auth, signIn, signOut } = NextAuth(async () => {
  const providers: NextAuthConfig["providers"] = [
    Credentials({
      id: "password",
      name: "Password",
      credentials: {
        username: {},
        password: {},
      },
      authorize: async (credentials) => {
        const username = normalizeUsername(String(credentials?.username ?? ""));
        const password = String(credentials?.password ?? "");
        if (!isValidUsername(username) || !isValidPassword(password)) {
          return null;
        }
        // Best-effort in-memory throttle per username.
        if (!rateLimit(`login:${username}`, 10, 15 * 60_000).ok) return null;
        const user = await prisma.user.findUnique({ where: { username } });
        if (!user?.passwordHash) return null;
        if (!(await verifyPassword(password, user.passwordHash))) return null;
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
    Credentials({
      id: "native-ticket",
      name: "Native Ticket",
      credentials: { ticket: {} },
      authorize: async (credentials) => {
        const ticket = String(credentials?.ticket ?? "");
        if (!/^[A-Za-z0-9_-]{20,256}$/.test(ticket)) return null;
        const hash = await sha256Hex(ticket);
        // Deleting inside authorize makes every ticket single-use.
        let row;
        try {
          row = await prisma.verificationToken.delete({
            where: { token: hash },
          });
        } catch {
          return null;
        }
        if (!row.identifier.startsWith("native-auth:")) return null;
        if (row.expires.getTime() <= Date.now()) return null;
        const user = await prisma.user.findUnique({
          where: { id: row.identifier.slice("native-auth:".length) },
        });
        if (!user) return null;
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
    ...(hasGoogle
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            // Password accounts have no email, so verified-email linking stays safe.
            allowDangerousEmailAccountLinking: true,
          }),
        ]
      : []),
    // A malformed APPLE_PRIVATE_KEY must not take down every request that
    // resolves the config (including middleware) — fall back to no provider.
    ...(hasApple
      ? await (async () => {
          try {
            return [
              Apple({
                clientId: process.env.APPLE_ID!,
                clientSecret: await appleClientSecret(),
                allowDangerousEmailAccountLinking: true,
              }),
            ];
          } catch (error) {
            console.error(
              "[auth] Apple sign-in disabled: invalid APPLE_* config",
              error instanceof Error ? error.message : error
            );
            return [];
          }
        })()
      : []),
    ...(isDev
      ? [
          Credentials({
            id: "dev",
            name: "Dev Login",
            credentials: {},
            authorize: async () => {
              // In dev mode, log in as the first existing user, or auto-create one.
              let user = await prisma.user.findFirst({
                where: { email: "dev@local" },
              });
              if (!user) {
                user = await prisma.user.create({
                  data: { email: "dev@local", name: "Dev Player" },
                });
              }
              await provisionUserDefaults(user.id);
              // Existing local accounts still get topped up to the generous floor.
              await ensureDevTestCurrency(user.id);
              return { id: user.id, email: user.email, name: user.name };
            },
          }),
        ]
      : []),
  ];

  return {
    adapter: PrismaAdapter(prisma),
    session: { strategy: "jwt" },
    trustHost: true,
    providers,
    // Apple's form_post callback is a cross-site POST to /api/auth/callback/apple,
    // so state/nonce cookies must be SameSite=None or the browser drops them.
    // Auth.js deep-merges these options with the default __Secure- names,
    // httpOnly, and path.
    ...(isDev
      ? {}
      : {
          cookies: {
            state: { options: { sameSite: "none", secure: true } },
            nonce: { options: { sameSite: "none", secure: true } },
            // @auth/core reads the post-login redirectTo from this cookie;
            // Apple's cross-site form_post would drop a Lax cookie and
            // lose /api/native-auth/finish (and `from` on web).
            callbackUrl: { options: { sameSite: "none", secure: true } },
          },
        }),
    callbacks: {
      async jwt({ token, user, account }) {
        if (user) token.userId = user.id;
        if (
          (account?.type === "oidc" || account?.type === "oauth") &&
          token.userId
        ) {
          // First-time OAuth login (google, apple, …): provision defaults.
          await provisionUserDefaults(token.userId as string);
        }
        return token;
      },
      async session({ session, token }) {
        if (session.user && token.userId) {
          (session.user as { id?: string }).id = token.userId as string;
        }
        return session;
      },
    },
    pages: {
      signIn: "/login",
    },
  } satisfies NextAuthConfig;
});
