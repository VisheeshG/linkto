import type { LinkClick } from "@/lib/supabase";
import {
  getClickDateKey,
  getDateString,
  getDefaultWeekDateRange,
} from "@/lib/click-aggregation";
import { analyticsToday } from "@/lib/analytics-time";
import { formatDay } from "@/lib/format";

export type DateRangePreset =
  | "today"
  | "yesterday"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "last_month"
  | "last_90_days"
  | "ytd"
  | "all_time"
  | "custom"
  // Not offered any more, but still honoured when a browser has one stored.
  | "this_week"
  | "last_3_months";

/** The presets offered in the date picker, in display order. */
export const DATE_RANGE_PRESET_OPTIONS: {
  id: DateRangePreset;
  label: string;
}[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last_7_days", label: "Last 7 days" },
  { id: "last_30_days", label: "Last 30 days" },
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "last_90_days", label: "Last 90 days" },
  { id: "ytd", label: "Year to date" },
  { id: "all_time", label: "All time" },
  { id: "custom", label: "Custom range" },
];

const LEGACY_PRESET_LABELS: Partial<Record<DateRangePreset, string>> = {
  this_week: "This week",
  last_3_months: "Last 3 months",
};

/** Every preset id that may be stored, including the ones no longer listed. */
export const DATE_RANGE_PRESET_IDS: readonly DateRangePreset[] = [
  ...DATE_RANGE_PRESET_OPTIONS.map((option) => option.id),
  "this_week",
  "last_3_months",
];

export function isDateRangePreset(value: unknown): value is DateRangePreset {
  return typeof value === "string" && (DATE_RANGE_PRESET_IDS as readonly string[]).includes(value);
}

/** Display name of a preset, including the retired ones. */
export function getDateRangePresetLabel(preset: DateRangePreset): string {
  return (
    DATE_RANGE_PRESET_OPTIONS.find((option) => option.id === preset)?.label ??
    LEGACY_PRESET_LABELS[preset] ??
    "Custom range"
  );
}

export function getTodayDateString(): string {
  return getDateString(analyticsToday());
}

export function getAllTimeDateRange(clicks: LinkClick[]): {
  startDate: string;
  endDate: string;
} {
  const endDate = getTodayDateString();
  if (clicks.length === 0) {
    return { startDate: endDate, endDate };
  }

  let startDate = endDate;
  for (const click of clicks) {
    const d = getClickDateKey(click);
    if (d && d < startDate) startDate = d;
  }
  return { startDate, endDate };
}

/**
 * Where "all time" starts when the caller already knows the first day that
 * has data (from a report) instead of holding every click.
 */
export type DateRangeSource = {
  /** First day with data, "YYYY-MM-DD"; null when there is none yet. */
  firstDate?: string | null;
  /** Overrides "today" (a local-midnight Date). For tests and previews. */
  today?: Date;
};

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function daysBefore(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() - days);
  return result;
}

/**
 * Start and end day (inclusive, "YYYY-MM-DD") of a preset, in the analytics
 * time zone. "All time" runs from the first click (array form) or from
 * `firstDate` (object form) to today; with no data it is just today.
 */
export function resolveDateRangePreset(
  preset: DateRangePreset,
  source: LinkClick[] | DateRangeSource = []
): { startDate: string; endDate: string } {
  const fromClicks = Array.isArray(source);
  const today = (!fromClicks && source.today) || analyticsToday();
  const todayStr = getDateString(today);

  switch (preset) {
    case "all_time": {
      if (fromClicks) return getAllTimeDateRange(source);
      const first = source.firstDate;
      const valid = typeof first === "string" && /^\d{4}-\d{2}-\d{2}$/.test(first);
      return { startDate: valid && first < todayStr ? first : todayStr, endDate: todayStr };
    }
    case "today":
      return { startDate: todayStr, endDate: todayStr };
    case "yesterday": {
      const s = getDateString(daysBefore(today, 1));
      return { startDate: s, endDate: s };
    }
    case "last_7_days":
      return { startDate: getDateString(daysBefore(today, 6)), endDate: todayStr };
    case "last_30_days":
      return { startDate: getDateString(daysBefore(today, 29)), endDate: todayStr };
    case "last_90_days":
      return { startDate: getDateString(daysBefore(today, 89)), endDate: todayStr };
    case "this_month":
      return {
        startDate: getDateString(startOfMonth(today)),
        endDate: todayStr,
      };
    case "this_week":
      return getDefaultWeekDateRange(today);
    case "last_month": {
      const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      return {
        startDate: getDateString(startOfMonth(prev)),
        endDate: getDateString(endOfMonth(prev)),
      };
    }
    case "last_3_months": {
      const start = new Date(today);
      start.setMonth(start.getMonth() - 3);
      return { startDate: getDateString(start), endDate: todayStr };
    }
    case "ytd":
      return {
        startDate: getDateString(new Date(today.getFullYear(), 0, 1)),
        endDate: todayStr,
      };
    case "custom":
    default:
      return getDefaultWeekDateRange(today);
  }
}

export function formatDateRangeLabel(startDate: string, endDate: string): string {
  const fmt = (s: string) =>
    new Date(s + "T12:00:00").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  if (startDate === endDate) return fmt(startDate);
  return `${fmt(startDate)} – ${fmt(endDate)}`;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * What is wrong with a hand-picked range, per field, in words for the reader;
 * null when it can be applied. Dates are "YYYY-MM-DD" (an empty or half-typed
 * field is "Enter a start date").
 */
export function validateCustomRange(
  start: string,
  end: string,
  limits: { minDate?: string; maxDate?: string } = {}
): { start?: string; end?: string } | null {
  const { minDate, maxDate } = limits;
  const check = (value: string, which: "start" | "end") => {
    if (!DATE_KEY.test(value)) return `Enter ${which === "start" ? "a start" : "an end"} date`;
    if (minDate && value < minDate) return `Earliest is ${formatDay(minDate)}`;
    if (maxDate && value > maxDate) return `Latest is ${formatDay(maxDate)}`;
    return undefined;
  };
  const errors: { start?: string; end?: string } = {
    start: check(start, "start"),
    end: check(end, "end"),
  };
  if (!errors.start && !errors.end && end < start) {
    errors.end = "End date is before the start date";
  }
  return errors.start || errors.end ? errors : null;
}
