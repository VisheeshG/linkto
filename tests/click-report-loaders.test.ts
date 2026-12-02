import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinkClick } from "@/lib/supabase";
import type { ClickSource } from "@/lib/click-source";
import type { ClickReport, ReportQuery } from "@/lib/click-report";
import { fakeSupabase, type Row } from "./helpers/fake-supabase";

// The owner path uses the browser client exported by lib/supabase.
const owner = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (...args: unknown[]) => (owner.client as { from: (...a: unknown[]) => unknown }).from(...args),
    rpc: (...args: unknown[]) => (owner.client as { rpc: (...a: unknown[]) => unknown }).rpc(...args),
  },
}));

type Module = typeof import("@/lib/click-report");

/** A fresh copy of the module: nothing remembered about missing functions. */
async function freshModule(): Promise<Module> {
  vi.resetModules();
  return import("@/lib/click-report");
}

const OWNER: ClickSource = { kind: "owner" };
const PUBLIC: ClickSource = { kind: "public", projectSlug: "summer shred", accessToken: "tok-1" };

let nextId = 0;
/** Click ids are UUIDs, as in the database; they sort in creation order. */
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function click(overrides: Partial<LinkClick> & Row = {}): LinkClick & Row {
  nextId += 1;
  return {
    id: uuid(nextId),
    link_id: "link-1",
    creator_username: "alice",
    submission_number: "sub1",
    country: "India",
    state: "Maharashtra",
    city: "Mumbai",
    device_type: "mobile",
    browser: "Chrome",
    os: "Android",
    referrer: null,
    clicked_at: "2026-10-20T10:00:00.000Z",
    traffic_type: "human",
    bot_reason: null,
    visitor_hash: null,
    // Columns analytics must never read.
    ip_address: "203.0.113.9",
    user_agent: "Mozilla/5.0",
    ...overrides,
  };
}

function reportQuery(overrides: Partial<ReportQuery> = {}): ReportQuery {
  return {
    linkIds: ["link-1"],
    startDate: "2026-10-19",
    endDate: "2026-10-25",
    timeZone: "Asia/Kolkata",
    humanOnly: false,
    ...overrides,
  };
}

function emptyReport(): ClickReport {
  return {
    range: { startDate: "2026-10-19", endDate: "2026-10-25", timeZone: "Asia/Kolkata" },
    totals: {
      clicks: 0,
      uniqueVisitors: 0,
      uniqueVisitorsApprox: false,
      firstClickAt: null,
      lastClickAt: null,
    },
    traffic: { total: 0, human: 0, bot: 0, datacenter: 0, suspicious: 0, reasons: [] },
    previous: null,
    series: [],
    creators: [],
    creatorCount: 0,
    links: [],
    countries: [],
    states: [],
    cities: [],
    cityCount: 0,
    devices: [],
    browsers: [],
    operatingSystems: [],
    referrers: [],
    submissions: [],
    allTime: { clicks: 0, firstClickAt: null, lastClickAt: null },
    meta: { source: "raw" },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  owner.client = null;
});

// ---------------------------------------------------------------------------
// loadClickReport: the SQL function
// ---------------------------------------------------------------------------

