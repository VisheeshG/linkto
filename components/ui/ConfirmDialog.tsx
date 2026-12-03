"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Dialog } from "./Dialog";
import { Button } from "./Button";

/**
 * Confirmation for destructive or irreversible actions. Focus starts on
 * Cancel, so Enter never deletes by accident.
 *
 * `onConfirm` may resolve with an error message: the dialog then stays open,
 * shows the message under the description and offers "Try again". A thrown
 * error is treated the same way with a generic message. Resolve with nothing
 * once the action is done and the dialog closes.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Delete",
  tone = "danger",
  error: externalError,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | string | null | Promise<void | string | null>;
  title: ReactNode;
  description: ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  /** An error to show from outside (e.g. set by a parent after its own request). */
  error?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Each opening starts clean.
  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const shownError = error || externalError;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    let problem: ReactNode = null;
    try {
      problem = (await onConfirm()) || null;
    } catch {
      problem = "Something went wrong. Check your connection and try again.";
    }
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      dismissible={!busy}
      initialFocus={cancelRef}
      footer={
        <>
          <Button ref={cancelRef} variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={tone} loading={busy} onClick={confirm}>
            {shownError ? "Try again" : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm text-slate-700">{description}</div>
      {shownError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-13 text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
          <div className="min-w-0 break-words">{shownError}</div>
        </div>
      )}
    </Dialog>
  );
}
