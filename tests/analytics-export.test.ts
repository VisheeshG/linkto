import { describe, expect, it, vi } from "vitest";
import type { LinkClick } from "@/lib/supabase";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { buildReportFromClicks, type ReportQuery } from "@/lib/click-report";
import { buildFunnel, type ConversionSummaryRow } from "@/lib/conversions";
import {
  buildClicksSheet,
  buildCreatorRows,
  buildCreatorsSheet,
  buildSummaryRows,
  buildSummarySheets,
  describeClickDetail,
  exportFileName,
  mergeNewestClicks,
  pdfText,
  type ExportInput,
} from "@/lib/analytics-export";

let nextId = 0;
function click(overrides: Partial<LinkClick>): LinkClick {
  nextId += 1;
  return {
    id: `c-${String(nextId).padStart(5, "0")}`,
    link_id: "link-1",
    creator_username: "asha",
    submission_number: "sub1",
    country: "India",
    state: "Maharashtra",
    city: "Mumbai",
    device_type: "mobile",
    browser: "Chrome",
    os: "Android",
    referrer: null,
    clicked_at: "2026-11-10T06:00:00.000Z",
    traffic_type: "human",
    bot_reason: null,
    visitor_hash: `v-${nextId}`,
    ...overrides,
  };
}

const CLICKS: LinkClick[] = [
  click({ creator_username: "asha" }),
  click({ creator_username: "asha", city: "Pune", clicked_at: "2026-11-11T06:00:00.000Z" }),
  click({ creator_username: "vish", device_type: "desktop", clicked_at: "2026-11-12T06:00:00.000Z" }),
  click({ creator_username: null, country: null, state: null, city: null }),
  click({ creator_username: "asha", traffic_type: "bot", bot_reason: "WhatsApp link preview" }),
];

const QUERY: ReportQuery = {
  linkIds: ["link-1"],
  startDate: "2026-11-10",
  endDate: "2026-11-12",
  timeZone: "Asia/Kolkata",
  humanOnly: true,
};

function summary(creator: string, type: ConversionSummaryRow["event_type"], events: number, revenue = 0, verified = 0): ConversionSummaryRow {
  return { link_id: "link-1", creator_username: creator, event_type: type, event_name: type, currency: "INR", events, revenue, verified_events: verified };
}

const FUNNEL = buildFunnel({
  summary: [
    summary("asha", "visit", 2),
    summary("asha", "signup", 1),
    summary("asha", "purchase", 1, 1499, 1),
    summary("meera", "purchase", 1, 999),
  ],
  clicksByCreator: [
    { creator_username: "asha", clicks: 2 },
    { creator_username: "vish", clicks: 1 },
    { creator_username: "", clicks: 1 },
  ],
});

function input(overrides: Partial<ExportInput> = {}): ExportInput {
  return {
    title: "Summer Shred - YouTube",
    scopeLabel: "One link",
    report: buildReportFromClicks(CLICKS, QUERY, { now: new Date("2026-11-12T12:00:00Z") }),
    funnel: FUNNEL,
    hideBots: true,
    filters: {},
    linkTitles: { "link-1": "Summer Shred - YouTube" },
    generatedAt: new Date("2026-11-12T12:00:00Z"),
    ...overrides,
  };
}

const row = (rows: (string | number)[][], label: string) => rows.find((r) => r[0] === label)?.[1];

describe("summary rows", () => {
  it("states the scope, range, zone, bot switch and filters, then the headline numbers", () => {
    const rows = buildSummaryRows(input());
    expect(row(rows, "Report")).toBe("Summer Shred - YouTube");
    expect(row(rows, "Date range")).toBe("10 – 12 Nov 2026");
    expect(row(rows, "Time zone")).toBe("Asia/Kolkata");
    expect(row(rows, "Generated")).toBe("12 Nov 2026, 17:30");
    expect(row(rows, "Bots")).toMatch(/^Hidden/);
    expect(row(rows, "Filters")).toBe("None");
    expect(row(rows, "Genuine clicks")).toBe(4);
    expect(row(rows, "All clicks incl. bots")).toBe(5);
    expect(row(rows, "Bots & link previews")).toBe(1);
    expect(row(rows, "Creators")).toBe(2);
    expect(row(rows, "Purchases")).toBe(2);
    expect(row(rows, "Purchases verified by server")).toBe(1);
    expect(row(rows, "Revenue")).toBe("INR 2,498");
  });

  it("names the count 'All clicks' when bots are included and words the filters", () => {
    const rows = buildSummaryRows(
      input({ hideBots: false, filters: { creator: "", submission: "sub2", city: "Pune" } })
    );
    expect(row(rows, "All clicks")).toBeDefined();
    expect(row(rows, "Genuine clicks")).toBeUndefined();
    expect(row(rows, "Bots")).toMatch(/^Included/);
    expect(row(rows, "Filters")).toBe("City: Pune; Creator: No creator in URL; Post: 2nd post");
  });

  it("uses the creator's own conversions when filtered by a creator", () => {
    const rows = buildSummaryRows(input({ filters: { creator: "asha" } }));
    expect(row(rows, "Purchases")).toBe(1);
    expect(row(rows, "Revenue")).toBe("INR 1,499");
  });

  it("leaves out conversions when the scope has none, and notes capped click detail", () => {
    const rows = buildSummaryRows(input({ funnel: null }), { listed: 300, total: 5884, cap: 300 });
    expect(row(rows, "Visits")).toBeUndefined();
    expect(row(rows, "Click detail")).toBe(
      "Only the newest 300 of 5,884 clicks are listed (the limit for this file is 300). The totals above cover all of them."
    );
  });
});

