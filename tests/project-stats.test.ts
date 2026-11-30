import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Row } from "./helpers/fake-supabase";

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (...args: unknown[]) => (db.client as { from: (...a: unknown[]) => unknown }).from(...args),
    rpc: (...args: unknown[]) => (db.client as { rpc: (...a: unknown[]) => unknown }).rpc(...args),
  },
}));

import { fetchStatsForProjectIds, fetchStatsMapForProjectIds } from "@/lib/project-stats";

/** Project "big" has 1,100 links, "small" has 3, "empty" has none. */
function links(): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < 1100; i++) {
    rows.push({ id: `big-${String(i).padStart(4, "0")}`, project_id: "big", link_title: "x".repeat(50) });
  }
  for (let i = 0; i < 3; i++) rows.push({ id: `small-${i}`, project_id: "small", link_title: "y" });
  rows.push({ id: "other-0", project_id: "someone-else", link_title: "z" });
  return rows;
}

/** Every "big" link has 2 clicks (1 human); small-0 has 7 (5 human); the rest none. */
function clicksOf(id: string, humanOnly: boolean): number {
  if (id.startsWith("big-")) return humanOnly ? 1 : 2;
  if (id === "small-0") return humanOnly ? 5 : 7;
  return 0;
}

function withCountFunction() {
  return fakeSupabase({
    tables: { links: links() },
    rpc: {
      click_counts_per_link: (args) => ({
        data: (args.p_link_ids as string[])
          .map((id) => ({ link_id: id, clicks: String(clicksOf(id, args.p_human_only === true)) }))
          .filter((row) => row.clicks !== "0"),
      }),
    },
  });
}

afterEach(() => {
  db.client = null;
});

describe("project stats", () => {
  it("counts links and clicks per project", async () => {
    const fake = withCountFunction();
    db.client = fake.client;

    expect(await fetchStatsMapForProjectIds(["big", "small", "empty"])).toEqual({
      big: { linkCount: 1100, clickCount: 2200 },
      small: { linkCount: 3, clickCount: 7 },
      empty: { linkCount: 0, clickCount: 0 },
    });
    expect(await fetchStatsMapForProjectIds(["big", "small"], { humanOnly: true })).toEqual({
      big: { linkCount: 1100, clickCount: 1100 },
      small: { linkCount: 3, clickCount: 5 },
    });
  });

  it("loads link ids only, and counts with one grouped call per 500 links", async () => {
    const fake = withCountFunction();
    db.client = fake.client;

    await fetchStatsMapForProjectIds(["big", "small", "empty"]);

    const linkRequests = fake.tableCalls("links");
    expect(linkRequests.every((call) => call.select === "id, project_id")).toBe(true);
    // 1,103 links: two pages of at most 1,000.
    expect(linkRequests).toHaveLength(2);
    expect(fake.rpcCalls("click_counts_per_link").map((call) => (call.args!.p_link_ids as string[]).length)).toEqual([
      500, 500, 103,
    ]);
    expect(fake.tableCalls("link_clicks")).toEqual([]);
  });

  it("totals several projects", async () => {
    const fake = withCountFunction();
    db.client = fake.client;

    expect(await fetchStatsForProjectIds(["big", "small", "empty"])).toEqual({
      linkCount: 1103,
      clickCount: 2207,
    });
    expect(await fetchStatsForProjectIds(["small"], { humanOnly: true })).toEqual({
      linkCount: 3,
      clickCount: 5,
    });
  });

  it("makes no request for no projects, and none for clicks without links", async () => {
    const fake = withCountFunction();
    db.client = fake.client;

    expect(await fetchStatsForProjectIds([])).toEqual({ linkCount: 0, clickCount: 0 });
    expect(await fetchStatsMapForProjectIds([])).toEqual({});
    expect(fake.calls).toEqual([]);

    expect(await fetchStatsForProjectIds(["empty"])).toEqual({ linkCount: 0, clickCount: 0 });
    expect(fake.rpcCalls("click_counts_per_link")).toEqual([]);
  });

  it("falls back to one count per link on a database without the function", async () => {
    const clicks: Row[] = [];
    for (const id of ["small-0", "small-0", "small-0", "small-1"]) {
      clicks.push({ id: `c-${clicks.length}`, link_id: id, traffic_type: "human" });
    }
    clicks.push({ id: "c-bot", link_id: "small-0", traffic_type: "bot" });
    const fake = fakeSupabase({
      tables: { links: links().filter((row) => row.project_id === "small"), link_clicks: clicks },
    });
    db.client = fake.client;

    expect(await fetchStatsMapForProjectIds(["small"])).toEqual({
      small: { linkCount: 3, clickCount: 5 },
    });
    expect(await fetchStatsForProjectIds(["small"], { humanOnly: true })).toEqual({
      linkCount: 3,
      clickCount: 4,
    });
    expect(fake.tableCalls("link_clicks").every((call) => call.head)).toBe(true);
  });
});
