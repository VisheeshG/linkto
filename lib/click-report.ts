// The analytics data layer: one contract (ClickReport, LinkStats, ClickLogPage)
// that the database fills in with SQL functions, with a fallback that builds
// the same shapes from raw rows on a database that does not have them yet.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClickSource } from "@/lib/click-source";
import type { LinkClick } from "@/lib/supabase";
import { supabase } from "@/lib/supabase";
import { CLICK_ANALYTICS_COLUMNS } from "@/lib/click-columns";
import { describeBotReason } from "@/lib/bot-detection";
import { getAnalyticsTimeZone, isSupportedTimeZone, toAnalyticsDateKey } from "@/lib/analytics-time";
import {
  SUPABASE_PAGE_SIZE,
  countClicksPerLink,
  isMissingFunctionError,
} from "@/lib/supabase-pagination";

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

export type ReportFilters = {
  /** Exact creator_username; "" = clicks that carry no creator. */
  creator?: string;
  submission?: string;
  country?: string;
  state?: string;
  city?: string;
  device?: string;
  browser?: string;
};

export type ReportQuery = {
  /** Owner: the links to report on. Shared report: empty = every link of the project. */
  linkIds: string[];
  /** Inclusive calendar days ("YYYY-MM-DD") in timeZone. null start = all time, null end = today. */
  startDate: string | null;
  endDate: string | null;
  timeZone: string;
  humanOnly: boolean;
  filters?: ReportFilters;
};

export type CountRow = { label: string; clicks: number };

export type ClickReport = {
  /** The range actually used (all time resolved to first click … today). */
  range: { startDate: string; endDate: string; timeZone: string };
  /** After the bot switch and dimension filters. */
  totals: {
    clicks: number;
    uniqueVisitors: number;
    /** True when uniqueVisitors is a sampled estimate (very large ranges). */
    uniqueVisitorsApprox: boolean;
    firstClickAt: string | null;
    lastClickAt: string | null;
  };
  /** Same range and filters, every traffic type: what "Hide bots" hides. */
  traffic: {
    total: number;
    human: number;
    bot: number;
    datacenter: number;
    suspicious: number;
    /** Why non-human clicks were flagged, most common first (top 6). */
    reasons: CountRow[];
  };
  /** Same-length period immediately before the range; null for all time. */
  previous: { clicks: number } | null;
  /** Ascending; only days that have clicks (the UI fills the gaps). */
  series: { date: string; clicks: number }[];
  /** Most clicks first; creator "" = no creator in the URL. Top 2,000. */
  creators: { creator: string; clicks: number; lastClickAt: string | null }[];
  creatorCount: number;
  links: { linkId: string; clicks: number }[];
  countries: CountRow[];
  states: { state: string; country: string; clicks: number }[];
  /** Top 1,000. */
  cities: { city: string; state: string; country: string; clicks: number }[];
  cityCount: number;
  devices: CountRow[];
  browsers: CountRow[];
  operatingSystems: CountRow[];
  /** label "" = direct / unknown. */
  referrers: CountRow[];
  submissions: CountRow[];
  /** Ignores range, filters and the bot switch. */
  allTime: { clicks: number; firstClickAt: string | null; lastClickAt: string | null };
  meta: { source: "rollup" | "raw" | "legacy" };
};

export type LinkStats = {
  clicks: number;
  humanClicks: number;
  lastClickAt: string | null;
  lastHumanClickAt: string | null;
  /** Daily clicks, oldest → newest, aligned with LinkStatsResult.trendDates. */
  trend: number[];
  humanTrend: number[];
};
export type LinkStatsResult = { trendDates: string[]; byLink: Record<string, LinkStats> };

export type ClickLogQuery = {
  /** One link. */
  linkId?: string;
  /**
   * Several links (at most CLICK_LOG_MAX_LINK_IDS through the public API),
   * read as one newest-first list with one cursor. Used with or instead of
   * linkId.
   */
  linkIds?: string[];
  filters?: ReportFilters;
  humanOnly?: boolean;
  /** Inclusive ISO lower bound / exclusive upper bound on clicked_at. */
  from?: string | null;
  to?: string | null;
  /** Opaque cursor from the previous page. */
  cursor?: string | null;
  /** 1–500, default 100. */
  limit?: number;
};
export type ClickLogPage = { rows: LinkClick[]; nextCursor: string | null };

// ---------------------------------------------------------------------------
// Limits (the SQL functions use the same list sizes)
// ---------------------------------------------------------------------------

export const REPORT_FILTER_KEYS = [
  "creator",
  "submission",
  "country",
  "state",
  "city",
  "device",
  "browser",
] as const;

type FilterKey = (typeof REPORT_FILTER_KEYS)[number];

const FILTER_COLUMNS: Record<FilterKey, keyof LinkClick> = {
  creator: "creator_username",
  submission: "submission_number",
  country: "country",
  state: "state",
  city: "city",
  device: "device_type",
  browser: "browser",
};

/** Most raw rows the fallback (and the old public clicks response) will load. */
export const LEGACY_CLICK_ROW_CAP = 50_000;

export const CLICK_LOG_DEFAULT_LIMIT = 100;
export const CLICK_LOG_MAX_LIMIT = 500;
/**
 * Most links one click-log request may name. The links' clicks come back
 * merged on the server under one cursor, so reading many links costs about
 * one request per page of rows rather than one per link.
 */
export const CLICK_LOG_MAX_LINK_IDS = 100;

const TOP_CREATORS = 2000;
const TOP_STATES = 500;
const TOP_CITIES = 1000;
const TOP_REFERRERS = 200;
const TOP_REASONS = 6;

const LINK_STATS_CHUNK = 500;
const LINK_STATS_DEFAULT_TREND_DAYS = 14;
const LINK_STATS_MAX_TREND_DAYS = 90;

/** Link ids per `in (...)` filter, so the request URL stays short. */
const LINK_ID_IN_CHUNK = 80;

/**
 * A cursor lists the ids already returned at its timestamp. Beyond this many
 * rows on one timestamp it switches to "ids below the last one" instead, so
 * neither the cursor nor the request can grow without bound.
 */
const MAX_CURSOR_IDS = 100;
/** Rows per request when loading in bulk: stays within PostgREST's max rows. */
const BULK_PAGE_SIZE = SUPABASE_PAGE_SIZE - MAX_CURSOR_IDS - 1;

