"use client";

import type { ReactNode } from "react";
import { Printer } from "lucide-react";
import { LogoMark } from "@/components/BrandLogo";
import { Button, cn } from "@/components/ui";
import { siteConfig } from "@/lib/site-config";

/** A4 with a quiet margin; links print as text, not as a blue underline. */
const PRINT_CSS = `@page { size: A4; margin: 12mm 12mm 14mm; }
@media print {
  html, body { background: #fff !important; }
  .public-shell { min-height: 0 !important; }
  /* Tables and lists print whole, not inside their scroll boxes. */
  .public-shell [role="region"] { max-height: none !important; overflow: visible !important; }
  .public-shell table { font-size: 10px; }
  .public-shell th, .public-shell td { padding-left: 4px !important; padding-right: 4px !important; min-width: 0 !important; }
  .public-shell thead { position: static !important; }
  .public-shell tr { break-inside: avoid; }
  .public-shell div:has(> input[type="search"]) { display: none !important; }
}`;

/**
 * Frame for pages a brand shares with its clients: a slim bar with the
 * Linkto mark and "Shared report", the content, and a "Powered by Linkto"
 * footer. No account controls. Prints on A4 without the buttons.
 */
export function PublicShell({
  children,
  printable = false,
  className,
}: {
  children: ReactNode;
  /** Show "Print / Save PDF" on the right of the bar. */
  printable?: boolean;
  /** Extra classes for <main> (e.g. to center a card). */
  className?: string;
}) {
  return (
    <div className="public-shell flex min-h-screen flex-col bg-slate-50 print:bg-white">
      <style>{PRINT_CSS}</style>
      <header className="border-b border-slate-200 bg-white print:border-slate-300">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 lg:px-8 print:h-10 print:px-0">
          <a
            href={siteConfig.url}
            className="flex items-center gap-2 rounded-md text-slate-900"
            aria-label={`${siteConfig.name} home`}
          >
            <LogoMark size={26} />
            <span className="text-[15px] font-semibold tracking-tight" aria-hidden>
              {siteConfig.name}
            </span>
          </a>
          <span aria-hidden className="h-5 w-px bg-slate-200" />
          <span className="text-sm text-slate-600">Shared report</span>
          {printable && (
            <div className="ml-auto print-hidden">
              <Button variant="secondary" size="sm" icon={Printer} onClick={() => window.print()}>
                <span className="max-sm:sr-only">Print / Save PDF</span>
              </Button>
            </div>
          )}
        </div>
      </header>
      <main
        id="main"
        className={cn("mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8 lg:px-8 print:px-0 print:py-4", className)}
      >
        {children}
      </main>
      <footer className="px-4 py-8 text-center text-xs text-slate-500 print:py-4">
        Powered by{" "}
        <a href={siteConfig.url} className="font-medium text-slate-700 underline-offset-2 hover:text-primary-700 hover:underline">
          {siteConfig.name}
        </a>
        <span className="hidden print:inline"> · {siteConfig.url.replace(/^https?:\/\//, "")}</span>
      </footer>
    </div>
  );
}
