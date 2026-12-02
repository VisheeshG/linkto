import { describe, expect, it, vi } from "vitest";
import type { LinkClick } from "@/lib/supabase";

// The module under test also holds the owner's browser client; these tests
// only use its pure functions.
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import {
  buildReportFromClicks,
  dayRangeToInstants,
  type ReportFilters,
  type ReportQuery,
} from "@/lib/click-report";

let nextId = 0;

function click(overrides: Partial<LinkClick>): LinkClick {
  nextId += 1;
  return {
    id: `click-${String(nextId).padStart(6, "0")}`,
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
    clicked_at: "2026-10-20T10:00:00Z",
    traffic_type: "human",
    bot_reason: null,
    visitor_hash: null,
    ...overrides,
  };
}

function query(overrides: Partial<ReportQuery> = {}): ReportQuery {
  return {
    linkIds: [],
    startDate: "2026-10-19",
    endDate: "2026-10-25",
    timeZone: "UTC",
    humanOnly: false,
    ...overrides,
  };
}

// One week (19–25 Oct, UTC) with eight clicks inside it, two in the week
// before, one earlier still and one after. The numbers below are counted by hand.
const WEEK: LinkClick[] = [
  /* 1 */ click({ clicked_at: "2026-10-20T10:00:00Z", visitor_hash: "v1", referrer: "https://www.instagram.com/p/x" }),
  /* 2 */ click({ clicked_at: "2026-10-20T11:00:00Z", visitor_hash: "v1", referrer: "https://WWW.Instagram.com/" }),
  /* 3 */ click({
    clicked_at: "2026-10-21T09:00:00Z",
    creator_username: "bob",
    visitor_hash: "v2",
    link_id: "link-2",
    state: "Karnataka",
    city: "Bengaluru",
    device_type: "desktop",
    browser: "Firefox",
    os: "Windows",
    referrer: "android-app://com.instagram.android/",
  }),
  /* 4 */ click({
    clicked_at: "2026-10-21T23:59:59Z",
    creator_username: null,
    submission_number: null,
    city: null,
  }),
  /* 5 */ click({
    clicked_at: "2026-10-22T00:00:00Z",
    traffic_type: "bot",
    bot_reason: "Known bot user agent",
    visitor_hash: "v3",
    country: "United States",
    state: "California",
    city: "San Jose",
    device_type: "desktop",
    os: "Linux",
  }),
  /* 6 */ click({
    clicked_at: "2026-10-22T05:00:00Z",
    traffic_type: "datacenter",
    bot_reason: "Datacenter IP",
    creator_username: "bob",
    link_id: "link-2",
    country: "United States",
    state: "Virginia",
    city: "Ashburn",
    device_type: "desktop",
    browser: null,
    os: null,
  }),
  /* 7 */ click({
    clicked_at: "2026-10-23T05:00:00Z",
    traffic_type: "suspicious",
    bot_reason: null,
    creator_username: "carol",
    visitor_hash: "v1",
  }),
  /* 8 */ click({
    clicked_at: "2026-10-25T23:59:59Z",
    creator_username: "carol",
    visitor_hash: "v4",
    link_id: "link-2",
    device_type: "tablet",
    browser: "Safari",
    os: "iOS",
    referrer: "not a url",
  }),
  // The week before (12–18 Oct): the previous period.
  /* 9 */ click({ clicked_at: "2026-10-18T23:59:59Z", visitor_hash: "v9" }),
  /* 10 */ click({
    clicked_at: "2026-10-12T00:00:00Z",
    traffic_type: "bot",
    bot_reason: "Known bot user agent",
    creator_username: "bob",
  }),
  // Outside both.
  /* 11 */ click({ clicked_at: "2026-10-11T23:59:59Z" }),
  /* 12 */ click({ clicked_at: "2026-10-26T00:00:00Z", creator_username: "dave", visitor_hash: "v5" }),
];

