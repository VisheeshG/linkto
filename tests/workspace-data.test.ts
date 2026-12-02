import { describe, expect, it } from "vitest";
import type { Brand, Project } from "@/lib/supabase";
import type { LinkStats, LinkStatsResult } from "@/lib/click-report";
import {
  WORKSPACE_TREND_DAYS,
  WORKSPACE_WINDOW_DAYS,
  activityTime,
  buildProjectRows,
  clicksLabel,
  escapeLike,
  filterProjectRows,
  firstNameOf,
  laterOf,
  metricsForLink,
  nameTaken,
  onboardingState,
  pickMetrics,
  slugProblem,
  sortProjectRows,
  summarizeWorkspace,
  topProjects,
  type WorkspaceLink,
} from "@/components/dashboard/workspace-data";

const brand = (id: string, name: string): Brand => ({
  id,
  user_id: "u1",
  name,
  slug: name.toLowerCase().replace(/\s+/g, "-"),
  description: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
});

const project = (id: string, name: string, brandId: string | null, createdAt = "2026-06-01T00:00:00Z"): Project => ({
  id,
  user_id: "u1",
  brand_id: brandId,
  name,
  description: null,
  slug: id,
  created_at: createdAt,
  updated_at: createdAt,
});

const link = (id: string, projectId: string): WorkspaceLink => ({
  id,
  project_id: projectId,
  link_title: id,
  platform: "youtube",
  short_code: id,
  created_at: "2026-06-01T00:00:00Z",
  updated_at: "2026-06-01T00:00:00Z",
  expires_at: null,
});

/** A 60-day trend that is zero except for the given positions (0 = oldest, 59 = today). */
const trend = (values: Record<number, number>): number[] => {
  const days = new Array<number>(WORKSPACE_TREND_DAYS).fill(0);
  for (const [index, value] of Object.entries(values)) days[Number(index)] = value;
  return days;
};

const stats = (overrides: Partial<LinkStats>): LinkStats => ({
  clicks: 0,
  humanClicks: 0,
  lastClickAt: null,
  lastHumanClickAt: null,
  trend: trend({}),
  humanTrend: trend({}),
  ...overrides,
});

const dates = Array.from({ length: WORKSPACE_TREND_DAYS }, (_, i) => {
  const day = new Date(Date.UTC(2026, 9, 3 + i));
  return day.toISOString().slice(0, 10);
});

describe("metricsForLink", () => {
  it("splits a 60-day trend into this window and the one before", () => {
    const metrics = metricsForLink(500, trend({ 0: 5, 29: 7, 30: 11, 58: 3, 59: 2 }), "2026-12-01T05:00:00Z");
    expect(metrics.clicks).toBe(500);
    expect(metrics.prev30).toBe(12);
    expect(metrics.last30).toBe(16);
    expect(metrics.today).toBe(2);
    expect(metrics.yesterday).toBe(3);
    expect(metrics.trend).toHaveLength(WORKSPACE_WINDOW_DAYS);
    expect(metrics.trend[0]).toBe(11);
    expect(metrics.trend[29]).toBe(2);
    expect(metrics.activeLinks).toBe(1);
    expect(metrics.lastClickAt).toBe("2026-12-01T05:00:00Z");
  });

  it("pads a short trend at the old end and never invents a previous window", () => {
    const metrics = metricsForLink(9, [4, 5], null);
    expect(metrics.last30).toBe(9);
    expect(metrics.prev30).toBe(0);
    expect(metrics.today).toBe(5);
    expect(metrics.yesterday).toBe(4);
    expect(metrics.trend).toHaveLength(WORKSPACE_WINDOW_DAYS);
    expect(metrics.trend.slice(0, 28).every((value) => value === 0)).toBe(true);
  });

  it("treats junk values as zero and an idle link as inactive", () => {
    const metrics = metricsForLink(Number.NaN, [Number.NaN, -3, 0], null);
    expect(metrics.clicks).toBe(0);
    expect(metrics.last30).toBe(0);
    expect(metrics.activeLinks).toBe(0);
  });
});

describe("laterOf", () => {
  it("returns the later instant and tolerates missing values", () => {
    expect(laterOf(null, null)).toBeNull();
    expect(laterOf("2026-01-01T00:00:00Z", null)).toBe("2026-01-01T00:00:00Z");
    expect(laterOf(null, "2026-01-01T00:00:00Z")).toBe("2026-01-01T00:00:00Z");
    expect(laterOf("2026-01-01T00:00:00Z", "2026-01-02T00:00:00+05:30")).toBe("2026-01-02T00:00:00+05:30");
  });
});

