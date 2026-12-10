export const dynamic = "force-static";

/**
 * Apple App Site Association for the iOS app. Only `webcredentials` — used by
 * ASWebAuthenticationSession's .https callback — is claimed; we intentionally
 * do NOT declare `applinks` so web URLs keep opening in the browser.
 */
export function GET() {
  return Response.json({
    webcredentials: { apps: ["JX47J6YASQ.com.kunkun1234.lifeos"] },
  });
}
