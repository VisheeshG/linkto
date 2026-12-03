"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LinkClick } from "@/lib/supabase";
import {
  getTodayDateString,
  isDateRangePreset,
  resolveDateRangePreset,
  type DateRangePreset,
} from "@/lib/analytics-date-range";

const DEFAULT_PRESET: DateRangePreset = "all_time";

type StoredDateRange = {
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
};

function isValidDateString(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function readStoredDateRange(storageKey: string): StoredDateRange | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDateRange>;
    if (!isDateRangePreset(parsed.preset)) return null;
    if (!isValidDateString(parsed.startDate) || !isValidDateString(parsed.endDate)) {
      return null;
    }
    return {
      preset: parsed.preset,
      startDate: parsed.startDate,
      endDate: parsed.endDate,
    };
  } catch {
    return null;
  }
}

function writeStoredDateRange(storageKey: string, value: StoredDateRange) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // ignore quota / private mode errors
  }
}

export const ANALYTICS_DATE_RANGE_STORAGE_KEYS = {
  brand: "linkto:analytics-date-range:brand",
  project: "linkto:analytics-date-range:project",
} as const;

/** First day that has data, from a report, instead of the clicks themselves. */
export type AnalyticsDateRangeSource = { firstDate: string | null };

const NO_CLICKS: LinkClick[] = [];

/**
 * Date range state for an analytics screen, remembered per `storageKey`.
 *
 * Two forms:
 * - `useAnalyticsDateRange(key, clicks)`: "all time" starts at the earliest
 *   click in the array.
 * - `useAnalyticsDateRange(key, { firstDate })`: "all time" starts at
 *   `firstDate` (the first day with data, or null when there is none, which
 *   makes it today). The object does not need to be memoised.
 *
 * `isAllTime` tells a report loader to ask for everything
 * (`startDate: isAllTime ? null : startDate`).
 */
export function useAnalyticsDateRange(
  storageKey: string,
  source: LinkClick[] | AnalyticsDateRangeSource
) {
  const clicks = Array.isArray(source) ? source : NO_CLICKS;
  const firstDate = Array.isArray(source) ? undefined : source.firstDate;
  const today = getTodayDateString();
  const [rangePreset, setRangePreset] =
    useState<DateRangePreset>(DEFAULT_PRESET);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [hydrated, setHydrated] = useState(false);

  // One resolver for both forms; its identity only changes with the data
  // that "all time" depends on.
  const resolve = useCallback(
    (preset: DateRangePreset) =>
      firstDate === undefined
        ? resolveDateRangePreset(preset, clicks)
        : resolveDateRangePreset(preset, { firstDate }),
    [clicks, firstDate]
  );

  const allTimeRange = useMemo(() => resolve("all_time"), [resolve]);

  useEffect(() => {
    const stored = readStoredDateRange(storageKey);
    if (stored) {
      setRangePreset(stored.preset);
      setStartDate(stored.startDate);
      setEndDate(stored.endDate);
    }
    setHydrated(true);
  }, [storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    if (rangePreset === "custom") return;
    const range = resolve(rangePreset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  }, [hydrated, rangePreset, resolve]);

  useEffect(() => {
    if (!hydrated) return;
    writeStoredDateRange(storageKey, {
      preset: rangePreset,
      startDate,
      endDate,
    });
  }, [hydrated, storageKey, rangePreset, startDate, endDate]);

  const applyPreset = useCallback(
    (preset: DateRangePreset) => {
      setRangePreset(preset);
      if (preset === "custom") return;
      const range = resolve(preset);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
    },
    [resolve]
  );

  const handleStartDateChange = useCallback((date: string) => {
    setRangePreset("custom");
    setStartDate(date);
  }, []);

  const handleEndDateChange = useCallback((date: string) => {
    setRangePreset("custom");
    setEndDate(date);
  }, []);

  /** Sets both ends at once (the date picker's Apply). */
  const setCustomRange = useCallback((start: string, end: string) => {
    setRangePreset("custom");
    setStartDate(start);
    setEndDate(end);
  }, []);

  return {
    rangePreset,
    startDate,
    endDate,
    allTimeRange,
    /** True while the "All time" preset is selected. */
    isAllTime: rangePreset === "all_time",
    applyPreset,
    handleStartDateChange,
    handleEndDateChange,
    setCustomRange,
  };
}