describe("summarizeWorkspace", () => {
  const brands = [brand("b1", "Acme"), brand("b2", "Kite")];
  const projects = [
    project("p1", "Shred", "b1"),
    project("p2", "Protein", "b1"),
    project("p3", "Newsletter", null),
    project("p4", "Orphan", "gone"),
  ];
  const links = [link("l1", "p1"), link("l2", "p1"), link("l3", "p2"), link("l4", "p3"), link("l5", "p4"), link("x", "unknown")];
  const result: LinkStatsResult = {
    trendDates: dates,
    byLink: {
      l1: stats({
        clicks: 100,
        humanClicks: 80,
        lastClickAt: "2026-12-01T06:00:00Z",
        lastHumanClickAt: "2026-11-30T06:00:00Z",
        trend: trend({ 10: 20, 40: 30, 59: 4 }),
        humanTrend: trend({ 10: 15, 40: 25, 59: 3 }),
      }),
      l2: stats({
        clicks: 10,
        humanClicks: 10,
        lastClickAt: "2026-10-20T06:00:00Z",
        lastHumanClickAt: "2026-10-20T06:00:00Z",
        trend: trend({ 17: 10 }),
        humanTrend: trend({ 17: 10 }),
      }),
      l3: stats({
        clicks: 50,
        humanClicks: 40,
        lastClickAt: "2026-11-30T12:00:00Z",
        lastHumanClickAt: "2026-11-30T12:00:00Z",
        trend: trend({ 58: 50 }),
        humanTrend: trend({ 58: 40 }),
      }),
      l4: stats({ clicks: 7, humanClicks: 0, lastClickAt: "2026-12-01T01:00:00Z", trend: trend({ 59: 7 }) }),
      x: stats({ clicks: 999, humanClicks: 999, trend: trend({ 59: 999 }), humanTrend: trend({ 59: 999 }) }),
    },
  };
  const summary = summarizeWorkspace({ brands, projects, links, stats: result });

  it("adds links up per project", () => {
    expect(summary.byProject.p1.links).toBe(2);
    expect(summary.byProject.p1.all.clicks).toBe(110);
    expect(summary.byProject.p1.genuine.clicks).toBe(90);
    expect(summary.byProject.p1.all.last30).toBe(34);
    expect(summary.byProject.p1.all.prev30).toBe(30);
    expect(summary.byProject.p1.genuine.last30).toBe(28);
    expect(summary.byProject.p1.genuine.prev30).toBe(25);
    expect(summary.byProject.p1.all.today).toBe(4);
    expect(summary.byProject.p1.all.activeLinks).toBe(1);
    expect(summary.byProject.p1.all.lastClickAt).toBe("2026-12-01T06:00:00Z");
    expect(summary.byProject.p1.genuine.lastClickAt).toBe("2026-11-30T06:00:00Z");
    expect(summary.byProject.p1.all.trend[10]).toBe(30);
  });

  it("rolls projects up into their brand and counts a brand's projects", () => {
    expect(summary.byBrand.b1.projects).toBe(2);
    expect(summary.byBrand.b1.links).toBe(3);
    expect(summary.byBrand.b1.all.clicks).toBe(160);
    expect(summary.byBrand.b1.all.last30).toBe(84);
    expect(summary.byBrand.b1.all.yesterday).toBe(50);
    expect(summary.byBrand.b1.genuine.last30).toBe(68);
    expect(summary.byBrand.b1.all.activeLinks).toBe(2);
    expect(summary.byBrand.b2).toMatchObject({ projects: 0, links: 0 });
    expect(summary.byBrand.b2.all.clicks).toBe(0);
  });

  it("keeps a project whose brand is unknown out of every brand but in the account", () => {
    expect(summary.byBrand.gone).toBeUndefined();
    expect(summary.byProject.p4.links).toBe(1);
    expect(summary.account.links).toBe(5);
  });

  it("ignores links of projects it does not know", () => {
    expect(summary.account.all.clicks).toBe(167);
    expect(summary.account.genuine.clicks).toBe(130);
    expect(summary.account.all.today).toBe(11);
    expect(summary.account.genuine.today).toBe(3);
    expect(summary.account.projects).toBe(4);
    expect(summary.account.brands).toBe(2);
  });

  it("makes the account trend the sum of the project trends", () => {
    const fromProjects = summary.account.all.trend.map((_, day) =>
      Object.values(summary.byProject).reduce((acc, totals) => acc + totals.all.trend[day], 0)
    );
    expect(summary.account.all.trend).toEqual(fromProjects);
    expect(summary.account.all.trend.reduce((a, b) => a + b, 0)).toBe(summary.account.all.last30);
  });

  it("exposes the last 30 dates of the trend", () => {
    expect(summary.trendDates).toHaveLength(WORKSPACE_WINDOW_DAYS);
    expect(summary.trendDates[0]).toBe(dates[30]);
    expect(summary.trendDates[29]).toBe(dates[59]);
  });

  it("counts links before their stats arrive", () => {
    const loading = summarizeWorkspace({ brands, projects, links, stats: null });
    expect(loading.byProject.p1.links).toBe(2);
    expect(loading.account.links).toBe(5);
    expect(loading.account.all.clicks).toBe(0);
    expect(loading.trendDates).toEqual([]);
    expect(loading.account.all.trend).toHaveLength(WORKSPACE_WINDOW_DAYS);
  });

  it("is empty for an empty account", () => {
    const empty = summarizeWorkspace({ brands: [], projects: [], links: [] });
    expect(empty.account).toMatchObject({ links: 0, projects: 0, brands: 0 });
    expect(empty.byProject).toEqual({});
  });

  it("picks genuine or all clicks for the preference", () => {
    expect(pickMetrics(summary.byProject.p3, true).clicks).toBe(0);
    expect(pickMetrics(summary.byProject.p3, false).clicks).toBe(7);
    expect(pickMetrics(undefined, true).last30).toBe(0);
    expect(clicksLabel(true)).toBe("Genuine clicks");
    expect(clicksLabel(false)).toBe("All clicks, incl. bots");
  });
});

