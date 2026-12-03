// Builds the PDF report and the Excel workbook from a ClickReport (the same
// numbers as on screen) plus the newest click rows. The heavy libraries
// (jspdf, jspdf-autotable, xlsx) are only imported when a file is made.

import type { ClickSource } from "@/lib/click-source";
import type { LinkClick } from "@/lib/supabase";
import {
  CLICK_LOG_MAX_LIMIT,
  CLICK_LOG_MAX_LINK_IDS,
  dayRangeToInstants,
  loadClickLog,
  type ClickReport,
  type CountRow,
  type ReportFilters,
} from "@/lib/click-report";
import {
  UNKNOWN_CREATOR,
  formatRate,
  formatRevenuePlain,
  type Funnel,
  type FunnelCounts,
  type Revenue,
} from "@/lib/conversions";
import { TRAFFIC_TYPE_LABELS, groupBotReasons } from "@/lib/bot-detection";
import { fillDailySeries } from "@/lib/chart-scale";
import { groupReferrers } from "@/lib/referrer-sources";
import { formatDay, formatDayRange, formatShare } from "@/lib/format";
import {
  FILTER_DIMENSIONS,
  NO_CREATOR_LABEL,
  activeFilterEntries,
  capitalize,
  filterValueLabel,
  postLabel,
} from "@/lib/click-filters";

/** Most click rows listed in each kind of file. */
export const EXCEL_CLICK_ROW_CAP = 50_000;
export const PDF_CLICK_ROW_CAP = 300;
/** Rows of a breakdown printed in the PDF (the workbook has them all). */
export const PDF_BREAKDOWN_ROWS = 25;
export const PDF_CREATOR_ROWS = 50;

// ---------------------------------------------------------------------------
// Creators: clicks from the report joined with what happened after the click
// ---------------------------------------------------------------------------

export type CreatorRow = {
  /** "" = clicks that carry no creator. */
  creator: string;
  clicks: number;
  lastClickAt: string | null;
  visits: number;
  signups: number;
  purchases: number;
  verifiedPurchases: number;
  revenue: Revenue;
};

const NO_EVENTS = { visits: 0, signups: 0, purchases: 0, verifiedPurchases: 0, revenue: {} as Revenue };

/** The funnel names a missing creator "Unknown"; the report uses "". */
const funnelName = (creator: string) => creator || UNKNOWN_CREATOR;

/**
 * One row per creator: clicks and last click from the report (so they follow
 * the filters and the bot switch) and visits, signups, purchases and revenue
 * from the funnel. With `includeEventOnly`, creators who have events in the
 * range but no click in it are added at the end.
 */
export function buildCreatorRows(
  report: Pick<ClickReport, "creators">,
  funnel: Funnel | null | undefined,
  options: { includeEventOnly?: boolean } = {}
): CreatorRow[] {
  const events = new Map((funnel?.creators ?? []).map((row) => [row.creator, row]));
  const seen = new Set<string>();
  const rows: CreatorRow[] = report.creators.map((row) => {
    const name = funnelName(row.creator);
    seen.add(name);
    const after = events.get(name);
    return {
      creator: row.creator,
      clicks: row.clicks,
      lastClickAt: row.lastClickAt,
      visits: after?.visits ?? 0,
      signups: after?.signups ?? 0,
      purchases: after?.purchases ?? 0,
      verifiedPurchases: after?.verifiedPurchases ?? 0,
      revenue: after?.revenue ?? {},
    };
  });
  if (options.includeEventOnly && funnel) {
    for (const row of funnel.creators) {
      if (seen.has(row.creator)) continue;
      if (!row.visits && !row.signups && !row.purchases) continue;
      rows.push({
        creator: row.creator === UNKNOWN_CREATOR ? "" : row.creator,
        clicks: 0,
        lastClickAt: null,
        visits: row.visits,
        signups: row.signups,
        purchases: row.purchases,
        verifiedPurchases: row.verifiedPurchases,
        revenue: row.revenue,
      });
    }
  }
  return rows;
}

