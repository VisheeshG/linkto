"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, ChevronRight, ListFilter, Search } from "lucide-react";
import { Button, Input, Popover, Skeleton, buttonClasses, cn } from "@/components/ui";
import type { ClickReport, ReportFilters } from "@/lib/click-report";
import {
  FILTER_DIMENSIONS,
  activeFilterEntries,
  filterOptions,
  filterValueLabel,
  withFilter,
  type FilterDimension,
  type FilterKey,
} from "@/lib/click-filters";
import { formatNumber } from "@/lib/format";

/** Options listed at once; a longer list is narrowed by typing. */
const MAX_LISTED = 100;
/** A list this long gets a search field. */
const SEARCH_FROM = 9;

const rowClasses =
  "flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-13 text-slate-800 hover:bg-slate-100 pointer-coarse:min-h-11";

/**
 * The "Filter" button of an analytics view. Its panel lists the dimensions;
 * choosing one shows that dimension's values (searchable when there are many)
 * and choosing a value applies it and closes the panel.
 */
export function FilterButton({
  filters,
  onChange,
  options,
  optionsLoading,
  onOpen,
  clicksLabel,
}: {
  filters: ReportFilters;
  onChange: (filters: ReportFilters) => void;
  /** A report for the same range WITHOUT filters: what there is to choose from. */
  options: ClickReport | undefined;
  optionsLoading: boolean;
  /** The panel was opened (the caller may start loading `options`). */
  onOpen?: () => void;
  /** "genuine clicks" or "clicks": what the numbers beside the values count. */
  clicksLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [dimension, setDimension] = useState<FilterKey | null>(null);
  const count = activeFilterEntries(filters).length;

  return (
    <Popover
      label="Filter clicks"
      className="w-80"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen?.();
        else setDimension(null);
      }}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          data-filter-trigger
          className={buttonClasses({ variant: "secondary", className: "gap-2 px-3" })}
        >
          <ListFilter className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
          Filter
          {count > 0 && (
            <span className="rounded-md bg-slate-900 px-1.5 py-px text-xs tabular-nums text-white">
              {count}
              <span className="sr-only"> active</span>
            </span>
          )}
        </button>
      )}
    >
      {({ close }) => (
        <FilterPanel
          filters={filters}
          dimension={dimension}
          onDimension={setDimension}
          options={options}
          optionsLoading={optionsLoading}
          clicksLabel={clicksLabel}
          onPick={(key, value) => {
            onChange(withFilter(filters, key, value));
            close();
          }}
          onClearAll={() => {
            onChange({});
            close();
          }}
        />
      )}
    </Popover>
  );
}

