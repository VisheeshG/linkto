"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { cn } from "./cn";

export type MenuItem =
  | {
      label: string;
      description?: string;
      icon?: LucideIcon;
      onSelect: () => void;
      tone?: "default" | "danger";
      disabled?: boolean;
      /** Shows a check mark; use for single-choice menus such as sort order. */
      checked?: boolean;
      /** Keyboard shortcut hint shown at the end of the row (not wired up here). */
      shortcut?: string;
      separator?: never;
    }
  | { separator: true; label?: string };

type ActionItem = Extract<MenuItem, { onSelect: () => void }>;

const isAction = (item: MenuItem): item is ActionItem => !("separator" in item && item.separator);

/**
 * Accessible menu button: Enter/Space/ArrowDown opens, arrows move,
 * Escape closes and returns focus, click outside closes. Opens upward when
 * there is no room below.
 */
export function DropdownMenu({
  trigger,
  items,
  align = "end",
  label,
  header,
  className,
}: {
  /** Render prop for the trigger button; spread `props` onto it. */
  trigger: (props: {
    ref: React.Ref<HTMLButtonElement>;
    "aria-haspopup": "menu";
    "aria-expanded": boolean;
    "aria-controls": string;
    onClick: () => void;
    onKeyDown: (e: React.KeyboardEvent) => void;
  }) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  label: string;
  /** Non-interactive block above the items (e.g. the signed-in account). */
  header?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const focusItem = (index: number) => {
    const enabled = items
      .map((item, i) => (isAction(item) && !item.disabled ? i : -1))
      .filter((i) => i >= 0);
    if (enabled.length === 0) return;
    const target = enabled[((index % enabled.length) + enabled.length) % enabled.length];
    itemRefs.current[target]?.focus();
  };

  const focusRelative = (delta: number) => {
    const enabled = items
      .map((item, i) => (isAction(item) && !item.disabled ? i : -1))
      .filter((i) => i >= 0);
    const current = itemRefs.current.findIndex((el) => el === document.activeElement);
    const at = enabled.indexOf(current);
    focusItem(at === -1 ? (delta > 0 ? 0 : enabled.length - 1) : at + delta);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Focus the first item as soon as the menu is in the DOM, before the next
  // key press can arrive: waiting a frame let a quick Enter + ArrowDown reach
  // the trigger again and fight with the menu's own keys.
  useLayoutEffect(() => {
    if (!open) return;
    if (!menuRef.current?.contains(document.activeElement)) focusItem(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Flip above the trigger when the menu would run off the bottom of the screen.
  useLayoutEffect(() => {
    if (!open) {
      setDropUp(false);
      return;
    }
    const menu = menuRef.current;
    const wrap = wrapRef.current;
    if (!menu || !wrap) return;
    const below = window.innerHeight - wrap.getBoundingClientRect().bottom;
    const above = wrap.getBoundingClientRect().top;
    const needed = menu.offsetHeight + 12;
    setDropUp(below < needed && above > below);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  return (
    <div ref={wrapRef} className={cn("relative inline-block", className)}>
      {trigger({
        ref: triggerRef,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": menuId,
        onClick: () => setOpen((v) => !v),
        onKeyDown: (e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            // Already open (focus still on the trigger): move into the menu.
            if (open) focusItem(e.key === "ArrowDown" ? 0 : -1);
            else setOpen(true);
          }
        },
      })}
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className={cn(
            "absolute z-50 min-w-[13.5rem] max-w-[calc(100vw-2rem)] animate-pop-in rounded-xl bg-white p-1 shadow-pop",
            dropUp ? "bottom-full mb-1.5 origin-bottom" : "top-full mt-1.5 origin-top",
            align === "end" ? "right-0" : "left-0"
          )}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              focusRelative(1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              focusRelative(-1);
            } else if (e.key === "Home") {
              e.preventDefault();
              focusItem(0);
            } else if (e.key === "End") {
              e.preventDefault();
              focusItem(-1);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              close();
            } else if (e.key === "Tab") {
              close(false);
            }
          }}
        >
          {header && (
            <div className="mb-1 border-b border-slate-100 px-2.5 pb-2 pt-1.5">{header}</div>
          )}
          {items.map((item, i) => {
            if (!isAction(item)) {
              return (
                <div key={`sep-${i}`} role="separator" className="my-1 border-t border-slate-100">
                  {item.label && (
                    <p className="px-2.5 pb-0.5 pt-2 text-11 font-medium uppercase tracking-wider text-slate-500">
                      {item.label}
                    </p>
                  )}
                </div>
              );
            }
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked === undefined ? undefined : item.checked}
                tabIndex={-1}
                disabled={item.disabled}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-13 outline-none transition-colors disabled:opacity-50",
                  "pointer-coarse:py-2.5",
                  item.tone === "danger"
                    ? "text-rose-700 hover:bg-rose-50 focus:bg-rose-50"
                    : "text-slate-800 hover:bg-slate-100 focus:bg-slate-100"
                )}
              >
                {Icon && (
                  <Icon
                    className={cn(
                      "mt-0.5 h-4 w-4 shrink-0",
                      item.tone === "danger" ? "text-rose-600" : "text-slate-500"
                    )}
                    aria-hidden
                  />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-5">{item.label}</span>
                  {item.description && (
                    <span className="block text-xs leading-4 text-slate-500">{item.description}</span>
                  )}
                </span>
                {item.checked && <Check className="mt-0.5 h-4 w-4 shrink-0 text-slate-900" aria-hidden />}
                {item.shortcut && (
                  <kbd className="mt-0.5 shrink-0 font-sans text-xs text-slate-500" aria-hidden>
                    {item.shortcut}
                  </kbd>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
