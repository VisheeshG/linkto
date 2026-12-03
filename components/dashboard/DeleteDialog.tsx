"use client";

import type { ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui";

/**
 * ConfirmDialog for a delete that can fail: when `onDelete` answers with a
 * message the dialog stays open and shows it, instead of closing and leaving
 * a toast behind.
 */
export function DeleteDialog({
  open,
  onClose,
  onDelete,
  title,
  description,
  confirmLabel,
}: {
  open: boolean;
  onClose: () => void;
  /** Resolve with an error message to keep the dialog open, or nothing when done. */
  onDelete: () => Promise<string | null | void>;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
}) {
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={onDelete}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
    />
  );
}