/** What happened after the click, for everyone or (with a creator filter) for one creator. */
export function conversionTotals(
  funnel: Funnel | null | undefined,
  creator?: string
): Omit<FunnelCounts, "clicks"> {
  if (!funnel) return { ...NO_EVENTS };
  if (creator === undefined) return funnel.totals;
  return funnel.creators.find((row) => row.creator === funnelName(creator)) ?? { ...NO_EVENTS };
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

export type ExportCell = string | number;

export type ExportSheet = {
  /** Sheet name (at most 31 characters) and the PDF section heading. */
  name: string;
  columns: string[];
  rows: ExportCell[][];
  /** Column indexes holding numbers (right-aligned in the PDF). */
  numeric?: number[];
};

export type ExportInput = {
  /** What the report is about: the link title, the project or the brand. */
  title: string;
  /** "Link in Summer Shred Challenge", "Project · 6 links", … */
  scopeLabel: string;
  report: ClickReport;
  /** Only when the scope has conversion events. */
  funnel: Funnel | null;
  hideBots: boolean;
  filters: ReportFilters;
  /** Link id → title, for scopes with more than one link. */
  linkTitles: Record<string, string>;
  generatedAt: Date;
};

export function describeFilters(filters: ReportFilters): string {
  const active = activeFilterEntries(filters);
  if (active.length === 0) return "None";
  return active
    .map(([key, value]) => {
      const dimension = FILTER_DIMENSIONS.find((d) => d.key === key);
      return `${dimension?.label ?? key}: ${filterValueLabel(key, value)}`;
    })
    .join("; ");
}

/** "1 Dec 2026, 14:03" in a zone, for cells and the PDF header. */
export function formatInstant(iso: string | Date | null | undefined, timeZone: string): string {
  if (!iso) return "";
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/** "2026-12-01 14:03:22" in a zone: sorts as text in a spreadsheet. */
export function formatTimestamp(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
  } catch {
    return date.toISOString();
  }
}

const clicksLabel = (hideBots: boolean) => (hideBots ? "Genuine clicks" : "All clicks");

/** Label / value rows: what the report covers and its headline numbers. */
export function buildSummaryRows(input: ExportInput, detail?: ClickDetailNote): ExportCell[][] {
  const { report, funnel, hideBots, filters } = input;
  const { totals, traffic, range } = report;
  const after = funnel ? conversionTotals(funnel, filters.creator) : null;
  const rows: ExportCell[][] = [
    ["Report", input.title],
    ["Covers", input.scopeLabel],
    ["Date range", formatDayRange(range.startDate, range.endDate)],
    ["Time zone", range.timeZone],
    ["Generated", formatInstant(input.generatedAt, range.timeZone)],
    ["Bots", hideBots ? "Hidden: counts are genuine clicks only" : "Included: counts are all clicks"],
    ["Filters", describeFilters(filters)],
    [clicksLabel(hideBots), totals.clicks],
    ["All clicks incl. bots", traffic.total],
    [totals.uniqueVisitorsApprox ? "Unique visitors (estimate)" : "Unique visitors", totals.uniqueVisitors],
    ["Creators", report.creatorCount],
  ];
  if (report.previous) rows.push(["Clicks in the period before", report.previous.clicks]);
  rows.push(
    [TRAFFIC_TYPE_LABELS.human, traffic.human],
    [TRAFFIC_TYPE_LABELS.bot, traffic.bot],
    [TRAFFIC_TYPE_LABELS.datacenter, traffic.datacenter],
    [TRAFFIC_TYPE_LABELS.suspicious, traffic.suspicious]
  );
  if (after) {
    rows.push(
      ["Visits", after.visits],
      ["Signups", after.signups],
      ["Purchases", after.purchases],
      ["Purchases verified by server", after.verifiedPurchases],
      ["Revenue", formatRevenuePlain(after.revenue)]
    );
  }
  if (detail) rows.push(["Click detail", describeClickDetail(detail)]);
  return rows;
}

export type ClickDetailNote = {
  /** Rows listed in the file. */
  listed: number;
  /** Clicks the report counts for the same range, filters and bot switch. */
  total: number;
  cap: number;
};

/** "All 1,204 clicks are listed." or "Only the newest 300 of 5,884 clicks are listed …". */
export function describeClickDetail(detail: ClickDetailNote): string {
  const n = (value: number) => value.toLocaleString("en-IN");
  if (detail.listed === 0) return "No clicks to list.";
  if (detail.total > detail.listed) {
    return `Only the newest ${n(detail.listed)} of ${n(detail.total)} clicks are listed (the limit for this file is ${n(detail.cap)}). The totals above cover all of them.`;
  }
  return `All ${n(detail.listed)} clicks are listed.`;
}

function countSheet(
  name: string,
  header: string,
  rows: CountRow[],
  total: number,
  label: (value: string) => string
): ExportSheet {
  return {
    name,
    columns: ["Rank", header, "Clicks", "Share of clicks"],
    rows: rows.map((row, i) => [i + 1, label(row.label), row.clicks, formatShare(row.clicks, total).replace("—", "-")]),
    numeric: [0, 2, 3],
  };
}

const unknownIfBlank = (value: string) => (value.trim() ? value : "Unknown");

/** The creators table, with what happened after the click when the scope tracks it. */
export function buildCreatorsSheet(input: ExportInput): ExportSheet {
  const { report, funnel, filters } = input;
  const rows = buildCreatorRows(report, funnel, { includeEventOnly: activeFilterEntries(filters).length === 0 });
  const zone = report.range.timeZone;
  const total = report.totals.clicks;
  const columns = ["Rank", "Creator", "Clicks", "Share of clicks"];
  if (funnel) columns.push("Visits", "Signups", "Purchases", "Verified purchases", "Revenue", "Click to purchase");
  columns.push("Last click");

  const body: ExportCell[][] = rows.map((row, i) => {
    const cells: ExportCell[] = [
      i + 1,
      row.creator || NO_CREATOR_LABEL,
      row.clicks,
      formatShare(row.clicks, total).replace("—", "-"),
    ];
    if (funnel) {
      cells.push(
        row.visits,
        row.signups,
        row.purchases,
        row.verifiedPurchases,
        formatRevenuePlain(row.revenue),
        formatRate(row.purchases, row.clicks).replace("—", "-")
      );
    }
    cells.push(formatInstant(row.lastClickAt, zone));
    return cells;
  });

  if (rows.length > 0) {
    const listedClicks = rows.reduce((sum, row) => sum + row.clicks, 0);
    const totalRow: ExportCell[] = ["", "Total", listedClicks, ""];
    if (funnel) {
      const after = conversionTotals(funnel, filters.creator);
      totalRow.push(
        after.visits,
        after.signups,
        after.purchases,
        after.verifiedPurchases,
        formatRevenuePlain(after.revenue),
        formatRate(after.purchases, listedClicks).replace("—", "-")
      );
    }
    totalRow.push("");
    body.push(totalRow);
  }

  return {
    name: "Creators",
    columns,
    rows: body,
    numeric: funnel ? [0, 2, 3, 4, 5, 6, 7, 8, 9] : [0, 2, 3],
  };
}

/**
 * Every summary sheet, in workbook order: Summary, Clicks by day, Creators,
 * Links (more than one link), then one sheet per breakdown on screen.
 */
export function buildSummarySheets(input: ExportInput, detail?: ClickDetailNote): ExportSheet[] {
  const { report, linkTitles } = input;
  const total = report.totals.clicks;
  const noun = clicksLabel(input.hideBots);
  const sheets: ExportSheet[] = [
    { name: "Summary", columns: ["", "Value"], rows: buildSummaryRows(input, detail), numeric: [] },
    {
      name: "Clicks by day",
      columns: ["Date", "Day", noun],
      rows: fillDailySeries(report.series, report.range.startDate, report.range.endDate).map((point) => [
        point.date,
        formatDay(point.date, { weekday: true }),
        point.value,
      ]),
      numeric: [2],
    },
    buildCreatorsSheet(input),
  ];

  if (Object.keys(linkTitles).length > 1) {
    sheets.push({
      name: "Links",
      columns: ["Rank", "Link", "Clicks", "Share of clicks"],
      rows: report.links.map((row, i) => [
        i + 1,
        linkTitles[row.linkId] ?? "Unknown link",
        row.clicks,
        formatShare(row.clicks, total).replace("—", "-"),
      ]),
      numeric: [0, 2, 3],
    });
  }

  sheets.push(
    countSheet("Countries", "Country", report.countries, total, unknownIfBlank),
    {
      name: "States",
      columns: ["Rank", "State", "Country", "Clicks", "Share of clicks"],
      rows: report.states.map((row, i) => [
        i + 1,
        unknownIfBlank(row.state),
        row.country,
        row.clicks,
        formatShare(row.clicks, total).replace("—", "-"),
      ]),
      numeric: [0, 3, 4],
    },
    {
      name: "Cities",
      columns: ["Rank", "City", "State", "Country", "Clicks", "Share of clicks"],
      rows: report.cities.map((row, i) => [
        i + 1,
        unknownIfBlank(row.city),
        row.state,
        row.country,
        row.clicks,
        formatShare(row.clicks, total).replace("—", "-"),
      ]),
      numeric: [0, 4, 5],
    },
    countSheet("Devices", "Device", report.devices, total, (v) => capitalize(unknownIfBlank(v))),
    countSheet("Browsers", "Browser", report.browsers, total, unknownIfBlank),
    countSheet("Operating systems", "Operating system", report.operatingSystems, total, unknownIfBlank),
    // Grouped by source, as on the "Sent from" card; the clicks sheet keeps each raw referrer.
    countSheet("Referrers", "Referrer", groupReferrers(report.referrers), total, (v) => (v.trim() ? v : "Direct or app")),
    countSheet("Posts", "Post", report.submissions, total, postLabel),
    {
      name: "Traffic quality",
      columns: ["Traffic type", "All clicks", "Share of all clicks"],
      rows: [
        ...(["human", "bot", "datacenter", "suspicious"] as const).map((type): ExportCell[] => [
          TRAFFIC_TYPE_LABELS[type],
          report.traffic[type],
          formatShare(report.traffic[type], report.traffic.total).replace("—", "-"),
        ]),
        ["Total", report.traffic.total, ""],
        ...groupBotReasons(report.traffic.reasons).map((row): ExportCell[] => [`Flagged: ${row.label}`, row.clicks, ""]),
      ],
      numeric: [1, 2],
    }
  );
  return sheets;
}

/** One row per click, newest first. `linkTitles` adds a Link column when there are several links. */
export function buildClicksSheet(
  clicks: LinkClick[],
  timeZone: string,
  linkTitles: Record<string, string>
): ExportSheet {
  const multi = Object.keys(linkTitles).length > 1;
  const columns = [
    "Time",
    ...(multi ? ["Link"] : []),
    "Creator",
    "Post",
    "Country",
    "State",
    "City",
    "Device",
    "Browser",
    "Operating system",
    "Referrer",
    "Traffic type",
    "Why flagged",
  ];
  return {
    name: "Clicks",
    columns,
    rows: clicks.map((click) => [
      formatTimestamp(click.clicked_at, timeZone),
      ...(multi ? [linkTitles[click.link_id] ?? ""] : []),
      click.creator_username ?? "",
      click.submission_number ? postLabel(click.submission_number) : "",
      click.country ?? "",
      click.state ?? "",
      click.city ?? "",
      click.device_type ? capitalize(click.device_type) : "",
      click.browser ?? "",
      click.os ?? "",
      click.referrer ?? "",
      TRAFFIC_TYPE_LABELS[click.traffic_type ?? "human"] ?? TRAFFIC_TYPE_LABELS.human,
      click.bot_reason ?? "",
    ]),
  };
}

// ---------------------------------------------------------------------------
// The newest clicks across several links
// ---------------------------------------------------------------------------

function newestFirst(a: LinkClick, b: LinkClick): number {
  const difference = Date.parse(b.clicked_at) - Date.parse(a.clicked_at);
  if (difference !== 0) return difference;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export type NewestClicksQuery = {
  /** Links to read, ideally only those with clicks in the range. */
  linkIds: string[];
  startDate: string | null;
  endDate: string | null;
  timeZone: string;
  humanOnly: boolean;
  filters?: ReportFilters;
  /** Stop after this many rows. */
  cap: number;
  onProgress?: (loaded: number) => void;
};

/** One page of the newest clicks over a group of links, merged under one cursor. */
export type ClickPageLoader = (
  linkIds: string[],
  cursor: string | null,
  limit: number
) => Promise<{ rows: LinkClick[]; nextCursor: string | null }>;

export type ClickPager = {
  /** The next `count` newest clicks over all the links; fewer when they run out. */
  next: (count: number) => Promise<LinkClick[]>;
  /** True once every link has been read to its end. */
  done: () => boolean;
};

export type ClickPagerOptions = {
  /** Rows per request (1-500). */
  pageSize?: number;
  /** Links per request (1-CLICK_LOG_MAX_LINK_IDS). */
  groupSize?: number;
  /** A 429 is retried after its Retry-After, this many times at most. */
  maxRetries?: number;
  /** Longest Retry-After waited for; a longer one fails at once. */
  maxWaitSeconds?: number;
  /** Waits; replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
};

const DEFAULT_RATE_LIMIT_RETRIES = 3;
const DEFAULT_MAX_WAIT_SECONDS = 65;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The Retry-After of a rate-limited request, or null when the error is something else. */
function rateLimitWaitSeconds(error: unknown): number | null {
  const failure = error as { status?: unknown; retryAfterSeconds?: unknown } | null;
  if (failure?.status !== 429) return null;
  const seconds = failure.retryAfterSeconds;
  return typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 ? seconds : 60;
}

/**
 * Reads several links' clicks as one newest-first list. The links are read in
 * groups of up to CLICK_LOG_MAX_LINK_IDS, each group a page at a time with one
 * cursor (the server merges the group's links), and the groups' pages are
 * merged here. So the number of requests grows with the rows read, plus one
 * per group, not with the number of links. A request answered 429 is retried
 * after the Retry-After it names.
 */
export function createClickPager(
  linkIds: string[],
  loadPage: ClickPageLoader,
  options: ClickPagerOptions = {}
): ClickPager {
  type Stream = { linkIds: string[]; buffer: LinkClick[]; cursor: string | null; done: boolean };
  const clamp = (value: number | undefined, fallback: number, max: number) =>
    Math.max(1, Math.min(max, Math.trunc(value ?? fallback) || fallback));
  const size = clamp(options.pageSize, CLICK_LOG_MAX_LIMIT, CLICK_LOG_MAX_LIMIT);
  const groupSize = clamp(options.groupSize, CLICK_LOG_MAX_LINK_IDS, CLICK_LOG_MAX_LINK_IDS);
  const maxRetries = options.maxRetries ?? DEFAULT_RATE_LIMIT_RETRIES;
  const maxWaitSeconds = options.maxWaitSeconds ?? DEFAULT_MAX_WAIT_SECONDS;
  const sleep = options.sleep ?? defaultSleep;

  const unique = [...new Set(linkIds)];
  const streams: Stream[] = [];
  for (let i = 0; i < unique.length; i += groupSize) {
    streams.push({ linkIds: unique.slice(i, i + groupSize), buffer: [], cursor: null, done: false });
  }
  let started = false;

  const load = async (stream: Stream) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await loadPage(stream.linkIds, stream.cursor, size);
      } catch (error) {
        const wait = rateLimitWaitSeconds(error);
        if (wait === null || attempt >= maxRetries || wait > maxWaitSeconds) throw error;
        await sleep(Math.max(1, wait) * 1000);
      }
    }
  };

  const fill = async (stream: Stream) => {
    const page = await load(stream);
    stream.buffer = page.rows;
    stream.cursor = page.nextCursor;
    stream.done = page.nextCursor === null || page.rows.length === 0;
  };

  const start = async () => {
    // First pages, a few groups at a time.
    const CONCURRENCY = 4;
    for (let i = 0; i < streams.length; i += CONCURRENCY) {
      await Promise.all(streams.slice(i, i + CONCURRENCY).map(fill));
    }
    started = true;
  };

  return {
    done: () => started && streams.every((stream) => stream.done && stream.buffer.length === 0),
    next: async (count) => {
      if (!started) await start();
      const result: LinkClick[] = [];
      while (result.length < count) {
        // A group whose buffer ran dry has to be read before its next row can be compared.
        for (const stream of streams) {
          if (stream.buffer.length === 0 && !stream.done) await fill(stream);
        }
        let best: Stream | null = null;
        let others = 0;
        for (const stream of streams) {
          if (stream.buffer.length === 0) continue;
          others += 1;
          if (best === null || newestFirst(stream.buffer[0], best.buffer[0]) < 0) best = stream;
        }
        if (!best) break;
        if (others === 1) {
          // Only one group left: take its rows a page at a time.
          result.push(...best.buffer.splice(0, count - result.length));
        } else {
          result.push(best.buffer.shift() as LinkClick);
        }
      }
      return result;
    },
  };
}

