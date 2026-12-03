"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Dialog } from "./Dialog";
import { cn } from "./cn";

/** Space kept between the panel and the edge of the viewport. */
const MARGIN = 8;
/** Space between the trigger and the panel. */
const GAP = 6;
/** Below Tailwind's `sm` the panel becomes a bottom sheet. */
const SHEET_QUERY = "(max-width: 639.98px)";

const TABBABLE = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]",
]
  .map((selector) => `${selector}:not([tabindex="-1"])`)
  .join(",");

function subscribeToSheetQuery(onChange: () => void) {
  const query = window.matchMedia(SHEET_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const isSheetViewport = () => window.matchMedia(SHEET_QUERY).matches;
const isSheetViewportOnServer = () => false;

function focusInitial(container: HTMLElement) {
  const target =
    container.querySelector<HTMLElement>("[data-autofocus]") ??
    container.querySelector<HTMLElement>(TABBABLE) ??
    container;
  target.focus({ preventScroll: true });
}

export type PopoverTriggerProps = {
  ref: React.Ref<HTMLButtonElement>;
  "aria-haspopup": "dialog";
  "aria-expanded": boolean;
  "aria-controls": string | undefined;
  onClick: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
};

type Position = {
  left: number;
  top: number;
  maxHeight: number;
  above: boolean;
};

/**
 * A panel anchored to a button, for controls that need more than a menu
 * (a date picker, a filter form).
 *
 * - Opens below the trigger, flips above when there is no room, and shifts
 *   sideways to stay 8px inside the viewport. Follows the trigger on scroll
 *   and resize.
 * - Focus moves into the panel (to `[data-autofocus]` when present). Escape
 *   closes and returns focus to the trigger; a click outside, or focus moving
 *   elsewhere, closes it. Tabbing past either end hands focus back to the
 *   page at the trigger.
 * - Below 640px it is a bottom sheet (the `Dialog`), titled with `label`.
 * - Rendered in a portal with fixed positioning, so a card with hidden
 *   overflow or a sticky header never clips it; inside a modal `Dialog` it
 *   joins that dialog's top layer.
 *
 * The panel has no padding of its own. Give it a width through `className`
 * (it never grows past the viewport).
 */
export function Popover({
  trigger,
  children,
  label,
  align = "start",
  open: controlledOpen,
  onOpenChange,
  className,
}: {
  /** Render prop for the trigger button; spread `props` onto it. */
  trigger: (props: PopoverTriggerProps) => ReactNode;
  /** Panel content, or a function that receives `close()`. */
  children: ReactNode | ((api: { close: () => void }) => ReactNode);
  /** Accessible name of the panel, and the title of the phone sheet. */
  label: string;
  /** Which edge of the trigger the panel lines up with. */
  align?: "start" | "end";
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Classes for the desktop panel, e.g. a width. Not applied to the sheet. */
  className?: string;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const [host, setHost] = useState<Element | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const sheet = useSyncExternalStore(subscribeToSheetQuery, isSheetViewport, isSheetViewportOnServer);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const setOpen = useCallback(
    (next: boolean) => {
      setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange]
  );

  const close = useCallback(
    (refocus = true) => {
      setOpen(false);
      if (refocus) triggerRef.current?.focus({ preventScroll: true });
    },
    [setOpen]
  );

  // A modal <dialog> lives in the browser's top layer: the panel has to be
  // inside it to appear above it and to be reachable while the page is inert.
  useLayoutEffect(() => {
    if (!open) {
      setHost(null);
      setPosition(null);
      return;
    }
    setHost(triggerRef.current?.closest("dialog") ?? document.body);
  }, [open]);

  const reposition = useCallback(() => {
    const anchor = triggerRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const a = anchor.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    // Layout sizes: not affected by the pop-in scale or by our own max-height.
    const width = panel.offsetWidth;
    const naturalHeight = panel.scrollHeight;
    const roomBelow = viewportHeight - a.bottom - GAP - MARGIN;
    const roomAbove = a.top - GAP - MARGIN;
    const above = naturalHeight > roomBelow && roomAbove > roomBelow;
    const maxHeight = Math.max(above ? roomAbove : roomBelow, 96);
    const height = Math.min(naturalHeight, maxHeight);
    const top = above ? Math.max(a.top - GAP - height, MARGIN) : a.bottom + GAP;
    const wanted = align === "end" ? a.right - width : a.left;
    const left = Math.max(MARGIN, Math.min(wanted, viewportWidth - width - MARGIN));
    setPosition((prev) =>
      prev &&
      prev.left === left &&
      prev.top === top &&
      prev.maxHeight === maxHeight &&
      prev.above === above
        ? prev
        : { left, top, maxHeight, above }
    );
  }, [align]);

  useLayoutEffect(() => {
    if (!open || sheet || !host) return;
    const anchor = triggerRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    reposition();
    const observer = new ResizeObserver(reposition);
    observer.observe(panel);
    observer.observe(anchor);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, sheet, host, reposition]);

  // Close when a press lands outside the panel and its trigger.
  useEffect(() => {
    if (!open || sheet) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, sheet, setOpen]);

  // Move focus in once the panel is placed (a hidden panel cannot take focus).
  const placed = position !== null;
  useEffect(() => {
    if (!open) return;
    if (sheet) {
      if (sheetRef.current) focusInitial(sheetRef.current);
    } else if (placed && panelRef.current && !panelRef.current.contains(document.activeElement)) {
      focusInitial(panelRef.current);
    }
  }, [open, sheet, placed]);

  const content = typeof children === "function" ? children({ close: () => close() }) : children;

  return (
    <>
      {trigger({
        ref: triggerRef,
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        "aria-controls": open && !sheet ? panelId : undefined,
        onClick: () => (open ? close() : setOpen(true)),
        onKeyDown: (e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        },
      })}
      {sheet && (
        <Dialog open={open} onClose={() => close()} title={label} flush>
          <div ref={sheetRef} tabIndex={-1} className="pb-[max(0.5rem,env(safe-area-inset-bottom))] outline-none">
            {content}
          </div>
        </Dialog>
      )}
      {open &&
        !sheet &&
        host &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            style={{
              position: "fixed",
              left: position?.left ?? 0,
              top: position?.top ?? 0,
              maxHeight: position?.maxHeight,
              visibility: position ? "visible" : "hidden",
            }}
            className={cn(
              "ui-scroll print-hidden z-50 max-w-[calc(100vw-1rem)] animate-pop-in overflow-y-auto rounded-xl bg-white text-slate-900 shadow-pop outline-none",
              position?.above ? "origin-bottom" : "origin-top",
              className
            )}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                // Also keeps an enclosing dialog from closing with us.
                e.preventDefault();
                e.stopPropagation();
                close();
                return;
              }
              if (e.key !== "Tab") return;
              const panel = panelRef.current;
              if (!panel) return;
              const tabbable = Array.from(panel.querySelectorAll<HTMLElement>(TABBABLE));
              const active = document.activeElement;
              const first = tabbable[0];
              const last = tabbable[tabbable.length - 1];
              if (e.shiftKey) {
                if (!first || active === first || active === panel) {
                  e.preventDefault();
                  close();
                }
              } else if (!last || active === last) {
                // Focus goes back to the trigger and the browser's own Tab
                // then carries on to whatever follows it on the page.
                close();
              }
            }}
            onBlur={(e) => {
              const next = e.relatedTarget as Node | null;
              if (!next) return;
              if (panelRef.current?.contains(next) || triggerRef.current?.contains(next)) return;
              setOpen(false);
            }}
          >
            {content}
          </div>,
          host
        )}
    </>
  );
}
