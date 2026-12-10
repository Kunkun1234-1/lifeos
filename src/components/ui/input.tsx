import * as React from "react";
import { cn } from "@/lib/utils";

const baseField =
  "flex w-full rounded-lg bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--fg-strong)] placeholder:text-[var(--fg-subtle)] border border-[var(--border)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:shadow-[var(--ring)] focus:outline-none disabled:opacity-50";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = "text", ...props }, ref) => (
    <input ref={ref} type={type} className={cn(baseField, "h-9", className)} {...props} />
  )
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(baseField, "min-h-20 resize-y", className)} {...props} />
  )
);
Textarea.displayName = "Textarea";

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn(
        "text-xs font-semibold text-[var(--fg-muted)]",
        className
      )}
      {...props}
    />
  )
);
Label.displayName = "Label";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn(baseField, "h-9", className)} {...props}>
      {children}
    </select>
  )
);
Select.displayName = "Select";
