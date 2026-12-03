// Pure derivations behind the dashboard and brand pages: per-project,
// per-brand and account totals from the cached brands, projects, links and
// link stats. No React and no network here, so it is unit-tested directly
// (tests/workspace-data.test.ts). hooks/useWorkspace.ts re-exports all of it.

import type { Brand, Project } from "@/lib/supabase";
import type { LinkStats, LinkStatsResult } from "@/lib/click-report";

/** Days of daily trend loaded per link: this window and the one before it. */
export const WORKSPACE_TREND_DAYS = 60;
/** "Last 30 days" everywhere on the dashboard, today included. */
export const WORKSPACE_WINDOW_DAYS = 30;

/** The link columns the dashboard needs (never the destination or settings). */
export type WorkspaceLink = {
  id: string;
  project_id: string;
  link_title: string;
  platform: string;
  short_code: string;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
};

export const WORKSPACE_LINK_COLUMNS =
  "id, project_id, link_title, platform, short_code, created_at, updated_at, expires_at";

/** One way of counting clicks (everything, or genuine visitors only). */
export type ClickMetrics = {
  /** All time. */
  clicks: number;
  /** The last 30 days, today included. */
  last30: number;
  /** The 30 days before those. */
  prev30: number;
  today: number;
  yesterday: number;
  /** Daily clicks for the last 30 days, oldest → newest (ends today). */
  trend: number[];
  lastClickAt: string | null;
  /** Links with at least one click in the last 30 days. */
  activeLinks: number;
};

export type Totals = {
  links: number;
  /** Every click, bots included. */
  all: ClickMetrics;
  /** Clicks classified as human. */
  genuine: ClickMetrics;
};

export type BrandTotals = Totals & { projects: number };
export type AccountTotals = Totals & { projects: number; brands: number };

export type WorkspaceSummary = {
  /** The 30 days the trends cover, "YYYY-MM-DD", oldest → newest. */
  trendDates: string[];
  byProject: Record<string, Totals>;
  byBrand: Record<string, BrandTotals>;
  account: AccountTotals;
};

const zeros = (length: number) => new Array<number>(length).fill(0);

export function emptyMetrics(): ClickMetrics {
  return {
    clicks: 0,
    last30: 0,
    prev30: 0,
    today: 0,
    yesterday: 0,
    trend: zeros(WORKSPACE_WINDOW_DAYS),
    lastClickAt: null,
    activeLinks: 0,
  };
}

export function emptyTotals(): Totals {
  return { links: 0, all: emptyMetrics(), genuine: emptyMetrics() };
}

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

const sum = (values: readonly number[]) => values.reduce((acc, value) => acc + count(value), 0);

/** The later of two ISO instants (either may be missing). */
export function laterOf(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}

/**
 * One link's numbers from its daily trend (oldest → newest, ending today).
 * The trend is expected to hold 60 days; a shorter one counts what it has.
 */
export function metricsForLink(
  total: number,
  trend: readonly number[],
  lastClickAt: string | null
): ClickMetrics {
  const days = trend.map(count);
  const recent = days.slice(-WORKSPACE_WINDOW_DAYS);
  const before = days.slice(-WORKSPACE_WINDOW_DAYS * 2, -WORKSPACE_WINDOW_DAYS);
  const last30 = sum(recent);
  return {
    clicks: count(total),
    last30,
    prev30: sum(before),
    today: recent.length > 0 ? recent[recent.length - 1] : 0,
    yesterday: recent.length > 1 ? recent[recent.length - 2] : 0,
    trend: [...zeros(WORKSPACE_WINDOW_DAYS - recent.length), ...recent],
    lastClickAt: lastClickAt ?? null,
    activeLinks: last30 > 0 ? 1 : 0,
  };
}

function addInto(target: ClickMetrics, source: ClickMetrics): void {
  target.clicks += source.clicks;
  target.last30 += source.last30;
  target.prev30 += source.prev30;
  target.today += source.today;
  target.yesterday += source.yesterday;
  target.activeLinks += source.activeLinks;
  target.lastClickAt = laterOf(target.lastClickAt, source.lastClickAt);
  for (let i = 0; i < target.trend.length; i += 1) target.trend[i] += source.trend[i] ?? 0;
}

