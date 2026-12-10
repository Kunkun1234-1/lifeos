"use client";

import { useEffect } from "react";

export function PwaRegistration() {
  useEffect(() => {
    // iOS only applies :active styles when a touchstart listener exists.
    document.addEventListener("touchstart", () => {}, { passive: true });
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Registration is optional; the online application must still work if denied.
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
