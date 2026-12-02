"use client";

import { useId, useState } from "react";
import { cn } from "@/components/ui/cn";
import { URL_SEGMENTS } from "./landing-data";

type SegmentKey = (typeof URL_SEGMENTS)[number]["key"];

/**
 * The anatomy of a creator's link. Each part is a button: hover, focus or tap
 * it to read what it tracks. The creator part is explained from the start, so
 * the demo says something useful on touch screens and before any input.
 */
export function BrandedUrlDemo() {
  const [active, setActive] = useState<SegmentKey>("creator");
  const hintId = useId();
  const segment = URL_SEGMENTS.find((s) => s.key === active) ?? URL_SEGMENTS[3];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-4 sm:px-6 sm:py-5">
        <p className="sr-only">A creator&apos;s link has four parts. Choose a part to see what it tracks.</p>
        <div
          translate="no"
          className="flex items-start justify-center font-mono text-[13px] sm:text-base"
        >
          <span className="py-2.5 text-slate-400 sm:px-0.5 sm:py-1">linkto.in/</span>
          {URL_SEGMENTS.map((seg, i) => {
            const on = seg.key === active;
            return (
              <span key={seg.key} className="inline-flex items-start">
                <button
                  type="button"
                  aria-label={`${seg.label}: ${seg.value}`}
                  aria-pressed={on}
                  aria-describedby={on ? hintId : undefined}
                  onMouseEnter={() => setActive(seg.key)}
                  onFocus={() => setActive(seg.key)}
                  onClick={() => setActive(seg.key)}
                  className={cn(
                    "group flex min-h-10 flex-col items-center justify-center rounded-md px-1 py-1.5 transition-colors duration-150 sm:min-h-0 sm:px-1.5 sm:py-1",
                    on ? "bg-primary-400/15 text-white ring-1 ring-primary-400/50" : "text-slate-200 hover:bg-white/10"
                  )}
                >
                  <span>{seg.value}</span>
                  <span
                    className={cn(
                      "mt-1 hidden font-sans text-11 font-medium uppercase tracking-wider sm:block",
                      on ? "text-primary-300" : "text-slate-400"
                    )}
                  >
                    {seg.label}
                  </span>
                </button>
                {i < URL_SEGMENTS.length - 1 && (
                  <span className="py-2.5 text-slate-500 sm:px-0.5 sm:py-1" aria-hidden>
                    /
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-slate-400 sm:hidden">Tap a part of the link to see what it tracks.</p>
      <p id={hintId} aria-live="polite" className="mx-auto mt-2 min-h-12 max-w-xl text-center text-sm leading-6 text-slate-300 sm:mt-3">
        <span className="font-medium text-white">{segment.label}:</span> {segment.hint}
      </p>
    </div>
  );
}
