import * as React from "react";
import { cn } from "@/lib/utils";

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: "default" | "accent" | "success" | "warning" | "danger";
}

const TONE: Record<NonNullable<BadgeProps["tone"]>, string> = {
  default: "bg-[var(--bg-sunken)] text-[var(--fg-muted)] shadow-[inset_0_0_0_1px_var(--border)]",
  accent:  "bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_35%,transparent)]",
  success: "bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--accent-strong)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--success)_35%,transparent)]",
  warning: "bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-[var(--warning)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--warning)_35%,transparent)]",
  danger:  "bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-[var(--danger)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--danger)_35%,transparent)]",
};

export function Badge({ tone = "default", className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        TONE[tone],
        className
      )}
      {...rest}
    />
  );
}