/** How long a missing SQL function is remembered before the RPC is tried again. */
const RPC_RETRY_AFTER_MS = 5 * 60 * 1000;

const REPORT_TOO_LARGE_MESSAGE =
  "This report covers too many clicks to load at once. Choose a shorter date range and try again.";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

type DbError = { code?: string; message?: string };

function errorWith<T extends object>(message: string, extra: T): Error & T {
  return Object.assign(new Error(message), extra);
}

/** Postgres cancelled the statement because it ran past the role's time limit. */
function isStatementTimeout(error: unknown): boolean {
  return (error as DbError | null)?.code === "57014";
}

function reportTooLargeError(): Error & { code: "REPORT_TOO_LARGE" } {
  return errorWith(REPORT_TOO_LARGE_MESSAGE, { code: "REPORT_TOO_LARGE" as const });
}

function invalidCursorError(): Error & { code: "INVALID_CURSOR" } {
  return errorWith("Invalid cursor", { code: "INVALID_CURSOR" as const });
}

/** supabase-js reports an aborted request as an ordinary error; rethrow it as an abort. */
function throwIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  const error = new Error("The request was aborted");
  error.name = "AbortError";
  throw error;
}

const rpcMissingUntil = new Map<string, number>();

function isRpcKnownMissing(name: string): boolean {
  const until = rpcMissingUntil.get(name);
  if (until === undefined) return false;
  if (Date.now() < until) return true;
  rpcMissingUntil.delete(name);
  return false;
}

function rememberRpcMissing(name: string): void {
  rpcMissingUntil.set(name, Date.now() + RPC_RETRY_AFTER_MS);
}

// ---------------------------------------------------------------------------
// Calendar days and time zones
// ---------------------------------------------------------------------------

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** "YYYY-MM-DD" → UTC midnight of that calendar date; throws on anything else. */
function dateKeyToUtcMs(key: string): number {
  const match = DATE_KEY.exec(key);
  if (match) {
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const ms = Date.UTC(year, month - 1, day);
    const date = new Date(ms);
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return ms;
    }
  }
  throw new RangeError(`Invalid date "${key}" (expected YYYY-MM-DD)`);
}

function utcMsToDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDays(key: string, days: number): string {
  return utcMsToDateKey(dateKeyToUtcMs(key) + days * DAY_MS);
}

const wallClockFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The zone itself when it is an IANA name or "UTC", otherwise "UTC" (as the
 * SQL function does for names it does not know). UTC offsets ("+05:30") are
 * refused: Postgres would read them with the sign inverted.
 */
function resolveTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return "UTC";
  if (wallClockFormatters.has(timeZone)) return timeZone;
  if (!isSupportedTimeZone(timeZone)) return "UTC";
  try {
    wallClockFormatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** Wall clock minus UTC at an instant, in milliseconds. `timeZone` must be resolved. */
function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const fields: Record<string, number> = {};
  for (const part of wallClockFormatters.get(timeZone)!.formatToParts(new Date(instantMs))) {
    if (part.type !== "literal") fields[part.type] = Number(part.value);
  }
  const wall = Date.UTC(
    fields.year,
    fields.month - 1,
    fields.day,
    fields.hour,
    fields.minute,
    fields.second
  );
  return wall - Math.floor(instantMs / 1000) * 1000;
}

/**
 * The first instant of a calendar day in a zone. Local midnight is found from
 * the UTC offsets in force around it, so a day that starts on a DST change is
 * exact; when the clocks jump over midnight the day starts at the jump.
 */
function startOfDayMs(dateKey: string, timeZone: string): number {
  const wall = dateKeyToUtcMs(dateKey);
  const guess = wall - zoneOffsetMs(wall, timeZone);
  const candidates = [
    ...new Set([
      guess,
      wall - zoneOffsetMs(guess - 3 * HOUR_MS, timeZone),
      wall - zoneOffsetMs(guess, timeZone),
      wall - zoneOffsetMs(guess + 3 * HOUR_MS, timeZone),
    ]),
  ];
  const midnights = candidates.filter((t) => t + zoneOffsetMs(t, timeZone) === wall);
  if (midnights.length > 0) return Math.min(...midnights);

  let before = Math.min(...candidates);
  let after = Math.max(...candidates);
  while (after - before > 1000) {
    const middle = Math.floor((before + after) / 2000) * 1000;
    if (middle + zoneOffsetMs(middle, timeZone) >= wall) after = middle;
    else before = middle;
  }
  return after;
}

