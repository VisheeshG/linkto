"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, Link2, Search } from "lucide-react";
import { Avatar, Button, Card, CopyButton, Input, Skeleton, cn } from "@/components/ui";
import { formatRate, formatRevenue, revenueEntries } from "@/lib/conversions";
import { formatNumber, formatRelative, formatShare } from "@/lib/format";
import { NO_CREATOR_LABEL } from "@/lib/click-filters";
import type { CreatorRow } from "@/lib/analytics-export";

/** Rows shown before "Show more", and how many each press adds. */
const PAGE = 50;
/**
 * Above this many rows the table gets a viewport-tall scroll box so its
 * sticky header and sort buttons stay in view. Shorter tables show in full.
 */
const TALL_TABLE_ROWS = 20;

type SortKey = "creator" | "clicks" | "visits" | "signups" | "purchases" | "revenue" | "rate" | "lastClick";
type SortDirection = "asc" | "desc";

type Column = {
  key: SortKey;
  label: string;
  numeric: boolean;
  /** Only when the scope tracks visits, signups and purchases. */
  conversions?: boolean;
};

const COLUMNS: Column[] = [
  { key: "creator", label: "Creator", numeric: false },
  { key: "clicks", label: "Clicks", numeric: true },
  { key: "visits", label: "Visits", numeric: true, conversions: true },
  { key: "signups", label: "Signups", numeric: true, conversions: true },
  { key: "purchases", label: "Purchases", numeric: true, conversions: true },
  { key: "revenue", label: "Revenue", numeric: true, conversions: true },
  { key: "rate", label: "Click → purchase", numeric: true, conversions: true },
  { key: "lastClick", label: "Last click", numeric: true },
];

const primaryRevenue = (row: CreatorRow) => revenueEntries(row.revenue)[0]?.[1] ?? 0;
const rate = (row: CreatorRow) => (row.clicks ? row.purchases / row.clicks : -1);
const lastClick = (row: CreatorRow) => (row.lastClickAt ? Date.parse(row.lastClickAt) : 0);

function compare(a: CreatorRow, b: CreatorRow, key: SortKey): number {
  switch (key) {
    case "creator":
      // "No creator in URL" sorts after every name.
      if (!a.creator || !b.creator) return a.creator ? -1 : b.creator ? 1 : 0;
      return a.creator.localeCompare(b.creator);
    case "clicks":
      return a.clicks - b.clicks;
    case "visits":
      return a.visits - b.visits;
    case "signups":
      return a.signups - b.signups;
    case "purchases":
      return a.purchases - b.purchases;
    case "revenue":
      return primaryRevenue(a) - primaryRevenue(b);
    case "rate":
      return rate(a) - rate(b);
    case "lastClick":
      return lastClick(a) - lastClick(b);
  }
}

export type CreatorLeaderboardProps = {
  /** Most clicks first (the order of the report): that order is the rank of the named creators. */
  rows: CreatorRow[];
  /** Clicks in the report, for each creator's share. */
  totalClicks: number;
  /** Adds Visits, Signups, Purchases, Revenue and Click → purchase. */
  showConversions: boolean;
  /** "genuine clicks" or "clicks", for screen readers. */
  clicksNoun: string;
  /** Owner without conversion events: one quiet hint under the table. */
  showTrackingHint?: boolean;
  /** A row was chosen: open that creator's detail. */
  onOpen: (creator: string) => void;
  /** Link scope: the creator's own URL, for the per-row Copy link action. */
  creatorUrl?: (creator: string) => string | null;
  /** Controls at the right end of the header (the "Creator links" button). */
  actions?: ReactNode;
  loading?: boolean;
  refreshing?: boolean;
  /**
   * Tighter columns without the inline bars, for narrow pages such as the
   * shared report (max-w-5xl), where the conversion columns would otherwise
   * scroll out of view. Print always uses this layout.
   */
  compact?: boolean;
};

