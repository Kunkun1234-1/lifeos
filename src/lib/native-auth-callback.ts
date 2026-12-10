/**
 * Where /api/native-auth/finish bounces the browser after the OAuth hand-off.
 *
 * - "https" → first-party https URL that ASWebAuthenticationSession(.https)
 *   claims via the Associated Domains `webcredentials` service — only our app
 *   can intercept it.
 * - "scheme" → custom URL scheme (any installed app could register it), so it
 *   is allowed in development only; in production both "scheme" and a missing
 *   cb return null (→ 400).
 */
export const NATIVE_AUTH_CALLBACK_SCHEME = "com.kunkun1234.lifeos";
export const NATIVE_AUTH_CALLBACK_PATH = "/native-auth/callback";
export type NativeAuthCb = "https" | "scheme";

export function callbackUrlFor({
  cb,
  origin,
  isProd,
  query,
}: {
  cb: string | null;
  origin: string;
  isProd: boolean;
  query: string;
}): string | null {
  if (cb === "https") {
    return `${origin}${NATIVE_AUTH_CALLBACK_PATH}?${query}`;
  }
  if (cb === "scheme" && !isProd) {
    return `${NATIVE_AUTH_CALLBACK_SCHEME}://auth?${query}`;
  }
  return null;
}