/** Calendar days in a zone → [from, to) ISO instants (to = start of the day after endDate). */
export function dayRangeToInstants(
  startDate: string | null,
  endDate: string | null,
  timeZone: string
): { from: string | null; to: string | null } {
  const zone = resolveTimeZone(timeZone);
  return {
    from: startDate === null ? null : new Date(startOfDayMs(startDate, zone)).toISOString(),
    to:
      endDate === null
        ? null
        : new Date(startOfDayMs(addDays(endDate, 1), zone)).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// The reference implementation: a report from rows held in memory
// ---------------------------------------------------------------------------

/** The filters that are set, as [key, value] pairs. */
function activeFilters(filters: ReportFilters | undefined): [FilterKey, string][] {
  const active: [FilterKey, string][] = [];
  for (const key of REPORT_FILTER_KEYS) {
    const value = filters?.[key];
    if (typeof value === "string") active.push([key, value]);
  }
  return active;
}

/** Exact match; "" matches a missing value. */
function matchesFilters(click: LinkClick, filters: [FilterKey, string][]): boolean {
  for (const [key, value] of filters) {
    if (((click[FILTER_COLUMNS[key]] as string | null | undefined) ?? "") !== value) return false;
  }
  return true;
}

/** The first `length` characters of a value; "" when it is missing. */
function left(value: string | null | undefined, length: number): string {
  if (!value) return "";
  return value.length <= length ? value : Array.from(value).slice(0, length).join("");
}

/**
 * Host of the referring page, lower-cased, without a leading "www."; "" when
 * there is none or it is not a URL. The same rule as linkto_referrer_host().
 */
function referrerHost(referrer: string | null | undefined): string {
  if (!referrer) return "";
  const match = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/(?:[^/?#\\]*@)?(\[[^\]]*\]|[^:/?#\\]*)/.exec(
    referrer.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, "")
  );
  return match ? left(match[1].toLowerCase().replace(/^www\./, ""), 120) : "";
}

function increment(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

/** Unicode code point order (what the database's byte-order sort gives). */
function compareText(a: string, b: string): number {
  if (a === b) return 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const x = a.codePointAt(i)!;
    const y = b.codePointAt(i)!;
    if (x !== y) return x - y;
  }
  return a.length - b.length;
}

const UNIT_SEPARATOR = "\u001f";

/** Entries of a counter, most clicks first, then by label parts ascending. */
function ranked(counts: Map<string, number>): { parts: string[]; clicks: number }[] {
  return [...counts]
    .map(([key, clicks]) => ({ parts: key.split(UNIT_SEPARATOR), clicks }))
    .sort((a, b) => {
      if (a.clicks !== b.clicks) return b.clicks - a.clicks;
      for (let i = 0; i < a.parts.length; i++) {
        const order = compareText(a.parts[i], b.parts[i] ?? "");
        if (order !== 0) return order;
      }
      return 0;
    });
}

/**
 * Bot reasons that read the same once described ("Burst: 5 clicks in 60s",
 * "Burst: 6 clicks in 60s" …) merged under the label of their largest row, so
 * one kind of reason cannot fill every top slot before the client groups them.
 */
function mergeSameReasons(counts: Map<string, number>): Map<string, number> {
  const groups = new Map<string, { label: string; top: number; clicks: number }>();
  for (const [label, clicks] of counts) {
    const key = describeBotReason(label);
    const group = groups.get(key);
    if (!group) groups.set(key, { label, top: clicks, clicks });
    else {
      group.clicks += clicks;
      if (clicks > group.top || (clicks === group.top && compareText(label, group.label) < 0)) {
        group.label = label;
        group.top = clicks;
      }
    }
  }
  return new Map([...groups.values()].map((group) => [group.label, group.clicks]));
}

function countRows(counts: Map<string, number>, keep = Infinity): CountRow[] {
  const rows = ranked(counts).map(({ parts, clicks }) => ({ label: parts[0], clicks }));
  return rows.length > keep ? rows.slice(0, keep) : rows;
}

/** Earliest and latest of the timestamps seen, kept as the original strings. */
class TimeSpan {
  first: string | null = null;
  last: string | null = null;
  private firstMs = Infinity;
  private lastMs = -Infinity;

  add(at: string, ms: number): void {
    if (ms < this.firstMs || (ms === this.firstMs && at < (this.first ?? ""))) {
      this.first = at;
      this.firstMs = ms;
    }
    if (ms > this.lastMs || (ms === this.lastMs && at > (this.last ?? ""))) {
      this.last = at;
      this.lastMs = ms;
    }
  }
}

type BuildOptions = {
  now?: Date;
  truncated?: boolean;
  /** Set by the loader when `clicks` only holds the rows of the range. */
  previous?: ClickReport["previous"];
  allTime?: ClickReport["allTime"];
};

function buildReport(clicks: LinkClick[], query: ReportQuery, options: BuildOptions): ClickReport {
  const timeZone = resolveTimeZone(query.timeZone);
  const filters = activeFilters(query.filters);
  const linkIds = query.linkIds.length > 0 ? new Set(query.linkIds) : null;
  const scoped = linkIds ? clicks.filter((click) => linkIds.has(click.link_id)) : clicks;

  // Parsed once; NaN for a click without a usable timestamp (it belongs to no day).
  const times = scoped.map((click) => (click.clicked_at ? Date.parse(click.clicked_at) : NaN));

  let allTime = options.allTime;
  if (!allTime) {
    const span = new TimeSpan();
    scoped.forEach((click, i) => {
      if (!Number.isNaN(times[i])) span.add(click.clicked_at, times[i]);
    });
    allTime = { clicks: scoped.length, firstClickAt: span.first, lastClickAt: span.last };
  }

  const today = toAnalyticsDateKey(options.now ?? new Date(), timeZone);
  const endDate = query.endDate ?? today;
  let startDate =
    query.startDate ??
    (allTime.firstClickAt ? toAnalyticsDateKey(allTime.firstClickAt, timeZone) : today);
  if (query.startDate === null && startDate > endDate) startDate = endDate;

  const fromMs = startOfDayMs(startDate, timeZone);
  const toMs = startOfDayMs(addDays(endDate, 1), timeZone);
  const rangeDays = Math.round((dateKeyToUtcMs(endDate) - dateKeyToUtcMs(startDate)) / DAY_MS) + 1;
  const previousFromMs =
    query.startDate === null ? null : startOfDayMs(addDays(startDate, -rangeDays), timeZone);

  const traffic = { total: 0, human: 0, bot: 0, datacenter: 0, suspicious: 0 };
  const reasons = new Map<string, number>();
  let previousClicks = 0;

  let total = 0;
  const span = new TimeSpan();
  const visitors = new Set<string>();
  let clicksWithoutVisitor = 0;
  const series = new Map<string, number>();
  const creators = new Map<string, { clicks: number; span: TimeSpan }>();
  const links = new Map<string, number>();
  const countries = new Map<string, number>();
  const states = new Map<string, number>();
  const cities = new Map<string, number>();
  const devices = new Map<string, number>();
  const browsers = new Map<string, number>();
  const operatingSystems = new Map<string, number>();
  const referrers = new Map<string, number>();
  const submissions = new Map<string, number>();

  scoped.forEach((click, i) => {
    const at = times[i];
    if (Number.isNaN(at) || !matchesFilters(click, filters)) return;

    const trafficType = click.traffic_type || "human";
    const isHuman = trafficType === "human";
    const counted = !query.humanOnly || isHuman;

    if (previousFromMs !== null && at >= previousFromMs && at < fromMs && counted) {
      previousClicks += 1;
    }
    if (at < fromMs || at >= toMs) return;

    traffic.total += 1;
    if (trafficType in traffic) traffic[trafficType] += 1;
    if (!isHuman) increment(reasons, left(click.bot_reason, 160) || "Unclassified");
    if (!counted) return;

    total += 1;
    span.add(click.clicked_at, at);
    if (click.visitor_hash) visitors.add(click.visitor_hash);
    else clicksWithoutVisitor += 1;
    increment(series, toAnalyticsDateKey(click.clicked_at, timeZone));
    increment(links, click.link_id);

    const creator = left(click.creator_username, 160);
    let creatorEntry = creators.get(creator);
    if (!creatorEntry) {
      creatorEntry = { clicks: 0, span: new TimeSpan() };
      creators.set(creator, creatorEntry);
    }
    creatorEntry.clicks += 1;
    creatorEntry.span.add(click.clicked_at, at);

    const city = left(click.city, 80);
    const state = left(click.state, 80);
    const country = left(click.country, 80);
    if (country) increment(countries, country);
    if (state) increment(states, state + UNIT_SEPARATOR + country);
    if (city) increment(cities, city + UNIT_SEPARATOR + state + UNIT_SEPARATOR + country);

    const device = left(click.device_type, 40);
    const browser = left(click.browser, 40);
    const os = left(click.os, 40);
    if (device) increment(devices, device);
    if (browser) increment(browsers, browser);
    if (os) increment(operatingSystems, os);

    increment(referrers, referrerHost(click.referrer));
    const submission = left(click.submission_number, 40);
    if (submission) increment(submissions, submission);
  });

  const creatorRows = [...creators]
    .map(([creator, entry]) => ({
      creator,
      clicks: entry.clicks,
      lastClickAt: entry.span.last,
    }))
    .sort((a, b) => b.clicks - a.clicks || compareText(a.creator, b.creator));

  return {
    range: { startDate, endDate, timeZone },
    totals: {
      clicks: total,
      uniqueVisitors: visitors.size + clicksWithoutVisitor,
      uniqueVisitorsApprox: options.truncated === true,
      firstClickAt: span.first,
      lastClickAt: span.last,
    },
    traffic: { ...traffic, reasons: countRows(mergeSameReasons(reasons), TOP_REASONS) },
    previous:
      options.previous !== undefined
        ? options.previous
        : previousFromMs === null
          ? null
          : { clicks: previousClicks },
    series: [...series]
      .map(([date, clicks]) => ({ date, clicks }))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
    creators: creatorRows.slice(0, TOP_CREATORS),
    creatorCount: creators.size - (creators.has("") ? 1 : 0),
    links: countRows(links).map(({ label, clicks }) => ({ linkId: label, clicks })),
    countries: countRows(countries),
    states: ranked(states)
      .slice(0, TOP_STATES)
      .map(({ parts, clicks }) => ({ state: parts[0], country: parts[1], clicks })),
    cities: ranked(cities)
      .slice(0, TOP_CITIES)
      .map(({ parts, clicks }) => ({
        city: parts[0],
        state: parts[1],
        country: parts[2],
        clicks,
      })),
    cityCount: cities.size,
    devices: countRows(devices),
    browsers: countRows(browsers),
    operatingSystems: countRows(operatingSystems),
    referrers: countRows(referrers, TOP_REFERRERS),
    submissions: countRows(submissions),
    allTime,
    meta: { source: "legacy" },
  };
}

/**
 * Aggregates rows held in memory into a ClickReport (meta.source "legacy").
 * This is the reference for every number in the contract: the SQL function
 * returns the same values for the same rows. `clicks` are all the clicks of
 * the links (the range, the previous period and allTime are all cut from it);
 * an empty query.linkIds means every row passed in.
 */
export function buildReportFromClicks(
  clicks: LinkClick[],
  query: ReportQuery,
  options?: { now?: Date; truncated?: boolean }
): ClickReport {
  return buildReport(clicks, query, { now: options?.now, truncated: options?.truncated });
}

// ---------------------------------------------------------------------------
// Normalising what the database (or the public API) sent
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function record(value: unknown): Json {
  return isRecord(value) ? value : {};
}

function records(value: unknown): Json[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/** bigint and numeric columns can arrive as strings. Anything unusable is 0. */
function toCount(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function toText(value: unknown): string {
  if (typeof value === "string") return value;
  return typeof value === "number" ? String(value) : "";
}

function toTime(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function toDateKey(value: unknown): string | null {
  return typeof value === "string" && DATE_KEY.test(value) ? value : null;
}

function toCountRows(value: unknown): CountRow[] {
  return records(value).map((row) => ({ label: toText(row.label), clicks: toCount(row.clicks) }));
}

/** A ClickReport from whatever came back: every field present and of the right type. */
function normalizeClickReport(payload: unknown, query: ReportQuery): ClickReport {
  const raw = record(payload);
  const range = record(raw.range);
  const totals = record(raw.totals);
  const traffic = record(raw.traffic);
  const allTime = record(raw.allTime);
  const source = record(raw.meta).source;

  const timeZone = toText(range.timeZone) || resolveTimeZone(query.timeZone);
  const today = toAnalyticsDateKey(new Date(), timeZone);
  const endDate = toDateKey(range.endDate) ?? query.endDate ?? today;
  const startDate = toDateKey(range.startDate) ?? query.startDate ?? endDate;

  const creators = records(raw.creators).map((row) => ({
    creator: toText(row.creator),
    clicks: toCount(row.clicks),
    lastClickAt: toTime(row.lastClickAt),
  }));
  const cities = records(raw.cities).map((row) => ({
    city: toText(row.city),
    state: toText(row.state),
    country: toText(row.country),
    clicks: toCount(row.clicks),
  }));

  return {
    range: { startDate, endDate, timeZone },
    totals: {
      clicks: toCount(totals.clicks),
      uniqueVisitors: toCount(totals.uniqueVisitors),
      uniqueVisitorsApprox: totals.uniqueVisitorsApprox === true,
      firstClickAt: toTime(totals.firstClickAt),
      lastClickAt: toTime(totals.lastClickAt),
    },
    traffic: {
      total: toCount(traffic.total),
      human: toCount(traffic.human),
      bot: toCount(traffic.bot),
      datacenter: toCount(traffic.datacenter),
      suspicious: toCount(traffic.suspicious),
      reasons: toCountRows(traffic.reasons),
    },
    previous: isRecord(raw.previous) ? { clicks: toCount(raw.previous.clicks) } : null,
    series: records(raw.series)
      .map((row) => ({ date: toText(row.date), clicks: toCount(row.clicks) }))
      .filter((row) => DATE_KEY.test(row.date)),
    creators,
    creatorCount:
      raw.creatorCount === undefined || raw.creatorCount === null
        ? creators.filter((row) => row.creator !== "").length
        : toCount(raw.creatorCount),
    links: records(raw.links).map((row) => ({
      linkId: toText(row.linkId),
      clicks: toCount(row.clicks),
    })),
    countries: toCountRows(raw.countries),
    states: records(raw.states).map((row) => ({
      state: toText(row.state),
      country: toText(row.country),
      clicks: toCount(row.clicks),
    })),
    cities,
    cityCount:
      raw.cityCount === undefined || raw.cityCount === null
        ? cities.length
        : toCount(raw.cityCount),
    devices: toCountRows(raw.devices),
    browsers: toCountRows(raw.browsers),
    operatingSystems: toCountRows(raw.operatingSystems),
    referrers: toCountRows(raw.referrers),
    submissions: toCountRows(raw.submissions),
    allTime: {
      clicks: toCount(allTime.clicks),
      firstClickAt: toTime(allTime.firstClickAt),
      lastClickAt: toTime(allTime.lastClickAt),
    },
    meta: { source: source === "rollup" || source === "legacy" ? source : "raw" },
  };
}

// ---------------------------------------------------------------------------
// Raw rows: keyset pagination
// ---------------------------------------------------------------------------

type ClickScope = {
  linkIds: string[];
  filters: [FilterKey, string][];
  humanOnly: boolean;
  /** Inclusive lower / exclusive upper bound on clicked_at. */
  from: string | null;
  to: string | null;
};

type QueryResult<T> = { data: T | null; error: DbError | null; count?: number | null };

function clicksQuery(
  client: SupabaseClient,
  scope: ClickScope,
  columns: string,
  options?: { count: "exact"; head: true }
) {
  let query = client.from("link_clicks").select(columns, options);
  query =
    scope.linkIds.length === 1
      ? query.eq("link_id", scope.linkIds[0])
      : query.in("link_id", scope.linkIds);
  for (const [key, value] of scope.filters) {
    const column = FILTER_COLUMNS[key];
    query = value === "" ? query.is(column, null) : query.eq(column, value);
  }
  if (scope.humanOnly) query = query.eq("traffic_type", "human");
  if (scope.from) query = query.gte("clicked_at", scope.from);
  if (scope.to) query = query.lt("clicked_at", scope.to);
  return query;
}

async function rowsOf(
  request: PromiseLike<QueryResult<unknown>>,
  signal: AbortSignal | undefined
): Promise<LinkClick[]> {
  const { data, error } = await request;
  throwIfAborted(signal);
  if (error) throw error;
  return (data as LinkClick[] | null) ?? [];
}

async function countOf(
  request: PromiseLike<QueryResult<unknown>>,
  signal: AbortSignal | undefined
): Promise<number> {
  const { count, error } = await request;
  throwIfAborted(signal);
  if (error) throw error;
  return count ?? 0;
}

function withSignal<T extends { abortSignal(signal: AbortSignal): unknown }>(
  request: T,
  signal: AbortSignal | undefined
): T {
  return signal ? (request.abortSignal(signal) as T) : request;
}

/**
 * Where the next page starts: the last row's timestamp plus either the ids
 * already returned at that timestamp, or (for a very large group on one
 * timestamp) the id below which the group continues.
 */
type Cursor = { at: string; ids: string[] } | { at: string; below: string };

const CURSOR_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INSTANT_PARTS =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-](\d{2})(?::?(\d{2}))?)?$/;

/**
 * True for an ISO 8601 timestamp ("2026-12-02T18:31:07.429+00:00", also with
 * a space, without seconds or without an offset) whose fields are a real
 * calendar day and time in years 0001-9999, so Postgres can read it.
 * Date.parse alone is not enough: it rolls 2026-02-30 over to 2 March.
 */
export function isRealTimestamp(value: string): boolean {
  const match = INSTANT_PARTS.exec(value);
  if (!match) return false;
  const [year, month, day, hour, minute] = match.slice(1, 6).map(Number);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  const daysInMonth = new Date(Date.UTC(2000, month, 0)).getUTCDate();
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  if (day > (month === 2 && !leap ? 28 : daysInMonth)) return false;
  if (match[8] !== undefined) {
    const offsetMinutes = match[9] === undefined ? 0 : Number(match[9]);
    if (Number(match[8]) > 15 || offsetMinutes > 59) return false;
  }
  return true;
}

function encodeCursor(cursor: Cursor): string {
  const json = JSON.stringify(
    "ids" in cursor ? { t: cursor.at, i: cursor.ids } : { t: cursor.at, b: cursor.below }
  );
  return btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeCursor(encoded: string): Cursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    throw invalidCursorError();
  }
  if (isRecord(parsed) && typeof parsed.t === "string" && isRealTimestamp(parsed.t)) {
    if (typeof parsed.b === "string" && CURSOR_ID.test(parsed.b) && parsed.i === undefined) {
      return { at: parsed.t, below: parsed.b };
    }
    if (
      Array.isArray(parsed.i) &&
      parsed.i.length > 0 &&
      parsed.i.length <= MAX_CURSOR_IDS &&
      parsed.i.every((id) => typeof id === "string" && CURSOR_ID.test(id)) &&
      parsed.b === undefined
    ) {
      return { at: parsed.t, ids: parsed.i as string[] };
    }
  }
  throw invalidCursorError();
}

/** The cursor that continues after `rows`, the page that `previous` produced. */
function cursorAfter(rows: LinkClick[], previous: Cursor | null): Cursor {
  const last = rows[rows.length - 1];
  const at = last.clicked_at;
  if (previous && "below" in previous && previous.at === at) return { at, below: last.id };

  const ids = rows.filter((row) => row.clicked_at === at).map((row) => row.id);
  if (previous && "ids" in previous && previous.at === at) ids.unshift(...previous.ids);
  return ids.length > MAX_CURSOR_IDS ? { at, below: last.id } : { at, ids };
}

/**
 * One page, newest first (clicked_at desc, id desc), exact when rows share a
 * timestamp. `limit` + MAX_CURSOR_IDS + 1 must fit in one PostgREST response.
 */
async function fetchClickPage(
  client: SupabaseClient,
  scope: ClickScope,
  cursor: Cursor | null,
  limit: number,
  signal: AbortSignal | undefined
): Promise<{ rows: LinkClick[]; next: Cursor | null }> {
  const newestFirst = (query: ReturnType<typeof clicksQuery>, count: number) =>
    withSignal(
      query
        .order("clicked_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(count),
      signal
    );

  if (cursor && "below" in cursor) {
    // The rest of the rows on the cursor's timestamp, then everything older.
    const sameInstant = await rowsOf(
      newestFirst(
        clicksQuery(client, scope, CLICK_ANALYTICS_COLUMNS)
          .eq("clicked_at", cursor.at)
          .lt("id", cursor.below),
        limit + 1
      ),
      signal
    );
    if (sameInstant.length > limit) {
      const rows = sameInstant.slice(0, limit);
      return { rows, next: cursorAfter(rows, cursor) };
    }
    const room = limit - sameInstant.length;
    const older = await rowsOf(
      newestFirst(
        clicksQuery(client, scope, CLICK_ANALYTICS_COLUMNS).lt("clicked_at", cursor.at),
        room + 1
      ),
      signal
    );
    const rows = [...sameInstant, ...older.slice(0, room)];
    return { rows, next: older.length > room ? cursorAfter(rows, cursor) : null };
  }

  let query = clicksQuery(client, scope, CLICK_ANALYTICS_COLUMNS);
  if (cursor) query = query.lte("clicked_at", cursor.at);
  const fetched = await rowsOf(
    newestFirst(query, limit + (cursor ? cursor.ids.length : 0) + 1),
    signal
  );
  const alreadyReturned = new Set(cursor ? cursor.ids : []);
  const fresh = cursor ? fetched.filter((row) => !alreadyReturned.has(row.id)) : fetched;
  const rows = fresh.slice(0, limit);
  return { rows, next: fresh.length > limit ? cursorAfter(rows, cursor) : null };
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return CLICK_LOG_DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), CLICK_LOG_MAX_LIMIT);
}

/** The links a click-log query names (linkId and linkIds), without repeats. */
export function clickLogLinkIds(query: Pick<ClickLogQuery, "linkId" | "linkIds">): string[] {
  const ids = [...(query.linkId ? [query.linkId] : []), ...(query.linkIds ?? [])];
  return [...new Set(ids)];
}

function newestFirstOrder(a: LinkClick, b: LinkClick): number {
  const difference = Date.parse(b.clicked_at) - Date.parse(a.clicked_at);
  if (difference !== 0) return difference;
  if (a.clicked_at !== b.clicked_at) return a.clicked_at < b.clicked_at ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * One page over any number of links. Up to LINK_ID_IN_CHUNK links are one
 * query; more are read a chunk at a time with the same cursor and merged. The
 * cursor marks a place in the one (clicked_at desc, id desc) order, so it
 * means the same in every chunk, and the newest `limit` rows overall are
 * among the newest `limit` of each chunk.
 */
async function fetchMergedClickPage(
  client: SupabaseClient,
  scope: ClickScope,
  cursor: Cursor | null,
  limit: number,
  signal: AbortSignal | undefined
): Promise<{ rows: LinkClick[]; next: Cursor | null }> {
  if (scope.linkIds.length <= LINK_ID_IN_CHUNK) {
    return fetchClickPage(client, scope, cursor, limit, signal);
  }
  const pages: { rows: LinkClick[]; next: Cursor | null }[] = [];
  for (let i = 0; i < scope.linkIds.length; i += LINK_ID_IN_CHUNK) {
    const chunk = { ...scope, linkIds: scope.linkIds.slice(i, i + LINK_ID_IN_CHUNK) };
    pages.push(await fetchClickPage(client, chunk, cursor, limit, signal));
  }
  const merged = pages.flatMap((page) => page.rows).sort(newestFirstOrder);
  const rows = merged.slice(0, limit);
  const more = merged.length > limit || pages.some((page) => page.next !== null);
  return { rows, next: more && rows.length > 0 ? cursorAfter(rows, cursor) : null };
}

/** loadClickLog for a given client (the signed-in owner's, or the service role's). */
export async function loadClickLogWithClient(
  client: SupabaseClient,
  query: ClickLogQuery,
  options?: { signal?: AbortSignal }
): Promise<ClickLogPage> {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  const linkIds = clickLogLinkIds(query);
  if (linkIds.length === 0) return { rows: [], nextCursor: null };
  const scope: ClickScope = {
    linkIds,
    filters: activeFilters(query.filters),
    humanOnly: query.humanOnly === true,
    from: query.from ?? null,
    to: query.to ?? null,
  };
  const { rows, next } = await fetchMergedClickPage(
    client,
    scope,
    cursor,
    clampLimit(query.limit),
    options?.signal
  );
  return { rows, nextCursor: next ? encodeCursor(next) : null };
}

async function loadNewestClicks(
  client: SupabaseClient,
  scope: ClickScope,
  cap: number,
  signal: AbortSignal | undefined
): Promise<{ rows: LinkClick[]; truncated: boolean }> {
  const chunks: { rows: LinkClick[]; truncated: boolean }[] = [];
  for (let i = 0; i < scope.linkIds.length; i += LINK_ID_IN_CHUNK) {
    const chunkScope = { ...scope, linkIds: scope.linkIds.slice(i, i + LINK_ID_IN_CHUNK) };
    const rows: LinkClick[] = [];
    let cursor: Cursor | null = null;
    let truncated = false;
    while (true) {
      const room = cap - rows.length;
      const page = await fetchClickPage(
        client,
        chunkScope,
        cursor,
        Math.min(BULK_PAGE_SIZE, room),
        signal
      );
      rows.push(...page.rows);
      if (!page.next) break;
      if (rows.length >= cap) {
        truncated = true;
        break;
      }
      cursor = page.next;
    }
    chunks.push({ rows, truncated });
  }
  if (chunks.length === 1) return chunks[0];

  // Several id chunks: keep only the stretch of time every chunk covers fully.
  let rows = chunks.flatMap((chunk) => chunk.rows).sort(newestFirstOrder);
  let truncated = false;
  for (const chunk of chunks) {
    if (!chunk.truncated) continue;
    truncated = true;
    const oldestLoaded = Date.parse(chunk.rows[chunk.rows.length - 1].clicked_at);
    rows = rows.filter((row) => Date.parse(row.clicked_at) >= oldestLoaded);
  }
  if (rows.length > cap) {
    rows = rows.slice(0, cap);
    truncated = true;
  }
  return { rows, truncated };
}

/**
 * The newest clicks of some links, newest first, at most `cap` rows
 * (LEGACY_CLICK_ROW_CAP by default). `truncated` tells that older ones exist.
 */
export async function loadNewestClicksWithClient(
  client: SupabaseClient,
  query: { linkIds: string[]; filters?: ReportFilters; cap?: number },
  options?: { signal?: AbortSignal }
): Promise<{ rows: LinkClick[]; truncated: boolean }> {
  if (query.linkIds.length === 0) return { rows: [], truncated: false };
  const cap = Math.min(
    Math.max(Math.trunc(query.cap ?? LEGACY_CLICK_ROW_CAP), 1),
    LEGACY_CLICK_ROW_CAP
  );
  return loadNewestClicks(
    client,
    {
      linkIds: query.linkIds,
      filters: activeFilters(query.filters),
      humanOnly: false,
      from: null,
      to: null,
    },
    cap,
    options?.signal
  );
}

// ---------------------------------------------------------------------------
// The report
// ---------------------------------------------------------------------------

/** The report built from raw rows, for a database without click_report(). */
async function loadLegacyReport(
  client: SupabaseClient,
  query: ReportQuery,
  signal: AbortSignal | undefined
): Promise<ClickReport> {
  const timeZone = resolveTimeZone(query.timeZone);
  const linkIds = [...new Set(query.linkIds)];
  const everything: ClickScope = { linkIds: [], filters: [], humanOnly: false, from: null, to: null };

  const idChunks: string[][] = [];
  for (let i = 0; i < linkIds.length; i += LINK_ID_IN_CHUNK) {
    idChunks.push(linkIds.slice(i, i + LINK_ID_IN_CHUNK));
  }

  // All time: an exact count, and the first and the last click.
  const allTime: ClickReport["allTime"] = { clicks: 0, firstClickAt: null, lastClickAt: null };
  const allTimeSpan = new TimeSpan();
  for (const ids of idChunks) {
    const scope = { ...everything, linkIds: ids };
    const edge = (ascending: boolean) =>
      rowsOf(
        withSignal(
          clicksQuery(client, scope, "clicked_at").order("clicked_at", { ascending }).limit(1),
          signal
        ),
        signal
      );
    const [count, first, last] = await Promise.all([
      countOf(
        withSignal(clicksQuery(client, scope, "id", { count: "exact", head: true }), signal),
        signal
      ),
      edge(true),
      edge(false),
    ]);
    allTime.clicks += count;
    for (const row of [...first, ...last]) {
      if (row.clicked_at) allTimeSpan.add(row.clicked_at, Date.parse(row.clicked_at));
    }
  }
  allTime.firstClickAt = allTimeSpan.first;
  allTime.lastClickAt = allTimeSpan.last;

  // The range actually used (all time = first click … today).
  const today = toAnalyticsDateKey(new Date(), timeZone);
  const endDate = query.endDate ?? today;
  let startDate =
    query.startDate ??
    (allTime.firstClickAt ? toAnalyticsDateKey(allTime.firstClickAt, timeZone) : today);
  if (query.startDate === null && startDate > endDate) startDate = endDate;
  const { from, to } = dayRangeToInstants(startDate, endDate, timeZone);
  const filters = activeFilters(query.filters);

  // Rows of the range, every traffic type (the traffic summary needs them).
  const { rows, truncated } =
    linkIds.length === 0
      ? { rows: [], truncated: false }
      : await loadNewestClicks(
          client,
          { linkIds, filters, humanOnly: false, from, to },
          LEGACY_CLICK_ROW_CAP,
          signal
        );

  // The period before: only its size is needed.
  let previous: ClickReport["previous"] = null;
  if (query.startDate !== null) {
    const rangeDays =
      Math.round((dateKeyToUtcMs(endDate) - dateKeyToUtcMs(startDate)) / DAY_MS) + 1;
    const previousFrom = dayRangeToInstants(addDays(startDate, -rangeDays), null, timeZone).from;
    previous = { clicks: 0 };
    if (previousFrom !== null && previousFrom < from!) {
      for (const ids of idChunks) {
        previous.clicks += await countOf(
          withSignal(
            clicksQuery(
              client,
              { linkIds: ids, filters, humanOnly: query.humanOnly, from: previousFrom, to: from },
              "id",
              { count: "exact", head: true }
            ),
            signal
          ),
          signal
        );
      }
    }
  }

  return buildReport(
    rows,
    { ...query, linkIds, startDate, endDate, timeZone },
    { truncated, previous, allTime }
  );
}

/**
 * loadClickReport for a given client: the signed-in owner's (row level
 * security applies) or the service role's (a shared report whose links were
 * already checked against the project).
 */
export async function loadClickReportWithClient(
  client: SupabaseClient,
  query: ReportQuery,
  options?: { signal?: AbortSignal }
): Promise<ClickReport> {
  const signal = options?.signal;
  try {
    if (!isRpcKnownMissing("click_report")) {
      const filters: ReportFilters = {};
      for (const [key, value] of activeFilters(query.filters)) filters[key] = value;

      const { data, error } = await withSignal(
        client.rpc("click_report", {
          p_link_ids: query.linkIds,
          p_start: query.startDate,
          p_end: query.endDate,
          p_tz: resolveTimeZone(query.timeZone),
          p_human_only: query.humanOnly,
          p_filters: filters,
        }),
        signal
      );
      throwIfAborted(signal);
      if (!error) {
        const payload: unknown = Array.isArray(data) ? data[0] : data;
        if (!isRecord(payload)) throw new Error("click_report returned no report");
        return normalizeClickReport(payload, query);
      }
      if (!isMissingFunctionError(error)) throw error;
      rememberRpcMissing("click_report");
    }
    return await loadLegacyReport(client, query, signal);
  } catch (error) {
    if (isStatementTimeout(error)) throw reportTooLargeError();
    throw error;
  }
}

function publicHeaders(accessToken: string | null): HeadersInit | undefined {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
}

/**
 * A failed public request: `status` is the HTTP status, `code` the API's error
 * code if any, and `retryAfterSeconds` the Retry-After of a 429.
 */
async function publicRequestError(
  response: Response,
  what: string
): Promise<Error & { status: number; code?: string; retryAfterSeconds?: number }> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON: the status is all there is.
  }
  const code = isRecord(body) && typeof body.code === "string" ? body.code : undefined;
  if (code === "REPORT_TOO_LARGE") {
    return errorWith(REPORT_TOO_LARGE_MESSAGE, { status: response.status, code });
  }
  const retryAfter = Number(response.headers.get("Retry-After"));
  return errorWith(`Failed to load ${what} (${response.status})`, {
    status: response.status,
    ...(code ? { code } : {}),
    ...(response.status === 429 && Number.isFinite(retryAfter) && retryAfter >= 0
      ? { retryAfterSeconds: retryAfter }
      : {}),
  });
}

