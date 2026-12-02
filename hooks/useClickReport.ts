"use client";

import { useCallback, useMemo } from "react";
import useSWR from "swr";
import type { ClickSource } from "@/lib/click-source";
import {
  dayRangeToInstants,
  loadClickReport,
  type ClickReport,
  type ReportQuery,
} from "@/lib/click-report";
import { loadConversions } from "@/lib/conversion-source";
import { buildFunnel, type ConversionData, type Funnel } from "@/lib/conversions";
import { toAnalyticsDateKey } from "@/lib/analytics-time";
import { describeError } from "@/lib/describe-error";
import { filtersKey } from "@/lib/click-filters";

/** How often a view that includes today asks again, and the least time between two focus refreshes. */
const LIVE_REFRESH_MS = 60_000;

export const REPORT_TOO_LARGE_TEXT =
  "This view covers too many clicks to filter at once. Try a shorter date range.";

/** The database gave up on the statement (its time limit), directly or through the public API. */
export function isTooLargeError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "57014" || code === "REPORT_TOO_LARGE";
}

/** What to tell the reader when analytics could not be loaded. */
export function describeLoadError(error: unknown): string {
  if (isTooLargeError(error)) return REPORT_TOO_LARGE_TEXT;
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 401 || status === 403) return "This report is locked. Reload the page and enter its password again.";
  if (status === 429) return "This report was opened too often in the last minute. Wait a minute and try again.";
  const text = describeError(error);
  if (/failed to fetch|networkerror|load failed/i.test(text)) {
    return "Linkto could not be reached. Check your connection and try again.";
  }
  // "Failed to load report (500)" and the like say nothing a reader can act on.
  if (text === "unknown error" || /^Failed to load .* \(\d+\)$/.test(text)) {
    return "Something went wrong while loading. Try again.";
  }
  return text;
}

/** Part of every cache key: whose data it is. A new password token is a new key. */
function sourceKey(source: ClickSource): string {
  return source.kind === "owner" ? "owner" : `public:${source.projectSlug}:${source.accessToken ?? ""}`;
}

/** True when the range reaches today (in the report's zone), so new clicks can still arrive. */
export function rangeIncludesToday(endDate: string | null, timeZone: string, now: Date = new Date()): boolean {
  return endDate === null || endDate >= toAnalyticsDateKey(now, timeZone);
}

type Loaded<T> = { value: T; key: string; loadedAt: number };

export type LoadState<T> = {
  /** The newest result. While inputs change it is still the previous one (see `isRefreshing`). */
  data: T | undefined;
  /** Nothing to show yet. */
  isLoading: boolean;
  /** `data` belongs to earlier inputs and the new result is on its way. */
  isRefreshing: boolean;
  /** Any request in flight, including a quiet background refresh. */
  isValidating: boolean;
  /** Set when there is no usable data for the current inputs. */
  error: string | null;
  /** A background refresh failed; `data` is still the last good result. */
  refreshError: string | null;
  refresh: () => void;
  /** When `data` was loaded (ms since epoch). */
  updatedAt: number | null;
};

function useLoader<T>(
  key: readonly unknown[] | null,
  load: () => Promise<T>,
  live: boolean
): LoadState<T> {
  const serialized = key ? JSON.stringify(key) : null;
  const swr = useSWR<Loaded<T>>(
    key,
    async () => ({ value: await load(), key: serialized ?? "", loadedAt: Date.now() }),
    {
      keepPreviousData: true,
      revalidateOnFocus: live,
      revalidateIfStale: live,
      revalidateOnReconnect: true,
      refreshInterval: live ? LIVE_REFRESH_MS : 0,
      focusThrottleInterval: LIVE_REFRESH_MS,
      dedupingInterval: 5_000,
      // A report that timed out will time out again; the reader retries by hand.
      shouldRetryOnError: false,
    }
  );

  const { mutate } = swr;
  const refresh = useCallback(() => {
    void mutate();
  }, [mutate]);

  const current = swr.data !== undefined && swr.data.key === serialized;
  const pending = key !== null && !current && !swr.error;
  return {
    data: swr.data?.value,
    isLoading: key === null ? swr.data === undefined : swr.data === undefined && !swr.error,
    isRefreshing: swr.data !== undefined && pending,
    isValidating: swr.isValidating,
    error: swr.error && !current ? describeLoadError(swr.error) : null,
    refreshError: swr.error && current ? describeLoadError(swr.error) : null,
    refresh,
    updatedAt: swr.data?.loadedAt ?? null,
  };
}

export type ClickReportState = Omit<LoadState<ClickReport>, "data"> & { report: ClickReport | undefined };

/**
 * One aggregated report for a set of links, cached per source, links, range,
 * zone, bot switch and filters. Changing an input keeps the previous report
 * on screen (`isRefreshing`) until the new one arrives. A range that includes
 * today is refreshed on focus and once a minute. Pass `null` to wait (for
 * example until saved preferences have been read).
 */
export function useClickReport(source: ClickSource, query: ReportQuery | null): ClickReportState {
  const key = query
    ? ([
        "click-report",
        sourceKey(source),
        query.linkIds.join(","),
        query.startDate,
        query.endDate,
        query.timeZone,
        query.humanOnly,
        filtersKey(query.filters),
      ] as const)
    : null;
  const live = query ? rangeIncludesToday(query.endDate, query.timeZone) : false;
  const { data, ...state } = useLoader(key, () => loadClickReport(source, query as ReportQuery), live);
  return { report: data, ...state };
}

export type ConversionsQuery = {
  /** Owner: the links. Shared report: `null` covers the whole project. */
  linkIds: string[] | null;
  /** Inclusive calendar days in `timeZone`; null start = all time, null end = today. */
  startDate: string | null;
  endDate: string | null;
  timeZone: string;
  humanOnly: boolean;
};

export type ConversionsState = Omit<LoadState<ConversionData>, "data"> & {
  data: ConversionData | undefined;
  /** Clicks → visits → signups → purchases, built from `data`. */
  funnel: Funnel | undefined;
};

/**
 * Visits, signups, purchases and revenue per creator for the same links and
 * days as a click report, with the same loading conventions as useClickReport.
 */
export function useConversions(source: ClickSource, query: ConversionsQuery | null): ConversionsState {
  const key = query
    ? ([
        "conversions",
        sourceKey(source),
        query.linkIds === null ? null : query.linkIds.join(","),
        query.startDate,
        query.endDate,
        query.timeZone,
        query.humanOnly,
      ] as const)
    : null;
  const live = query ? rangeIncludesToday(query.endDate, query.timeZone) : false;
  const state = useLoader(
    key,
    () => {
      const q = query as ConversionsQuery;
      const { from, to } = dayRangeToInstants(q.startDate, q.endDate, q.timeZone);
      return loadConversions(source, q.linkIds, { from, to, humanOnly: q.humanOnly });
    },
    live
  );
  const funnel = useMemo(() => (state.data ? buildFunnel(state.data) : undefined), [state.data]);
  return { ...state, funnel };
}