/** The newest `cap` clicks over all the links, newest first. */
export async function mergeNewestClicks(
  linkIds: string[],
  cap: number,
  loadPage: ClickPageLoader,
  onProgress?: (loaded: number) => void,
  options: Omit<ClickPagerOptions, "pageSize"> = {}
): Promise<LinkClick[]> {
  if (cap <= 0 || linkIds.length === 0) return [];
  const pager = createClickPager(linkIds, loadPage, {
    ...options,
    pageSize: Math.min(CLICK_LOG_MAX_LIMIT, cap),
  });
  const result: LinkClick[] = [];
  while (result.length < cap) {
    const rows = await pager.next(Math.min(CLICK_LOG_MAX_LIMIT, cap - result.length));
    if (rows.length === 0) break;
    result.push(...rows);
    onProgress?.(result.length);
  }
  return result;
}

export function loadNewestClicks(source: ClickSource, query: NewestClicksQuery): Promise<LinkClick[]> {
  const { from, to } = dayRangeToInstants(query.startDate, query.endDate, query.timeZone);
  return mergeNewestClicks(
    query.linkIds,
    query.cap,
    (linkIds, cursor, limit) =>
      loadClickLog(source, {
        linkIds,
        cursor,
        limit,
        from,
        to,
        humanOnly: query.humanOnly,
        filters: query.filters,
      }),
    query.onProgress
  );
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

/** "Summer Shred - YouTube link" → "summer-shred-youtube-link-analytics-2026-12-01". */
export function exportFileName(name: string, generatedAt: Date, timeZone: string): string {
  const slug =
    name
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "-")
      .slice(0, 60)
      .replace(/^-+|-+$/g, "") || "linkto";
  return `${slug}-analytics-${formatTimestamp(generatedAt.toISOString(), timeZone).slice(0, 10)}`;
}