describe("loadClickReport (owner, click_report function)", () => {
  it("calls click_report with the query and only the filters that are set", async () => {
    const { loadClickReport } = await freshModule();
    const db = fakeSupabase({ rpc: { click_report: () => ({ data: emptyReport() }) } });
    owner.client = db.client;

    await loadClickReport(
      OWNER,
      reportQuery({
        linkIds: ["link-1", "link-2"],
        humanOnly: true,
        filters: { creator: "", country: undefined, city: "Pune" },
      })
    );

    expect(db.rpcCalls("click_report").map((call) => call.args)).toEqual([
      {
        p_link_ids: ["link-1", "link-2"],
        p_start: "2026-10-19",
        p_end: "2026-10-25",
        p_tz: "Asia/Kolkata",
        p_human_only: true,
        p_filters: { creator: "", city: "Pune" },
      },
    ]);
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });

  it("sends UTC for a UTC offset, which Postgres would read with the sign inverted", async () => {
    const { loadClickReport } = await freshModule();
    const db = fakeSupabase({ rpc: { click_report: () => ({ data: emptyReport() }) } });
    owner.client = db.client;

    await loadClickReport(OWNER, reportQuery({ timeZone: "+05:30" }));
    await loadClickReport(OWNER, reportQuery({ timeZone: "Asia/Kolkata" }));
    expect(db.rpcCalls("click_report").map((call) => call.args!.p_tz)).toEqual(["UTC", "Asia/Kolkata"]);
  });

  it("sends nulls for all time, {} for no filters and UTC for an unknown zone", async () => {
    const { loadClickReport } = await freshModule();
    const db = fakeSupabase({ rpc: { click_report: () => ({ data: emptyReport() }) } });
    owner.client = db.client;

    await loadClickReport(
      OWNER,
      reportQuery({ startDate: null, endDate: null, timeZone: "Mars/Olympus" })
    );

    expect(db.rpcCalls("click_report")[0].args).toMatchObject({
      p_start: null,
      p_end: null,
      p_tz: "UTC",
      p_human_only: false,
      p_filters: {},
    });
  });

  it("returns the function's report as it is", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const report: ClickReport = {
      ...emptyReport(),
      totals: {
        clicks: 3,
        uniqueVisitors: 2,
        uniqueVisitorsApprox: true,
        firstClickAt: "2026-10-20T10:00:00.123456+00:00",
        lastClickAt: "2026-10-21T10:00:00.123456+00:00",
      },
      traffic: {
        total: 4,
        human: 3,
        bot: 1,
        datacenter: 0,
        suspicious: 0,
        reasons: [{ label: "Known bot user agent", clicks: 1 }],
      },
      previous: { clicks: 9 },
      series: [{ date: "2026-10-20", clicks: 3 }],
      creators: [{ creator: "", clicks: 3, lastClickAt: "2026-10-21T10:00:00.123456+00:00" }],
      creatorCount: 0,
      links: [{ linkId: "link-1", clicks: 3 }],
      states: [{ state: "Goa", country: "India", clicks: 3 }],
      cities: [{ city: "Panaji", state: "Goa", country: "India", clicks: 3 }],
      cityCount: 1,
      meta: { source: "rollup" },
    };
    const db = fakeSupabase({ rpc: { click_report: () => ({ data: report }) } });

    expect(await loadClickReportWithClient(db.client, reportQuery())).toEqual(report);
  });

  it("normalises numbers sent as strings and anything that is missing", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({
      rpc: {
        click_report: () => ({
          data: {
            range: { startDate: "2026-10-19", endDate: "2026-10-25", timeZone: "Asia/Kolkata" },
            totals: { clicks: "12345678901", uniqueVisitors: "7", firstClickAt: "2026-10-20T10:00:00+00:00" },
            traffic: { total: "9", human: "8", bot: 1, reasons: [{ label: "Datacenter IP", clicks: "1" }] },
            previous: { clicks: "4" },
            series: [{ date: "2026-10-20", clicks: "9" }, { date: "garbage", clicks: 1 }, null, "x"],
            creators: [
              { creator: "alice", clicks: "6" },
              { creator: "", clicks: "3", lastClickAt: "2026-10-20T10:00:00+00:00" },
            ],
            cities: [{ city: "Pune", clicks: "2" }],
            countries: "not a list",
            devices: null,
            allTime: { clicks: "40" },
            // links, states, browsers, operatingSystems, referrers, submissions,
            // creatorCount, cityCount and meta are not sent at all.
          },
        }),
      },
    });

    expect(await loadClickReportWithClient(db.client, reportQuery())).toEqual({
      range: { startDate: "2026-10-19", endDate: "2026-10-25", timeZone: "Asia/Kolkata" },
      totals: {
        clicks: 12345678901,
        uniqueVisitors: 7,
        uniqueVisitorsApprox: false,
        firstClickAt: "2026-10-20T10:00:00+00:00",
        lastClickAt: null,
      },
      traffic: {
        total: 9,
        human: 8,
        bot: 1,
        datacenter: 0,
        suspicious: 0,
        reasons: [{ label: "Datacenter IP", clicks: 1 }],
      },
      previous: { clicks: 4 },
      series: [{ date: "2026-10-20", clicks: 9 }],
      creators: [
        { creator: "alice", clicks: 6, lastClickAt: null },
        { creator: "", clicks: 3, lastClickAt: "2026-10-20T10:00:00+00:00" },
      ],
      creatorCount: 1,
      links: [],
      countries: [],
      states: [],
      cities: [{ city: "Pune", state: "", country: "", clicks: 2 }],
      cityCount: 1,
      devices: [],
      browsers: [],
      operatingSystems: [],
      referrers: [],
      submissions: [],
      allTime: { clicks: 40, firstClickAt: null, lastClickAt: null },
      meta: { source: "raw" },
    });
  });

  it("fills an empty object from the query", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-27T20:00:00Z"));
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({ rpc: { click_report: () => ({ data: {} }) } });

    const dated = await loadClickReportWithClient(db.client, reportQuery());
    expect(dated).toEqual({ ...emptyReport(), meta: { source: "raw" } });

    const allTime = await loadClickReportWithClient(
      db.client,
      reportQuery({ startDate: null, endDate: null })
    );
    // Today in Asia/Kolkata.
    expect(allTime.range).toEqual({
      startDate: "2026-10-28",
      endDate: "2026-10-28",
      timeZone: "Asia/Kolkata",
    });
  });

  it("accepts the report wrapped in a one-row array, rejects no report at all", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const wrapped = fakeSupabase({ rpc: { click_report: () => ({ data: [emptyReport()] }) } });
    expect(await loadClickReportWithClient(wrapped.client, reportQuery())).toEqual(emptyReport());

    const nothing = fakeSupabase({ rpc: { click_report: () => ({ data: null }) } });
    await expect(loadClickReportWithClient(nothing.client, reportQuery())).rejects.toThrow(
      "click_report returned no report"
    );
  });

  it("throws any other database error without falling back", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const denied = { code: "42501", message: "permission denied for table link_clicks" };
    const db = fakeSupabase({ rpc: { click_report: () => ({ error: denied }) } });

    await expect(loadClickReportWithClient(db.client, reportQuery())).rejects.toEqual(denied);
    await expect(loadClickReportWithClient(db.client, reportQuery())).rejects.toEqual(denied);
    expect(db.rpcCalls("click_report")).toHaveLength(2);
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });

  it("turns a statement timeout into REPORT_TOO_LARGE with a plain message", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({
      rpc: {
        click_report: () => ({
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        }),
      },
    });

    const error = await loadClickReportWithClient(db.client, reportQuery()).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("REPORT_TOO_LARGE");
    expect(error.message).toMatch(/shorter date range/i);
    expect(error.message).not.toMatch(/statement|timeout|57014/i);
    // Not a missing function: the next report asks the function again.
    await loadClickReportWithClient(db.client, reportQuery()).catch(() => undefined);
    expect(db.rpcCalls("click_report")).toHaveLength(2);
  });

  it("reports an aborted request as an AbortError", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({ rpc: { click_report: () => ({ data: emptyReport() }) } });
    const controller = new AbortController();
    controller.abort();

    const error = await loadClickReportWithClient(db.client, reportQuery(), {
      signal: controller.signal,
    }).catch((e) => e);
    expect(error.name).toBe("AbortError");
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// loadClickReport: a database without the function
// ---------------------------------------------------------------------------

describe("loadClickReport (owner, database without click_report)", () => {
  const NOW = new Date("2026-10-27T06:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  // Asia/Kolkata days: the range 19–25 Oct is [18 Oct 18:30Z, 25 Oct 18:30Z).
  const rows = () => [
    click({ clicked_at: "2026-10-18T18:30:00.000Z", visitor_hash: "v1" }),
    click({ clicked_at: "2026-10-20T10:00:00.000Z", visitor_hash: "v1", creator_username: "bob" }),
    click({ clicked_at: "2026-10-21T10:00:00.000Z", creator_username: null, city: null }),
    click({
      clicked_at: "2026-10-22T10:00:00.000Z",
      traffic_type: "bot",
      bot_reason: "Known bot user agent",
      country: "United States",
      state: "Virginia",
      city: "Ashburn",
    }),
    click({ clicked_at: "2026-10-25T18:29:59.000Z", visitor_hash: "v2", device_type: "desktop" }),
    // Previous period (12–18 Oct IST): one human, one bot.
    click({ clicked_at: "2026-10-18T18:29:59.000Z" }),
    click({ clicked_at: "2026-10-11T18:30:00.000Z", traffic_type: "bot", bot_reason: "Known bot user agent" }),
    // Before and after both periods.
    click({ clicked_at: "2026-10-11T18:29:59.000Z" }),
    click({ clicked_at: "2026-10-25T18:30:00.000Z" }),
    // Another link: never part of the report.
    click({ link_id: "link-other", clicked_at: "2026-10-20T10:00:00.000Z" }),
  ];

  it.each([
    ["PostgREST code PGRST202", { code: "PGRST202", message: "Could not find the function" }],
    ["Postgres code 42883", { code: "42883", message: "function click_report(uuid[]) is not there" }],
    ["message only", { message: "Could not find the function public.click_report in the schema cache" }],
    ["does not exist", { message: "function click_report(uuid[], date) does not exist" }],
  ])("falls back to raw rows on %s", async (_name, error) => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({
      tables: { link_clicks: rows() },
      rpc: { click_report: () => ({ error }) },
    });

    const report = await loadClickReportWithClient(db.client, reportQuery());
    expect(report.meta.source).toBe("legacy");
    expect(report.totals.clicks).toBe(5);
  });

  it("builds the same report as buildReportFromClicks over all the rows", async () => {
    const { loadClickReportWithClient, buildReportFromClicks } = await freshModule();
    const all = rows();
    const db = fakeSupabase({ tables: { link_clicks: all } });

    for (const query of [
      reportQuery(),
      reportQuery({ humanOnly: true }),
      reportQuery({ filters: { country: "India", device: "mobile" } }),
      reportQuery({ filters: { creator: "" }, humanOnly: true }),
      reportQuery({ startDate: null, endDate: null }),
      reportQuery({ startDate: "2026-10-20", endDate: "2026-10-20", timeZone: "UTC" }),
      reportQuery({ linkIds: ["link-1", "link-other"] }),
      reportQuery({ linkIds: ["link-none"] }),
    ]) {
      const report = await loadClickReportWithClient(db.client, query);
      expect(report).toEqual(buildReportFromClicks(all as LinkClick[], query, { now: NOW }));
    }
  });

  it("has the hand-counted numbers", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: rows() } });

    const report = await loadClickReportWithClient(db.client, reportQuery({ humanOnly: true }));
    expect(report.range).toEqual({ startDate: "2026-10-19", endDate: "2026-10-25", timeZone: "Asia/Kolkata" });
    expect(report.totals).toEqual({
      clicks: 4,
      uniqueVisitors: 3, // v1, v2, one click without a hash
      uniqueVisitorsApprox: false,
      firstClickAt: "2026-10-18T18:30:00.000Z",
      lastClickAt: "2026-10-25T18:29:59.000Z",
    });
    expect(report.traffic).toMatchObject({ total: 5, human: 4, bot: 1 });
    expect(report.previous).toEqual({ clicks: 1 });
    expect(report.allTime).toEqual({
      clicks: 9,
      firstClickAt: "2026-10-11T18:29:59.000Z",
      lastClickAt: "2026-10-25T18:30:00.000Z",
    });
    expect(report.series.map((day) => day.date)).toEqual([
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-25",
    ]);
  });

  it("lets the database narrow the rows: range, equality filters, no IPs or user agents", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: rows() } });

    await loadClickReportWithClient(
      db.client,
      reportQuery({ humanOnly: true, filters: { country: "India", creator: "" } })
    );

    const rowRequests = db.tableCalls("link_clicks").filter((call) => !call.head && call.select !== "clicked_at");
    expect(rowRequests).toHaveLength(1);
    expect(rowRequests[0].select).not.toMatch(/ip_address|user_agent|\*/);
    // Every traffic type is loaded: the traffic summary needs the bots too.
    expect(rowRequests[0].filters).toEqual([
      ["eq", "link_id", "link-1"],
      ["is", "creator_username", null],
      ["eq", "country", "India"],
      ["gte", "clicked_at", "2026-10-18T18:30:00.000Z"],
      ["lt", "clicked_at", "2026-10-25T18:30:00.000Z"],
    ]);
    expect(rowRequests[0].order).toEqual([
      ["clicked_at", false],
      ["id", false],
    ]);

    // The previous period is one exact count with the same filters and the bot switch.
    const counts = db.tableCalls("link_clicks").filter((call) => call.head);
    expect(counts.map((call) => call.filters)).toContainEqual([
      ["eq", "link_id", "link-1"],
      ["is", "creator_username", null],
      ["eq", "country", "India"],
      ["eq", "traffic_type", "human"],
      ["gte", "clicked_at", "2026-10-11T18:30:00.000Z"],
      ["lt", "clicked_at", "2026-10-18T18:30:00.000Z"],
    ]);
    // allTime: a count with nothing but the links.
    expect(counts.map((call) => call.filters)).toContainEqual([["eq", "link_id", "link-1"]]);
  });

  it("remembers for five minutes that the function is missing", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: rows() } });
    const load = () => loadClickReportWithClient(db.client, reportQuery());

    await load();
    await load();
    await load();
    expect(db.rpcCalls("click_report")).toHaveLength(1);

    vi.setSystemTime(new Date(NOW.getTime() + 5 * 60_000 - 1));
    await load();
    expect(db.rpcCalls("click_report")).toHaveLength(1);

    vi.setSystemTime(new Date(NOW.getTime() + 5 * 60_000));
    expect((await load()).meta.source).toBe("legacy");
    expect(db.rpcCalls("click_report")).toHaveLength(2);
    await load();
    expect(db.rpcCalls("click_report")).toHaveLength(2);
  });

  it("uses the function again once it exists", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const before = fakeSupabase({ tables: { link_clicks: rows() } });
    expect((await loadClickReportWithClient(before.client, reportQuery())).meta.source).toBe("legacy");

    vi.setSystemTime(new Date(NOW.getTime() + 5 * 60_000));
    const after = fakeSupabase({ rpc: { click_report: () => ({ data: emptyReport() }) } });
    expect((await loadClickReportWithClient(after.client, reportQuery())).meta.source).toBe("raw");
    expect(after.tableCalls("link_clicks")).toEqual([]);
  });

  it("a statement timeout in the fallback is REPORT_TOO_LARGE too", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({
      tableError: { code: "57014", message: "canceling statement due to statement timeout" },
    });
    await expect(loadClickReportWithClient(db.client, reportQuery())).rejects.toMatchObject({
      code: "REPORT_TOO_LARGE",
    });
  });

  it("makes no row request for an empty list of links", async () => {
    const { loadClickReportWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: rows() } });

    const report = await loadClickReportWithClient(db.client, reportQuery({ linkIds: [] }));
    expect(report.totals.clicks).toBe(0);
    expect(report.allTime.clicks).toBe(0);
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });

  it("stops at the newest 50,000 rows and says the visitors are approximate", async () => {
    const { loadClickReportWithClient, LEGACY_CLICK_ROW_CAP } = await freshModule();
    expect(LEGACY_CLICK_ROW_CAP).toBe(50_000);
    const start = Date.parse("2026-10-19T00:00:00.000Z");
    const many = Array.from({ length: 50_040 }, (_, i) =>
      click({
        // Five clicks a second, so every page boundary falls inside a group.
        clicked_at: new Date(start + Math.floor(i / 5) * 1000).toISOString(),
        visitor_hash: `v${i % 1000}`,
      })
    );
    const db = fakeSupabase({ tables: { link_clicks: many } });

    const report = await loadClickReportWithClient(
      db.client,
      reportQuery({ startDate: "2026-10-19", endDate: "2026-10-19", timeZone: "UTC" })
    );

    expect(report.totals.clicks).toBe(50_000);
    expect(report.totals.uniqueVisitorsApprox).toBe(true);
    // The 40 oldest rows are the ones left out.
    expect(report.totals.firstClickAt).toBe(new Date(start + 8 * 1000).toISOString());
    // allTime is an exact count, not capped.
    expect(report.allTime.clicks).toBe(50_040);
    for (const call of db.tableCalls("link_clicks")) {
      expect(call.limit ?? 0).toBeLessThanOrEqual(1000);
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// loadClickReport: a shared report
// ---------------------------------------------------------------------------

describe("loadClickReport (public)", () => {
  it("asks the public API with every part of the query", async () => {
    const { loadClickReport } = await freshModule();
    const fetchMock = vi.fn(async () => jsonResponse(emptyReport()));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    const report = await loadClickReport(
      PUBLIC,
      reportQuery({
        linkIds: ["link-1", "link-2"],
        humanOnly: true,
        filters: { creator: "", country: "India", city: undefined },
      }),
      { signal: controller.signal }
    );

    expect(report).toEqual(emptyReport());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url, "http://localhost");
    expect(parsed.pathname).toBe("/api/public/projects/summer%20shred/report");
    expect(parsed.searchParams.getAll("link_id")).toEqual(["link-1", "link-2"]);
    expect(parsed.searchParams.get("start")).toBe("2026-10-19");
    expect(parsed.searchParams.get("end")).toBe("2026-10-25");
    expect(parsed.searchParams.get("tz")).toBe("Asia/Kolkata");
    expect(parsed.searchParams.get("human")).toBe("1");
    expect(JSON.parse(parsed.searchParams.get("filters")!)).toEqual({ creator: "", country: "India" });
    expect(init.headers).toEqual({ Authorization: "Bearer tok-1" });
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBe(controller.signal);
  });

  it("leaves out what is not set: all links, all time, bots included, no token", async () => {
    const { loadClickReport } = await freshModule();
    const fetchMock = vi.fn(async () => jsonResponse(emptyReport()));
    vi.stubGlobal("fetch", fetchMock);

    await loadClickReport(
      { kind: "public", projectSlug: "sunday-notes", accessToken: null },
      reportQuery({ linkIds: [], startDate: null, endDate: null })
    );

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/public/projects/sunday-notes/report?tz=Asia%2FKolkata");
    expect(init.headers).toBeUndefined();
  });

  it("normalises the response like the function's", async () => {
    const { loadClickReport } = await freshModule();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ totals: { clicks: "5" }, meta: { source: "rollup" } }))
    );

    const report = await loadClickReport(PUBLIC, reportQuery());
    expect(report.totals.clicks).toBe(5);
    expect(report.series).toEqual([]);
    expect(report.meta.source).toBe("rollup");
  });

  it.each([401, 404, 500])("a %i response is an error that carries the status", async (status) => {
    const { loadClickReport } = await freshModule();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Password required" }, status))
    );

    const error = await loadClickReport(PUBLIC, reportQuery()).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(status);
    expect(error.message).toContain(String(status));
  });

  it("survives an error response that is not JSON", async () => {
    const { loadClickReport } = await freshModule();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>Bad gateway</html>", { status: 502 }))
    );
    await expect(loadClickReport(PUBLIC, reportQuery())).rejects.toMatchObject({ status: 502 });
  });

  it("passes REPORT_TOO_LARGE on with its plain message", async () => {
    const { loadClickReport } = await freshModule();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Too large", code: "REPORT_TOO_LARGE" }, 422))
    );

    const error = await loadClickReport(PUBLIC, reportQuery()).catch((e) => e);
    expect(error).toMatchObject({ status: 422, code: "REPORT_TOO_LARGE" });
    expect(error.message).toMatch(/shorter date range/i);
  });
});

