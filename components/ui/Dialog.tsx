"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";
import { cn } from "./cn";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Sticky action row (e.g. Cancel / Save). */
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** Prevent closing via Escape/backdrop (e.g. while saving). */
  dismissible?: boolean;
  /** Remove the body padding (for lists and tables that run edge to edge). */
  flush?: boolean;
  /**
   * Element to focus when the dialog opens (e.g. the first field, or Cancel in
   * a confirmation). Without it, an element marked `data-autofocus` inside the
   * dialog gets focus, else the browser's default (the first focusable one).
   */
  initialFocus?: RefObject<HTMLElement | null>;
};

const SIZE = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
};

/**
 * Modal dialog on the native <dialog> element: focus is trapped, Escape
 * closes, and focus returns to the opener. Bottom sheet on phones.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  dismissible = true,
  flush = false,
  initialFocus,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      document.body.style.overflow = "hidden";
      // showModal() focuses the first focusable element (the Close button);
      // move focus to what the caller asked for instead.
      const target =
        initialFocus?.current ?? dialog.querySelector<HTMLElement>("[data-autofocus]");
      target?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    if (!open) {
      // A parent dialog may still be open (nested confirmations).
      if (!document.querySelector("dialog[open]")) document.body.style.overflow = "";
      opener.current?.focus?.();
      opener.current = null;
    }
    // initialFocus is a ref: reading it when `open` changes is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(
    () => () => {
      if (!document.querySelector("dialog[open]")) document.body.style.overflow = "";
    },
    []
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        // A dialog opened from inside this one (e.g. a ConfirmDialog) must not
        // close its parent too: React bubbles the event up the component tree.
        e.stopPropagation();
        if (dismissible) onClose();
      }}
      onClick={(e) => {
        if (e.target !== ref.current) return;
        e.stopPropagation();
        if (dismissible) onClose();
      }}
      className={cn(
        "ui-dialog print-hidden bg-transparent p-0 text-slate-900",
        "m-0 mt-auto w-full max-w-full overflow-visible sm:m-auto sm:w-[calc(100%-2rem)]",
        SIZE[size]
      )}
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col overflow-hidden rounded-t-2xl bg-white shadow-dialog sm:rounded-2xl">
          {/* Sheet handle: a visual cue on phones that this slid up. */}
          <div aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-slate-200 sm:hidden" />
          <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-3 sm:px-6 sm:pt-5">
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-semibold leading-6 tracking-tight text-slate-900">
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-0.5 text-13 text-slate-500">
                  {description}
                </p>
              )}
            </div>
            {dismissible && (
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                label="Close"
                onClick={onClose}
                className="-mr-1.5 -mt-0.5 sm:-mr-2"
              />
            )}
          </div>
          <div
            className={cn("ui-scroll overflow-y-auto", !flush && "px-4 pb-5 pt-1 sm:px-6")}
            tabIndex={-1}
          >
            {children}
          </div>
          {footer && (
            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
