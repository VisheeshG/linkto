// Pure helpers for the project page: per-link numbers, the KPI row, and the
// search / sort / platform filter of the link list. No React, no network.

import type { LinkStats, LinkStatsResult } from "@/lib/click-report";
import type { Link } from "@/lib/supabase";
import { matchesTitleQuery } from "@/lib/search";

/** Days of daily clicks the project page loads per link (sparklines, KPI trend, 7-day comparison). */
export const PROJECT_TREND_DAYS = 30;

export type LinkSort = "clicks" | "recent" | "newest" | "name";

export const LINK_SORT_LABELS: Record<LinkSort, string> = {
  clicks: "Most clicks",
  recent: "Recent activity",
  newest: "Newest",
  name: "Name",
};

/** What one link row shows, already counted the way the viewer asked (genuine or all). */
export type LinkRowStats = {
  clicks: number;
  /** Clicks including bots (for "of N incl. bots" hints). */
  allClicks: number;
  lastClickAt: string | null;
  /** Daily clicks, oldest → newest. */
  trend: number[];
};

export function rowStats(stats: LinkStats | undefined, hideBots: boolean): LinkRowStats {
  if (!stats) return { clicks: 0, allClicks: 0, lastClickAt: null, trend: [] };
  return {
    clicks: hideBots ? stats.humanClicks : stats.clicks,
    allClicks: stats.clicks,
    lastClickAt: hideBots ? stats.lastHumanClickAt : stats.lastClickAt,
    trend: hideBots ? stats.humanTrend : stats.trend,
  };
}

export function rowStatsById(
  links: readonly Pick<Link, "id">[],
  result: LinkStatsResult | undefined,
  hideBots: boolean
): Record<string, LinkRowStats> | undefined {
  if (!result) return undefined;
  const out: Record<string, LinkRowStats> = {};
  for (const link of links) out[link.id] = rowStats(result.byLink[link.id], hideBots);
  return out;
}

export type ProjectKpis = {
  /** All time, genuine or all as asked. */
  clicks: number;
  /** All time including bots. */
  allClicks: number;
  /** Daily totals across links for the trend window, oldest → newest. */
  trend: number[];
  /** The last 7 days of the trend (today included) and the 7 before them. */
  last7: number;
  prev7: number;
  links: number;
  platforms: number;
  lastClickAt: string | null;
  /** The link that was clicked last. */
  lastClickLinkId: string | null;
};

const time = (iso: string | null | undefined) => {
  const value = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(value) ? -Infinity : value;
};

