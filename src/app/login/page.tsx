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
      <div className="w-full max-w-sm space-y-6 rounded-sm border border-[var(--border)] bg-[var(--bg-card)] p-8 shadow-lg">
        <div className="flex flex-col items-center gap-2">
          <div className="text-[var(--gold-deep)]">
            <CompassStar size={56} />
          </div>
          <div className="font-display text-2xl font-bold tracking-[0.08em] text-[var(--fg-strong)]">
            Game Life
          </div>
        </div>

        <p className="text-center text-sm text-[var(--fg-muted)]">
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

function CompassStar({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <circle cx="24" cy="24" r="22" stroke="currentColor" strokeWidth="1" opacity="0.6" />
      <circle cx="24" cy="24" r="17" stroke="currentColor" strokeWidth="0.8" opacity="0.5" />
      <path
        d="M24 3 L26.5 21.5 L45 24 L26.5 26.5 L24 45 L21.5 26.5 L3 24 L21.5 21.5 Z"
        fill="currentColor"
        opacity="0.9"
      />
      <circle cx="24" cy="24" r="2.2" fill="currentColor" />
    </svg>
  );
}
