"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { sanitizeValue } from "@/lib/chart-scale";
import { formatNumber, formatShare, nounFor } from "@/lib/format";

export type BarSegment = {
  key: string;
  label: string;
  value: number;
  /** A CSS color, normally a token: "var(--traffic-human)". */
  color: string;
};

export type SegmentedBarProps = {
  /** Parts of the whole, in the order they are drawn (not re-sorted). */
  segments: BarSegment[];
  /**
   * "thin": an 8px strip with no text, for beside figures that already say it.
   * "tall": a 28px bar with each share printed on its part where it fits.
   */
  variant?: "thin" | "tall";
  /** Where the legend goes; "beside" falls back to below on narrow screens. */
  legend?: "below" | "beside" | "none";
  /** Names the whole for assistive tech, e.g. "Traffic quality". */
  label: string;
  /** Plural noun for the values, lower case. Default "clicks". */
  valueLabel?: string;
  formatValue?: (value: number) => string;
  className?: string;
};

const INK = "#0f172a";
const PAPER = "#ffffff";
/** Text printed on a part has to clear AA against that part's color. */
const MIN_TEXT_CONTRAST = 4.5;
/** Padding around a printed share: 8px on each side. */
const TEXT_PADDING = 16;

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** White or near-black, whichever reads better on `background`; null if neither does. */
function textColorOn(background: string): string | null {
  const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(background);
  if (!match) return null;
  const fill = luminance([Number(match[1]), Number(match[2]), Number(match[3])]);
  const onInk = contrast(fill, luminance([15, 23, 42]));
  const onPaper = contrast(fill, 1);
  const best = Math.max(onInk, onPaper);
  if (best < MIN_TEXT_CONTRAST) return null;
  return onInk >= onPaper ? INK : PAPER;
}

/**
 * One whole split into parts (traffic quality, device mix), with a legend
 * that gives every part's value and share as text.
 *
 * Use it for at most about six parts; fold a long tail into "Other".
 */
export function SegmentedBar({
  segments,
  variant = "thin",
  legend = "below",
  label,
  valueLabel = "clicks",
  formatValue = formatNumber,
  className,
}: SegmentedBarProps) {
  const parts = useMemo(
    () => segments.map((segment) => ({ ...segment, value: sanitizeValue(segment.value) })),
    [segments]
  );
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const drawn = parts.filter((part) => part.value > 0);
  const tall = variant === "tall";
  const [hovered, setHovered] = useState<string | null>(null);

  // Which printed shares fit their part, and in which text color. Measured
  // after layout; nothing is printed until then, so text is never clipped.
  const barRef = useRef<HTMLDivElement>(null);
  const [printed, setPrinted] = useState<Record<string, string>>({});
  const signature = drawn.map((part) => `${part.key}:${part.value}:${part.color}`).join("|");
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!tall || !bar) return;
    const measure = () => {
      const next: Record<string, string> = {};
      bar.querySelectorAll<HTMLElement>("[data-segment]").forEach((element) => {
        const text = element.querySelector<HTMLElement>("[data-share]");
        if (!text || text.offsetWidth + TEXT_PADDING > element.clientWidth) return;
        const color = textColorOn(getComputedStyle(element).backgroundColor);
        if (color) next[element.dataset.segment ?? ""] = color;
      });
      setPrinted((prev) => {
        const keys = Object.keys(next);
        const same = keys.length === Object.keys(prev).length && keys.every((key) => prev[key] === next[key]);
        return same ? prev : next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [tall, signature]);

  const describe = (part: (typeof parts)[number]) =>
    `${part.label}: ${formatValue(part.value)} ${nounFor(part.value, valueLabel)} (${formatShare(part.value, total)})`;
  const summary =
    total > 0 ? `${label}. ${parts.map(describe).join(", ")}.` : `${label}. No ${valueLabel} yet.`;

  const bar = (
    <div
      ref={barRef}
      role="img"
      aria-label={summary}
      className={cn(
        "print-exact flex w-full min-w-0 gap-0.5",
        tall ? "h-7" : "h-2 overflow-hidden rounded-full",
        total === 0 && (tall ? "rounded-[4px] bg-slate-100" : "bg-slate-100")
      )}
    >
      {drawn.map((part) => (
        <div
          key={part.key}
          data-segment={part.key}
          title={describe(part)}
          onPointerEnter={() => setHovered(part.key)}
          onPointerLeave={() => setHovered(null)}
          className={cn(
            "relative flex min-w-[3px] basis-0 items-center transition-opacity duration-150",
            tall && "rounded-[4px]",
            hovered !== null && hovered !== part.key && "opacity-40"
          )}
          style={{ flexGrow: part.value, background: part.color }}
        >
          {tall && (
            <span
              data-share
              className="absolute left-2 whitespace-nowrap text-xs font-semibold tabular-nums"
              style={
                printed[part.key] ? { color: printed[part.key] } : { visibility: "hidden", color: INK }
              }
            >
              {formatShare(part.value, total)}
            </span>
          )}
        </div>
      ))}
    </div>
  );

  if (legend === "none") return <div className={cn("min-w-0", className)}>{bar}</div>;

  return (
    <div
      className={cn(
        "min-w-0",
        legend === "beside" ? "grid items-center gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto]" : "space-y-3",
        className
      )}
    >
      {bar}
      <ul
        aria-label={`${label}: parts`}
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_auto_auto] gap-y-1.5 text-13",
          legend === "beside" && "sm:min-w-56"
        )}
      >
        {parts.map((part) => (
          <li
            key={part.key}
            onPointerEnter={() => part.value > 0 && setHovered(part.key)}
            onPointerLeave={() => setHovered(null)}
            className="col-span-full grid grid-cols-subgrid items-center"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ background: part.color }}
              />
              <span className="truncate text-slate-700" title={part.label}>
                {part.label}
              </span>
            </span>
            <span className="pl-4 text-right font-medium tabular-nums text-slate-900">
              {formatValue(part.value)}
              <span className="sr-only"> {nounFor(part.value, valueLabel)}</span>
            </span>
            <span className="min-w-11 pl-2 text-right text-xs tabular-nums text-slate-500">
              {formatShare(part.value, total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
