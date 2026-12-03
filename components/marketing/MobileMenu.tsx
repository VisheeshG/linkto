"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { MARKETING_NAV, type MarketingNavId } from "./nav";
import { type MarketingTone } from "@/components/marketing/layout";
import { buttonClasses } from "@/components/ui/button-classes";

/**
 * Phone navigation: a disclosure button that opens the links in a panel under
 * the header. Escape, a tap outside or following a link closes it, and focus
 * goes back to the button.
 */
export function MobileMenu({ tone, current }: { tone: MarketingTone; current?: MarketingNavId }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const dark = tone === "dark";

  return (
    <div ref={rootRef} className="md:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex h-10 w-10 items-center justify-center rounded-lg",
          dark ? "text-slate-200 hover:bg-white/10" : "text-slate-700 hover:bg-slate-100"
        )}
      >
        {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        <span className="sr-only">{open ? "Close menu" : "Menu"}</span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className={cn(
          "absolute inset-x-0 top-full border-b shadow-pop animate-pop-in",
          dark ? "border-white/10 bg-slate-950" : "border-slate-200 bg-white"
        )}
      >
        <nav aria-label="Main" className="px-4 pb-4 pt-2">
          <ul className="space-y-0.5">
            {MARKETING_NAV.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={current === item.id ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center rounded-lg px-3 text-[15px] font-medium",
                    dark
                      ? "text-slate-200 hover:bg-white/10 aria-[current=page]:text-white"
                      : "text-slate-700 hover:bg-slate-100 aria-[current=page]:text-slate-900"
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className={cn("mt-3 grid grid-cols-2 gap-2 border-t pt-4", dark ? "border-white/10" : "border-slate-200")}>
            <Link
              href="/login"
              onClick={() => setOpen(false)}
              className={buttonClasses({ variant: "secondary", tone, size: "lg" })}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              onClick={() => setOpen(false)}
              className={buttonClasses({ variant: "primary", tone, size: "lg" })}
            >
              Start free
            </Link>
          </div>
        </nav>
      </div>
    </div>
  );
}
