import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "./cn";
import { cardClasses } from "./Card";
import { Sparkline } from "./Sparkline";
import { formatNumber } from "@/lib/format";

/** Change against a comparison period. `current` and `previous` are raw counts. */
export function Delta({
  current,
  previous,
  className,
}: {
  current: number;
  previous: number;
  className?: string;
}) {
  if (previous === 0 && current === 0) return null;
  const isNew = previous === 0;
  const change = isNew ? 1 : (current - previous) / previous;
  const flat = !isNew && Math.abs(change) < 0.005;
  const up = change > 0;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  const pct = Math.abs(change) * 100;
  const text = isNew
    ? "New"
    : flat
      ? "0%"
      : `${pct >= 1000 ? Math.round(pct).toLocaleString("en-IN") : pct >= 10 ? Math.round(pct) : pct.toFixed(1)}%`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
        flat ? "text-slate-500" : up ? "text-emerald-700" : "text-rose-700",
        className
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span className="sr-only">{flat ? "No change" : up ? "Up" : "Down"} </span>
      {text}
    </span>
  );
}

type StatProps = {
  label: ReactNode;
  /** Numbers are grouped (12,34,567); strings are shown as given. */
  value: ReactNode;
  /** Shown beside the value, e.g. <Delta … />. */
  delta?: ReactNode;
  /** One short line under the value, e.g. "of 1,872 incl. bots". */
  hint?: ReactNode;
  /** Daily values, oldest → newest. */
  trend?: number[];
  loading?: boolean;
  /** Tooltip with the full value when it may be truncated. */
  title?: string;
  /** Makes the value a link to the detail behind it (e.g. the list it counts). */
  href?: string;
  className?: string;
};

/**
 * One headline number. Used inside <StatGroup> (a single card split into
 * columns) so a row of KPIs reads as one unit rather than a row of boxes.
 */
export function Stat({ label, value, delta, hint, trend, loading = false, title, href, className }: StatProps) {
  const shown = typeof value === "number" ? formatNumber(value) : value;
  return (
    <div
      className={cn(
        "min-w-0 border-b border-r border-slate-200 px-4 py-3.5 sm:px-5 sm:py-4 print-avoid-break",
        className
      )}
      title={title}
    >
      <p className="truncate text-13 font-medium text-slate-500">{label}</p>
      {loading ? (
        <div className="ui-skeleton mt-2 h-7 w-20 rounded-md" aria-hidden />
      ) : (
        <>
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-2xl font-semibold leading-8 tracking-tight text-slate-900">
              {href ? (
                <Link
                  href={href}
                  className="rounded-sm decoration-slate-300 underline-offset-4 hover:text-primary-700 hover:underline"
                >
                  {shown}
                </Link>
              ) : (
                shown
              )}
            </p>
            {trend && trend.length > 1 && (
              <Sparkline data={trend} className="hidden h-8 w-20 shrink-0 sm:block" />
            )}
          </div>
          {(delta || hint) && (
            <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
              {delta}
              {hint && <span className="min-w-0 truncate">{hint}</span>}
            </p>
          )}
        </>
      )}
    </div>
  );
}

const COLUMNS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5",
};

/** A row of <Stat>s on one surface, separated by hairlines. */
export function StatGroup({
  children,
  columns,
  className,
}: {
  children: ReactNode;
  columns: 2 | 3 | 4 | 5;
  className?: string;
}) {
  return (
    <div className={cn(cardClasses, "overflow-hidden", className)}>
      {/* Each cell draws its right and bottom hairline; the outer ones are clipped. */}
      <div className={cn("-mb-px -mr-px grid", COLUMNS[columns])}>{children}</div>
    </div>
  );
}