describe("project rows", () => {
  const brands = [brand("b1", "Acme Fitness"), brand("b2", "Kite Studio")];
  const projects = [
    project("p1", "Summer Shred", "b1", "2026-03-01T00:00:00Z"),
    project("p2", "protein launch 2", "b1", "2026-05-01T00:00:00Z"),
    project("p3", "Protein launch 10", null, "2026-04-01T00:00:00Z"),
    project("p4", "Brand new", "b2", "2026-12-01T09:00:00Z"),
    project("p5", "Never took off", null, "2026-01-01T00:00:00Z"),
  ];
  const links = [link("l1", "p1"), link("l2", "p2"), link("l3", "p3"), link("l4", "p3")];
  const summary = summarizeWorkspace({
    brands,
    projects,
    links,
    stats: {
      trendDates: dates,
      byLink: {
        l1: stats({ clicks: 50, humanClicks: 5, lastClickAt: "2026-11-01T00:00:00Z", lastHumanClickAt: "2026-10-01T00:00:00Z", trend: trend({ 40: 50 }), humanTrend: trend({ 40: 5 }) }),
        l2: stats({ clicks: 20, humanClicks: 20, lastClickAt: "2026-11-20T00:00:00Z", lastHumanClickAt: "2026-11-20T00:00:00Z", trend: trend({ 50: 20 }), humanTrend: trend({ 50: 20 }) }),
        l3: stats({ clicks: 20, humanClicks: 20, lastClickAt: "2026-11-25T00:00:00Z", lastHumanClickAt: "2026-11-25T00:00:00Z", trend: trend({ 55: 20 }), humanTrend: trend({ 55: 20 }) }),
      },
    },
  });
  const rows = buildProjectRows(projects, brands, summary, true);
  const names = (list: typeof rows) => list.map((row) => row.project.name);

  it("builds one row per project with its brand and numbers", () => {
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ links: 1, clicks30: 5, lastClickAt: "2026-10-01T00:00:00Z" });
    expect(rows[0].brand?.name).toBe("Acme Fitness");
    expect(rows[2].brand).toBeNull();
    expect(rows[2].links).toBe(2);
    expect(buildProjectRows(projects, brands, summary, false)[0].clicks30).toBe(50);
  });

  it("filters by brand, by no brand and by words in the name, slug or brand", () => {
    expect(names(filterProjectRows(rows, { brand: "b1" }))).toEqual(["Summer Shred", "protein launch 2"]);
    expect(names(filterProjectRows(rows, { brand: "none" }))).toEqual(["Protein launch 10", "Never took off"]);
    expect(names(filterProjectRows(rows, { query: "  LAUNCH protein " }))).toEqual(["protein launch 2", "Protein launch 10"]);
    expect(names(filterProjectRows(rows, { query: "kite" }))).toEqual(["Brand new"]);
    expect(names(filterProjectRows(rows, { query: "p5" }))).toEqual(["Never took off"]);
    expect(filterProjectRows(rows, { query: "launch", brand: "b2" })).toEqual([]);
    expect(filterProjectRows(rows, {})).toHaveLength(5);
  });

  it("orders by recent activity, with a brand-new project first and a dead one last", () => {
    expect(names(sortProjectRows(rows, "activity"))).toEqual([
      "Brand new",
      "Protein launch 10",
      "protein launch 2",
      "Summer Shred",
      "Never took off",
    ]);
    expect(activityTime(rows[4])).toBe(new Date("2026-01-01T00:00:00Z").getTime());
  });

  it("orders by clicks with ties by name, and by name with numbers in order", () => {
    expect(names(sortProjectRows(rows, "clicks"))).toEqual([
      "protein launch 2",
      "Protein launch 10",
      "Summer Shred",
      "Brand new",
      "Never took off",
    ]);
    expect(names(sortProjectRows(rows, "name"))).toEqual([
      "Brand new",
      "Never took off",
      "protein launch 2",
      "Protein launch 10",
      "Summer Shred",
    ]);
    expect(names(sortProjectRows(rows, "name", "desc"))[0]).toBe("Summer Shred");
  });

  it("orders by newest and by links, in either direction, without changing the input", () => {
    const before = names(rows);
    expect(names(sortProjectRows(rows, "newest"))[0]).toBe("Brand new");
    expect(names(sortProjectRows(rows, "newest", "asc"))[0]).toBe("Never took off");
    expect(names(sortProjectRows(rows, "links"))[0]).toBe("Protein launch 10");
    expect(names(rows)).toEqual(before);
  });

  it("ranks top projects and leaves out those without clicks", () => {
    expect(names(topProjects(rows))).toEqual(["protein launch 2", "Protein launch 10", "Summer Shred"]);
    expect(topProjects(rows, 1)).toHaveLength(1);
  });
});

