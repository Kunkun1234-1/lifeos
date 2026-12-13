"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useHome3DStore } from "@/stores/home-3d";

// Keep old bookmarks usable. Live sessions always go through the authenticated
// homepage, never through the public demo's sandbox data provider.
export default function SkyHome() {
  const router = useRouter();
  useEffect(() => {
    useHome3DStore.getState().setViewMode("3d");
    const live = new URLSearchParams(location.search).get("from") === "home";
    router.replace((live ? "/" : "/demo/home") + location.hash);
  }, [router]);
  return null;
}
