"use client";

import {
  cloneElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type TriggerProps = {
  onMouseEnter?: (e: React.MouseEvent) => void;
  onMouseLeave?: (e: React.MouseEvent) => void;
  onFocus?: (e: React.FocusEvent) => void;
  onBlur?: (e: React.FocusEvent) => void;
  onPointerDown?: (e: React.PointerEvent) => void;
};

const SHOW_DELAY_MS = 350;
const GAP = 6;
const MARGIN = 8;

/**
 * Small label that appears next to its child on hover or keyboard focus.
 * Visual only: the child must already have an accessible name (icon buttons
 * get theirs from `aria-label`). Rendered in a portal with fixed positioning,
 * so it is never clipped by a scrolling card and works inside dialogs.
 */
export function Tooltip({
  label,
  side = "top",
  children,
}: {
  label: ReactNode;
  side?: "top" | "bottom";
  children: ReactElement<TriggerProps>;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [host, setHost] = useState<Element | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const show = useCallback(
    (target: EventTarget, delay: number) => {
      cancel();
      const el = target as HTMLElement;
      anchor.current = el;
      timer.current = setTimeout(() => {
        // Modal dialogs live in the browser's top layer; a tooltip must be
        // inside the dialog to appear above it.
        setHost(el.closest("dialog") ?? document.body);
        setOpen(true);
      }, delay);
    },
    [cancel]
  );

  const hide = useCallback(() => {
    cancel();
    setOpen(false);
    setPosition(null);
  }, [cancel]);

  useEffect(() => cancel, [cancel]);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !bubble.current) return;
    const a = anchor.current.getBoundingClientRect();
    const b = bubble.current.getBoundingClientRect();
    const fitsAbove = a.top - b.height - GAP >= MARGIN;
    const fitsBelow = a.bottom + b.height + GAP <= window.innerHeight - MARGIN;
    const above = side === "top" ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;
    const left = Math.min(
      Math.max(a.left + a.width / 2 - b.width / 2, MARGIN),
      window.innerWidth - b.width - MARGIN
    );
    setPosition({ left, top: above ? a.top - b.height - GAP : a.bottom + GAP });
  }, [open, side, label]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", hide, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", hide, true);
    };
  }, [open, hide]);

  const child = children.props;
  const trigger = cloneElement(children, {
    onMouseEnter: (e: React.MouseEvent) => {
      child.onMouseEnter?.(e);
      show(e.currentTarget, SHOW_DELAY_MS);
    },
    onMouseLeave: (e: React.MouseEvent) => {
      child.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent) => {
      child.onFocus?.(e);
      // Only for keyboard focus: a click should not pop a tooltip.
      if ((e.target as HTMLElement).matches(":focus-visible")) show(e.currentTarget, 0);
    },
    onBlur: (e: React.FocusEvent) => {
      child.onBlur?.(e);
      hide();
    },
    onPointerDown: (e: React.PointerEvent) => {
      child.onPointerDown?.(e);
      hide();
    },
  });

  return (
    <>
      {trigger}
      {open &&
        host &&
        createPortal(
          <span
            ref={bubble}
            aria-hidden
            style={{
              position: "fixed",
              left: position?.left ?? 0,
              top: position?.top ?? 0,
              visibility: position ? "visible" : "hidden",
            }}
            className="print-hidden pointer-events-none z-[100] max-w-[min(20rem,calc(100vw-1rem))] animate-fade-in rounded-md bg-slate-900 px-2 py-1 text-xs font-medium leading-4 text-white shadow-pop"
          >
            {label}
          </span>,
          host
        )}
    </>
  );
}