function columnWidths(sheet: ExportSheet): { wch: number }[] {
  return sheet.columns.map((column, i) => {
    let width = column.length;
    for (const row of sheet.rows.slice(0, 200)) {
      const length = String(row[i] ?? "").length;
      if (length > width) width = length;
    }
    return { wch: Math.min(Math.max(width + 2, 8), 60) };
  });
}

/** Writes the workbook: every summary sheet, then the click rows. */
export async function saveExcelWorkbook(
  input: ExportInput,
  clicks: LinkClick[],
  fileName: string
): Promise<void> {
  const XLSX = await import("xlsx");
  const detail: ClickDetailNote = {
    listed: clicks.length,
    total: input.report.totals.clicks,
    cap: EXCEL_CLICK_ROW_CAP,
  };
  const sheets = buildSummarySheets(input, detail);
  const clickSheet = buildClicksSheet(clicks, input.report.range.timeZone, input.linkTitles);
  if (detail.total > detail.listed) {
    // The note is also the last line of the sheet it is about.
    clickSheet.rows.push([describeClickDetail(detail)]);
  }
  sheets.push(clickSheet);

  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const worksheet = XLSX.utils.aoa_to_sheet([sheet.columns, ...sheet.rows]);
    worksheet["!cols"] = columnWidths(sheet);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(workbook, `${fileName}.xlsx`, { compression: true });
}

