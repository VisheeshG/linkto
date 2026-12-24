"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ListFilter, Search, type LucideIcon } from "lucide-react";
import {
  Button,
  Card,
  CardHeader,
  Dialog,
  Input,
  LoadingBlock,
  SegmentedControl,
  Skeleton,
  cn,
} from "@/components/ui";
import { sanitizeValue } from "@/lib/chart-scale";
import { formatNumber, formatShare, nounFor } from "@/lib/format";

export type BarListItem = {
  /** Stable id (the raw value to filter by). */
  key: string;
  /** Display name. Empty or blank shows as "Unknown". */
  label: string;
  value: number;
  /** Quiet second piece of text after the label (e.g. the state of a city). */
  sublabel?: string;
  /** Flag, favicon, avatar or 16px icon before the label. */
  leading?: ReactNode;
  /** Makes the row a link (ignored when the list has `onSelect`). */
  href?: string;
};

function isPlainClick(event: MouseEvent<HTMLAnchorElement>) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export type BarListProps = {
  items: BarListItem[];
  /** What the shares are a share of. Defaults to the sum of `items`. */
  total?: number;
  /** Rows shown before "View all". Default 6. */
  limit?: number;
  /** Plural noun for the values, lower case. Default "clicks". */
  valueLabel?: string;
  /** Shown when there are no items. */
  emptyText?: string;
  /**
   * Makes each row a button, for filtering the page by that value. Called
   * again with the selected item when it is pressed a second time, so the
   * caller can clear the filter.
   */
  onSelect?: (item: BarListItem) => void;
  /**
   * Makes each row open something (its detail, a dialog) instead of filtering.
   * Rows with an `href` stay real links (open in a new tab works) and a plain
   * click calls this instead of navigating; rows without one are buttons.
   */
  onOpen?: (item: BarListItem) => void;
  /** `key` of the row the page is currently filtered by. */
  selectedKey?: string;
  /**
   * In a narrow column (under 28rem) put each row's `sublabel` on a line of
   * its own under the label, for long second texts such as "Maharashtra, India".
   */
  stackSublabel?: boolean;
  /** "value" (default) ranks largest first; "none" keeps the given order. */
  sort?: "value" | "none";
  formatValue?: (value: number) => string;
  /** Names the list ("Cities"): used for the "View all" dialog and labels. */
  title?: string;
  className?: string;
};

const PAGE_SIZE = 200;
const DEFAULT_LIMIT = 6;
const SKELETON_WIDTHS = [78, 61, 47, 36, 27, 19];

type Row = BarListItem & { value: number; name: string; unknown: boolean };

function prepare(items: readonly BarListItem[], sort: "value" | "none"): Row[] {
  const rows = items.map((item) => {
    const name = (item.label ?? "").trim();
    return { ...item, value: sanitizeValue(item.value), name: name || "Unknown", unknown: !name };
  });
  if (sort === "value") {
    // Array.prototype.sort is stable, so equal values keep their given order.
    rows.sort((a, b) => b.value - a.value);
  }
  return rows;
}

/**
 * Ranked breakdown ("Top cities"): one row per item with its value, its share
 * and a bar scaled to the largest item. Every number is text, so the list is
 * its own table view.
 */
export function BarList({
  items,
  total,
  limit = DEFAULT_LIMIT,
  valueLabel = "clicks",
  emptyText = "No data in this range",
  onSelect,
  onOpen,
  selectedKey,
  stackSublabel = false,
  sort = "value",
  formatValue = formatNumber,
  title,
  className,
}: BarListProps) {
  const [showAll, setShowAll] = useState(false);
  const rows = useMemo(() => prepare(items, sort), [items, sort]);
  const { sum, max } = useMemo(() => {
    let sum = 0;
    let max = 0;
    for (const row of rows) {
      sum += row.value;
      if (row.value > max) max = row.value;
    }
    return { sum, max };
  }, [rows]);
  const whole = total !== undefined && Number.isFinite(total) ? total : sum;

  if (rows.length === 0) {
    return <p className={cn("py-6 text-center text-13 text-slate-500", className)}>{emptyText}</p>;
  }

  const visible = rows.slice(0, Math.max(1, limit));
  const shared = { max, whole, valueLabel, formatValue, selectedKey, stackSublabel };

  return (
    <div className={cn("min-w-0", stackSublabel && "@container", className)}>
      <Rows rows={visible} label={title} onSelect={onSelect} onOpen={onOpen} {...shared} />
      {rows.length > visible.length && (
        <>
          <Button variant="ghost" size="sm" className="-ml-2.5 mt-2 print-hidden" onClick={() => setShowAll(true)}>
            View all {formatNumber(rows.length)}
          </Button>
          <Dialog
            open={showAll}
            onClose={() => setShowAll(false)}
            title={title ?? "All rows"}
            description={`${formatNumber(rows.length)} in total, by ${valueLabel}`}
          >
            <FullList
              rows={rows}
              title={title}
              onSelect={
                onSelect &&
                ((item) => {
                  setShowAll(false);
                  onSelect(item);
                })
              }
              onOpen={
                onOpen &&
                ((item) => {
                  setShowAll(false);
                  onOpen(item);
                })
              }
              {...shared}
            />
          </Dialog>
        </>
      )}
    </div>
  );
}

