"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { CalendarDays, Check, ChevronDown } from "lucide-react";
import { Button, Input, Popover, buttonClasses, cn } from "@/components/ui";
import {
  DATE_RANGE_PRESET_OPTIONS,
  getDateRangePresetLabel,
  validateCustomRange,
  type DateRangePreset,
} from "@/lib/analytics-date-range";
import { formatDayRange } from "@/lib/format";

export type DateRangePickerProps = {
  /** The selected preset; "custom" when the dates were picked by hand. */
  preset: DateRangePreset;
  /** Current range, "YYYY-MM-DD" (inclusive). Pre-fills the custom fields. */
  startDate: string;
  endDate: string;
  /** Earliest and latest selectable day for a custom range. */
  minDate?: string;
  maxDate?: string;
  /** A preset row was chosen (never called with "custom"). */
  onPresetChange: (preset: DateRangePreset) => void;
  /** A valid custom range was applied. */
  onCustomRange: (startDate: string, endDate: string) => void;
  /** Which edge of the button the panel lines up with. */
  align?: "start" | "end";
  className?: string;
};

const PRESET_ROWS = DATE_RANGE_PRESET_OPTIONS.filter((option) => option.id !== "custom");
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The date filter of an analytics screen: a button that shows the current
 * choice and opens presets plus a custom From / To range.
 *
 * Controlled. Wire it to `useAnalyticsDateRange`:
 *
 *   const range = useAnalyticsDateRange(key, { firstDate });
 *   <DateRangePicker
 *     preset={range.rangePreset}
 *     startDate={range.startDate}
 *     endDate={range.endDate}
 *     minDate={range.allTimeRange.startDate}
 *     maxDate={range.allTimeRange.endDate}
 *     onPresetChange={range.applyPreset}
 *     onCustomRange={range.setCustomRange}
 *   />
 */
export function DateRangePicker({
  preset,
  startDate,
  endDate,
  minDate,
  maxDate,
  onPresetChange,
  onCustomRange,
  align = "start",
  className,
}: DateRangePickerProps) {
  const text = preset === "custom" ? formatDayRange(startDate, endDate) : getDateRangePresetLabel(preset);

  return (
    <Popover
      label="Date range"
      align={align}
      className="w-80"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className={buttonClasses({
            variant: "secondary",
            className: cn("max-w-full justify-start gap-2 px-3", className),
          })}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
          <span className="sr-only">Date range: </span>
          <span className="min-w-0 truncate tabular-nums">{text}</span>
          <ChevronDown className="-mr-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        </button>
      )}
    >
      {({ close }) => (
        <DateRangePanel
          preset={preset}
          startDate={startDate}
          endDate={endDate}
          minDate={minDate}
          maxDate={maxDate}
          onPreset={(id) => {
            close();
            onPresetChange(id);
          }}
          onApply={(start, end) => {
            close();
            onCustomRange(start, end);
          }}
        />
      )}
    </Popover>
  );
}

/** Mounted each time the popover opens, so the draft starts from the props. */
function DateRangePanel({
  preset,
  startDate,
  endDate,
  minDate,
  maxDate,
  onPreset,
  onApply,
}: {
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
  minDate?: string;
  maxDate?: string;
  onPreset: (preset: DateRangePreset) => void;
  onApply: (startDate: string, endDate: string) => void;
}) {
  const id = useId();
  const [from, setFrom] = useState(startDate);
  const [to, setTo] = useState(endDate);
  const [submitted, setSubmitted] = useState(false);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);

  const errors = validateCustomRange(from, to, { minDate, maxDate });
  // A half-typed date is not an error until Apply is pressed; a complete but
  // impossible range is flagged straight away.
  const bothComplete = DATE_KEY.test(from) && DATE_KEY.test(to);
  const shown = submitted || bothComplete ? errors : null;
  const message = shown?.start ?? shown?.end;
  const errorId = `${id}-error`;

  const selectedIndex = PRESET_ROWS.findIndex((row) => row.id === preset);
  const tabStop = selectedIndex === -1 ? 0 : selectedIndex;
  const focusRow = (index: number) => {
    const count = PRESET_ROWS.length;
    rowRefs.current[((index % count) + count) % count]?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors) {
      (errors.start ? fromRef : toRef).current?.focus();
      return;
    }
    onApply(from, to);
  };

  return (
    <div className="p-1.5">
      <div role="listbox" aria-label="Presets" aria-orientation="vertical">
        {PRESET_ROWS.map((row, i) => {
          const selected = row.id === preset;
          return (
            <button
              key={row.id}
              ref={(el) => {
                rowRefs.current[i] = el;
              }}
              type="button"
              role="option"
              aria-selected={selected}
              tabIndex={i === tabStop ? 0 : -1}
              data-autofocus={i === tabStop ? "" : undefined}
              onClick={() => onPreset(row.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  focusRow(i + 1);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  focusRow(i - 1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  focusRow(0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  focusRow(-1);
                }
              }}
              className={cn(
                "flex h-8 w-full items-center justify-between gap-3 rounded-lg px-2.5 text-left text-13 outline-none transition-colors",
                "hover:bg-slate-100 focus-visible:bg-slate-100 pointer-coarse:h-11 pointer-coarse:text-sm",
                selected ? "font-semibold text-slate-900" : "font-medium text-slate-700"
              )}
            >
              {row.label}
              {selected && <Check className="h-4 w-4 shrink-0 text-slate-900" strokeWidth={2.5} aria-hidden />}
            </button>
          );
        })}
      </div>

      <form onSubmit={submit} noValidate className="mt-1.5 border-t border-slate-200 px-2.5 pb-1.5 pt-3">
        <div role="group" aria-labelledby={`${id}-custom`} className="min-w-0">
          <p
            id={`${id}-custom`}
            className="flex items-center justify-between text-13 font-semibold text-slate-900"
          >
            Custom range
            {preset === "custom" && (
              <>
                <span className="sr-only"> (selected)</span>
                <Check className="h-4 w-4 shrink-0 text-slate-900" strokeWidth={2.5} aria-hidden />
              </>
            )}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label htmlFor={`${id}-from`} className="mb-1 block text-xs font-medium text-slate-600">
                From
              </label>
              <Input
                ref={fromRef}
                id={`${id}-from`}
                type="date"
                value={from}
                min={minDate}
                max={maxDate}
                invalid={Boolean(shown?.start)}
                aria-describedby={shown?.start ? errorId : undefined}
                onChange={(e) => setFrom(e.target.value)}
                className="min-w-0 px-2 tabular-nums"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor={`${id}-to`} className="mb-1 block text-xs font-medium text-slate-600">
                To
              </label>
              <Input
                ref={toRef}
                id={`${id}-to`}
                type="date"
                value={to}
                min={minDate}
                max={maxDate}
                invalid={Boolean(shown?.end)}
                aria-describedby={shown?.end && !shown.start ? errorId : undefined}
                onChange={(e) => setTo(e.target.value)}
                className="min-w-0 px-2 tabular-nums"
              />
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p id={errorId} role="alert" className="min-w-0 text-13 leading-4 text-rose-700">
            {message}
          </p>
          <Button type="submit" size="sm" className="shrink-0">
            Apply
          </Button>
        </div>
      </form>
    </div>
  );
}