describe("onboardingState", () => {
  it("walks from nothing to the first click", () => {
    expect(onboardingState({ projects: 0, brands: 0, links: 0, clicks: 0 })).toMatchObject({ current: "project", firstRun: true });
    expect(onboardingState({ projects: 0, brands: 1, links: 0, clicks: 0 })).toMatchObject({ current: "project", firstRun: false });
    expect(onboardingState({ projects: 1, brands: 0, links: 0, clicks: 0 })).toMatchObject({ current: "link", firstRun: false });
    expect(onboardingState({ projects: 1, brands: 0, links: 2, clicks: 0 })).toMatchObject({ current: "share" });
    const done = onboardingState({ projects: 1, brands: 0, links: 2, clicks: 1 });
    expect(done.current).toBeNull();
    expect(done.done).toEqual({ project: true, link: true, share: true });
  });
});

describe("names", () => {
  it("spots a name already in use, ignoring case, spaces and the item itself", () => {
    const items = [{ id: "a", name: "Diwali Launch" }, { id: "b", name: "Other" }];
    expect(nameTaken(items, "  diwali launch ")).toBe(true);
    expect(nameTaken(items, "Diwali Launch", "a")).toBe(false);
    expect(nameTaken(items, "Diwali")).toBe(false);
    expect(nameTaken(items, "   ")).toBe(false);
  });

  it("explains why a short name cannot be used in URLs", () => {
    expect(slugProblem("acme")).toBeNull();
    expect(slugProblem("diwali-2026")).toBeNull();
    expect(slugProblem("")).toMatch(/Enter/);
    expect(slugProblem("a")).toMatch(/at least 2/);
    expect(slugProblem("a", { allowSingle: true })).toBeNull();
    expect(slugProblem("Acme")).toMatch(/lowercase/);
    expect(slugProblem("acme--fit")).toMatch(/single hyphens/);
    expect(slugProblem("-acme")).toMatch(/hyphen at either end/);
    expect(slugProblem("a b")).toMatch(/no spaces/);
    expect(slugProblem("x".repeat(49))).toMatch(/48/);
    expect(slugProblem("dashboard", { reserved: new Set(["dashboard"]) })).toMatch(/used by Linkto/);
  });

  it("escapes LIKE wildcards", () => {
    expect(escapeLike("100% off_now\\")).toBe("100\\% off\\_now\\\\");
    expect(escapeLike("plain")).toBe("plain");
  });

  it("takes the first name for the greeting", () => {
    expect(firstNameOf("Asha Mehta")).toBe("Asha");
    expect(firstNameOf("  Ravi  ")).toBe("Ravi");
    expect(firstNameOf("")).toBeNull();
    expect(firstNameOf(undefined)).toBeNull();
  });
});