// ---------------------------------------------------------------------------
// loadClickLog
// ---------------------------------------------------------------------------

describe("loadClickLog", () => {
  const at = (second: number) => new Date(Date.parse("2026-10-20T10:00:00.000Z") + second * 1000).toISOString();

  /** `groups[i]` rows share the timestamp of second i. */
  function grouped(groups: number[]): (LinkClick & Row)[] {
    return groups.flatMap((size, second) =>
      Array.from({ length: size }, () => click({ clicked_at: at(second) }))
    );
  }

  /** What `order by clicked_at desc, id desc` gives. */
  function newestFirst(rows: LinkClick[]): string[] {
    return [...rows]
      .sort(
        (a, b) =>
          Date.parse(b.clicked_at) - Date.parse(a.clicked_at) || (a.id < b.id ? 1 : -1)
      )
      .map((row) => row.id);
  }

  async function readAll(
    load: Module["loadClickLogWithClient"],
    client: SupabaseClient,
    limit: number,
    extra: Partial<import("@/lib/click-report").ClickLogQuery> = {}
  ) {
    const ids: string[] = [];
    const sizes: number[] = [];
    let cursor: string | null = null;
    do {
      const page = await load(client, { linkId: "link-1", limit, cursor, ...extra });
      ids.push(...page.rows.map((row) => row.id));
      sizes.push(page.rows.length);
      cursor = page.nextCursor;
      if (sizes.length > 5000) throw new Error("pagination does not end");
    } while (cursor);
    return { ids, sizes };
  }

  it("pages exactly when rows share a timestamp, whatever the page size", async () => {
    const { loadClickLogWithClient } = await freshModule();
    // 1, 5, 4, 2, 1, 7 and 3 rows on seven consecutive seconds.
    const rows = grouped([1, 5, 4, 2, 1, 7, 3]);
    const db = fakeSupabase({ tables: { link_clicks: rows } });
    const expected = newestFirst(rows);

    for (let limit = 1; limit <= 24; limit++) {
      const { ids, sizes } = await readAll(loadClickLogWithClient, db.client, limit);
      expect(ids).toEqual(expected);
      // Every page is full except the last.
      expect(sizes.slice(0, -1).every((size) => size === limit)).toBe(true);
      expect(sizes).toHaveLength(Math.ceil(rows.length / limit));
    }
  });

  it("asks for limit + carried ids + 1 rows at or below the cursor's timestamp", async () => {
    const { loadClickLogWithClient } = await freshModule();
    // Newest first: one row on second 2, then four on second 1, then two on second 0.
    const rows = grouped([2, 4, 1]);
    const db = fakeSupabase({ tables: { link_clicks: rows } });

    const first = await loadClickLogWithClient(db.client, { linkId: "link-1", limit: 3 });
    expect(first.rows.map((row) => row.clicked_at)).toEqual([at(2), at(1), at(1)]);
    const second = await loadClickLogWithClient(db.client, {
      linkId: "link-1",
      limit: 3,
      cursor: first.nextCursor,
    });
    expect(second.rows.map((row) => row.clicked_at)).toEqual([at(1), at(1), at(0)]);

    const [firstCall, secondCall] = db.tableCalls("link_clicks");
    expect(firstCall).toMatchObject({
      filters: [["eq", "link_id", "link-1"]],
      order: [
        ["clicked_at", false],
        ["id", false],
      ],
      limit: 4,
    });
    expect(firstCall.range).toBeUndefined(); // never OFFSET
    // Two rows of second 1 were already returned: 3 + 2 + 1.
    expect(secondCall).toMatchObject({
      filters: [
        ["eq", "link_id", "link-1"],
        ["lte", "clicked_at", at(1)],
      ],
      limit: 6,
    });
    expect(secondCall.range).toBeUndefined();
  });

  it("the cursor is opaque base64url and ends when the rows do", async () => {
    const { loadClickLogWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: grouped([3, 3]) } });

    const first = await loadClickLogWithClient(db.client, { linkId: "link-1", limit: 3 });
    expect(first.nextCursor).toMatch(/^[A-Za-z0-9_-]+$/);
    const second = await loadClickLogWithClient(db.client, {
      linkId: "link-1",
      limit: 3,
      cursor: first.nextCursor,
    });
    expect(second.rows).toHaveLength(3);
    expect(second.nextCursor).toBeNull();

    const empty = await loadClickLogWithClient(db.client, { linkId: "link-none" });
    expect(empty).toEqual({ rows: [], nextCursor: null });
  });

  it("stays exact and bounded when hundreds of rows share one timestamp", async () => {
    const { loadClickLogWithClient } = await freshModule();
    const rows = grouped([3, 650, 2, 240, 5]);
    const db = fakeSupabase({ tables: { link_clicks: rows } });

    for (const limit of [60, 100, 101, 500]) {
      db.calls.length = 0;
      const { ids } = await readAll(loadClickLogWithClient, db.client, limit);
      expect(ids).toEqual(newestFirst(rows));
      for (const call of db.calls) {
        // limit + at most 100 carried ids + 1: always within one PostgREST response.
        expect(call.limit!).toBeLessThanOrEqual(limit + 101);
        expect(call.returned).toBeLessThanOrEqual(1000);
      }
    }
  });

  it("applies filters, the bot switch and the time bounds in the database", async () => {
    const { loadClickLogWithClient } = await freshModule();
    const rows = [
      click({ clicked_at: at(5), country: "India" }),
      click({ clicked_at: at(4), country: "India", traffic_type: "bot" }),
      click({ clicked_at: at(3), country: "Nepal" }),
      click({ clicked_at: at(2), country: "India", creator_username: null }),
      click({ clicked_at: at(1), country: "India" }),
      click({ clicked_at: at(0), country: "India" }),
      click({ clicked_at: at(3), country: "India", link_id: "link-2" }),
    ];
    const db = fakeSupabase({ tables: { link_clicks: rows } });

    const page = await loadClickLogWithClient(db.client, {
      linkId: "link-1",
      filters: { country: "India", creator: "alice", city: undefined },
      humanOnly: true,
      from: at(1), // inclusive
      to: at(5), // exclusive
    });

    expect(page.rows.map((row) => row.clicked_at)).toEqual([at(1)]);
    expect(db.tableCalls("link_clicks")[0].filters).toEqual([
      ["eq", "link_id", "link-1"],
      ["eq", "creator_username", "alice"],
      ["eq", "country", "India"],
      ["eq", "traffic_type", "human"],
      ["gte", "clicked_at", at(1)],
      ["lt", "clicked_at", at(5)],
    ]);

    const noCreator = await loadClickLogWithClient(db.client, {
      linkId: "link-1",
      filters: { creator: "" },
    });
    expect(noCreator.rows.map((row) => row.clicked_at)).toEqual([at(2)]);
    expect(db.tableCalls("link_clicks")[1].filters).toContainEqual(["is", "creator_username", null]);
  });

  it("returns only the analytics columns", async () => {
    const { loadClickLogWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: grouped([2]) } });

    const page = await loadClickLogWithClient(db.client, { linkId: "link-1" });
    expect(Object.keys(page.rows[0]).sort()).toEqual([
      "bot_reason",
      "browser",
      "city",
      "clicked_at",
      "country",
      "creator_username",
      "device_type",
      "id",
      "link_id",
      "os",
      "referrer",
      "state",
      "submission_number",
      "traffic_type",
      "visitor_hash",
    ]);
  });

  it("limit is 1–500 and 100 by default", async () => {
    const { loadClickLogWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: [] } });

    for (const limit of [undefined, 0, -5, 1, 250.9, 500, 501, 100_000, Number.NaN]) {
      await loadClickLogWithClient(db.client, { linkId: "link-1", limit });
    }
    // One extra row is requested to learn whether another page exists.
    expect(db.tableCalls("link_clicks").map((call) => call.limit! - 1)).toEqual([
      100, 1, 1, 1, 250, 500, 500, 500, 100,
    ]);
  });

  it.each([
    ["not base64", "%%%"],
    ["not JSON", "aGVsbG8"],
    ["wrong shape", btoa(JSON.stringify({ t: "2026-10-20T10:00:00Z" }))],
    ["not a timestamp", btoa(JSON.stringify({ t: "now()", i: ["a"] }))],
    ["an id that is not an id", btoa(JSON.stringify({ t: "2026-10-20T10:00:00Z", i: ["a,b)"] }))],
    ["too many ids", btoa(JSON.stringify({ t: "2026-10-20T10:00:00Z", i: Array.from({ length: 101 }, (_, n) => uuid(n)) }))],
    ["an id that is not a UUID", btoa(JSON.stringify({ t: "2026-10-20T10:00:00Z", b: "zz" }))],
    ["carried ids that are not UUIDs", btoa(JSON.stringify({ t: "2026-10-20T10:00:00Z", i: ["id-1"] }))],
    ["a time with impossible fields", btoa(JSON.stringify({ t: "9999-99-99T99:99Z", b: uuid(1) }))],
    ["a day that does not exist", btoa(JSON.stringify({ t: "2026-02-30T10:00:00Z", i: [uuid(1)] }))],
    ["year zero", btoa(JSON.stringify({ t: "0000-01-01T00:00:00Z", i: [uuid(1)] }))],
    ["an offset beyond 15 hours", btoa(JSON.stringify({ t: "2026-10-20T10:00:00+99:00", i: [uuid(1)] }))],
  ])("rejects a cursor that is %s", async (_name, cursor) => {
    const { loadClickLogWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: grouped([2]) } });

    const error = await loadClickLogWithClient(db.client, { linkId: "link-1", cursor }).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("INVALID_CURSOR");
    expect(db.calls).toEqual([]);
  });

  it("accepts the timestamps Postgres returns", async () => {
    const { isRealTimestamp } = await freshModule();
    for (const value of [
      "2026-12-02T18:31:07.429+00:00",
      "2026-12-02T18:31:07.429123+05:30",
      "2026-12-02 18:31:07+00",
      "2028-02-29T00:00:00Z",
      "2026-10-20T10:00Z",
    ]) {
      expect(isRealTimestamp(value), value).toBe(true);
    }
    for (const value of ["2026-02-29T00:00:00Z", "2100-02-29T00:00:00Z", "2026-04-31T00:00:00Z", "2026-10-20T10:60:00Z", "2026-10-20T10:00:60Z", "2026-10-20"]) {
      expect(isRealTimestamp(value), value).toBe(false);
    }
  });

  it("pages many links as one newest-first list under one cursor", async () => {
    const { loadClickLogWithClient } = await freshModule();
    // 170 links (three id chunks), clicks spread over 40 seconds with shared timestamps.
    const links = Array.from({ length: 170 }, (_, n) => `link-${n}`);
    const rows = links.flatMap((linkId, n) =>
      Array.from({ length: 1 + (n % 4) }, (_, k) => click({ link_id: linkId, clicked_at: at((n * 7 + k * 13) % 40) }))
    );
    rows.push(click({ link_id: "link-elsewhere", clicked_at: at(39) }));
    const db = fakeSupabase({ tables: { link_clicks: rows } });
    const expected = newestFirst(rows.filter((row) => row.link_id !== "link-elsewhere"));

    for (const limit of [1, 7, 100, 500]) {
      db.calls.length = 0;
      const { ids, sizes } = await readAll(loadClickLogWithClient, db.client, limit, { linkId: undefined, linkIds: links });
      expect(ids).toEqual(expected);
      expect(sizes).toHaveLength(Math.max(1, Math.ceil(expected.length / limit)));
      // One query per chunk of 80 links per page.
      for (const call of db.calls) {
        expect((call.filters[0][2] as string[]).length).toBeLessThanOrEqual(80);
      }
    }
  });

  it("a single linkIds entry is the same query as linkId", async () => {
    const { loadClickLogWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: grouped([2]) } });
    await loadClickLogWithClient(db.client, { linkIds: ["link-1", "link-1"] });
    expect(db.tableCalls("link_clicks")[0].filters).toEqual([["eq", "link_id", "link-1"]]);
    expect(await loadClickLogWithClient(db.client, { linkIds: [] })).toEqual({ rows: [], nextCursor: null });
  });

  it("the owner source reads through the signed-in client", async () => {
    const { loadClickLog } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: grouped([3]) } });
    owner.client = db.client;

    const page = await loadClickLog(OWNER, { linkId: "link-1", limit: 2 });
    expect(page.rows).toHaveLength(2);
    expect(page.nextCursor).not.toBeNull();
  });

  it("an aborted request is an AbortError", async () => {
    const { loadClickLogWithClient } = await freshModule();
    const db = fakeSupabase({ tables: { link_clicks: grouped([3]) } });
    const controller = new AbortController();
    controller.abort();

    await expect(
      loadClickLogWithClient(db.client, { linkId: "link-1" }, { signal: controller.signal })
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  it("the public source asks the public API", async () => {
    const { loadClickLog } = await freshModule();
    const rows = [click({})];
    const fetchMock = vi.fn(async () => jsonResponse({ rows, nextCursor: "next-1" }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    const page = await loadClickLog(
      PUBLIC,
      {
        linkId: "link-1",
        filters: { device: "mobile" },
        humanOnly: true,
        from: "2026-10-19T18:30:00.000Z",
        to: "2026-10-25T18:30:00+05:30",
        cursor: "cur-0",
        limit: 9999,
      },
      { signal: controller.signal }
    );

    expect(page).toEqual({ rows, nextCursor: "next-1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const parsed = new URL(url, "http://localhost");
    expect(parsed.pathname).toBe("/api/public/projects/summer%20shred/clicks");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      link_id: "link-1",
      limit: "500",
      cursor: "cur-0",
      from: "2026-10-19T18:30:00.000Z",
      to: "2026-10-25T18:30:00+05:30",
      human: "1",
      filters: '{"device":"mobile"}',
    });
    expect(init).toMatchObject({
      headers: { Authorization: "Bearer tok-1" },
      cache: "no-store",
      signal: controller.signal,
    });
  });

  it("the public source sends every link of a group as link_id", async () => {
    const { loadClickLog } = await freshModule();
    const fetchMock = vi.fn(async () => jsonResponse({ rows: [], nextCursor: null }));
    vi.stubGlobal("fetch", fetchMock);
    await loadClickLog(PUBLIC, { linkIds: ["link-1", "link-2", "link-1"], limit: 500 });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    const parsed = new URL(url, "http://localhost");
    expect(parsed.searchParams.getAll("link_id")).toEqual(["link-1", "link-2"]);
    expect(parsed.searchParams.get("limit")).toBe("500");
  });

  it("a rate-limited public request carries its Retry-After", async () => {
    const { loadClickLog } = await freshModule();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: "Too many requests", code: "RATE_LIMITED" }), {
          status: 429,
          headers: { "content-type": "application/json", "Retry-After": "17" },
        })
      )
    );
    const error = await loadClickLog(PUBLIC, { linkId: "link-1" }).catch((e) => e);
    expect(error).toMatchObject({ status: 429, code: "RATE_LIMITED", retryAfterSeconds: 17 });
  });

  it("the public source always sends a limit, and fails with the status", async () => {
    const { loadClickLog } = await freshModule();
    const fetchMock = vi.fn(async () => jsonResponse({ rows: [], nextCursor: null }));
    vi.stubGlobal("fetch", fetchMock);
    await loadClickLog(PUBLIC, { linkId: "link-1" });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain("link_id=link-1&limit=100");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Password required" }, 401))
    );
    const error = await loadClickLog(PUBLIC, { linkId: "link-1" }).catch((e) => e);
    expect(error.status).toBe(401);
    expect(error.message).toContain("401");
  });
});

