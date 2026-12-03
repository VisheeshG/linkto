import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { fakeSupabase, type Row } from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ admin: null as unknown }));

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => state.admin }));
// Project "demo" is open; "locked" needs `Authorization: Bearer good`.
vi.mock("@/lib/public-project", () => ({
  loadAuthorizedProject: async (request: Request, slug: string) => {
    if (slug !== "demo" && slug !== "locked") {
      return { response: NextResponse.json({ error: "Project not found" }, { status: 404 }) };
    }
    if (slug === "locked" && request.headers.get("authorization") !== "Bearer good") {
      return {
        response: NextResponse.json(
          { error: "Password required", requiresPassword: true },
          { status: 401 }
        ),
      };
    }
    return {
      project: { id: `project-${slug}`, name: slug, description: null, slug, brand_id: null },
      hasPasswords: slug === "locked",
    };
  },
}));

const LINK_A = "00000000-0000-4000-8000-00000000000a";
const LINK_B = "00000000-0000-4000-8000-00000000000b";
const LINK_LOCKED = "00000000-0000-4000-8000-00000000000c";
const LINK_ELSEWHERE = "00000000-0000-4000-8000-00000000000d";

const LINKS: Row[] = [
  { id: LINK_A, project_id: "project-demo" },
  { id: LINK_B, project_id: "project-demo" },
  { id: LINK_LOCKED, project_id: "project-locked" },
  { id: LINK_ELSEWHERE, project_id: "project-elsewhere" },
];

let nextId = 0;
function click(overrides: Row = {}): Row {
  nextId += 1;
  return {
    id: `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`,
    link_id: LINK_A,
    creator_username: "alice",
    submission_number: null,
    country: "India",
    state: "Goa",
    city: "Panaji",
    device_type: "mobile",
    browser: "Chrome",
    os: "Android",
    referrer: null,
    clicked_at: "2026-10-20T10:00:00.000Z",
    traffic_type: "human",
    bot_reason: null,
    visitor_hash: "v1",
    ip_address: "203.0.113.9",
    user_agent: "Mozilla/5.0 (secret)",
    ...overrides,
  };
}

const CLICKS: Row[] = [
  click({ clicked_at: "2026-10-20T10:00:00.000Z" }),
  click({ clicked_at: "2026-10-20T10:00:00.000Z", creator_username: "bob" }),
  click({ clicked_at: "2026-10-21T10:00:00.000Z", traffic_type: "bot", bot_reason: "Known bot user agent" }),
  click({ clicked_at: "2026-10-22T10:00:00.000Z", link_id: LINK_B }),
  click({ clicked_at: "2026-10-22T10:00:00.000Z", link_id: LINK_LOCKED }),
  click({ clicked_at: "2026-10-22T10:00:00.000Z", link_id: LINK_ELSEWHERE }),
];

type Routes = {
  report: typeof import("@/app/api/public/projects/[slug]/report/route").GET;
  clicks: typeof import("@/app/api/public/projects/[slug]/clicks/route").GET;
};

/** Fresh modules, so nothing is remembered about missing functions. */
async function routes(): Promise<Routes> {
  vi.resetModules();
  return {
    report: (await import("@/app/api/public/projects/[slug]/report/route")).GET,
    clicks: (await import("@/app/api/public/projects/[slug]/clicks/route")).GET,
  };
}

