import Image from "next/image";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import LoginPanel from "./login-panel";

const isDev = process.env.NODE_ENV !== "production";
const hasGoogle =
  !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
const hasApple =
  !!process.env.APPLE_ID &&
  !!process.env.APPLE_TEAM_ID &&
  !!process.env.APPLE_KEY_ID &&
  !!process.env.APPLE_PRIVATE_KEY;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const sp = await searchParams;
  const from =
    sp.from && sp.from.startsWith("/") && !sp.from.startsWith("//")
      ? sp.from
      : "/";
  const session = await auth();
  if (session?.user) redirect(from);

  return (
    <div className="relative z-10 grid min-h-[100dvh] place-items-center px-4">
      {/* Full-bleed castle wallpaper with bottom-weighted dark-green vignette */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-cover bg-top bg-no-repeat"
        style={{
          backgroundImage:
            "url('/art-packs/legacy-lifeos/lifeos/background-wallpaper.png')",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            "linear-gradient(180deg, rgba(6, 30, 24, 0.10) 0%, rgba(6, 30, 24, 0.18) 45%, rgba(4, 24, 19, 0.78) 100%)",
        }}
      />

      <div
        className="w-full max-w-[400px] rounded-[20px] border p-9"
        style={{
          width: "min(400px, calc(100vw - 32px))",
          background: "rgba(255, 255, 250, 0.92)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          borderColor: "rgba(255, 255, 255, 0.6)",
          boxShadow: "var(--shadow-lg)",
        }}
      >
        <div className="flex flex-col items-center gap-3">
          <div
            className="h-14 w-14 overflow-hidden rounded-2xl"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <Image
              src="/pwa/icon-192.png"
              alt="Game Life"
              width={56}
              height={56}
              className="h-full w-full object-cover"
              priority
              unoptimized
            />
          </div>
          <div className="text-center">
            <div className="font-display text-[26px] font-extrabold leading-tight text-[var(--fg-strong)]">
              Game Life
            </div>
            <div className="mt-1 text-xs font-semibold tracking-[0.26em] text-[var(--fg-subtle)]">
              LIFE OS
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-sm leading-relaxed text-[var(--fg-muted)]">
          登录后开始你的人生进度。所有数据按账号隔离。
        </p>

        <LoginPanel
          hasGoogle={hasGoogle}
          hasApple={hasApple}
          isDev={isDev}
          from={from}
        />
      </div>
    </div>
  );
}