function addLink(target: Totals, stats: LinkStats | undefined): void {
  target.links += 1;
  if (!stats) return;
  addInto(target.all, metricsForLink(stats.clicks, stats.trend, stats.lastClickAt));
  addInto(target.genuine, metricsForLink(stats.humanClicks, stats.humanTrend, stats.lastHumanClickAt));
}

/**
 * Totals per project, per brand and for the account. Links whose project is
 * not in `projects` are ignored; links without stats count as links with no
 * clicks (so link counts are right while stats are still loading).
 */
export function summarizeWorkspace(input: {
  brands: readonly Brand[];
  projects: readonly Project[];
  links: readonly WorkspaceLink[];
  stats?: LinkStatsResult | null;
}): WorkspaceSummary {
  const { brands, projects, links, stats } = input;
  const byProject: Record<string, Totals> = {};
  const byBrand: Record<string, BrandTotals> = {};
  const account: AccountTotals = { ...emptyTotals(), projects: projects.length, brands: brands.length };

  for (const brand of brands) byBrand[brand.id] = { ...emptyTotals(), projects: 0 };
  const brandOfProject = new Map<string, string | null>();
  for (const project of projects) {
    byProject[project.id] = emptyTotals();
    const brandId = project.brand_id && byBrand[project.brand_id] ? project.brand_id : null;
    brandOfProject.set(project.id, brandId);
    if (brandId) byBrand[brandId].projects += 1;
  }

  for (const link of links) {
    const project = byProject[link.project_id];
    if (!project) continue;
    const linkStats = stats?.byLink[link.id];
    addLink(project, linkStats);
    addLink(account, linkStats);
    const brandId = brandOfProject.get(link.project_id);
    if (brandId) addLink(byBrand[brandId], linkStats);
  }

  const dates = stats?.trendDates ?? [];
  return {
    trendDates: dates.slice(-WORKSPACE_WINDOW_DAYS),
    byProject,
    byBrand,
    account,
  };
}

/** The numbers to show for the "Hide bots" preference. */
export function pickMetrics(totals: Totals | undefined, hideBots: boolean): ClickMetrics {
  if (!totals) return emptyMetrics();
  return hideBots ? totals.genuine : totals.all;
}

/** How click counts are named for the preference, so no number is ambiguous. */
export function clicksLabel(hideBots: boolean): string {
  return hideBots ? "Genuine clicks" : "All clicks, incl. bots";
}

/* ------------------------------------------------------------------ */
/* Project rows: the list on the dashboard and on a brand page         */
/* ------------------------------------------------------------------ */

export type ProjectRow = {
  project: Project;
  /** null when the project has no brand (or its brand is unknown). */
  brand: Brand | null;
  links: number;
  clicks30: number;
  trend: number[];
  lastClickAt: string | null;
};

export type ProjectSort = "activity" | "clicks" | "name" | "newest" | "links";
export type SortDirection = "asc" | "desc";

/** The direction each order starts in. */
export const DEFAULT_SORT_DIRECTION: Record<ProjectSort, SortDirection> = {
  activity: "desc",
  clicks: "desc",
  name: "asc",
  newest: "desc",
  links: "desc",
};

/** "all", "none" (projects without a brand) or a brand id. */
export type BrandFilter = "all" | "none" | (string & {});

export function buildProjectRows(
  projects: readonly Project[],
  brands: readonly Brand[],
  summary: WorkspaceSummary,
  hideBots: boolean
): ProjectRow[] {
  const brandById = new Map(brands.map((brand) => [brand.id, brand]));
  return projects.map((project) => {
    const totals = summary.byProject[project.id];
    const metrics = pickMetrics(totals, hideBots);
    return {
      project,
      brand: (project.brand_id && brandById.get(project.brand_id)) || null,
      links: totals?.links ?? 0,
      clicks30: metrics.last30,
      trend: metrics.trend,
      lastClickAt: metrics.lastClickAt,
    };
  });
}