type RowsProps = {
  rows: Row[];
  max: number;
  whole: number;
  valueLabel: string;
  formatValue: (value: number) => string;
  selectedKey?: string;
  onSelect?: (item: BarListItem) => void;
  onOpen?: (item: BarListItem) => void;
  stackSublabel?: boolean;
  label?: string;
};

/**
 * The quiet second text. It gives way before the label does: it shrinks
 * first, down to about four characters, and only then does the label
 * start to truncate.
 */
function SubLabel({ text, stacked = false }: { text: string; stacked?: boolean }) {
  return (
    <span
      title={text}
      className={cn(
        "min-w-[min(4rem,max-content)] shrink-[1000] truncate text-xs text-slate-600",
        stacked && "@max-md:max-w-full @max-md:min-w-0"
      )}
    >
      {text}
    </span>
  );
}

const ROW =
  "relative col-span-full grid min-h-8 grid-cols-subgrid items-center rounded-md text-left pointer-coarse:min-h-10";

function Rows({
  rows,
  max,
  whole,
  valueLabel,
  formatValue,
  selectedKey,
  onSelect,
  onOpen,
  stackSublabel,
  label,
}: RowsProps) {
  return (
    <ul aria-label={label} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-y-1">
      {rows.map((row) => {
        const selected = selectedKey !== undefined && row.key === selectedKey;
        // Scaled to the largest row; a non-zero value never rounds away.
        const width = max > 0 && row.value > 0 ? `max(${(row.value / max) * 100}%, 3px)` : "0";
        const href = onSelect ? undefined : row.href;
        const text = (
          <span
            title={row.name}
            className={cn(
              "min-w-0 truncate text-13",
              stackSublabel && "@max-md:max-w-full",
              row.unknown ? "text-slate-600" : selected ? "font-semibold text-slate-900" : "font-medium text-slate-900",
              (href || onOpen) && "group-hover:underline"
            )}
          >
            {row.name}
          </span>
        );
        const cells = (
          <>
            <span className="relative flex h-full min-w-0 items-center">
              <span
                aria-hidden
                className={cn(
                  "print-exact absolute inset-y-0 left-0 rounded-[4px] transition-[width] duration-200",
                  selected ? "opacity-[0.26]" : "opacity-[0.14]"
                )}
                style={{ width, background: "var(--chart-1)" }}
              />
              <span
                className={cn(
                  "relative flex min-w-0 flex-1 items-center gap-2 px-2.5",
                  stackSublabel && "@max-md:py-1"
                )}
              >
                {row.leading && (
                  <span aria-hidden className="flex shrink-0 items-center">
                    {row.leading}
                  </span>
                )}
                {onSelect && <span className="sr-only">Filter by </span>}
                {row.sublabel && stackSublabel ? (
                  <span className="flex min-w-0 flex-1 items-baseline gap-2 @max-md:flex-col @max-md:items-start @max-md:gap-0">
                    {text}
                    <SubLabel text={row.sublabel} stacked />
                  </span>
                ) : (
                  <>
                    {text}
                    {row.sublabel && <SubLabel text={row.sublabel} />}
                  </>
                )}
              </span>
              {onSelect && (
                <ListFilter
                  aria-hidden
                  className={cn(
                    "relative mr-2 h-3.5 w-3.5 shrink-0 transition-opacity",
                    selected
                      ? "text-slate-900"
                      : "text-slate-600 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                  )}
                />
              )}
            </span>
            <span className="pl-3 text-right text-13 font-medium tabular-nums text-slate-900">
              {formatValue(row.value)}
              <span className="sr-only"> {nounFor(row.value, valueLabel)}</span>
            </span>
            <span className="min-w-11 pl-2 text-right text-xs tabular-nums text-slate-500">
              {formatShare(row.value, whole)}
            </span>
          </>
        );

        return (
          <li key={row.key} className="col-span-full grid grid-cols-subgrid">
            {onSelect ? (
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(row)}
                className={cn(ROW, "group transition-colors hover:bg-slate-50 active:bg-slate-100")}
              >
                {cells}
              </button>
            ) : href ? (
              <Link
                href={href}
                onClick={(event) => {
                  if (!onOpen || !isPlainClick(event)) return;
                  event.preventDefault();
                  onOpen(row);
                }}
                className={cn(ROW, "group transition-colors hover:bg-slate-50")}
              >
                {cells}
              </Link>
            ) : onOpen ? (
              <button
                type="button"
                onClick={() => onOpen(row)}
                className={cn(ROW, "group transition-colors hover:bg-slate-50 active:bg-slate-100")}
              >
                {cells}
              </button>
            ) : (
              <div className={ROW}>{cells}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The "View all" dialog body: search plus the whole list, 200 rows at a time. */
function FullList({ rows, title, ...shared }: RowsProps & { title?: string }) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const inputRef = useRef<HTMLInputElement>(null);

  // Start in the search field where there is a keyboard; on a phone that
  // would cover half the sheet with the on-screen keyboard.
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);

  const needle = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      needle
        ? rows.filter(
            (row) => row.name.toLowerCase().includes(needle) || row.sublabel?.toLowerCase().includes(needle)
          )
        : rows,
    [rows, needle]
  );
  const page = matches.slice(0, shown);
  const left = matches.length - page.length;

  return (
    <div className="sm:min-h-[24rem]">
      <div className="sticky top-0 z-10 -mt-1 bg-white pb-3 pt-1">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
          />
          <Input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE_SIZE);
            }}
            placeholder="Search"
            aria-label={title ? `Search ${title.toLowerCase()}` : "Search"}
            className="pl-8"
          />
        </div>
        <p className="mt-2 text-xs text-slate-500" role="status">
          {matches.length === 0
            ? `Nothing matches “${query.trim()}”`
            : needle
              ? `${formatNumber(matches.length)} of ${formatNumber(rows.length)} match`
              : `Showing ${formatNumber(page.length)} of ${formatNumber(rows.length)}`}
        </p>
      </div>
      {page.length > 0 && <Rows rows={page} label={title} {...shared} />}
      {left > 0 && (
        <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={() => setShown((n) => n + PAGE_SIZE)}>
          Show {formatNumber(Math.min(PAGE_SIZE, left))} more
        </Button>
      )}
    </div>
  );
}

export type BreakdownTab = {
  id: string;
  /** Short name on the switch and in the "View all" dialog ("Cities"). */
  label: string;
  items: BarListItem[];
  emptyText?: string;
  /** What the shares are a share of. Defaults to the sum of `items`. */
  total?: number;
};

export type BreakdownCardProps = {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  /** One list, or several the reader switches between in the same card. */
  tabs: BreakdownTab[];
  /** Controlled tab id. Leave out to let the card keep its own state. */
  tab?: string;
  onTabChange?: (id: string) => void;
  limit?: number;
  valueLabel?: string;
  sort?: "value" | "none";
  formatValue?: (value: number) => string;
  /** Makes rows buttons; receives the row and the id of the tab it is in. */
  onSelect?: (item: BarListItem, tabId: string) => void;
  /** Selected row `key` per tab id. */
  selectedKeys?: Record<string, string | undefined>;
  /** First load: skeleton rows. */
  loading?: boolean;
  /** New data is on its way: the list stays, dimmed. */
  refreshing?: boolean;
  className?: string;
};

/**
 * A `BarList` in a card, with a switch between several lists when `tabs` has
 * more than one (Countries / States / Cities).
 */
export function BreakdownCard({
  title,
  description,
  icon,
  tabs,
  tab,
  onTabChange,
  limit = DEFAULT_LIMIT,
  valueLabel,
  sort,
  formatValue,
  onSelect,
  selectedKeys,
  loading = false,
  refreshing = false,
  className,
}: BreakdownCardProps) {
  const [ownTab, setOwnTab] = useState<string | undefined>(undefined);
  const wanted = tab ?? ownTab;
  const current = tabs.find((t) => t.id === wanted) ?? tabs[0];

  return (
    <Card className={cn("print-avoid-break", className)}>
      <CardHeader
        title={title}
        description={description}
        icon={icon}
        className="mb-3"
        actions={
          tabs.length > 1 &&
          current && (
            <SegmentedControl
              options={tabs.map((t) => ({ id: t.id, label: t.label }))}
              value={current.id}
              onChange={(id) => {
                setOwnTab(id);
                onTabChange?.(id);
              }}
              label={`${title}: show`}
              size="sm"
              wrap
            />
          )
        }
      />
      {loading || !current ? (
        <LoadingBlock label={`Loading ${title.toLowerCase()}`}>
          <div className="space-y-1">
            {SKELETON_WIDTHS.slice(0, Math.max(1, Math.min(limit, SKELETON_WIDTHS.length))).map((width) => (
              <div key={width} className="flex h-8 items-center justify-between gap-3 pointer-coarse:h-10">
                <div className="h-full" style={{ width: `${width}%` }}>
                  <Skeleton className="h-full" />
                </div>
                <Skeleton className="h-4 w-14 shrink-0" />
              </div>
            ))}
          </div>
        </LoadingBlock>
      ) : (
        <div className={cn(refreshing && "ui-refreshing")} aria-busy={refreshing || undefined}>
          <BarList
            // A fresh list per tab, so "View all" never carries over.
            key={current.id}
            items={current.items}
            total={current.total}
            limit={limit}
            valueLabel={valueLabel}
            sort={sort}
            formatValue={formatValue}
            emptyText={current.emptyText}
            title={tabs.length > 1 ? current.label : title}
            selectedKey={selectedKeys?.[current.id]}
            onSelect={onSelect && ((item) => onSelect(item, current.id))}
          />
        </div>
      )}
    </Card>
  );
}
