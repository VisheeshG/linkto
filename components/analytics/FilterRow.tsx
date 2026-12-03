"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw, X } from "lucide-react";
import { Button, Switch, cn } from "@/components/ui";
import { DateRangePicker } from "./DateRangePicker";
import { FilterButton } from "./FilterPanel";
import type { DateRangePreset } from "@/lib/analytics-date-range";
import type { ClickReport, ReportFilters } from "@/lib/click-report";
import { activeFilterEntries, filterChips } from "@/lib/click-filters";
import { formatNumber, formatRelative } from "@/lib/format";

export type FilterRowRange = {
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
  minDate?: string;
  maxDate?: string;
  onPresetChange: (preset: DateRangePreset) => void;
  onCustomRange: (startDate: string, endDate: string) => void;
};

/**
 * A removed chip takes its button with it: move focus to the chip that took
 * its place, or to the Filter button when none is left (`index` -1).
 */
function keepFocus(row: HTMLElement | null, index: number) {
  requestAnimationFrame(() => {
    const chips = [...(row?.querySelectorAll<HTMLElement>('ul[aria-label="Active filters"] button') ?? [])];
    const target = index >= 0 ? (chips[Math.min(index, chips.length - 1)] ?? null) : null;
    (target ?? row?.querySelector<HTMLElement>("[data-filter-trigger]"))?.focus();
  });
}

/** Re-renders now and then so "Updated 2m ago" stays true. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/**
 * The one filter row of an analytics view: date range, the Filter button, the
 * active filters as removable chips, when the numbers were loaded, and the
 * bot switch. Sticks under the app header from `sm` up. The chips live in a
 * strip that is always there (it scrolls sideways when full), so adding or
 * removing a filter never moves anything else.
 */
export function FilterRow({
  range,
  filters,
  onFiltersChange,
  options,
  optionsLoading,
  onFilterPanelOpen,
  hideBots,
  onHideBotsChange,
  hiddenByBotSwitch,
  updatedAt,
  refreshing,
  refreshFailed,
  onRefresh,
  actions,
}: {
  range: FilterRowRange;
  filters: ReportFilters;
  onFiltersChange: (filters: ReportFilters) => void;
  options: ClickReport | undefined;
  optionsLoading: boolean;
  onFilterPanelOpen?: () => void;
  hideBots: boolean;
  onHideBotsChange: (value: boolean) => void;
  /** Bot, datacenter and suspicious clicks in the range; null while unknown. */
  hiddenByBotSwitch: number | null;
  updatedAt: number | null;
  /** A request is in flight (spins the refresh button). */
  refreshing: boolean;
  refreshFailed?: boolean;
  onRefresh: () => void;
  /** Extra controls before the bot switch (the Export menu on pages without a header). */
  actions?: ReactNode;
}) {
  const now = useNow(30_000);
  const active = activeFilterEntries(filters);
  const chips = filterChips(filters);
  const rowRef = useRef<HTMLDivElement>(null);
  const updated = updatedAt ? formatRelative(new Date(updatedAt).toISOString(), now) : null;

  return (
    <div
      ref={rowRef}
      className={cn(
        "z-30 -mx-4 mb-4 border-b border-transparent bg-slate-50/95 px-4 py-2 backdrop-blur-sm print-hidden lg:-mx-8 lg:px-8",
        "sm:sticky sm:top-14 sm:border-slate-200/70"
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:h-9 sm:flex-nowrap">
        <DateRangePicker
          preset={range.preset}
          startDate={range.startDate}
          endDate={range.endDate}
          minDate={range.minDate}
          maxDate={range.maxDate}
          onPresetChange={range.onPresetChange}
          onCustomRange={range.onCustomRange}
          className="min-w-0 max-sm:flex-1"
        />
        <FilterButton
          filters={filters}
          onChange={onFiltersChange}
          options={options}
          optionsLoading={optionsLoading}
          onOpen={onFilterPanelOpen}
          clicksLabel={hideBots ? "genuine clicks" : "clicks"}
        />
        {/* Phones: the date and the Filter button get a line of their own. */}
        <div aria-hidden className="h-0 basis-full sm:hidden" />

        {/* Always present, so a chip appearing never changes the layout. */}
        <div className="order-last flex h-8 w-full min-w-0 items-center gap-1.5 sm:order-none sm:h-9 sm:w-auto sm:flex-1">
          {active.length === 0 ? (
            <p className="truncate text-13 text-slate-500">Select a row in any list to filter by it</p>
          ) : (
            <>
              <ul
                aria-label="Active filters"
                className="flex min-w-0 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {chips.map((chip) => (
                  <li key={chip.key} className="shrink-0">
                    <button
                      type="button"
                      onClick={(event) => {
                        const list = event.currentTarget.closest("ul");
                        const index = [...(list?.querySelectorAll("button") ?? [])].indexOf(event.currentTarget);
                        onFiltersChange(chip.remove(filters));
                        keepFocus(rowRef.current, index);
                      }}
                      aria-label={`Remove filter ${chip.label}: ${chip.value}`}
                      title={`Remove filter ${chip.label}: ${chip.full}`}
                      className="group inline-flex h-7 max-w-56 items-center gap-1 rounded-md bg-white pl-2 pr-1 text-13 text-slate-800 shadow-xs ring-1 ring-inset ring-slate-200 hover:bg-slate-100 pointer-coarse:h-8"
                    >
                      <span className="shrink-0 text-slate-500">{chip.label}</span>
                      <span className="truncate font-medium">{chip.value}</span>
                      <X className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-slate-700" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0 px-2"
                onClick={() => {
                  onFiltersChange({});
                  keepFocus(rowRef.current, -1);
                }}
              >
                Clear all
              </Button>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 max-sm:order-3 max-sm:ml-auto">
          <p
            className={cn("hidden whitespace-nowrap text-xs md:block", refreshFailed ? "text-rose-700" : "text-slate-500")}
            aria-live="polite"
          >
            {refreshFailed ? "Couldn't refresh" : updated ? `Updated ${updated}` : ""}
          </p>
          <Button
            variant="ghost"
            size="sm"
            icon={RefreshCw}
            iconClassName={refreshing ? "animate-spin" : undefined}
            label={updated ? `Refresh (updated ${updated})` : "Refresh"}
            onClick={onRefresh}
          />
          {actions}
        </div>

        <Switch
          checked={hideBots}
          onChange={onHideBotsChange}
          label="Hide bots"
          description={
            <span className="tabular-nums">
              {hiddenByBotSwitch === null
                ? " "
                : hideBots
                  ? `${formatNumber(hiddenByBotSwitch)} hidden`
                  : `${formatNumber(hiddenByBotSwitch)} included`}
            </span>
          }
          className="shrink-0 max-sm:order-2"
        />
      </div>
    </div>
  );
}
