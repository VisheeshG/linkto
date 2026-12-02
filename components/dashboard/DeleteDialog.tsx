"use client";

import { useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui";
import { FormError } from "./FormError";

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
  const [error, setError] = useState<string | null>(null);
  // ConfirmDialog closes itself once onConfirm resolves; this skips that one close.
  const keepOpen = useRef(false);

  return (
    <ConfirmDialog
      open={open}
      onClose={() => {
        if (keepOpen.current) {
          keepOpen.current = false;
          return;
        }
        setError(null);
        onClose();
      }}
      onConfirm={async () => {
        setError(null);
        const failure = await onDelete();
        if (failure) {
          keepOpen.current = true;
          setError(failure);
        }
      }}
      title={title}
      description={
        <div className="space-y-3">
          <div>{description}</div>
          <FormError message={error} />
        </div>
      }
      confirmLabel={confirmLabel}
    />
  );
}