function appendFilters(params: URLSearchParams, filters: ReportFilters | undefined): void {
  const active = activeFilters(filters);
  if (active.length > 0) params.set("filters", JSON.stringify(Object.fromEntries(active)));
}

/** Signed-in owner (RLS) or a shared report (through /api/public/projects, password-checked). */
export async function loadClickReport(
  source: ClickSource,
  query: ReportQuery,
  options?: { signal?: AbortSignal }
): Promise<ClickReport> {
  if (source.kind === "owner") return loadClickReportWithClient(supabase, query, options);

  const params = new URLSearchParams();
  for (const linkId of query.linkIds) params.append("link_id", linkId);
  if (query.startDate) params.set("start", query.startDate);
  if (query.endDate) params.set("end", query.endDate);
  params.set("tz", resolveTimeZone(query.timeZone));
  if (query.humanOnly) params.set("human", "1");
  appendFilters(params, query.filters);

  const response = await fetch(
    `/api/public/projects/${encodeURIComponent(source.projectSlug)}/report?${params}`,
    { headers: publicHeaders(source.accessToken), cache: "no-store", signal: options?.signal }
  );
  if (!response.ok) throw await publicRequestError(response, "report");
  return normalizeClickReport(await response.json(), query);
}

// ---------------------------------------------------------------------------
// The click log
// ---------------------------------------------------------------------------

