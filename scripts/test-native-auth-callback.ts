import assert from "node:assert/strict";
import { callbackUrlFor } from "../src/lib/native-auth-callback";

const origin = "https://lifeos-topaz-chi.vercel.app";
const q = "ticket=abc&state=xyz";

// Production + https → first-party https URL.
assert.equal(
  callbackUrlFor({ cb: "https", origin, isProd: true, query: q }),
  "https://lifeos-topaz-chi.vercel.app/native-auth/callback?ticket=abc&state=xyz"
);

// Production + app → unified lifeos:// custom scheme URL (Mac + iOS/iPad).
assert.equal(
  callbackUrlFor({ cb: "app", origin, isProd: true, query: q }),
  "lifeos://auth-callback?ticket=abc&state=xyz"
);

// Production + scheme → null (rejected, never emitted through the scheme).
assert.equal(
  callbackUrlFor({ cb: "scheme", origin, isProd: true, query: q }),
  null
);

// Production + missing/invalid cb → null.
assert.equal(callbackUrlFor({ cb: null, origin, isProd: true, query: q }), null);
assert.equal(callbackUrlFor({ cb: "evil", origin, isProd: true, query: q }), null);

// Development + scheme → custom scheme URL.
assert.equal(
  callbackUrlFor({ cb: "scheme", origin: "http://localhost:3000", isProd: false, query: q }),
  "com.kunkun1234.lifeos://auth?ticket=abc&state=xyz"
);

// Development + https → origin-derived https/http URL.
assert.equal(
  callbackUrlFor({ cb: "https", origin: "http://localhost:3000", isProd: false, query: q }),
  "http://localhost:3000/native-auth/callback?ticket=abc&state=xyz"
);

console.log("native-auth-callback tests passed");