describe("buildReportFromClicks", () => {
  it("builds every part of the report for a date range", () => {
    expect(buildReportFromClicks(WEEK, query())).toEqual({
      range: { startDate: "2026-10-19", endDate: "2026-10-25", timeZone: "UTC" },
      totals: {
        clicks: 8,
        // v1, v2, v3, v4 and the two clicks without a hash
        uniqueVisitors: 6,
        uniqueVisitorsApprox: false,
        firstClickAt: "2026-10-20T10:00:00Z",
        lastClickAt: "2026-10-25T23:59:59Z",
      },
      traffic: {
        total: 8,
        human: 5,
        bot: 1,
        datacenter: 1,
        suspicious: 1,
        reasons: [
          { label: "Datacenter IP", clicks: 1 },
          { label: "Known bot user agent", clicks: 1 },
          { label: "Unclassified", clicks: 1 },
        ],
      },
      previous: { clicks: 2 },
      series: [
        { date: "2026-10-20", clicks: 2 },
        { date: "2026-10-21", clicks: 2 },
        { date: "2026-10-22", clicks: 2 },
        { date: "2026-10-23", clicks: 1 },
        { date: "2026-10-25", clicks: 1 },
      ],
      creators: [
        { creator: "alice", clicks: 3, lastClickAt: "2026-10-22T00:00:00Z" },
        { creator: "bob", clicks: 2, lastClickAt: "2026-10-22T05:00:00Z" },
        { creator: "carol", clicks: 2, lastClickAt: "2026-10-25T23:59:59Z" },
        { creator: "", clicks: 1, lastClickAt: "2026-10-21T23:59:59Z" },
      ],
      creatorCount: 3,
      links: [
        { linkId: "link-1", clicks: 5 },
        { linkId: "link-2", clicks: 3 },
      ],
      countries: [
        { label: "India", clicks: 6 },
        { label: "United States", clicks: 2 },
      ],
      states: [
        { state: "Maharashtra", country: "India", clicks: 5 },
        { state: "California", country: "United States", clicks: 1 },
        { state: "Karnataka", country: "India", clicks: 1 },
        { state: "Virginia", country: "United States", clicks: 1 },
      ],
      cities: [
        { city: "Mumbai", state: "Maharashtra", country: "India", clicks: 4 },
        { city: "Ashburn", state: "Virginia", country: "United States", clicks: 1 },
        { city: "Bengaluru", state: "Karnataka", country: "India", clicks: 1 },
        { city: "San Jose", state: "California", country: "United States", clicks: 1 },
      ],
      cityCount: 4,
      devices: [
        { label: "mobile", clicks: 4 },
        { label: "desktop", clicks: 3 },
        { label: "tablet", clicks: 1 },
      ],
      browsers: [
        { label: "Chrome", clicks: 5 },
        { label: "Firefox", clicks: 1 },
        { label: "Safari", clicks: 1 },
      ],
      // Ties are in byte order: upper case before lower case.
      operatingSystems: [
        { label: "Android", clicks: 4 },
        { label: "Linux", clicks: 1 },
        { label: "Windows", clicks: 1 },
        { label: "iOS", clicks: 1 },
      ],
      referrers: [
        { label: "", clicks: 5 },
        { label: "instagram.com", clicks: 2 },
        { label: "com.instagram.android", clicks: 1 },
      ],
      submissions: [{ label: "sub1", clicks: 7 }],
      allTime: {
        clicks: 12,
        firstClickAt: "2026-10-11T23:59:59Z",
        lastClickAt: "2026-10-26T00:00:00Z",
      },
      meta: { source: "legacy" },
    });
  });

  it("the bot switch changes the totals and the lists, not the traffic summary", () => {
    const all = buildReportFromClicks(WEEK, query());
    const humans = buildReportFromClicks(WEEK, query({ humanOnly: true }));

    expect(humans.totals).toEqual({
      clicks: 5,
      uniqueVisitors: 4, // v1, v2, v4 and one click without a hash
      uniqueVisitorsApprox: false,
      firstClickAt: "2026-10-20T10:00:00Z",
      lastClickAt: "2026-10-25T23:59:59Z",
    });
    expect(humans.traffic).toEqual(all.traffic);
    expect(humans.previous).toEqual({ clicks: 1 });
    expect(humans.series).toEqual([
      { date: "2026-10-20", clicks: 2 },
      { date: "2026-10-21", clicks: 2 },
      { date: "2026-10-25", clicks: 1 },
    ]);
    // Same count: "" sorts before any name.
    expect(humans.creators.map((row) => [row.creator, row.clicks])).toEqual([
      ["alice", 2],
      ["", 1],
      ["bob", 1],
      ["carol", 1],
    ]);
    expect(humans.creatorCount).toBe(3);
    expect(humans.links).toEqual([
      { linkId: "link-1", clicks: 3 },
      { linkId: "link-2", clicks: 2 },
    ]);
    expect(humans.countries).toEqual([{ label: "India", clicks: 5 }]);
    expect(humans.allTime).toEqual(all.allTime);
  });

  it("a click without a traffic type counts as human", () => {
    const report = buildReportFromClicks(
      [click({ traffic_type: undefined }), click({ traffic_type: null })],
      query({ humanOnly: true })
    );
    expect(report.totals.clicks).toBe(2);
    expect(report.traffic).toMatchObject({ total: 2, human: 2, bot: 0 });
  });

  describe("filters", () => {
    const filtered = (filters: ReportFilters, humanOnly = false) =>
      buildReportFromClicks(WEEK, query({ filters, humanOnly }));

    it.each<[string, ReportFilters, number]>([
      ["creator", { creator: "alice" }, 3],
      ["no creator", { creator: "" }, 1],
      ["submission", { submission: "sub1" }, 7],
      ["no submission", { submission: "" }, 1],
      ["country", { country: "United States" }, 2],
      ["state", { state: "Maharashtra" }, 5],
      ["city", { city: "Mumbai" }, 4],
      ["no city", { city: "" }, 1],
      ["device", { device: "desktop" }, 3],
      ["browser", { browser: "Firefox" }, 1],
      ["no browser", { browser: "" }, 1],
      ["two filters", { country: "India", device: "mobile" }, 4],
      ["no match", { country: "France" }, 0],
      ["exact match only", { creator: "Alice" }, 0],
    ])("%s", (_name, filters, clicks) => {
      expect(filtered(filters).totals.clicks).toBe(clicks);
    });

    it("apply to the traffic summary and the previous period, not to allTime", () => {
      const report = filtered({ creator: "alice" });
      expect(report.traffic).toMatchObject({ total: 3, human: 2, bot: 1, datacenter: 0 });
      expect(report.traffic.reasons).toEqual([{ label: "Known bot user agent", clicks: 1 }]);
      expect(report.previous).toEqual({ clicks: 1 });
      expect(report.allTime.clicks).toBe(12);
      expect(report.creators).toEqual([
        { creator: "alice", clicks: 3, lastClickAt: "2026-10-22T00:00:00Z" },
      ]);
    });

    it("combine with the bot switch", () => {
      const report = filtered({ country: "India", device: "mobile" }, true);
      expect(report.totals.clicks).toBe(3);
      expect(report.traffic).toMatchObject({ total: 4, human: 3, suspicious: 1 });
    });

    it('"" selects the clicks that carry no creator', () => {
      const report = filtered({ creator: "" });
      expect(report.creators).toEqual([
        { creator: "", clicks: 1, lastClickAt: "2026-10-21T23:59:59Z" },
      ]);
      expect(report.creatorCount).toBe(0);
    });

    it("an undefined filter is no filter", () => {
      expect(filtered({ creator: undefined, city: undefined }).totals.clicks).toBe(8);
    });
  });

  it("reports only the requested links (none requested = every row)", () => {
    const report = buildReportFromClicks(WEEK, query({ linkIds: ["link-2"] }));
    expect(report.totals.clicks).toBe(3);
    expect(report.links).toEqual([{ linkId: "link-2", clicks: 3 }]);
    expect(report.allTime).toEqual({
      clicks: 3,
      firstClickAt: "2026-10-21T09:00:00Z",
      lastClickAt: "2026-10-25T23:59:59Z",
    });
    expect(buildReportFromClicks(WEEK, query({ linkIds: ["link-9"] })).allTime.clicks).toBe(0);
  });

  describe("days follow the report's time zone", () => {
    // New York moves its clocks forward on 8 March 2026 (07:00 UTC).
    const clicks = [
      click({ clicked_at: "2026-03-08T04:30:00Z" }), // 7 Mar 23:30 in New York, 10:00 in India
      click({ clicked_at: "2026-03-08T05:30:00Z" }), // 8 Mar 00:30 in New York
      click({ clicked_at: "2026-03-08T19:00:00Z" }), // 8 Mar 15:00 in New York, 9 Mar 00:30 in India
      click({ clicked_at: "2026-03-09T03:30:00Z" }), // 8 Mar 23:30 in New York (a 23-hour day)
      click({ clicked_at: "2026-03-09T04:30:00Z" }), // 9 Mar 00:30 in New York
    ];
    const series = (timeZone: string) =>
      buildReportFromClicks(
        clicks,
        query({ startDate: "2026-03-07", endDate: "2026-03-09", timeZone })
      ).series;
    const onTheEighth = (timeZone: string) =>
      buildReportFromClicks(
        clicks,
        query({ startDate: "2026-03-08", endDate: "2026-03-08", timeZone })
      ).totals.clicks;

    it("America/New_York across the spring DST change", () => {
      expect(series("America/New_York")).toEqual([
        { date: "2026-03-07", clicks: 1 },
        { date: "2026-03-08", clicks: 3 },
        { date: "2026-03-09", clicks: 1 },
      ]);
      expect(onTheEighth("America/New_York")).toBe(3);
    });

    it("UTC", () => {
      expect(series("UTC")).toEqual([
        { date: "2026-03-08", clicks: 3 },
        { date: "2026-03-09", clicks: 2 },
      ]);
      expect(onTheEighth("UTC")).toBe(3);
    });

    it("Asia/Kolkata", () => {
      expect(series("Asia/Kolkata")).toEqual([
        { date: "2026-03-08", clicks: 2 },
        { date: "2026-03-09", clicks: 3 },
      ]);
      expect(onTheEighth("Asia/Kolkata")).toBe(2);
    });

    it("the 25-hour day when New York moves its clocks back", () => {
      const november = [
        click({ clicked_at: "2026-11-01T03:59:59Z" }), // 31 Oct 23:59:59
        click({ clicked_at: "2026-11-01T04:00:00Z" }), // 1 Nov 00:00:00
        click({ clicked_at: "2026-11-02T04:59:59Z" }), // 1 Nov 23:59:59
        click({ clicked_at: "2026-11-02T05:00:00Z" }), // 2 Nov 00:00:00
      ];
      const report = buildReportFromClicks(
        november,
        query({ startDate: "2026-11-01", endDate: "2026-11-01", timeZone: "America/New_York" })
      );
      expect(report.series).toEqual([{ date: "2026-11-01", clicks: 2 }]);
      expect(report.previous).toEqual({ clicks: 1 });
    });

    it("a UTC offset is UTC, and says so", () => {
      const report = buildReportFromClicks(
        clicks,
        query({ startDate: "2026-03-08", endDate: "2026-03-08", timeZone: "+05:30" })
      );
      expect(report.range.timeZone).toBe("UTC");
      expect(report.totals.clicks).toBe(3);
    });

    it("an unknown zone is UTC", () => {
      const report = buildReportFromClicks(
        clicks,
        query({ startDate: "2026-03-08", endDate: "2026-03-08", timeZone: "Mars/Olympus" })
      );
      expect(report.range.timeZone).toBe("UTC");
      expect(report.totals.clicks).toBe(3);
    });
  });

  describe("previous period", () => {
    const daily = (days: string[]) => days.map((day) => click({ clicked_at: `${day}T12:00:00Z` }));

    it("is the same number of days immediately before the range", () => {
      // Range 10–12 Oct: the previous period is 7–9 Oct, both ends included.
      const clicks = daily([
        "2026-10-06",
        "2026-10-07",
        "2026-10-08",
        "2026-10-09",
        "2026-10-09",
        "2026-10-10",
        "2026-10-13",
      ]);
      const report = buildReportFromClicks(
        clicks,
        query({ startDate: "2026-10-10", endDate: "2026-10-12" })
      );
      expect(report.totals.clicks).toBe(1);
      expect(report.previous).toEqual({ clicks: 4 });
    });

    it("for a single day is the day before, in the report's zone", () => {
      const clicks = [
        click({ clicked_at: "2026-10-18T18:29:59Z" }), // 18 Oct 23:59:59 IST
        click({ clicked_at: "2026-10-18T18:30:00Z" }), // 19 Oct 00:00:00 IST
        click({ clicked_at: "2026-10-19T18:29:59Z" }), // 19 Oct 23:59:59 IST
        click({ clicked_at: "2026-10-19T18:30:00Z" }), // 20 Oct 00:00:00 IST
      ];
      const report = buildReportFromClicks(
        clicks,
        query({ startDate: "2026-10-20", endDate: "2026-10-20", timeZone: "Asia/Kolkata" })
      );
      expect(report.totals.clicks).toBe(1);
      expect(report.previous).toEqual({ clicks: 2 });
    });

    it("is null for all time", () => {
      expect(buildReportFromClicks(WEEK, query({ startDate: null })).previous).toBeNull();
    });
  });

  describe("all time", () => {
    const now = new Date("2026-10-27T12:00:00Z");

    it("runs from the day of the first click to today", () => {
      const report = buildReportFromClicks(WEEK, query({ startDate: null, endDate: null }), { now });
      expect(report.range).toEqual({
        startDate: "2026-10-11",
        endDate: "2026-10-27",
        timeZone: "UTC",
      });
      expect(report.totals.clicks).toBe(12);
      expect(report.previous).toBeNull();
    });

    it("uses the report's zone for the first day and for today", () => {
      // 20:00 UTC is already the next day in India.
      const report = buildReportFromClicks(
        [click({ clicked_at: "2026-10-11T20:00:00Z" })],
        query({ startDate: null, endDate: null, timeZone: "Asia/Kolkata" }),
        { now: new Date("2026-10-27T19:00:00Z") }
      );
      expect(report.range).toMatchObject({ startDate: "2026-10-12", endDate: "2026-10-28" });
    });

    it("a null end is today", () => {
      const report = buildReportFromClicks(WEEK, query({ startDate: "2026-10-26", endDate: null }), {
        now,
      });
      expect(report.range).toMatchObject({ startDate: "2026-10-26", endDate: "2026-10-27" });
      expect(report.totals.clicks).toBe(1);
    });

    it("without clicks is today alone, all zeros", () => {
      const report = buildReportFromClicks([], query({ startDate: null, endDate: null }), { now });
      expect(report.range).toMatchObject({ startDate: "2026-10-27", endDate: "2026-10-27" });
      expect(report.totals).toEqual({
        clicks: 0,
        uniqueVisitors: 0,
        uniqueVisitorsApprox: false,
        firstClickAt: null,
        lastClickAt: null,
      });
      expect(report.traffic).toEqual({
        total: 0,
        human: 0,
        bot: 0,
        datacenter: 0,
        suspicious: 0,
        reasons: [],
      });
      expect(report.series).toEqual([]);
      expect(report.creators).toEqual([]);
      expect(report.allTime).toEqual({ clicks: 0, firstClickAt: null, lastClickAt: null });
    });

    it("never starts after its end", () => {
      const report = buildReportFromClicks(WEEK, query({ startDate: null, endDate: "2026-10-01" }), {
        now,
      });
      expect(report.range).toMatchObject({ startDate: "2026-10-01", endDate: "2026-10-01" });
      expect(report.totals.clicks).toBe(0);
      expect(report.allTime.clicks).toBe(12);
    });

    it("allTime ignores the range, the filters and the bot switch", () => {
      const report = buildReportFromClicks(
        WEEK,
        query({
          startDate: "2026-10-20",
          endDate: "2026-10-20",
          humanOnly: true,
          filters: { country: "France" },
        })
      );
      expect(report.totals.clicks).toBe(0);
      expect(report.allTime).toEqual({
        clicks: 12,
        firstClickAt: "2026-10-11T23:59:59Z",
        lastClickAt: "2026-10-26T00:00:00Z",
      });
    });
  });

  describe("unique visitors", () => {
    it("counts each hash once and every click without a hash", () => {
      const clicks = [
        click({ visitor_hash: "a" }),
        click({ visitor_hash: "a" }),
        click({ visitor_hash: "b" }),
        click({ visitor_hash: null }),
        click({ visitor_hash: null }),
        click({ visitor_hash: "" }),
        click({ visitor_hash: undefined }),
      ];
      expect(buildReportFromClicks(clicks, query()).totals.uniqueVisitors).toBe(6);
    });

    it("are marked approximate when the rows were cut short", () => {
      const report = buildReportFromClicks(WEEK, query(), { truncated: true });
      expect(report.totals.uniqueVisitorsApprox).toBe(true);
      expect(buildReportFromClicks(WEEK, query(), { truncated: false }).totals.uniqueVisitorsApprox).toBe(false);
    });
  });

  describe("list sizes", () => {
    const numbered = (prefix: string, i: number) => `${prefix}${String(i).padStart(4, "0")}`;

    it("keeps the top 2,000 creators and counts them all", () => {
      const clicks = Array.from({ length: 2005 }, (_, i) =>
        click({ creator_username: numbered("creator", i) })
      );
      clicks.push(click({ creator_username: "creator1500" }), click({ creator_username: null }));
      const report = buildReportFromClicks(clicks, query());

      expect(report.creators).toHaveLength(2000);
      expect(report.creators[0]).toMatchObject({ creator: "creator1500", clicks: 2 });
      expect(report.creators[1].creator).toBe(""); // one click, sorts before every name
      expect(report.creators[2].creator).toBe("creator0000");
      expect(report.creatorCount).toBe(2005);
    });

    it("keeps the top 1,000 cities, 500 states, 200 referrers and 6 reasons", () => {
      const clicks = Array.from({ length: 1003 }, (_, i) =>
        click({
          city: numbered("City", i),
          state: numbered("State", i % 505),
          referrer: `https://${numbered("site", i % 205)}.example/`,
          traffic_type: "bot",
          bot_reason: numbered("Reason ", i % 8),
        })
      );
      const report = buildReportFromClicks(clicks, query());

      expect(report.cities).toHaveLength(1000);
      expect(report.cityCount).toBe(1003);
      expect(report.states).toHaveLength(500);
      expect(report.states[0]).toEqual({ state: "State0000", country: "India", clicks: 2 });
      expect(report.referrers).toHaveLength(200);
      expect(report.traffic.reasons).toHaveLength(6);
      expect(report.traffic.reasons[0]).toEqual({ label: "Reason 0000", clicks: 126 });
      expect(report.countries).toEqual([{ label: "India", clicks: 1003 }]);
    });

    it("merges burst reasons before keeping the top 6, so other reasons still show", () => {
      const clicks = [
        ...Array.from({ length: 6 }, (_, i) =>
          Array.from({ length: 10 }, () =>
            click({ traffic_type: "suspicious", bot_reason: `Burst: ${i + 5} clicks in 60s` })
          )
        ).flat(),
        click({ traffic_type: "bot", bot_reason: "Headless browser" }),
        click({ traffic_type: "datacenter", bot_reason: "Amazon AWS network (AS16509)" }),
      ];
      const report = buildReportFromClicks(clicks, query());

      expect(report.traffic.reasons).toEqual([
        { label: "Burst: 10 clicks in 60s", clicks: 60 },
        { label: "Amazon AWS network (AS16509)", clicks: 1 },
        { label: "Headless browser", clicks: 1 },
      ]);
    });
  });

  it("the same city name in two states is two cities", () => {
    const report = buildReportFromClicks(
      [
        click({ city: "Springfield", state: "Illinois", country: "United States" }),
        click({ city: "Springfield", state: "Missouri", country: "United States" }),
        click({ city: "Springfield", state: "Missouri", country: "United States" }),
      ],
      query()
    );
    expect(report.cities).toEqual([
      { city: "Springfield", state: "Missouri", country: "United States", clicks: 2 },
      { city: "Springfield", state: "Illinois", country: "United States", clicks: 1 },
    ]);
    expect(report.cityCount).toBe(2);
  });

  it("reads the referrer host the way the database does", () => {
    const referrers = (values: (string | null)[]) =>
      buildReportFromClicks(
        values.map((referrer) => click({ referrer })),
        query()
      ).referrers;

    expect(
      referrers([
        "https://www.youtube.com/watch?v=1",
        "  https://YouTube.com:8443/x  ",
        "https://user:pass@m.youtube.com/",
        "https://[2001:db8::1]:8080/",
        "mailto:someone@example.com",
        "example.com/page",
        "",
        null,
      ])
    ).toEqual([
      { label: "", clicks: 4 },
      { label: "youtube.com", clicks: 2 },
      { label: "[2001:db8::1]", clicks: 1 },
      { label: "m.youtube.com", clicks: 1 },
    ]);
  });

  it("skips rows without a usable timestamp but still counts them in allTime", () => {
    const report = buildReportFromClicks(
      [click({}), click({ clicked_at: "" }), click({ clicked_at: "not a date" })],
      query()
    );
    expect(report.totals.clicks).toBe(1);
    expect(report.allTime.clicks).toBe(3);
  });
});

