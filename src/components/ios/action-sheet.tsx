"use client";

import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import styles from "./action-sheet.module.css";

export type ActionSheetItem = {
  label: ReactNode;
  destructive?: boolean;
  onSelect: () => void;
};

export function ActionSheet({
  open,
  onOpenChange,
  title,
  actions,
  cancelLabel = "取消",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: ReactNode;
  actions: ActionSheetItem[];
  cancelLabel?: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={styles.panel} aria-describedby={undefined}>
        <div className={styles.group}>
          {title ? (
            <SheetTitle className={styles.groupTitle}>{title}</SheetTitle>
          ) : (
            <SheetTitle className="sr-only">操作</SheetTitle>
          )}
          {actions.map((action, i) => (
            <button
              key={i}
              type="button"
              className={`${styles.action} ${action.destructive ? styles.destructive : ""}`}
              onClick={() => {
                onOpenChange(false);
                action.onSelect();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`${styles.group} ${styles.action} ${styles.cancel}`}
          onClick={() => onOpenChange(false)}
        >
          {cancelLabel}
        </button>
      </SheetContent>
    </Sheet>
  );
}
