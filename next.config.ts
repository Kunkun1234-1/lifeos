import type { NextConfig } from "next";
import legacyArtUrls from "./public/art-packs/legacy-urls.json";

export const legacyArtRewrites = Object.entries(legacyArtUrls).map(
  ([source, destination]) => ({ source, destination }),
);

const nextConfig: NextConfig = {
  outputFileTracingExcludes: { "/*": ["./dist/desktop/**/*"] },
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
