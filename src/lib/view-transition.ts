"use client";

// Mobile view transitions: ≤1050px only, crossfade for tab-level switches,
// iOS-style push/pop for drill-down navigation. Falls back to a plain
// router.push when unsupported or prefers-reduced-motion.
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

export function viewTransitionsEnabled() {
  if (typeof document === "undefined" || !("startViewTransition" in document)) return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return window.matchMedia("(max-width: 1050px)").matches;
}

export function transitionKind(pathname: string, next: string): "push" | "back" | "fade" {
  const a = pathname.split("/").filter(Boolean).length;
  const b = next.split("/").filter(Boolean).length;
  if (a > 0 && b > a && next.startsWith(pathname + "/")) return "push";
  if (b > 0 && b < a && pathname.startsWith(next + "/")) return "back";
  return "fade";
}

export function navigate(router: AppRouterInstance, href: string, opts?: { kind?: "push" | "back" | "fade" }) {
  if (!viewTransitionsEnabled()) {
    router.push(href);
    return;
  }
  const kind = opts?.kind ?? transitionKind(window.location.pathname, href);
  const doc = document.documentElement;
  doc.dataset.vtKind = kind;
  const vt = (document as Document & { startViewTransition: (cb: () => void | Promise<void>) => { finished: Promise<void> } }).startViewTransition(async () => {
    router.push(href);
    // let React commit the new route before the screenshot swap
    await new Promise((r) => setTimeout(r, 90));
  });
  void vt.finished.finally(() => {
    delete doc.dataset.vtKind;
  });
}