/** Newest-first page of raw clicks (keyset pagination, never OFFSET). */
export async function loadClickLog(
  source: ClickSource,
  query: ClickLogQuery,
  options?: { signal?: AbortSignal }
): Promise<ClickLogPage> {
  if (source.kind === "owner") return loadClickLogWithClient(supabase, query, options);

  const params = new URLSearchParams();
  for (const linkId of clickLogLinkIds(query)) params.append("link_id", linkId);
  params.set("limit", String(clampLimit(query.limit)));
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.humanOnly) params.set("human", "1");
  appendFilters(params, query.filters);

  const response = await fetch(
    `/api/public/projects/${encodeURIComponent(source.projectSlug)}/clicks?${params}`,
    { headers: publicHeaders(source.accessToken), cache: "no-store", signal: options?.signal }
  );
  if (!response.ok) throw await publicRequestError(response, "clicks");
  const body = record(await response.json());
  return {
    rows: Array.isArray(body.rows) ? (body.rows as LinkClick[]) : [],
    nextCursor: typeof body.nextCursor === "string" && body.nextCursor ? body.nextCursor : null,
  };
}

// ---------------------------------------------------------------------------
// Per-link totals and trends
// ---------------------------------------------------------------------------

function clampTrendDays(trendDays: number | undefined): number {
  if (trendDays === undefined || !Number.isFinite(trendDays)) return LINK_STATS_DEFAULT_TREND_DAYS;
  return Math.min(Math.max(Math.trunc(trendDays), 1), LINK_STATS_MAX_TREND_DAYS);
}

