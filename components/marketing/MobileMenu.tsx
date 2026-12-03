"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { buttonClasses } from "@/components/ui/button-classes";
import { CONTACT_EMAIL, MARKETING_NAV, type MarketingNavId } from "./nav";

/**
 * Phone navigation: a disclosure button that opens the links in a sheet
 * filling the screen under the header. Escape, a tap outside or following a
 * link closes it, and focus goes back to the button. While it is open the
 * page behind neither scrolls nor takes focus: it is inert, so Tab and screen
 * readers stay on the sheet and the header above it.
 */
export function MobileMenu({ current }: { current?: MarketingNavId }) {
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
    // The sheet only exists below md: close it if the screen grows past that.
    const wide = window.matchMedia("(min-width: 768px)");
    const onWide = () => wide.matches && setOpen(false);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    // The sheet hides everything under the header.
    const behind = document.querySelectorAll<HTMLElement>("#main, footer");
    behind.forEach((el) => {
      el.inert = true;
    });
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = overflow;
      behind.forEach((el) => {
        el.inert = false;
      });
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={rootRef} className="md:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="-mr-2 inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
      >
        {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        <span className="sr-only">{open ? "Close menu" : "Menu"}</span>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full h-[calc(100dvh-4rem)] overflow-y-auto border-t border-slate-200 bg-white animate-fade-in"
      >
        <nav aria-label="Main" className="flex min-h-full flex-col px-4 pb-6 pt-2">
          <ul className="divide-y divide-slate-100">
            {MARKETING_NAV.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={close}
                  aria-current={current === item.id ? "page" : undefined}
                  className="flex h-14 items-center text-lg font-medium tracking-tight text-slate-900 aria-[current=page]:text-primary-700"
                >
                  {item.label}
                </Link>
              </li>
            ))}
            <li>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                onClick={close}
                className="flex h-14 items-center text-lg font-medium tracking-tight text-slate-900"
              >
                Contact
              </a>
            </li>
          </ul>
          {/* The header's Start free stays in view above the sheet, so the sheet only adds Sign in. */}
          <div className="mt-auto grid pt-8">
            <Link href="/login" onClick={close} className={buttonClasses({ variant: "secondary", size: "lg" })}>
              Sign in
            </Link>
          </div>
        </nav>
      </div>
    </div>
  );
}