export function distinctPlatforms(links: readonly Pick<Link, "platform">[]): string[] {
  const seen = new Map<string, string>();
  for (const link of links) {
    const name = link.platform.trim();
    const key = name.toLowerCase();
    if (name && !seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function projectKpis(
  links: readonly Pick<Link, "id" | "platform">[],
  result: LinkStatsResult | undefined,
  hideBots: boolean
): ProjectKpis {
  const days = result?.trendDates.length ?? 0;
  const trend = new Array<number>(days).fill(0);
  let clicks = 0;
  let allClicks = 0;
  let lastClickAt: string | null = null;
  let lastClickLinkId: string | null = null;
  for (const link of links) {
    const stats = rowStats(result?.byLink[link.id], hideBots);
    clicks += stats.clicks;
    allClicks += stats.allClicks;
    stats.trend.forEach((value, i) => {
      if (i < days) trend[i] += value;
    });
    if (stats.lastClickAt && time(stats.lastClickAt) > time(lastClickAt)) {
      lastClickAt = stats.lastClickAt;
      lastClickLinkId = link.id;
    }
  }
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  return {
    clicks,
    allClicks,
    trend,
    last7: sum(trend.slice(-7)),
    prev7: days >= 14 ? sum(trend.slice(-14, -7)) : 0,
    links: links.length,
    platforms: distinctPlatforms(links).length,
    lastClickAt,
    lastClickLinkId,
  };
}

/**
 * The rows to show: title search, platform filter (case-insensitive) and the
 * chosen order. Ties fall back to newest first, then title, so the order is
 * stable between refreshes.
 */
export function filterAndSortLinks<T extends Pick<Link, "id" | "link_title" | "platform" | "created_at">>(
  links: readonly T[],
  options: { query: string; platform: string | null; sort: LinkSort; stats?: Record<string, LinkRowStats> }
): T[] {
  const platform = options.platform?.trim().toLowerCase() || null;
  const matching = links.filter(
    (link) =>
      matchesTitleQuery(options.query, link.link_title) &&
      (!platform || link.platform.trim().toLowerCase() === platform)
  );
  const stats = options.stats;
  const byNewest = (a: T, b: T) => time(b.created_at) - time(a.created_at) || a.link_title.localeCompare(b.link_title);
  const compare: Record<LinkSort, (a: T, b: T) => number> = {
    clicks: (a, b) => (stats?.[b.id]?.clicks ?? 0) - (stats?.[a.id]?.clicks ?? 0) || byNewest(a, b),
    recent: (a, b) => time(stats?.[b.id]?.lastClickAt) - time(stats?.[a.id]?.lastClickAt) || byNewest(a, b),
    newest: byNewest,
    name: (a, b) =>
      a.link_title.localeCompare(b.link_title, undefined, { numeric: true, sensitivity: "base" }) || byNewest(a, b),
  };
  return [...matching].sort(compare[options.sort]);
}

export type ExpiryState =
  | { kind: "expired"; label: string }
  | { kind: "soon" | "later"; label: string }
  | null;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Expiry within this many days is shown as a warning. */
export const EXPIRY_WARNING_DAYS = 14;

/** "Expired", or "Expires 12 Dec" (a warning when it is close). */
export function expiryState(expiresAt: string | null | undefined, now = Date.now()): ExpiryState {
  if (!expiresAt) return null;
  const at = new Date(expiresAt).getTime();
  if (Number.isNaN(at)) return null;
  if (at <= now) return { kind: "expired", label: "Expired" };
  const kind = at - now <= EXPIRY_WARNING_DAYS * DAY_MS ? "soon" : "later";
  const day = (value: number) => new Date(value).toDateString();
  if (day(at) === day(now)) return { kind, label: "Expires today" };
  if (day(at) === day(now + DAY_MS)) return { kind, label: "Expires tomorrow" };
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  const date = new Date(at).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  });
  return { kind, label: `Expires ${date}` };
}

/** Stats with links added or removed, so the totals change at once (new links have no clicks). */
export function adjustStats(
  result: LinkStatsResult | undefined,
  change: { add?: string[]; remove?: string[] }
): LinkStatsResult | undefined {
  if (!result) return result;
  const byLink = { ...result.byLink };
  for (const id of change.remove ?? []) delete byLink[id];
  const days = result.trendDates.length;
  for (const id of change.add ?? []) {
    byLink[id] ??= {
      clicks: 0,
      humanClicks: 0,
      lastClickAt: null,
      lastHumanClickAt: null,
      trend: new Array<number>(days).fill(0),
      humanTrend: new Array<number>(days).fill(0),
    };
  }
  return { ...result, byLink };
}

/** A short, stable stand-in for a list of ids in a cache key. */
export function idsFingerprint(ids: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const id of [...ids].sort()) {
    for (let i = 0; i < id.length; i += 1) {
      hash ^= id.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    hash ^= 0x2c;
    hash = Math.imul(hash, 0x01000193);
  }
  return `${ids.length}:${(hash >>> 0).toString(36)}`;
}

/**
 * The link a project URL asks for: `?link_id=<id>`, or the older bare
 * `?<uuid>` form (a single key with no value).
 */
export function linkIdFromSearch(params: URLSearchParams): string | null {
  const direct = params.get("link_id");
  if (direct) return direct;
  for (const [key, value] of params.entries()) {
    if (value === "" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) return key;
  }
  return null;
}

/** SWR keys of the project page. */
export const projectKeys = {
  project: (userId: string, projectId: string) => ["project", userId, projectId] as const,
  brand: (brandId: string) => ["project-brand", brandId] as const,
  links: (projectId: string) => ["project-links", projectId] as const,
  stats: (projectId: string, linksFingerprint: string) => ["project-link-stats", projectId, linksFingerprint] as const,
};
