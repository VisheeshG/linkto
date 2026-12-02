import { describe, expect, it } from "vitest";
import type { LinkStats, LinkStatsResult } from "@/lib/click-report";
import {
  adjustStats,
  distinctPlatforms,
  expiryState,
  filterAndSortLinks,
  idsFingerprint,
  linkIdFromSearch,
  projectKpis,
  rowStats,
  rowStatsById,
} from "@/components/project/project-data";

const days = (n: number) => Array.from({ length: n }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);

function stats(partial: Partial<LinkStats> & { trend?: number[]; humanTrend?: number[] }): LinkStats {
  return {
    clicks: 0,
    humanClicks: 0,
    lastClickAt: null,
    lastHumanClickAt: null,
    trend: [],
    humanTrend: [],
    ...partial,
  };
}

const links = [
  { id: "a", link_title: "Whey - YouTube", platform: "YouTube", created_at: "2026-10-01T00:00:00Z" },
  { id: "b", link_title: "Whey - Instagram", platform: "Instagram", created_at: "2026-10-03T00:00:00Z" },
  { id: "c", link_title: "Bar 10 - Newsletter", platform: "newsletter", created_at: "2026-10-02T00:00:00Z" },
  { id: "d", link_title: "Bar 2 - Newsletter", platform: "Newsletter", created_at: "2026-10-02T00:00:00Z" },
];

const trendA = Array.from({ length: 14 }, (_, i) => i + 1); // 1..14
const result: LinkStatsResult = {
  trendDates: days(14),
  byLink: {
    a: stats({ clicks: 120, humanClicks: 100, lastClickAt: "2026-11-14T10:00:00Z", lastHumanClickAt: "2026-11-14T09:00:00Z", trend: trendA.map((v) => v + 1), humanTrend: trendA }),
    b: stats({ clicks: 40, humanClicks: 30, lastClickAt: "2026-11-14T11:00:00Z", lastHumanClickAt: "2026-11-13T09:00:00Z", trend: new Array(14).fill(2), humanTrend: new Array(14).fill(1) }),
    c: stats({ clicks: 5, humanClicks: 0, lastClickAt: "2026-11-01T00:00:00Z", trend: new Array(14).fill(0), humanTrend: new Array(14).fill(0) }),
  },
};

describe("rowStats", () => {
  it("picks genuine or all clicks", () => {
    expect(rowStats(result.byLink.a, true)).toMatchObject({ clicks: 100, allClicks: 120, lastClickAt: "2026-11-14T09:00:00Z" });
    expect(rowStats(result.byLink.a, false)).toMatchObject({ clicks: 120, allClicks: 120, lastClickAt: "2026-11-14T10:00:00Z" });
    expect(rowStats(undefined, true)).toEqual({ clicks: 0, allClicks: 0, lastClickAt: null, trend: [] });
  });

  it("covers every link, missing ones as zero, and nothing while loading", () => {
    const rows = rowStatsById(links, result, true)!;
    expect(Object.keys(rows)).toEqual(["a", "b", "c", "d"]);
    expect(rows.d.clicks).toBe(0);
    expect(rowStatsById(links, undefined, true)).toBeUndefined();
  });
});

describe("projectKpis", () => {
  it("adds up totals, the trend and the two 7-day windows", () => {
    const kpis = projectKpis(links, result, true);
    expect(kpis.clicks).toBe(130);
    expect(kpis.allClicks).toBe(165);
    expect(kpis.trend).toHaveLength(14);
    expect(kpis.trend[0]).toBe(1 + 1 + 0);
    // last 7 genuine: a = 8..14 (77) + b = 7 × 1; previous 7: a = 1..7 (28) + 7
    expect(kpis.last7).toBe(84);
    expect(kpis.prev7).toBe(35);
    expect(kpis.links).toBe(4);
    expect(kpis.platforms).toBe(3);
    expect(kpis.lastClickAt).toBe("2026-11-14T09:00:00Z");
    expect(kpis.lastClickLinkId).toBe("a");
  });

  it("uses all clicks when bots are shown", () => {
    const kpis = projectKpis(links, result, false);
    expect(kpis.clicks).toBe(165);
    expect(kpis.lastClickLinkId).toBe("b");
  });

  it("is empty but well formed without stats or links", () => {
    expect(projectKpis([], undefined, true)).toMatchObject({ clicks: 0, last7: 0, prev7: 0, links: 0, platforms: 0, lastClickAt: null });
  });
});