function consecutiveDates(firstDate: string, days: number): string[] {
  return Array.from({ length: days }, (_, i) => addDays(firstDate, i));
}

function emptyLinkStats(trendDays: number): LinkStats {
  return {
    clicks: 0,
    humanClicks: 0,
    lastClickAt: null,
    lastHumanClickAt: null,
    trend: new Array<number>(trendDays).fill(0),
    humanTrend: new Array<number>(trendDays).fill(0),
  };
}

/** A daily array from the database, moved onto the dates the result uses. */
function alignTrend(values: unknown, offsetDays: number, trendDays: number): number[] {
  const source = Array.isArray(values) ? values : [];
  return Array.from({ length: trendDays }, (_, i) => toCount(source[i - offsetDays]));
}

/** Totals, last click and a daily trend per link. Links without clicks are present with zeros. */
export async function loadLinkStats(
  client: SupabaseClient,
  linkIds: string[],
  options?: { trendDays?: number }
): Promise<LinkStatsResult> {
  const trendDays = clampTrendDays(options?.trendDays);
  const ids = [...new Set(linkIds)];
  const byLink: Record<string, LinkStats> = {};
  for (const id of ids) byLink[id] = emptyLinkStats(trendDays);

  // Without the function there are no trends: the dates end today for the viewer.
  const fallbackDates = () =>
    consecutiveDates(
      addDays(toAnalyticsDateKey(new Date(), getAnalyticsTimeZone()), -(trendDays - 1)),
      trendDays
    );
  if (ids.length === 0) return { trendDates: fallbackDates(), byLink };

  if (!isRpcKnownMissing("link_click_stats_summary")) {
    let firstDate: string | null = null;
    let missing = false;
    for (let i = 0; i < ids.length && !missing; i += LINK_STATS_CHUNK) {
      const { data, error } = await client.rpc("link_click_stats_summary", {
        p_link_ids: ids.slice(i, i + LINK_STATS_CHUNK),
        p_trend_days: trendDays,
      });
      if (error) {
        if (!isMissingFunctionError(error)) throw error;
        missing = true;
        break;
      }
      for (const row of records(data)) {
        const id = toText(row.link_id);
        if (!(id in byLink)) continue;
        // Chunks answered on either side of midnight start on different days.
        const rowStart = toDateKey(row.trend_start);
        firstDate ??= rowStart;
        const offsetDays =
          rowStart && firstDate
            ? Math.round((dateKeyToUtcMs(rowStart) - dateKeyToUtcMs(firstDate)) / DAY_MS)
            : 0;
        byLink[id] = {
          clicks: toCount(row.clicks),
          humanClicks: toCount(row.human_clicks),
          lastClickAt: toTime(row.last_click_at),
          lastHumanClickAt: toTime(row.last_human_click_at),
          trend: alignTrend(row.trend, offsetDays, trendDays),
          humanTrend: alignTrend(row.human_trend, offsetDays, trendDays),
        };
      }
    }
    if (!missing) {
      return {
        trendDates: firstDate ? consecutiveDates(firstDate, trendDays) : fallbackDates(),
        byLink,
      };
    }
    rememberRpcMissing("link_click_stats_summary");
    for (const id of ids) byLink[id] = emptyLinkStats(trendDays);
  }

  const [total, human] = await Promise.all([
    countClicksPerLink(client, ids),
    countClicksPerLink(client, ids, { humanOnly: true }),
  ]);
  for (const id of ids) {
    byLink[id].clicks = total[id] ?? 0;
    byLink[id].humanClicks = human[id] ?? 0;
  }
  return { trendDates: fallbackDates(), byLink };
}