/** The PDF's standard fonts only cover Latin-1: reword the symbols we use, drop the rest. */
export function pdfText(value: ExportCell): string {
  return String(value)
    .replace(/→/g, "to")
    .replace(/≈/g, "approx. ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/₹/g, "INR ")
    .replace(/[^ -~ -ÿ–—·]/g, "?");
}

const INK: [number, number, number] = [11, 18, 32]; // the logo tile
const LOGO_STOPS: [number, number, number][] = [
  [58, 160, 210],
  [6, 195, 212],
  [18, 221, 157],
];
const TABLE_HEAD: [number, number, number] = [11, 102, 119]; // primary-700
const MUTED: [number, number, number] = [100, 116, 139];

/** Writes the PDF: branded header, headline numbers, the summary tables and the newest clicks. */
export async function savePdfReport(
  input: ExportInput,
  clicks: LinkClick[],
  fileName: string
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const { report } = input;
  const zone = report.range.timeZone;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header band in the logo's colors.
  doc.setFillColor(...INK);
  doc.rect(0, 0, pageWidth, 34, "F");
  const stripe = pageWidth / LOGO_STOPS.length;
  LOGO_STOPS.forEach((color, i) => {
    doc.setFillColor(...color);
    doc.rect(i * stripe, 34, stripe + 0.5, 1.4, "F");
  });
  doc.setTextColor(...LOGO_STOPS[1]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Linkto", margin, 11);
  doc.setTextColor(203, 213, 225);
  doc.setFont("helvetica", "normal");
  doc.text(pdfText(`Analytics report · ${input.scopeLabel}`), margin + 14, 11);
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  const title = doc.splitTextToSize(pdfText(input.title), contentWidth) as string[];
  doc.text(title[0] + (title.length > 1 ? "..." : ""), margin, 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(
    pdfText(
      `${formatDayRange(report.range.startDate, report.range.endDate)} · ${zone} · Generated ${formatInstant(input.generatedAt, zone)}`
    ),
    margin,
    27.5
  );

  // Headline numbers.
  const after = input.funnel ? conversionTotals(input.funnel, input.filters.creator) : null;
  const topCity = report.cities.find((row) => row.city.trim() !== "");
  const stats: [string, string, string][] = [
    [
      clicksLabel(input.hideBots),
      report.totals.clicks.toLocaleString("en-IN"),
      input.hideBots
        ? `of ${report.traffic.total.toLocaleString("en-IN")} incl. bots`
        : `${report.traffic.human.toLocaleString("en-IN")} genuine`,
    ],
    [
      "Unique visitors",
      `${report.totals.uniqueVisitorsApprox ? "approx. " : ""}${report.totals.uniqueVisitors.toLocaleString("en-IN")}`,
      "",
    ],
    ["Creators", report.creatorCount.toLocaleString("en-IN"), ""],
    after
      ? ["Revenue", formatRevenuePlain(after.revenue), `${after.purchases.toLocaleString("en-IN")} purchases`]
      : ["Top city", topCity?.city ?? "-", topCity ? `${topCity.clicks.toLocaleString("en-IN")} clicks` : ""],
  ];
  const cell = contentWidth / stats.length;
  stats.forEach(([label, value, hint], i) => {
    const x = margin + i * cell;
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(pdfText(label), x, 45);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(pdfText(value), x, 52);
    doc.setFont("helvetica", "normal");
    if (hint) {
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(pdfText(hint), x, 56.5);
    }
  });

  let y = 66;
  const lastY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y;
  const heading = (text: string, note?: string) => {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfText(text), margin, y);
    doc.setFont("helvetica", "normal");
    if (note) {
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      const lines = doc.splitTextToSize(pdfText(note), contentWidth) as string[];
      doc.text(lines, margin, y + 4.5);
      y += lines.length * 3.6 + 1;
    }
    y += 3;
  };
  const table = (sheet: ExportSheet, rows: ExportCell[][], boldLastRow = false) => {
    autoTable(doc, {
      startY: y,
      head: [sheet.columns.map(pdfText)],
      body: rows.map((row) => row.map((cell) => pdfText(typeof cell === "number" ? cell.toLocaleString("en-IN") : cell))),
      margin: { left: margin, right: margin },
      styles: { fontSize: 8, cellPadding: 1.6, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
      headStyles: { fillColor: TABLE_HEAD, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: Object.fromEntries((sheet.numeric ?? []).map((i) => [i, { halign: "right" as const }])),
      didParseCell: (hook) => {
        if (hook.section === "head" && (sheet.numeric ?? []).includes(hook.column.index)) {
          hook.cell.styles.halign = "right";
        }
        if (boldLastRow && hook.section === "body" && hook.row.index === rows.length - 1) {
          hook.cell.styles.fontStyle = "bold";
        }
      },
    });
    y = lastY() + 9;
  };

  const detail: ClickDetailNote = { listed: clicks.length, total: report.totals.clicks, cap: PDF_CLICK_ROW_CAP };
  const sheets = buildSummarySheets(input, detail);
  for (const sheet of sheets) {
    if (sheet.rows.length === 0) continue;
    if (sheet.name === "Summary") {
      heading("Summary");
      table({ ...sheet, columns: ["", ""], numeric: [] }, sheet.rows);
      continue;
    }
    if (sheet.name === "Creators") {
      const body = sheet.rows.slice(0, -1);
      const total = sheet.rows[sheet.rows.length - 1];
      const shown = body.slice(0, PDF_CREATOR_ROWS);
      heading(
        "Creators",
        body.length > shown.length
          ? `Top ${shown.length} of ${body.length.toLocaleString("en-IN")} creators by clicks. The Excel workbook lists all of them.`
          : undefined
      );
      table(sheet, [...shown, total], true);
      continue;
    }
    if (sheet.name === "Clicks by day") {
      // Long ranges are too many rows for paper: the workbook has every day.
      if (sheet.rows.length > 93) continue;
      heading("Clicks by day");
      table({ ...sheet, columns: ["Date", "Day", sheet.columns[2]] }, sheet.rows);
      continue;
    }
    if (sheet.name === "Traffic quality") {
      heading("Traffic quality", "All clicks in the range, whether or not bots are hidden in the other tables.");
      table(sheet, sheet.rows);
      continue;
    }
    const shown = sheet.rows.slice(0, PDF_BREAKDOWN_ROWS);
    heading(
      sheet.name,
      sheet.rows.length > shown.length
        ? `Top ${shown.length} of ${sheet.rows.length.toLocaleString("en-IN")}. The Excel workbook lists all of them.`
        : undefined
    );
    table(sheet, shown);
  }

  // The newest clicks, with fewer columns than the workbook so they fit the page.
  const multi = Object.keys(input.linkTitles).length > 1;
  heading("Newest clicks", describeClickDetail(detail));
  if (clicks.length > 0) {
    table(
      {
        name: "Clicks",
        columns: ["Time", ...(multi ? ["Link"] : []), "Creator", "Post", "City", "Country", "Device", "Browser", "Traffic type"],
        rows: [],
      },
      clicks.map((click) => [
        formatTimestamp(click.clicked_at, zone).slice(0, 16),
        ...(multi ? [input.linkTitles[click.link_id] ?? ""] : []),
        click.creator_username ?? "",
        click.submission_number ? postLabel(click.submission_number) : "",
        click.city ?? "",
        click.country ?? "",
        click.device_type ? capitalize(click.device_type) : "",
        click.browser ?? "",
        TRAFFIC_TYPE_LABELS[click.traffic_type ?? "human"] ?? TRAFFIC_TYPE_LABELS.human,
      ])
    );
  }

  // Footer on every page.
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(pdfText(`Linkto · ${input.title}`.slice(0, 90)), margin, pageHeight - 8);
    doc.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 8, { align: "right" });
  }

  doc.save(`${fileName}.pdf`);
}