function get(
  handler: Routes["report"],
  slug: string,
  search: string,
  token?: string
): Promise<Response> {
  const request = new NextRequest(`http://localhost/api/public/projects/${slug}/x${search}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  return handler(request, { params: Promise.resolve({ slug }) });
}

const filtersParam = (filters: unknown) => `filters=${encodeURIComponent(JSON.stringify(filters))}`;
const cursorParam = (cursor: unknown) => Buffer.from(JSON.stringify(cursor)).toString("base64url");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  state.admin = null;
});

describe("GET /api/public/projects/{slug}/report", () => {
  it("reports every link of the project when no link_id is given", async () => {
    const db = fakeSupabase({
      tables: { links: LINKS, link_clicks: CLICKS },
      rpc: { click_report: () => ({ data: { totals: { clicks: 4 }, meta: { source: "rollup" } } }) },
    });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", "?start=2026-10-19&end=2026-10-25&tz=Asia/Kolkata&human=1");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const args = db.rpcCalls("click_report")[0].args!;
    expect([...(args.p_link_ids as string[])].sort()).toEqual([LINK_A, LINK_B]);
    expect(args).toMatchObject({
      p_start: "2026-10-19",
      p_end: "2026-10-25",
      p_tz: "Asia/Kolkata",
      p_human_only: true,
      p_filters: {},
    });
    const body = await response.json();
    expect(body.totals.clicks).toBe(4);
    expect(body.meta.source).toBe("rollup");
    expect(body.series).toEqual([]);
  });

  it("passes link ids, filters and all time through", async () => {
    const db = fakeSupabase({
      tables: { links: LINKS },
      rpc: { click_report: () => ({ data: {} }) },
    });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(
      report,
      "demo",
      `?link_id=${LINK_B}&link_id=${LINK_A.toUpperCase()}&${filtersParam({ creator: "", city: "Panaji" })}`
    );

    expect(response.status).toBe(200);
    expect(db.rpcCalls("click_report")[0].args).toEqual({
      p_link_ids: [LINK_B, LINK_A],
      p_start: null,
      p_end: null,
      p_tz: "UTC",
      p_human_only: false,
      p_filters: { creator: "", city: "Panaji" },
    });
  });

  it.each([
    ["a link of another project", `?link_id=${LINK_ELSEWHERE}`],
    ["one of several links outside the project", `?link_id=${LINK_A}&link_id=${LINK_LOCKED}`],
    ["an id that is not a UUID", "?link_id=1%20or%201=1"],
    ["a link that does not exist", "?link_id=00000000-0000-4000-8000-0000000000ff"],
  ])("answers 404 for %s", async (_name, search) => {
    const db = fakeSupabase({
      tables: { links: LINKS, link_clicks: CLICKS },
      rpc: { click_report: () => ({ data: {} }) },
    });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", search);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Link not found" });
    expect(db.rpcCalls("click_report")).toEqual([]);
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });

  it("requires the access token of a protected project", async () => {
    const db = fakeSupabase({
      tables: { links: LINKS, link_clicks: CLICKS },
      rpc: { click_report: () => ({ data: {} }) },
    });
    state.admin = db.client;
    const { report } = await routes();

    for (const token of [undefined, "wrong"]) {
      const response = await get(report, "locked", "", token);
      expect(response.status).toBe(401);
    }
    expect(db.calls).toEqual([]);

    const allowed = await get(report, "locked", "", "good");
    expect(allowed.status).toBe(200);
    expect(db.rpcCalls("click_report")[0].args!.p_link_ids).toEqual([LINK_LOCKED]);

    // The token of one project does not open the links of another.
    expect((await get(report, "locked", `?link_id=${LINK_A}`, "good")).status).toBe(404);
  });

  it("answers 404 for an unknown project", async () => {
    state.admin = fakeSupabase().client;
    const { report } = await routes();
    expect((await get(report, "nope", "")).status).toBe(404);
  });

  it.each([
    ["a start that is not a date", "?start=yesterday"],
    ["a day that does not exist", "?end=2026-02-30"],
    ["an end far in the future", "?start=1000-01-01&end=9999-12-31"],
    ["an end after 2100", "?start=2026-11-01&end=2101-01-01"],
    ["a start before 2000", "?start=1999-12-31"],
    ["a start after the end", "?start=2026-10-25&end=2026-10-19"],
    ["filters that are not JSON", "?filters=country:India"],
    ["filters that are a list", `?${filtersParam(["India"])}`],
    ["filters that are null", "?filters=null"],
    ["an unknown filter", `?${filtersParam({ ip_address: "203.0.113.9" })}`],
    ["a filter value that is not text", `?${filtersParam({ country: 91 })}`],
    ["a filter value over 200 characters", `?${filtersParam({ city: "x".repeat(201) })}`],
    ["more than 200 links", `?${Array.from({ length: 201 }, (_, i) => `link_id=00000000-0000-4000-8000-${String(i).padStart(12, "0")}`).join("&")}`],
  ])("answers 400 for %s", async (_name, search) => {
    const db = fakeSupabase({ tables: { links: LINKS }, rpc: { click_report: () => ({ data: {} }) } });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", search);
    expect(response.status).toBe(400);
    expect(db.calls).toEqual([]);
  });

  it("accepts a 200-character filter value and treats an unknown zone as UTC", async () => {
    const db = fakeSupabase({ tables: { links: LINKS }, rpc: { click_report: () => ({ data: {} }) } });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(
      report,
      "demo",
      `?tz=${encodeURIComponent("Mars/Olympus'; drop table")}&${filtersParam({ city: "x".repeat(200) })}`
    );
    expect(response.status).toBe(200);
    expect(db.rpcCalls("click_report")[0].args).toMatchObject({ p_tz: "UTC" });
  });

  it("accepts every report year from 2000 to 2100", async () => {
    const db = fakeSupabase({ tables: { links: LINKS }, rpc: { click_report: () => ({ data: {} }) } });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", "?start=2000-01-01&end=2100-12-31");
    expect(response.status).toBe(200);
    expect(db.rpcCalls("click_report")[0].args).toMatchObject({ p_start: "2000-01-01", p_end: "2100-12-31" });
  });

  it.each([
    ["Asia/Kolkata", "Asia/Kolkata"],
    ["asia/kolkata", "asia/kolkata"],
    ["Asia/Calcutta", "Asia/Calcutta"],
    ["America/Argentina/Buenos_Aires", "America/Argentina/Buenos_Aires"],
    ["Etc/GMT-5", "Etc/GMT-5"],
    ["UTC", "UTC"],
    ["+05:30", "UTC"],
    ["-08:00", "UTC"],
    ["+0530", "UTC"],
    ["+05", "UTC"],
  ])("passes the zone %s to the database as %s", async (zone, expected) => {
    const db = fakeSupabase({ tables: { links: LINKS }, rpc: { click_report: () => ({ data: {} }) } });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", `?start=2026-11-01&end=2026-11-30&tz=${encodeURIComponent(zone)}`);
    expect(response.status).toBe(200);
    expect(db.rpcCalls("click_report")[0].args).toMatchObject({ p_tz: expected });
  });

  it.each(["22008", "22P02", "22023"])(
    "answers 400, not 500, when the database cannot read a value (%s)",
    async (code) => {
      const db = fakeSupabase({
        tables: { links: LINKS },
        rpc: { click_report: () => ({ error: { code, message: "date out of range" } }) },
      });
      state.admin = db.client;
      const { report } = await routes();

      const response = await get(report, "demo", "?start=2026-11-01&end=2026-11-30");
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "A value in the request is out of range or malformed" });
      expect(console.error).not.toHaveBeenCalled();
    }
  );

  it("without the SQL function builds the report from rows, never exposing IPs or user agents", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", "?start=2026-10-19&end=2026-10-25&tz=UTC");
    expect(response.status).toBe(200);
    const text = await response.text();
    const body = JSON.parse(text);
    expect(body.meta.source).toBe("legacy");
    expect(body.totals.clicks).toBe(4); // three of link A and one of link B
    expect(body.traffic).toMatchObject({ total: 4, human: 3, bot: 1 });
    expect(body.links).toEqual([
      { linkId: LINK_A, clicks: 3 },
      { linkId: LINK_B, clicks: 1 },
    ]);
    expect(text).not.toMatch(/203\.0\.113\.9|secret|ip_address|user_agent/);
    for (const call of db.tableCalls("link_clicks")) {
      expect(call.select).not.toMatch(/ip_address|user_agent|\*/);
    }
  });

  it("answers 422 REPORT_TOO_LARGE when the database gives up", async () => {
    const db = fakeSupabase({
      tables: { links: LINKS },
      rpc: {
        click_report: () => ({
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        }),
      },
    });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", "");
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.code).toBe("REPORT_TOO_LARGE");
    expect(body.error).toMatch(/shorter date range/i);
  });

  it("answers 500 without details for any other failure", async () => {
    const db = fakeSupabase({
      tables: { links: LINKS },
      rpc: { click_report: () => ({ error: { code: "XX000", message: "secret internals" } }) },
    });
    state.admin = db.client;
    const { report } = await routes();

    const response = await get(report, "demo", "");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
  });
});

describe("GET /api/public/projects/{slug}/clicks", () => {
  const ANALYTICS_COLUMNS = [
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
  ];

  it("called the old way returns every click of the link as { clicks }", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    const response = await get(clicks, "demo", `?link_id=${LINK_A}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(Object.keys(body)).toEqual(["clicks"]);
    expect(body.clicks).toHaveLength(3);
    expect(body.clicks[0].clicked_at).toBe("2026-10-21T10:00:00.000Z"); // newest first
    expect(Object.keys(body.clicks[0]).sort()).toEqual(ANALYTICS_COLUMNS);

    const byCreator = await (await get(clicks, "demo", `?link_id=${LINK_A}&creator=bob`)).json();
    expect(byCreator.clicks.map((row: Row) => row.creator_username)).toEqual(["bob"]);
  });

  it("called the old way stops at the newest 50,000 and says so", async () => {
    const start = Date.parse("2026-10-01T00:00:00.000Z");
    const many = Array.from({ length: 50_001 }, (_, i) =>
      click({ clicked_at: new Date(start + i * 1000).toISOString() })
    );
    state.admin = fakeSupabase({ tables: { links: LINKS, link_clicks: many } }).client;
    const { clicks } = await routes();

    const body = await (await get(clicks, "demo", `?link_id=${LINK_A}`)).json();
    expect(body.truncated).toBe(true);
    expect(body.clicks).toHaveLength(50_000);
    expect(body.clicks[0].clicked_at).toBe(new Date(start + 50_000 * 1000).toISOString());
    expect(body.clicks[49_999].clicked_at).toBe(new Date(start + 1000).toISOString());
  }, 30_000);

  it("returns one page and a cursor when a paging parameter is present", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    const first = await (await get(clicks, "demo", `?link_id=${LINK_A}&limit=2`)).json();
    expect(Object.keys(first).sort()).toEqual(["nextCursor", "rows"]);
    expect(first.rows).toHaveLength(2);
    expect(Object.keys(first.rows[0]).sort()).toEqual(ANALYTICS_COLUMNS);

    const second = await (
      await get(clicks, "demo", `?link_id=${LINK_A}&limit=2&cursor=${encodeURIComponent(first.nextCursor)}`)
    ).json();
    expect(second.rows).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.rows, ...second.rows].map((row: Row) => row.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("applies human, filters, from and to", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    const search =
      `?link_id=${LINK_A}&human=1&${filtersParam({ country: "India" })}` +
      `&from=${encodeURIComponent("2026-10-20T15:30:00+05:30")}&to=2026-10-21T10:00:00Z&creator=bob`;
    const body = await (await get(clicks, "demo", search)).json();

    expect(body.rows.map((row: Row) => row.creator_username)).toEqual(["bob"]);
    expect(db.tableCalls("link_clicks")[0].filters).toEqual([
      ["eq", "link_id", LINK_A],
      ["eq", "creator_username", "bob"],
      ["eq", "country", "India"],
      ["eq", "traffic_type", "human"],
      ["gte", "clicked_at", "2026-10-20T15:30:00+05:30"],
      ["lt", "clicked_at", "2026-10-21T10:00:00Z"],
    ]);
  });

  it("clamps limit to 1–500", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    await get(clicks, "demo", `?link_id=${LINK_A}&limit=0`);
    await get(clicks, "demo", `?link_id=${LINK_A}&limit=99999`);
    await get(clicks, "demo", `?link_id=${LINK_A}&human=1`);
    expect(db.tableCalls("link_clicks").map((call) => call.limit)).toEqual([2, 501, 101]);
  });

  it.each([
    ["no link_id", "?limit=5"],
    ["two link_ids called the old way", `?link_id=${LINK_A}&link_id=${LINK_B}`],
    ["an empty link_id among others", `?link_id=${LINK_A}&link_id=&limit=5`],
    [
      "more than 100 link_ids",
      `?limit=5&${Array.from({ length: 101 }, (_, i) => `link_id=00000000-0000-4000-8000-${String(i).padStart(12, "0")}`).join("&")}`,
    ],
    ["a limit that is not a number", `?link_id=${LINK_A}&limit=ten`],
    ["a negative limit", `?link_id=${LINK_A}&limit=-1`],
    ["a cursor that was not issued", `?link_id=${LINK_A}&cursor=AAAA`],
    ["an oversized cursor", `?link_id=${LINK_A}&cursor=${"A".repeat(8001)}`],
    ["a from without an offset", `?link_id=${LINK_A}&from=2026-10-20T10:00:00`],
    ["a to that is not a time", `?link_id=${LINK_A}&to=tomorrow`],
    ["a from on a day that does not exist", `?link_id=${LINK_A}&from=2026-02-30T00:00Z`],
    ["a to at an hour that does not exist", `?link_id=${LINK_A}&to=2026-10-20T24:30:00Z`],
    ["a cursor whose id is not a UUID", `?link_id=${LINK_A}&cursor=${cursorParam({ t: "2026-10-20T10:00:00.000Z", b: "zz" })}`],
    ["a cursor whose ids are not UUIDs", `?link_id=${LINK_A}&cursor=${cursorParam({ t: "2026-10-20T10:00:00.000Z", i: ["zz"] })}`],
    ["a cursor time that is not a time", `?link_id=${LINK_A}&cursor=${cursorParam({ t: "9999-99-99T99:99Z", b: LINK_B })}`],
    ["a cursor time on a day that does not exist", `?link_id=${LINK_A}&cursor=${cursorParam({ t: "2026-02-30T10:00:00Z", i: [LINK_B] })}`],
    ["unknown filters", `?link_id=${LINK_A}&${filtersParam({ user_agent: "x" })}`],
    ["a creator over 200 characters", `?link_id=${LINK_A}&creator=${"x".repeat(201)}`],
  ])("answers 400 for %s", async (_name, search) => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    const response = await get(clicks, "demo", search);
    expect(response.status).toBe(400);
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });

  it("pages several links as one newest-first list under one cursor", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    const rows: Row[] = [];
    let cursor: string | null = null;
    let requests = 0;
    do {
      const search: string =
        `?link_id=${LINK_A}&link_id=${LINK_B.toUpperCase()}&limit=2` +
        (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
      const response = await get(clicks, "demo", search);
      expect(response.status).toBe(200);
      const body = await response.json();
      rows.push(...body.rows);
      cursor = body.nextCursor;
      requests += 1;
    } while (cursor);

    expect(requests).toBe(2);
    expect(rows.map((row) => [row.link_id, row.clicked_at])).toEqual([
      [LINK_B, "2026-10-22T10:00:00.000Z"],
      [LINK_A, "2026-10-21T10:00:00.000Z"],
      [LINK_A, "2026-10-20T10:00:00.000Z"],
      [LINK_A, "2026-10-20T10:00:00.000Z"],
    ]);
    expect(db.tableCalls("link_clicks")[0].filters[0]).toEqual(["in", "link_id", [LINK_A, LINK_B]]);
  });

  it("answers 404 when one of several links is outside the project", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    const response = await get(clicks, "demo", `?link_id=${LINK_A}&link_id=${LINK_ELSEWHERE}&limit=5`);
    expect(response.status).toBe(404);
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });

  it("answers 400, not 500, when the database cannot read a value", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();
    // The link check passes; the click query then fails as Postgres would.
    const from = db.client.from.bind(db.client);
    (db.client as unknown as { from: (table: string) => unknown }).from = (table: string) =>
      table === "link_clicks"
        ? fakeSupabase({ tableError: { code: "22P02", message: "invalid input syntax for type uuid" } }).client.from(table)
        : from(table);

    const response = await get(clicks, "demo", `?link_id=${LINK_A}&limit=5`);
    expect(response.status).toBe(400);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 404 for a link outside the project, paged or not", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    for (const search of [
      `?link_id=${LINK_ELSEWHERE}`,
      `?link_id=${LINK_ELSEWHERE}&limit=5`,
      "?link_id=not-a-uuid&limit=5",
    ]) {
      const response = await get(clicks, "demo", search);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "Link not found" });
    }
    expect(db.tableCalls("link_clicks")).toEqual([]);
  });

  it("requires the access token of a protected project", async () => {
    const db = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } });
    state.admin = db.client;
    const { clicks } = await routes();

    expect((await get(clicks, "locked", `?link_id=${LINK_LOCKED}&limit=5`)).status).toBe(401);
    expect((await get(clicks, "locked", `?link_id=${LINK_LOCKED}`)).status).toBe(401);
    expect(db.calls).toEqual([]);

    const allowed = await get(clicks, "locked", `?link_id=${LINK_LOCKED}&limit=5`, "good");
    expect((await allowed.json()).rows).toHaveLength(1);
  });
});

describe("GET /api/public/projects/{slug}", () => {
  it("answers a protected report without a token with 200, locked, and nothing but the name", async () => {
    state.admin = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } }).client;
    vi.resetModules();
    const { GET } = await import("@/app/api/public/projects/[slug]/route");
    const request = new NextRequest("http://localhost/api/public/projects/locked");
    const response = await GET(request, { params: Promise.resolve({ slug: "locked" }) });

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.locked).toBe(true);
    expect(body.links).toBeUndefined();
    expect(body.linkStats).toBeUndefined();
  });

  it("still answers 404 for an unknown report", async () => {
    state.admin = fakeSupabase({ tables: { links: LINKS, link_clicks: CLICKS } }).client;
    vi.resetModules();
    const { GET } = await import("@/app/api/public/projects/[slug]/route");
    const response = await GET(new NextRequest("http://localhost/api/public/projects/nope"), {
      params: Promise.resolve({ slug: "nope" }),
    });
    expect(response.status).toBe(404);
  });
});