describe("loadNewestClicksWithClient", () => {
  it("returns the newest rows up to the cap and says when older ones exist", async () => {
    const { loadNewestClicksWithClient } = await freshModule();
    const rows = Array.from({ length: 2500 }, (_, i) =>
      click({ clicked_at: new Date(Date.parse("2026-10-20T00:00:00.000Z") + Math.floor(i / 3) * 1000).toISOString() })
    );
    const db = fakeSupabase({ tables: { link_clicks: rows } });

    const everything = await loadNewestClicksWithClient(db.client, { linkIds: ["link-1"] });
    expect(everything.truncated).toBe(false);
    expect(everything.rows).toHaveLength(2500);
    expect(new Set(everything.rows.map((row) => row.id)).size).toBe(2500);
    expect(everything.rows[0].clicked_at >= everything.rows[2499].clicked_at).toBe(true);

    const capped = await loadNewestClicksWithClient(db.client, { linkIds: ["link-1"], cap: 2000 });
    expect(capped.truncated).toBe(true);
    expect(capped.rows.map((row) => row.id)).toEqual(everything.rows.slice(0, 2000).map((row) => row.id));

    const exact = await loadNewestClicksWithClient(db.client, { linkIds: ["link-1"], cap: 2500 });
    expect(exact.truncated).toBe(false);
    expect(exact.rows).toHaveLength(2500);
  });

  it("filters by creator and needs no request for no links", async () => {
    const { loadNewestClicksWithClient } = await freshModule();
    const db = fakeSupabase({
      tables: { link_clicks: [click({}), click({ creator_username: "bob" })] },
    });

    const bob = await loadNewestClicksWithClient(db.client, {
      linkIds: ["link-1"],
      filters: { creator: "bob" },
    });
    expect(bob.rows.map((row) => row.creator_username)).toEqual(["bob"]);

    db.calls.length = 0;
    expect(await loadNewestClicksWithClient(db.client, { linkIds: [] })).toEqual({
      rows: [],
      truncated: false,
    });
    expect(db.calls).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// loadLinkStats
// ---------------------------------------------------------------------------

describe("loadLinkStats", () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `link-${i}`);

  function summaryRow(linkId: string, overrides: Row = {}): Row {
    return {
      link_id: linkId,
      clicks: 10,
      human_clicks: 8,
      last_click_at: "2026-10-27T05:00:00+00:00",
      last_human_click_at: "2026-10-27T04:00:00+00:00",
      trend_start: "2026-10-14",
      trend: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4],
      human_trend: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 4],
      ...overrides,
    };
  }

  it("asks in chunks of 500 and has every requested link, clicks or not", async () => {
    const { loadLinkStats } = await freshModule();
    const db = fakeSupabase({
      rpc: {
        link_click_stats_summary: (args) => ({
          // Only every third link has clicks.
          data: (args.p_link_ids as string[])
            .filter((id) => Number(id.slice(5)) % 3 === 0)
            .map((id) => summaryRow(id)),
        }),
      },
    });
    const requested = ids(1201);

    const result = await loadLinkStats(db.client, requested);

    const calls = db.rpcCalls("link_click_stats_summary");
    expect(calls.map((call) => (call.args!.p_link_ids as string[]).length)).toEqual([500, 500, 201]);
    expect(calls.every((call) => call.args!.p_trend_days === 14)).toBe(true);
    expect(calls.flatMap((call) => call.args!.p_link_ids)).toEqual(requested);

    expect(Object.keys(result.byLink)).toHaveLength(1201);
    expect(result.byLink["link-3"]).toEqual({
      clicks: 10,
      humanClicks: 8,
      lastClickAt: "2026-10-27T05:00:00+00:00",
      lastHumanClickAt: "2026-10-27T04:00:00+00:00",
      trend: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4],
      humanTrend: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 4],
    });
    expect(result.byLink["link-4"]).toEqual({
      clicks: 0,
      humanClicks: 0,
      lastClickAt: null,
      lastHumanClickAt: null,
      trend: new Array(14).fill(0),
      humanTrend: new Array(14).fill(0),
    });
    expect(result.trendDates).toHaveLength(14);
    expect(result.trendDates[0]).toBe("2026-10-14");
    expect(result.trendDates[13]).toBe("2026-10-27");
  });

  it("coerces bigint strings and a null last human click", async () => {
    const { loadLinkStats } = await freshModule();
    const db = fakeSupabase({
      rpc: {
        link_click_stats_summary: () => ({
          data: [
            summaryRow("link-0", {
              clicks: "9007199254",
              human_clicks: "0",
              last_human_click_at: null,
              trend_start: "2026-10-25",
              trend: ["1", "2", "3"],
              human_trend: ["0", "0", "0"],
            }),
            { link_id: "link-unknown", clicks: 5 },
          ],
        }),
      },
    });

    const result = await loadLinkStats(db.client, ["link-0", "link-0", "link-1"], { trendDays: 3 });
    expect(result.trendDates).toEqual(["2026-10-25", "2026-10-26", "2026-10-27"]);
    expect(result.byLink).toEqual({
      "link-0": {
        clicks: 9007199254,
        humanClicks: 0,
        lastClickAt: "2026-10-27T05:00:00+00:00",
        lastHumanClickAt: null,
        trend: [1, 2, 3],
        humanTrend: [0, 0, 0],
      },
      "link-1": {
        clicks: 0,
        humanClicks: 0,
        lastClickAt: null,
        lastHumanClickAt: null,
        trend: [0, 0, 0],
        humanTrend: [0, 0, 0],
      },
    });
    // The duplicate id is asked for once.
    expect(db.rpcCalls("link_click_stats_summary")[0].args!.p_link_ids).toEqual(["link-0", "link-1"]);
  });

  it("trendDays is 14 by default and at most 90", async () => {
    const { loadLinkStats } = await freshModule();
    const db = fakeSupabase({ rpc: { link_click_stats_summary: () => ({ data: [] }) } });

    for (const trendDays of [undefined, 30, 90, 91, 5000, 0, -3, 7.9]) {
      const result = await loadLinkStats(db.client, ["link-0"], { trendDays });
      const sent = db.rpcCalls("link_click_stats_summary").at(-1)!.args!.p_trend_days as number;
      expect(result.trendDates).toHaveLength(sent);
      expect(result.byLink["link-0"].trend).toHaveLength(sent);
    }
    expect(db.rpcCalls("link_click_stats_summary").map((call) => call.args!.p_trend_days)).toEqual([
      14, 30, 90, 90, 90, 1, 1, 7,
    ]);
  });

  it("puts chunks answered on either side of midnight on the same dates", async () => {
    const { loadLinkStats } = await freshModule();
    let call = 0;
    const db = fakeSupabase({
      rpc: {
        link_click_stats_summary: (args) => {
          call += 1;
          const id = (args.p_link_ids as string[])[0];
          return {
            data: [
              call === 1
                ? summaryRow(id, { trend_start: "2026-10-25", trend: [1, 2, 3], human_trend: [1, 2, 3] })
                : // A day later: the window moved on by one day.
                  summaryRow(id, { trend_start: "2026-10-26", trend: [2, 3, 9], human_trend: [2, 3, 9] }),
            ],
          };
        },
      },
    });

    const result = await loadLinkStats(db.client, ids(501), { trendDays: 3 });
    expect(result.trendDates).toEqual(["2026-10-25", "2026-10-26", "2026-10-27"]);
    expect(result.byLink["link-0"].trend).toEqual([1, 2, 3]);
    expect(result.byLink["link-500"].trend).toEqual([0, 2, 3]);
  });

  describe("on a database without the function", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      // 27 Oct 20:00 UTC is already 28 Oct in India.
      vi.setSystemTime(new Date("2026-10-27T20:00:00Z"));
      vi.stubEnv("NEXT_PUBLIC_ANALYTICS_TIME_ZONE", "Asia/Kolkata");
    });

    const countsOnly = () =>
      fakeSupabase({
        rpc: {
          click_counts_per_link: (args) => ({
            data: (args.p_link_ids as string[])
              .filter((id) => id !== "link-2")
              .map((id) => ({ link_id: id, clicks: args.p_human_only ? "4" : "6" })),
          }),
        },
      });

    it("falls back to the per-link counts, with empty trends ending today", async () => {
      const { loadLinkStats } = await freshModule();
      const db = countsOnly();

      const result = await loadLinkStats(db.client, ids(3), { trendDays: 3 });

      expect(result.trendDates).toEqual(["2026-10-26", "2026-10-27", "2026-10-28"]);
      const counted = {
        clicks: 6,
        humanClicks: 4,
        lastClickAt: null,
        lastHumanClickAt: null,
        trend: [0, 0, 0],
        humanTrend: [0, 0, 0],
      };
      expect(result.byLink).toEqual({
        "link-0": counted,
        "link-1": counted,
        "link-2": { ...counted, clicks: 0, humanClicks: 0 },
      });
      expect(db.rpcCalls("click_counts_per_link").map((call) => call.args!.p_human_only).sort()).toEqual([
        false,
        true,
      ]);
    });

    it("remembers for five minutes that the function is missing", async () => {
      const { loadLinkStats } = await freshModule();
      const db = countsOnly();

      await loadLinkStats(db.client, ids(3));
      await loadLinkStats(db.client, ids(3));
      expect(db.rpcCalls("link_click_stats_summary")).toHaveLength(1);

      vi.setSystemTime(new Date("2026-10-27T20:05:00Z"));
      await loadLinkStats(db.client, ids(3));
      expect(db.rpcCalls("link_click_stats_summary")).toHaveLength(2);
    });

    it("does not confuse it with a missing click_report", async () => {
      const { loadLinkStats, loadClickReportWithClient } = await freshModule();
      const db = countsOnly();
      await loadLinkStats(db.client, ids(1));

      const withReport = fakeSupabase({ rpc: { click_report: () => ({ data: emptyReport() }) } });
      await loadClickReportWithClient(withReport.client, reportQuery());
      expect(withReport.rpcCalls("click_report")).toHaveLength(1);
    });
  });

  it("throws any other error", async () => {
    const { loadLinkStats } = await freshModule();
    const denied = { code: "42501", message: "permission denied" };
    const db = fakeSupabase({ rpc: { link_click_stats_summary: () => ({ error: denied }) } });
    await expect(loadLinkStats(db.client, ["link-0"])).rejects.toEqual(denied);
  });

  it("makes no request for no links", async () => {
    const { loadLinkStats } = await freshModule();
    const db = fakeSupabase();
    const result = await loadLinkStats(db.client, []);
    expect(result.byLink).toEqual({});
    expect(result.trendDates).toHaveLength(14);
    expect(db.calls).toEqual([]);
  });
});