function FilterPanel({
  filters,
  dimension,
  onDimension,
  options,
  optionsLoading,
  clicksLabel,
  onPick,
  onClearAll,
}: {
  filters: ReportFilters;
  dimension: FilterKey | null;
  onDimension: (key: FilterKey | null) => void;
  options: ClickReport | undefined;
  optionsLoading: boolean;
  clicksLabel: string;
  onPick: (key: FilterKey, value: string | undefined) => void;
  onClearAll: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lastDimension = useRef<FilterKey | null>(null);

  // The focused control goes away when the panel switches level: put focus
  // on the search field / first value, or back on the dimension just left.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (dimension !== null) {
      (root.querySelector<HTMLElement>("[data-autofocus]") ?? root.querySelector<HTMLElement>("[data-option]"))?.focus();
    } else if (lastDimension.current !== null) {
      root.querySelector<HTMLElement>(`[data-dimension="${lastDimension.current}"]`)?.focus();
    }
    lastDimension.current = dimension;
  }, [dimension]);

  const current = FILTER_DIMENSIONS.find((d) => d.key === dimension) ?? null;
  const active = activeFilterEntries(filters).length;

  return (
    <div ref={ref} className="p-1.5">
      {current ? (
        <ValueList
          key={current.key}
          dimension={current}
          filters={filters}
          options={options}
          loading={optionsLoading && !options}
          clicksLabel={clicksLabel}
          onBack={() => onDimension(null)}
          onPick={(value) => onPick(current.key, value)}
        />
      ) : (
        <>
          <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-slate-500">Show only clicks from</p>
          <ul>
            {FILTER_DIMENSIONS.map((d) => {
              const value = filters[d.key];
              return (
                <li key={d.key}>
                  <button
                    type="button"
                    data-dimension={d.key}
                    onClick={() => onDimension(d.key)}
                    className={rowClasses}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900">{d.label}</span>
                      {d.hint && <span className="block text-xs text-slate-500">{d.hint}</span>}
                    </span>
                    <span
                      className={cn(
                        "max-w-[45%] truncate text-right",
                        value === undefined ? "text-slate-500" : "font-medium text-slate-900"
                      )}
                    >
                      {value === undefined ? "Any" : filterValueLabel(d.key, value)}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          {active > 0 && (
            <div className="mt-1.5 border-t border-slate-100 pt-1.5">
              <Button variant="ghost" size="sm" className="w-full justify-start" onClick={onClearAll}>
                Clear all filters
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ValueList({
  dimension,
  filters,
  options,
  loading,
  clicksLabel,
  onBack,
  onPick,
}: {
  dimension: FilterDimension;
  filters: ReportFilters;
  options: ClickReport | undefined;
  loading: boolean;
  clicksLabel: string;
  onBack: () => void;
  onPick: (value: string | undefined) => void;
}) {
  const [query, setQuery] = useState("");
  const all = useMemo(() => filterOptions(options, dimension.key, filters), [options, dimension.key, filters]);
  const selected = filters[dimension.key];
  const needle = query.trim().toLowerCase();
  const matches = useMemo(
    () =>
      needle
        ? all.filter(
            (option) =>
              option.label.toLowerCase().includes(needle) || (option.sublabel ?? "").toLowerCase().includes(needle)
          )
        : all,
    [all, needle]
  );
  const listed = matches.slice(0, MAX_LISTED);
  const searchable = all.length >= SEARCH_FROM;
  const name = dimension.label.toLowerCase();
  // A picked value that the range no longer has can still be seen and cleared.
  const selectedMissing = selected !== undefined && !all.some((option) => option.value === selected);

  return (
    <div>
      <div className="flex items-center gap-1 pb-1">
        <Button variant="ghost" size="sm" icon={ArrowLeft} label="Back to all filters" onClick={onBack} />
        <div className="min-w-0">
          <p className="text-13 font-semibold text-slate-900">{dimension.label}</p>
          {dimension.hint && <p className="text-xs text-slate-500">{dimension.hint}</p>}
        </div>
      </div>

      {searchable && (
        <div className="relative px-1 pb-1.5">
          <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400 pointer-coarse:top-3" aria-hidden />
          <Input
            data-autofocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${formatNumber(all.length)} ${name} values`}
            aria-label={`Search ${name} values`}
            className="pl-9"
          />
        </div>
      )}

      {loading ? (
        <div className="space-y-1.5 p-1.5" role="status">
          <span className="sr-only">Loading values…</span>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-7" />
          ))}
        </div>
      ) : (
        <ul aria-label={`${dimension.label} values`}>
          {selected !== undefined && (
            <li>
              <button type="button" data-option onClick={() => onPick(undefined)} className={rowClasses}>
                <span className="h-4 w-4 shrink-0" aria-hidden />
                <span className="flex-1 text-slate-600">Any {name} (remove this filter)</span>
              </button>
            </li>
          )}
          {selectedMissing && !needle && (
            <li>
              <button type="button" aria-pressed className={cn(rowClasses, "bg-primary-50")} onClick={() => onPick(undefined)}>
                <Check className="h-4 w-4 shrink-0 text-primary-700" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                  {filterValueLabel(dimension.key, selected)}
                </span>
                <span className="shrink-0 text-xs text-slate-500">none in this range</span>
              </button>
            </li>
          )}
          {listed.map((option) => {
            const isSelected = option.value === selected;
            return (
              <li key={option.value}>
                <button
                  type="button"
                  data-option
                  aria-pressed={isSelected}
                  onClick={() => onPick(isSelected ? undefined : option.value)}
                  className={cn(rowClasses, isSelected && "bg-primary-50")}
                >
                  {isSelected ? (
                    <Check className="h-4 w-4 shrink-0 text-primary-700" aria-hidden />
                  ) : (
                    <span className="h-4 w-4 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate", isSelected && "font-medium text-slate-900")}>
                      {option.label}
                    </span>
                    {option.sublabel && (
                      <span className="block truncate text-xs text-slate-500">{option.sublabel}</span>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-500">
                    {formatNumber(option.clicks)}
                    <span className="sr-only"> {clicksLabel}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && matches.length === 0 && !selectedMissing && (
        <p className="px-2.5 py-4 text-center text-13 text-slate-500">
          {needle ? `Nothing matches “${query.trim()}”` : `No ${name} recorded in this date range`}
        </p>
      )}
      {!loading && matches.length > listed.length && (
        <p className="px-2.5 py-2 text-xs text-slate-500">
          Showing the top {formatNumber(listed.length)} of {formatNumber(matches.length)}. Type to narrow the list.
        </p>
      )}
    </div>
  );
}
