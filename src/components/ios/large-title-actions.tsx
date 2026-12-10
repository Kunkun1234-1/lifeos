"use client";

import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Renders page-level mobile actions into the shell's large-title action slot
 * (`#lifeos-large-title-actions`). Renders nothing when the slot doesn't exist
 * (desktop, routes without a large title), so it's safe to mount unconditionally.
 */
export function LargeTitleActions({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setTarget(document.getElementById("lifeos-large-title-actions"));
  }, []);
  return target ? createPortal(children, target) : null;
}
