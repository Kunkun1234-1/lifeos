"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { signIn, signOut as authSignOut } from "@/auth";
import { prisma } from "@/lib/prisma";
import { provisionUserDefaults } from "@/lib/provision";
import { rateLimit } from "@/lib/rate-limit";
import { isLocalDevAuthEnabled } from "@/lib/auth-env";
import {
  hashPassword,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
} from "@/lib/password";

export type AuthFormState = { error: string | null };

function validFrom(from: unknown): string {
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("//")
    ? from
    : "/";
}

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export async function signOutAction() {
  await authSignOut({ redirectTo: "/login" });
}

export async function loginWithOAuth(provider: string, from: string) {
  const allowed =
    provider === "google" ||
    provider === "apple" ||
    (provider === "dev" && isLocalDevAuthEnabled());
  if (!allowed) throw new Error(`Unknown provider: ${provider}`);
  await signIn(provider, { redirectTo: validFrom(from) });
}

export async function loginWithPassword(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  const from = validFrom(formData.get("from"));
  try {
    await signIn("password", { username, password, redirectTo: from });
  } catch (error) {
    if (error instanceof AuthError) return { error: "账号或密码错误" };
    throw error;
  }
  return { error: null };
}

export async function registerWithPassword(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const from = validFrom(formData.get("from"));

  if (!isValidUsername(username)) {
    return { error: "用户名为 3–24 位小写字母、数字或下划线" };
  }
  if (!isValidPassword(password)) {
    return { error: "密码需要 8–128 个字符" };
  }
  if (password !== confirm) {
    return { error: "两次输入的密码不一致" };
  }
  if (!(await rateLimit(`register:${await clientIp()}`, 5, 60 * 60_000)).ok) {
    return { error: "注册太频繁了，请稍后再试" };
  }

  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await prisma.user.create({
      data: { username, name: username, passwordHash },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { error: "这个用户名已经被占用了" };
    }
    throw error;
  }
  await provisionUserDefaults(user.id);
  await signIn("password", { username, password, redirectTo: from });
  return { error: null };
}

export async function redeemNativeTicket(ticket: string, from: string) {
  await signIn("native-ticket", { ticket, redirectTo: validFrom(from) });
}