describe("distinctPlatforms", () => {
  it("counts platforms once regardless of case", () => {
    expect(distinctPlatforms(links)).toEqual(["Instagram", "newsletter", "YouTube"]);
  });
});

describe("filterAndSortLinks", () => {
  const rows = rowStatsById(links, result, true);
  const ids = (list: { id: string }[]) => list.map((l) => l.id);

  it("sorts by clicks, then newest", () => {
    expect(ids(filterAndSortLinks(links, { query: "", platform: null, sort: "clicks", stats: rows }))).toEqual(["a", "b", "c", "d"]);
  });

  it("sorts by recent activity with never-clicked links last", () => {
    expect(ids(filterAndSortLinks(links, { query: "", platform: null, sort: "recent", stats: rows }))).toEqual(["a", "b", "c", "d"]);
    const all = rowStatsById(links, result, false);
    expect(ids(filterAndSortLinks(links, { query: "", platform: null, sort: "recent", stats: all }))).toEqual(["b", "a", "c", "d"]);
  });

  it("sorts by newest and by name with numbers in order", () => {
    expect(ids(filterAndSortLinks(links, { query: "", platform: null, sort: "newest" }))).toEqual(["b", "c", "d", "a"]);
    expect(ids(filterAndSortLinks(links, { query: "", platform: null, sort: "name" }))).toEqual(["d", "c", "b", "a"]);
  });

  it("filters by title and platform", () => {
    expect(ids(filterAndSortLinks(links, { query: "whey", platform: null, sort: "newest" }))).toEqual(["b", "a"]);
    expect(ids(filterAndSortLinks(links, { query: "", platform: "Newsletter", sort: "name" }))).toEqual(["d", "c"]);
    expect(filterAndSortLinks(links, { query: "nothing", platform: null, sort: "clicks" })).toEqual([]);
  });
});

describe("expiryState", () => {
  const now = new Date("2026-12-02T12:00:00Z").getTime();
  it("names expired, soon and later expiries", () => {
    expect(expiryState(null, now)).toBeNull();
    expect(expiryState("garbage", now)).toBeNull();
    expect(expiryState("2026-12-01T00:00:00Z", now)).toEqual({ kind: "expired", label: "Expired" });
    expect(expiryState("2026-12-12T10:00:00Z", now)).toEqual({ kind: "soon", label: "Expires 12 Dec" });
    expect(expiryState("2027-01-20T10:00:00Z", now)).toEqual({ kind: "later", label: "Expires 20 Jan 2027" });
    expect(expiryState(new Date(now + 60 * 60 * 1000).toISOString(), now)?.label).toMatch(/^Expires (today|tomorrow)$/);
    const noonTomorrow = new Date(now);
    noonTomorrow.setDate(noonTomorrow.getDate() + 1);
    expect(expiryState(noonTomorrow.toISOString(), now)).toEqual({ kind: "soon", label: "Expires tomorrow" });
  });
});

describe("adjustStats", () => {
  it("adds zero rows for new links and drops deleted ones", () => {
    const next = adjustStats(result, { add: ["n"], remove: ["c"] })!;
    expect(next.byLink.n).toMatchObject({ clicks: 0, humanClicks: 0 });
    expect(next.byLink.n.trend).toHaveLength(14);
    expect(next.byLink.c).toBeUndefined();
    expect(result.byLink.c).toBeDefined();
    expect(adjustStats(undefined, { add: ["n"] })).toBeUndefined();
  });
});

describe("idsFingerprint", () => {
  it("does not depend on order and changes with the set", () => {
    expect(idsFingerprint(["a", "b"])).toBe(idsFingerprint(["b", "a"]));
    expect(idsFingerprint(["a", "b"])).not.toBe(idsFingerprint(["a", "c"]));
    expect(idsFingerprint([])).toBe("0:" + (0x811c9dc5).toString(36));
  });
});

describe("linkIdFromSearch", () => {
  const id = "00000000-0000-4000-8000-0000000d0101";
  it("reads ?link_id= and the older bare ?<uuid>", () => {
    expect(linkIdFromSearch(new URLSearchParams(`link_id=${id}`))).toBe(id);
    expect(linkIdFromSearch(new URLSearchParams(id))).toBe(id);
    expect(linkIdFromSearch(new URLSearchParams(`tab=links&${id}`))).toBe(id);
    expect(linkIdFromSearch(new URLSearchParams("tab=analytics"))).toBeNull();
    expect(linkIdFromSearch(new URLSearchParams("new"))).toBeNull();
  });
});
