export function hasGoogleAuth(): boolean {
  return (
    Boolean(process.env.GOOGLE_CLIENT_ID?.trim()) &&
    Boolean(process.env.GOOGLE_CLIENT_SECRET?.trim())
  );
}

export function hasAppleAuth(): boolean {
  return (
    Boolean(process.env.APPLE_ID?.trim()) &&
    Boolean(process.env.APPLE_TEAM_ID?.trim()) &&
    Boolean(process.env.APPLE_KEY_ID?.trim()) &&
    Boolean(process.env.APPLE_PRIVATE_KEY?.trim())
  );
}

export function isLocalAuthUrl(): boolean {
  const raw = process.env.AUTH_URL?.trim();
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return (
      url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

/**
 * Local dev login is always enabled in `next dev`, and can also be explicitly
 * enabled for fast local `next start` runs when AUTH_URL points to localhost.
 * It is never enabled on https:// production deployments.
 */
export function isLocalDevAuthEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" ||
    (process.env.ALLOW_LOCAL_DEV_LOGIN === "1" && isLocalAuthUrl())
  );
}