function SortHeader({
  column,
  sort,
  onSort,
  compact,
  className,
}: {
  column: Column;
  sort: { key: SortKey; direction: SortDirection };
  onSort: (key: SortKey) => void;
  compact?: boolean;
  className?: string;
}) {
  const active = sort.key === column.key;
  const Icon = active ? (sort.direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
      className={cn(
        "whitespace-nowrap py-0 font-medium print:px-1",
        compact ? "px-2" : "px-3",
        column.numeric ? "text-right" : "text-left",
        className
      )}
    >
      <button
        type="button"
        onClick={() => onSort(column.key)}
        className={cn(
          "inline-flex h-9 items-center gap-1 rounded-md hover:text-slate-900",
          column.numeric && "flex-row-reverse",
          active ? "text-slate-900" : "text-slate-500"
        )}
      >
        {column.label}
        <Icon
          className={cn("h-3.5 w-3.5 shrink-0 print:hidden", active ? "text-slate-700" : "text-slate-400")}
          aria-hidden
        />
      </button>
    </th>
  );
}

/**
 * The creator leaderboard: who drove clicks and, where the brand tracks it,
 * visits, signups, purchases and revenue. Sortable and searchable; a table
 * from `sm` up and a list on phones; 50 rows at a time.
 */
export function CreatorLeaderboard({
  rows,
  totalClicks,
  showConversions,
  clicksNoun,
  showTrackingHint = false,
  onOpen,
  creatorUrl,
  actions,
  loading = false,
  refreshing = false,
  compact = false,
}: CreatorLeaderboardProps) {
  const cell = compact ? "px-2 py-2 print:px-1 print:py-1" : "px-3 py-2 print:px-1 print:py-1";
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({ key: "clicks", direction: "desc" });
  const [shown, setShown] = useState(PAGE);
  const columns = COLUMNS.filter((column) => showConversions || !column.conversions);

  // Only creators get a rank, so the numbers agree with the creator count;
  // "No creator in URL" is a row without one, kept after every creator.
  const ranked = useMemo(() => {
    let next = 0;
    return rows.map((row) => ({ row, rank: row.creator ? ++next : null }));
  }, [rows]);
  const needle = query.trim().toLowerCase();
  const visible = useMemo(() => {
    const matching = needle
      ? ranked.filter(({ row }) => (row.creator || NO_CREATOR_LABEL).toLowerCase().includes(needle))
      : ranked;
    const sign = sort.direction === "asc" ? 1 : -1;
    const order = (rank: number | null) => rank ?? Number.MAX_SAFE_INTEGER;
    return [...matching].sort(
      (a, b) =>
        Number(a.rank === null) - Number(b.rank === null) ||
        sign * compare(a.row, b.row, sort.key) ||
        order(a.rank) - order(b.rank)
    );
  }, [ranked, needle, sort]);
  const page = visible.slice(0, shown);
  const maxClicks = rows.reduce((max, row) => Math.max(max, row.clicks), 0);

  const onSort = (key: SortKey) => {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "asc" ? "desc" : "asc" }
        : { key, direction: key === "creator" ? "asc" : "desc" }
    );
    setShown(PAGE);
  };

  const named = rows.filter((row) => row.creator).length;
  const now = Date.now();

  return (
    <div className="space-y-3">
      <Card padded={false} className={cn("print-avoid-break", refreshing && "ui-refreshing")}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-slate-900">Creators</h2>
            {loading ? (
              <Skeleton className="mt-1.5 h-4 w-40" />
            ) : (
              <p className="mt-0.5 text-13 text-slate-500">
                {formatNumber(named)} {named === 1 ? "creator" : "creators"} with clicks in this range
              </p>
            )}
          </div>
          {actions}
          <div className="relative w-full sm:w-64 print-hidden">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(PAGE);
              }}
              placeholder="Search creators"
              aria-label="Search creators"
              className="pl-8"
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 border-t border-slate-100 p-4 sm:px-5" aria-hidden>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <p className="border-t border-slate-100 px-5 py-10 text-center text-13 text-slate-500" role="status">
            {needle ? `No creator matches “${query.trim()}”` : "No creator clicks in this range"}
          </p>
        ) : (
          <>
            {/* Phones: a list, sorted the same way. */}
            <div className="border-t border-slate-100 sm:hidden print:hidden">
              <label className="flex items-center justify-between gap-2 px-4 py-2 text-13 text-slate-600">
                Sort by
                <select
                  value={`${sort.key}:${sort.direction}`}
                  onChange={(e) => {
                    const [key, direction] = e.target.value.split(":") as [SortKey, SortDirection];
                    setSort({ key, direction });
                  }}
                  className="h-9 rounded-md border border-slate-200 bg-white px-2 text-13 text-slate-800"
                >
                  {columns.map((column) =>
                    column.key === "creator" ? (
                      <option key={column.key} value="creator:asc">
                        Name (A–Z)
                      </option>
                    ) : (
                      <option key={column.key} value={`${column.key}:desc`}>
                        {column.label}
                      </option>
                    )
                  )}
                </select>
              </label>
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {page.map(({ row, rank }) => {
                  const url = row.creator ? creatorUrl?.(row.creator) : null;
                  return (
                    <li key={row.creator || "\u0000"} className="relative flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                      <span className="w-6 shrink-0 text-right text-xs tabular-nums text-slate-500">
                        {rank ?? (<><span aria-hidden>–</span><span className="sr-only">No rank</span></>)}
                      </span>
                      <Avatar name={row.creator || "?"} size="sm" />
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onOpen(row.creator)}
                          className={cn(
                            "block max-w-full truncate text-left text-sm font-medium after:absolute after:inset-0",
                            row.creator ? "text-slate-900" : "text-slate-500"
                          )}
                        >
                          {row.creator || NO_CREATOR_LABEL}
                        </button>
                        <p className="truncate text-xs tabular-nums text-slate-500">
                          {formatNumber(row.clicks)} {row.clicks === 1 ? "click" : "clicks"}
                          {showConversions
                            ? ` · ${formatNumber(row.purchases)} ${row.purchases === 1 ? "purchase" : "purchases"}`
                            : ` · ${formatShare(row.clicks, totalClicks)}`}
                        </p>
                      </div>
                      {showConversions ? (
                        <span className="shrink-0 text-sm font-medium tabular-nums text-slate-900">
                          {formatRevenue(row.revenue)}
                        </span>
                      ) : (
                        <span className="shrink-0 text-xs text-slate-500">{formatRelative(row.lastClickAt, now) ?? "—"}</span>
                      )}
                      {url && (
                        <span className="relative z-10 shrink-0">
                          <CopyButton text={url} iconOnly label={`Copy ${row.creator}'s link`} variant="ghost" size="sm" />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Tablet and desktop: the table. */}
            <div
              className={cn(
                "hidden overflow-x-auto border-t border-slate-100 sm:block print:block print:max-h-none print:overflow-visible",
                // overflow-x makes this box the header's scroll container, so
                // the header only pins while the box itself scrolls.
                page.length > TALL_TABLE_ROWS && "max-h-[calc(100vh-5rem)] overflow-y-auto"
              )}
              tabIndex={0}
              role="region"
              aria-label="Creators table"
            >
              <table className="w-full text-13">
                <caption className="sr-only">
                  Creators by {clicksNoun}
                  {showConversions ? ", with visits, signups, purchases and revenue" : ""}. Choose a creator to see
                  their detail.
                </caption>
                <thead className="sticky top-0 z-20 bg-slate-50 text-xs text-slate-500 shadow-[inset_0_-1px_0_theme(colors.slate.200)] print:static print:shadow-none">
                  <tr>
                    <th scope="col" className="w-10 px-3 text-right font-medium">
                      <span className="sr-only">Rank</span>#
                    </th>
                    {columns.map((column) => (
                      <SortHeader
                        key={column.key}
                        column={column}
                        sort={sort}
                        onSort={onSort}
                        compact={compact}
                        className={column.key === "clicks" && !compact ? "min-w-40 print:min-w-0" : undefined}
                      />
                    ))}
                    {creatorUrl && (
                      <th scope="col" className="w-12 px-3 print:hidden">
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {page.map(({ row, rank }) => {
                    const url = row.creator ? creatorUrl?.(row.creator) : null;
                    return (
                      <tr key={row.creator || "\u0000"} className="relative hover:bg-slate-50 print:break-inside-avoid">
                        <td className={cn(cell, "text-right text-xs tabular-nums text-slate-500")}>
                          {rank ?? (<><span aria-hidden>–</span><span className="sr-only">No rank</span></>)}
                        </td>
                        <th scope="row" className={cn(cell, "text-left font-normal", compact ? "max-w-[14rem]" : "max-w-[18rem]")}>
                          <span className="flex min-w-0 items-center gap-2">
                            <Avatar name={row.creator || "?"} size="sm" />
                            <button
                              type="button"
                              onClick={() => onOpen(row.creator)}
                              title={row.creator || undefined}
                              className={cn(
                                "min-w-0 truncate text-left font-medium after:absolute after:inset-0 hover:underline",
                                row.creator ? "text-slate-900" : "text-slate-500"
                              )}
                            >
                              {row.creator || NO_CREATOR_LABEL}
                            </button>
                          </span>
                        </th>
                        <td className={cell}>
                          <span className={cn("flex items-center justify-end", compact ? "gap-2" : "gap-3")}>
                            <span
                              className={cn(
                                "hidden h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 print:hidden",
                                !compact && "md:block"
                              )}
                              aria-hidden
                            >
                              <span
                                className="block h-full rounded-full"
                                style={{
                                  width: maxClicks ? `${Math.max((row.clicks / maxClicks) * 100, row.clicks ? 3 : 0)}%` : 0,
                                  background: "var(--chart-1)",
                                }}
                              />
                            </span>
                            <span className={cn("text-right font-medium tabular-nums text-slate-900", !compact && "min-w-12")}>
                              {formatNumber(row.clicks)}
                            </span>
                            <span className="w-9 text-right text-xs tabular-nums text-slate-500">
                              {formatShare(row.clicks, totalClicks)}
                            </span>
                          </span>
                        </td>
                        {showConversions && (
                          <>
                            <td className={cn(cell, "text-right tabular-nums text-slate-700")}>{formatNumber(row.visits)}</td>
                            <td className={cn(cell, "text-right tabular-nums text-slate-700")}>{formatNumber(row.signups)}</td>
                            <td className={cn(cell, "text-right tabular-nums text-slate-700")}>
                              {formatNumber(row.purchases)}
                            </td>
                            <td className={cn(cell, "whitespace-nowrap text-right font-medium tabular-nums text-slate-900")}>
                              {formatRevenue(row.revenue)}
                            </td>
                            <td className={cn(cell, "text-right tabular-nums text-slate-700")}>
                              {formatRate(row.purchases, row.clicks)}
                            </td>
                          </>
                        )}
                        <td
                          className={cn(cell, "whitespace-nowrap text-right text-slate-500")}
                          title={row.lastClickAt ? new Date(row.lastClickAt).toLocaleString("en-IN") : undefined}
                        >
                          {formatRelative(row.lastClickAt, now) ?? "—"}
                        </td>
                        {creatorUrl && (
                          <td className="px-2 py-1 text-right print:hidden">
                            {url && (
                              <span className="relative z-10 inline-flex">
                                <CopyButton
                                  text={url}
                                  iconOnly
                                  label={`Copy ${row.creator}'s link`}
                                  variant="ghost"
                                  size="sm"
                                />
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {visible.length > page.length && (
              <p className="hidden border-t border-slate-100 px-3 py-2 text-xs text-slate-500 print:block">
                The {formatNumber(page.length)} creators above are shown; {formatNumber(visible.length - page.length)}{" "}
                more are in the live report.
              </p>
            )}
            {visible.length > page.length && (
              <div className="border-t border-slate-100 p-3 text-center print-hidden">
                <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
                  Show {formatNumber(Math.min(PAGE, visible.length - page.length))} more of{" "}
                  {formatNumber(visible.length - page.length)}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      {showTrackingHint && (
        <p className="flex items-center gap-1.5 px-1 text-13 text-slate-500">
          <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <Link href="/dashboard/integration" className="font-medium text-primary-700 hover:underline">
            Track signups and sales per creator
          </Link>
          <span className="hidden sm:inline">to see who drives revenue, not only clicks.</span>
        </p>
      )}
    </div>
  );
}