/** Every word of the query must appear in the name, the slug or the brand. */
export function filterProjectRows(
  rows: readonly ProjectRow[],
  filter: { query?: string; brand?: BrandFilter }
): ProjectRow[] {
  const words = (filter.query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const brand = filter.brand ?? "all";
  return rows.filter((row) => {
    if (brand === "none" && row.brand) return false;
    if (brand !== "all" && brand !== "none" && row.brand?.id !== brand) return false;
    if (words.length === 0) return true;
    const haystack = `${row.project.name} ${row.project.slug} ${row.brand?.name ?? ""}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

const time = (iso: string | null | undefined): number => {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

/**
 * When a project was last "alive": its last click, or the day it was created
 * when nobody has clicked yet (so a project made a minute ago leads the list
 * and one that never took off sinks).
 */
export function activityTime(row: ProjectRow): number {
  return time(row.lastClickAt) || time(row.project.created_at);
}

const byName = (a: ProjectRow, b: ProjectRow) =>
  a.project.name.localeCompare(b.project.name, "en", { sensitivity: "base", numeric: true });

/** A sorted copy. Ties fall back to the name, so the order never jumps. */
export function sortProjectRows(
  rows: readonly ProjectRow[],
  sort: ProjectSort,
  direction: SortDirection = DEFAULT_SORT_DIRECTION[sort]
): ProjectRow[] {
  const sign = direction === "asc" ? 1 : -1;
  const value = (row: ProjectRow): number => {
    switch (sort) {
      case "activity":
        return activityTime(row);
      case "clicks":
        return row.clicks30;
      case "newest":
        return time(row.project.created_at);
      case "links":
        return row.links;
      default:
        return 0;
    }
  };
  return [...rows].sort((a, b) => {
    if (sort === "name") return sign * byName(a, b) || a.project.id.localeCompare(b.project.id);
    return sign * (value(a) - value(b)) || byName(a, b) || a.project.id.localeCompare(b.project.id);
  });
}

/** Projects ranked by clicks in the last 30 days; projects without any are left out. */
export function topProjects(rows: readonly ProjectRow[], limit = 6): ProjectRow[] {
  return sortProjectRows(
    rows.filter((row) => row.clicks30 > 0),
    "clicks"
  ).slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* First steps                                                          */
/* ------------------------------------------------------------------ */

export type OnboardingStepId = "project" | "link" | "share" | "conversions";

export type OnboardingState = {
  /** The step to do next; null once the first click has arrived. */
  current: Exclude<OnboardingStepId, "conversions"> | null;
  done: Record<Exclude<OnboardingStepId, "conversions">, boolean>;
  /** Nothing exists yet: the dashboard shows only the first-run panel. */
  firstRun: boolean;
};

/**
 * Where a new account is on the way to its first tracked click. Any click
 * counts for "share" (bots included): it proves a creator's URL is out there.
 */
export function onboardingState(input: {
  projects: number;
  brands: number;
  links: number;
  clicks: number;
}): OnboardingState {
  const done = {
    project: input.projects > 0,
    link: input.links > 0,
    share: input.clicks > 0,
  };
  const current = !done.project ? "project" : !done.link ? "link" : !done.share ? "share" : null;
  return { current, done, firstRun: input.projects === 0 && input.brands === 0 };
}

/* ------------------------------------------------------------------ */
/* Names and slugs                                                      */
/* ------------------------------------------------------------------ */

/** True when another item already uses this name (ignoring case and outer spaces). */
export function nameTaken(
  items: readonly { id: string; name: string }[],
  name: string,
  exceptId?: string
): boolean {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return false;
  return items.some((item) => item.id !== exceptId && item.name.trim().toLowerCase() === wanted);
}

/**
 * Why a short name cannot be used in URLs, or null when it can. `allowSingle`
 * accepts one character (project slugs; brand slugs need two).
 */
export function slugProblem(
  slug: string,
  options: { allowSingle?: boolean; reserved?: ReadonlySet<string> } = {}
): string | null {
  if (!slug) return "Enter the short name used in URLs.";
  if (options.reserved?.has(slug)) return `“${slug}” is used by Linkto itself. Choose another.`;
  if (slug.length > 48) return "Keep it to 48 characters or fewer.";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return "Use lowercase letters, numbers and single hyphens (no spaces, no hyphen at either end).";
  }
  if (slug.length < 2 && !options.allowSingle) return "Use at least 2 characters.";
  return null;
}

/** Escapes LIKE wildcards so a name is compared literally by `ilike`. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** The first word of a full name, for the greeting. */
export function firstNameOf(fullName: unknown): string | null {
  if (typeof fullName !== "string") return null;
  const first = fullName.trim().split(/\s+/)[0];
  return first || null;
}
