"use client";

import { useActionState, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { NativeAuth } from "@/lib/native-auth";
import {
  loginWithOAuth,
  loginWithPassword,
  redeemNativeTicket,
  registerWithPassword,
  type AuthFormState,
} from "./actions";

const CALLBACK_SCHEME = "com.kunkun1234.lifeos";

function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export default function LoginPanel({
  hasGoogle,
  hasApple,
  isDev,
  from,
}: {
  hasGoogle: boolean;
  hasApple: boolean;
  isDev: boolean;
  from: string;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  // Controlled so React's post-action form reset can't wipe the typed value.
  const [username, setUsername] = useState("");
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthPending, setOauthPending] = useState<string | null>(null);

  const action = mode === "login" ? loginWithPassword : registerWithPassword;
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(
    action,
    { error: null }
  );

  const isNative = Capacitor.isNativePlatform();
  const nativeInFlight = useRef(false);

  async function nativeAuth(provider: "google" | "apple" | "dev") {
    // A second session would cancel the first; ignore double taps.
    if (nativeInFlight.current) return;
    nativeInFlight.current = true;
    setOauthError(null);
    setOauthPending(provider);
    try {
      const state = randomState();
      const startUrl = (cb: string) =>
        `${location.origin}/api/native-auth/start?provider=${provider}&state=${encodeURIComponent(state)}&cb=${cb}`;
      // Production (https) goes through the webcredentials-claimed https
      // callback that only our signed app can intercept; local http dev uses
      // the custom scheme (server rejects it outside dev anyway).
      let startOptions:
        | { url: string; callbackHost: string; callbackPath: string }
        | { url: string; callbackScheme: string };
      if (location.protocol === "https:") {
        const { supported } = await NativeAuth.supportsHttpsCallback();
        if (!supported) {
          setOauthError("请升级到 iOS 17.4 或更高版本后使用此登录方式");
          return;
        }
        startOptions = {
          url: startUrl("https"),
          callbackHost: location.host,
          callbackPath: "/native-auth/callback",
        };
      } else {
        startOptions = { url: startUrl("scheme"), callbackScheme: CALLBACK_SCHEME };
      }
      const { url } = await NativeAuth.start(startOptions);
      const callback = new URL(url);
      if (callback.searchParams.get("state") !== state) {
        setOauthError("登录校验失败，请重试");
        return;
      }
      const error = callback.searchParams.get("error");
      if (error) {
        setOauthError("登录失败，请重试");
        return;
      }
      const ticket = callback.searchParams.get("ticket");
      if (!ticket) {
        setOauthError("登录失败，请重试");
        return;
      }
      await redeemNativeTicket(ticket, from);
    } catch (error) {
      // redeemNativeTicket redirects on success; let Next handle that.
      unstable_rethrow(error);
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code)
          : "";
      setOauthError(code === "CANCELED" ? "已取消登录" : "登录失败，请重试");
    } finally {
      nativeInFlight.current = false;
      setOauthPending(null);
    }
  }

  function oauthFormAction(provider: "google" | "apple" | "dev") {
    return async () => {
      if (isNative) {
        await nativeAuth(provider);
      } else {
        await loginWithOAuth(provider, from);
      }
    };
  }

  return (
    <div className="mt-7">
      {/* 用户名 + 密码 */}
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-sunken,rgba(60,60,67,0.08))] p-1 text-sm font-semibold">
        <button
          type="button"
          onClick={() => setMode("login")}
          className={`h-10 rounded-lg transition-colors ${
            mode === "login"
              ? "bg-[var(--bg-raised)] text-[var(--fg-strong)] shadow-sm"
              : "text-[var(--fg-muted)]"
          }`}
        >
          登录
        </button>
        <button
          type="button"
          onClick={() => setMode("register")}
          className={`h-10 rounded-lg transition-colors ${
            mode === "register"
              ? "bg-[var(--bg-raised)] text-[var(--fg-strong)] shadow-sm"
              : "text-[var(--fg-muted)]"
          }`}
        >
          注册
        </button>
      </div>

      <form key={mode} action={formAction} className="space-y-3">
        <input type="hidden" name="from" value={from} />
        <input
          name="username"
          type="text"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="用户名"
          className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-raised)] px-4 text-base text-[var(--fg-strong)] outline-none placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)]"
        />
        <input
          name="password"
          type="password"
          required
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          placeholder="密码"
          className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-raised)] px-4 text-base text-[var(--fg-strong)] outline-none placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)]"
        />
        {mode === "register" && (
          <input
            name="confirm"
            type="password"
            required
            autoComplete="new-password"
            placeholder="确认密码"
            className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-raised)] px-4 text-base text-[var(--fg-strong)] outline-none placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)]"
          />
        )}
        {state.error && (
          <p className="text-center text-xs text-[var(--danger)]">{state.error}</p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="flex h-11 w-full items-center justify-center rounded-xl border border-[var(--accent-strong)] bg-[var(--accent)] text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_1px_2px_rgba(6,59,47,.2)] transition-colors hover:bg-[var(--accent-strong)] disabled:opacity-60"
        >
          {pending
            ? mode === "login"
              ? "登录中…"
              : "注册中…"
            : mode === "login"
              ? "登录"
              : "注册并登录"}
        </button>
      </form>

      {(hasGoogle || hasApple || isDev) && (
        <div className="my-5 flex items-center gap-3 text-xs text-[var(--fg-subtle)]">
          <span className="h-px flex-1 bg-[var(--border)]" />
          或
          <span className="h-px flex-1 bg-[var(--border)]" />
        </div>
      )}

      <div className="space-y-3">
        {hasGoogle && (
          <form action={oauthFormAction("google")}>
            <button
              type="submit"
              disabled={oauthPending !== null}
              className="flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-[var(--accent-strong)] bg-[var(--accent)] text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_1px_2px_rgba(6,59,47,.2)] transition-colors hover:bg-[var(--accent-strong)] disabled:opacity-60"
            >
              <GoogleMark size={18} />
              Sign in with Google
            </button>
          </form>
        )}

        {hasApple && (
          <form action={oauthFormAction("apple")}>
            <button
              type="submit"
              disabled={oauthPending !== null}
              className="flex h-11 w-full items-center justify-center gap-3 rounded-xl bg-black text-sm font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-60"
            >
              <AppleMark size={16} />
              通过 Apple 登录
            </button>
          </form>
        )}

        {isDev && (
          <form action={oauthFormAction("dev")}>
            <button
              type="submit"
              disabled={oauthPending !== null}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-transparent text-xs font-medium text-[var(--fg-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-strong)] disabled:opacity-60"
            >
              <span>Dev login (skips OAuth)</span>
              <span className="rounded-full bg-[var(--bg-sunken,rgba(60,60,67,0.08))] px-2 py-0.5 text-[max(var(--min-font,0px),10px)] font-semibold text-[var(--fg-subtle)]">
                开发模式
              </span>
            </button>
          </form>
        )}

        {oauthError && (
          <p className="text-center text-xs text-[var(--danger)]">{oauthError}</p>
        )}

        {!hasGoogle && !hasApple && !isDev && (
          <p className="text-center text-xs text-[var(--danger)]">
            No OAuth provider configured.
          </p>
        )}
      </div>
    </div>
  );
}

function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  );
}

function AppleMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 384 512" aria-hidden fill="currentColor">
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/>
    </svg>
  );
}