describe("creators", () => {
  it("joins report clicks with the funnel; '' is the no-creator row; event-only creators come last", () => {
    const rows = buildCreatorRows(input().report, FUNNEL, { includeEventOnly: true });
    expect(rows.map((r) => [r.creator, r.clicks, r.purchases])).toEqual([
      ["asha", 2, 1],
      ["", 1, 0],
      ["vish", 1, 0],
      ["meera", 0, 1],
    ]);
  });

  it("adds a Total row whose numbers match the summary", () => {
    const sheet = buildCreatorsSheet(input());
    expect(sheet.columns).toContain("Revenue");
    const total = sheet.rows[sheet.rows.length - 1];
    expect(total.slice(1, 3)).toEqual(["Total", 4]);
    expect(total[sheet.columns.indexOf("Purchases")]).toBe(2);
    expect(total[sheet.columns.indexOf("Revenue")]).toBe("INR 2,498");
    expect(sheet.rows.find((r) => r[1] === "No creator in URL")).toBeDefined();
  });

  it("has no conversion columns without a funnel", () => {
    expect(buildCreatorsSheet(input({ funnel: null })).columns).toEqual([
      "Rank",
      "Creator",
      "Clicks",
      "Share of clicks",
      "Last click",
    ]);
  });
});

describe("workbook sheets", () => {
  it("lists every summary sheet, with clicks by day summing to the total", () => {
    const sheets = buildSummarySheets(input());
    expect(sheets.map((s) => s.name)).toEqual([
      "Summary",
      "Clicks by day",
      "Creators",
      "Countries",
      "States",
      "Cities",
      "Devices",
      "Browsers",
      "Operating systems",
      "Referrers",
      "Posts",
      "Traffic quality",
    ]);
    const days = sheets[1].rows;
    expect(days.map((r) => r[0])).toEqual(["2026-11-10", "2026-11-11", "2026-11-12"]);
    expect(days.reduce((sum, r) => sum + Number(r[2]), 0)).toBe(4);
    expect(sheets.find((s) => s.name === "Referrers")?.rows[0][1]).toBe("Direct / unknown");
  });

  it("adds a Links sheet for several links and a Link column to the clicks", () => {
    const titles = { "link-1": "YouTube", "link-2": "Instagram" };
    expect(buildSummarySheets(input({ linkTitles: titles })).some((s) => s.name === "Links")).toBe(true);
    const clicks = buildClicksSheet(CLICKS.slice(0, 1), "Asia/Kolkata", titles);
    expect(clicks.columns.slice(0, 3)).toEqual(["Time", "Link", "Creator"]);
    expect(clicks.rows[0].slice(0, 4)).toEqual(["2026-11-10 11:30:00", "YouTube", "asha", "1st post"]);
  });
});

describe("newest clicks over several links", () => {
  it("merges pages newest first and stops at the cap", async () => {
    const byLink: Record<string, LinkClick[]> = {
      a: [click({ id: "a3", clicked_at: "2026-11-12T03:00:00Z" }), click({ id: "a1", clicked_at: "2026-11-10T03:00:00Z" })],
      b: [click({ id: "b2", clicked_at: "2026-11-11T03:00:00Z" }), click({ id: "b0", clicked_at: "2026-11-09T03:00:00Z" })],
    };
    const loadPage = async (linkId: string, cursor: string | null, limit: number) => {
      const start = cursor ? Number(cursor) : 0;
      const rows = byLink[linkId].slice(start, start + limit);
      const next = start + limit < byLink[linkId].length ? String(start + limit) : null;
      return { rows, nextCursor: next };
    };
    expect((await mergeNewestClicks(["a", "b"], 3, loadPage)).map((c) => c.id)).toEqual(["a3", "b2", "a1"]);
    expect((await mergeNewestClicks(["a", "b"], 10, loadPage)).map((c) => c.id)).toEqual(["a3", "b2", "a1", "b0"]);
  });
});

describe("files", () => {
  it("names files from the title and the day in the report's zone", () => {
    expect(exportFileName("Summer Shred - YouTube link", new Date("2026-12-01T20:00:00Z"), "Asia/Kolkata")).toBe(
      "summer-shred-youtube-link-analytics-2026-12-02"
    );
    expect(exportFileName("₹", new Date("2026-12-01T00:00:00Z"), "UTC")).toBe("linkto-analytics-2026-12-01");
  });

  it("keeps PDF text inside the standard fonts", () => {
    expect(pdfText("₹2,498 · clicks → purchases ≈ 4")).toBe("INR 2,498 · clicks to purchases approx.  4");
  });

  it("describes an uncapped click list", () => {
    expect(describeClickDetail({ listed: 4, total: 4, cap: 300 })).toBe("All 4 clicks are listed.");
  });
});