describe("dayRangeToInstants", () => {
  it("Asia/Kolkata (UTC+5:30)", () => {
    expect(dayRangeToInstants("2026-10-20", "2026-10-20", "Asia/Kolkata")).toEqual({
      from: "2026-10-19T18:30:00.000Z",
      to: "2026-10-20T18:30:00.000Z",
    });
  });

  it("UTC", () => {
    expect(dayRangeToInstants("2026-10-20", "2026-10-26", "UTC")).toEqual({
      from: "2026-10-20T00:00:00.000Z",
      to: "2026-10-27T00:00:00.000Z",
    });
  });

  it("New York on the day the clocks go forward (23 hours)", () => {
    expect(dayRangeToInstants("2026-03-08", "2026-03-08", "America/New_York")).toEqual({
      from: "2026-03-08T05:00:00.000Z",
      to: "2026-03-09T04:00:00.000Z",
    });
  });

  it("New York on the day the clocks go back (25 hours)", () => {
    expect(dayRangeToInstants("2026-11-01", "2026-11-01", "America/New_York")).toEqual({
      from: "2026-11-01T04:00:00.000Z",
      to: "2026-11-02T05:00:00.000Z",
    });
  });

  it("Asia/Kathmandu (UTC+5:45)", () => {
    expect(dayRangeToInstants("2026-10-20", "2026-10-20", "Asia/Kathmandu")).toEqual({
      from: "2026-10-19T18:15:00.000Z",
      to: "2026-10-20T18:15:00.000Z",
    });
  });

  it("a half-hour DST change (Lord Howe Island, UTC+10:30 → +11)", () => {
    expect(dayRangeToInstants("2026-10-04", "2026-10-04", "Australia/Lord_Howe")).toEqual({
      from: "2026-10-03T13:30:00.000Z",
      to: "2026-10-04T13:00:00.000Z",
    });
  });

  it("a day whose midnight does not exist starts when the clocks jump", () => {
    // São Paulo, 4 Nov 2018: 00:00 became 01:00.
    expect(dayRangeToInstants("2018-11-04", "2018-11-04", "America/Sao_Paulo")).toEqual({
      from: "2018-11-04T03:00:00.000Z",
      to: "2018-11-05T02:00:00.000Z",
    });
  });

  it("a day whose midnight happens twice starts at the first one", () => {
    // Havana, 1 Nov 2026: 01:00 becomes 00:00 again.
    expect(dayRangeToInstants("2026-11-01", "2026-11-01", "America/Havana")).toEqual({
      from: "2026-11-01T04:00:00.000Z",
      to: "2026-11-02T05:00:00.000Z",
    });
  });

  it("null in, null out", () => {
    expect(dayRangeToInstants(null, null, "Asia/Kolkata")).toEqual({ from: null, to: null });
    expect(dayRangeToInstants("2026-10-20", null, "UTC")).toEqual({
      from: "2026-10-20T00:00:00.000Z",
      to: null,
    });
    expect(dayRangeToInstants(null, "2026-10-20", "UTC")).toEqual({
      from: null,
      to: "2026-10-21T00:00:00.000Z",
    });
  });

  it("crosses month and year ends", () => {
    expect(dayRangeToInstants("2026-12-31", "2026-12-31", "UTC").to).toBe("2027-01-01T00:00:00.000Z");
    expect(dayRangeToInstants("2028-02-29", "2028-02-29", "UTC").to).toBe("2028-03-01T00:00:00.000Z");
  });

  it("an unknown zone is UTC", () => {
    expect(dayRangeToInstants("2026-10-20", "2026-10-20", "Mars/Olympus")).toEqual(
      dayRangeToInstants("2026-10-20", "2026-10-20", "UTC")
    );
  });

  it("a UTC offset is UTC, as the database would otherwise read it with the sign inverted", () => {
    const utc = dayRangeToInstants("2026-10-20", "2026-10-20", "UTC");
    for (const offset of ["+05:30", "-08:00", "+0530", "+05"]) {
      expect(dayRangeToInstants("2026-10-20", "2026-10-20", offset)).toEqual(utc);
    }
    // The IANA name for the same offset is honoured.
    expect(dayRangeToInstants("2026-10-20", "2026-10-20", "Asia/Kolkata").from).toBe("2026-10-19T18:30:00.000Z");
    expect(dayRangeToInstants("2026-10-20", "2026-10-20", "Etc/GMT-5").from).toBe("2026-10-19T19:00:00.000Z");
  });

  it("rejects anything that is not a calendar day", () => {
    expect(() => dayRangeToInstants("2026-02-30", null, "UTC")).toThrow(RangeError);
    expect(() => dayRangeToInstants("20 Oct 2026", null, "UTC")).toThrow(RangeError);
    expect(() => dayRangeToInstants(null, "2026-13-01", "UTC")).toThrow(RangeError);
  });

  it("agrees with the day bucket of every instant around a boundary", () => {
    for (const zone of ["Asia/Kolkata", "America/New_York", "Asia/Kathmandu", "Europe/London"]) {
      for (const day of ["2026-03-08", "2026-03-29", "2026-10-25", "2026-11-01"]) {
        const { from, to } = dayRangeToInstants(day, day, zone);
        const dayOf = (ms: number) =>
          new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(ms));
        expect(dayOf(Date.parse(from!))).toBe(day);
        expect(dayOf(Date.parse(from!) - 1)).not.toBe(day);
        expect(dayOf(Date.parse(to!) - 1)).toBe(day);
        expect(dayOf(Date.parse(to!))).not.toBe(day);
      }
    }
  });
});
