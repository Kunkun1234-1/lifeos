/**
 * Where /api/native-auth/finish bounces the browser after the OAuth hand-off.
 *
 * - "https" → first-party https URL that ASWebAuthenticationSession(.https)
 *   claims via the Associated Domains `webcredentials` service.
 * - "app" → `lifeos://auth-callback` custom scheme shared by our macOS desktop
 *   app (system browser OAuth) and iOS/iPad ASWebAuthenticationSession; guarded
 *   by the client's 256-bit `state` nonce and a single-use 2-minute ticket.
 * - "scheme" → legacy `com.kunkun1234.lifeos://auth` dev-only callback.
 */
export const NATIVE_AUTH_CALLBACK_SCHEME = "com.kunkun1234.lifeos";
export const NATIVE_AUTH_APP_SCHEME = "lifeos";
export const NATIVE_AUTH_CALLBACK_PATH = "/native-auth/callback";
export type NativeAuthCb = "https" | "app" | "scheme";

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
  if (cb === "app") {
    return `${NATIVE_AUTH_APP_SCHEME}://auth-callback?${query}`;
  }
  if (cb === "scheme" && !isProd) {
    return `${NATIVE_AUTH_CALLBACK_SCHEME}://auth?${query}`;
  }
  return null;
}
