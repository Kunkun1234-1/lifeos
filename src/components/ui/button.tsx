"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 rounded-lg font-medium text-sm transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:shadow-[var(--ring)] whitespace-nowrap",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--accent)] text-white border border-[var(--accent-strong)] shadow-[inset 0 1px 0 rgba(255,255,255,.18),0 1px 2px rgba(6, 59, 47, 0.2)] supports-[color:hsl(from_red_calc(h_+_1)_s_l)]:shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_1px_2px_hsl(from_var(--bg-panel-ink)_h_s_l_/_0.2)] hover:bg-[var(--accent-strong)]",
        secondary:
          "bg-[var(--bg-elevated)] text-[var(--fg-strong)] border border-[var(--border)] shadow-[var(--shadow-xs)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-raised)]",
        ghost:
          "text-[var(--fg-muted)] hover:bg-[var(--bg-sunken)] hover:text-[var(--fg-strong)]",
        outline:
          "border border-[var(--border-strong)] text-[var(--accent-strong)] bg-transparent hover:bg-[var(--accent-glow)]",
        danger:
          "bg-[var(--danger)] text-white border border-[#9e3b31] hover:brightness-110",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-9 px-4",
        lg: "h-11 px-6 text-[15px]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        {...props}
      >
        {children}
      </Comp>
    );
  }
);
Button.displayName = "Button";
