import type { NextConfig } from "next";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import legacyArtUrls from "./public/art-packs/legacy-urls.json";

// Ensure Vditor's static assets exist under public/vditor/dist even when a
// hosting platform caches node_modules (skipping postinstall) or invokes
// `next build` directly instead of `npm run build`.
const vditorSrc = path.join(process.cwd(), "node_modules", "vditor", "dist");
const vditorDest = path.join(process.cwd(), "public", "vditor", "dist");
if (existsSync(vditorSrc) && !existsSync(path.join(vditorDest, "js", "i18n", "zh_CN.js"))) {
  mkdirSync(vditorDest, { recursive: true });
  cpSync(vditorSrc, vditorDest, { recursive: true });
}

export const legacyArtRewrites = Object.entries(legacyArtUrls).map(
  ([source, destination]) => ({ source, destination }),
);

const nextConfig: NextConfig = {
  outputFileTracingExcludes: {
    "/*": ["./dist/desktop/**/*", "./public/vditor/**/*", "./public/models/art2d/**/*"],
  },
  transpilePackages: ["@lifeos/contracts", "@lifeos/domain"],
  images: {
    remotePatterns: [
      // Vercel Blob — used when BLOB_READ_WRITE_TOKEN is set in production.
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
    ],
  },
  async headers() {
    return [{ source: "/sw.js", headers: [
      { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      { key: "Service-Worker-Allowed", value: "/" },
    ] }];
  },
  async rewrites() {
    return {
      beforeFiles: legacyArtRewrites,
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
