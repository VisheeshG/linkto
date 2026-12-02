import { useEffect, type RefObject } from "react";

/**
 * Puts focus in a dialog's first field when it opens. The Dialog primitive
 * opens with showModal(), which focuses its Close button: React's autoFocus
 * only acts when the (always mounted) field first renders, long before.
 */
export function useFocusOnOpen(open: boolean, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    // After the dialog's own effect has called showModal().
    const frame = window.requestAnimationFrame(() => ref.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open, ref]);
}
