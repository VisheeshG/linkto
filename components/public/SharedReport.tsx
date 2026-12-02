"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarRange, Info, MousePointerClick, RefreshCw } from "lucide-react";
import {
  Button,
  Delta,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Skeleton,
  Stat,
  StatGroup,
  Switch,
  Tooltip,
  cn,
} from "@/components/ui";
import { BreakdownCard, ClicksOverTimeCard, GeoBreakdown, fillDailySeries, type BarListItem } from "@/components/charts";
import { DateRangePicker } from "@/components/analytics/DateRangePicker";
import { CreatorLeaderboard } from "@/components/analytics/CreatorLeaderboard";
import { CreatorDetailDialog } from "@/components/analytics/CreatorDetailDialog";
import { ConversionsView } from "@/components/analytics/ConversionsPanel";
import { referrerItems } from "@/components/analytics/report-items";
import { describeLoadError, useClickReport, useConversions } from "@/hooks/useClickReport";
import { useHideBotClicks } from "@/hooks/useHideBotClicks";
import { useAnalyticsDateRange } from "@/hooks/useAnalyticsDateRange";
import { getAnalyticsTimeZone, toAnalyticsDateKey } from "@/lib/analytics-time";
import { getDateRangePresetLabel } from "@/lib/analytics-date-range";
import type { ClickSource } from "@/lib/click-source";
import type { CountRow, LinkStatsResult, ReportQuery } from "@/lib/click-report";
import { buildCreatorRows } from "@/lib/analytics-export";
import { capitalize } from "@/lib/click-filters";
import { formatRevenue } from "@/lib/conversions";
import { formatDay, formatDayRange, formatNumber, formatRelative } from "@/lib/format";
import { ReportLinkList, type ReportLink } from "./ReportLinkList";
import { timeZoneName } from "./report-access";

/** Shared with the link view inside the report, so both keep the same dates. */
export const SHARED_RANGE_STORAGE_KEY = "linkto:analytics-date-range:shared";

/** The text useClickReport gives a 401 / 403: the password token is no longer accepted. */
const LOCKED_TEXT = describeLoadError({ status: 401 });

const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`;

function countItems(rows: CountRow[], label: (value: string) => string = (v) => v, empty = "Unknown"): BarListItem[] {
  return rows.map((row) => ({ key: row.label, label: row.label.trim() ? label(row.label) : empty, value: row.clicks }));
}

/** Re-renders now and then so "updated 2m ago" stays true. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

export type SharedReportProps = {
  source: Extract<ClickSource, { kind: "public" }>;
  /** The owner's description is a private note and is not shown here. */
  project: { name: string };
  links: ReportLink[];
  linkStats: LinkStatsResult | null;
  onOpenLink: (linkId: string) => void;
  /** The password token stopped working while the report was open. */
  onLocked: () => void;
};

/**
 * The body of a shared client report: title block, date range and bot switch,
 * the headline numbers, clicks over time, creators, links, where clicks came
 * from, devices, and the conversion funnel when the brand tracks it. One
 * scrolling page, so it reads (and prints) as a report.
 */
export function SharedReport({ source, project, links, linkStats, onOpenLink, onLocked }: SharedReportProps) {
  const timeZone = useMemo(() => getAnalyticsTimeZone(), []);
  const [hideBots, setHideBots] = useHideBotClicks();
  const [firstDate, setFirstDate] = useState<string | null>(null);
  const range = useAnalyticsDateRange(SHARED_RANGE_STORAGE_KEY, { firstDate });
  // The saved range is read in an effect; wait one render so the first request uses it.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [creator, setCreator] = useState<string | null>(null);
  const [creatorsExpanded, setCreatorsExpanded] = useState(false);
  const now = useNow(30_000);

  const query = useMemo<ReportQuery | null>(
    () =>
      ready
        ? {
            // Empty = every link of the project (resolved by the server).
            linkIds: [],
            startDate: range.isAllTime ? null : range.startDate,
            endDate: range.isAllTime ? null : range.endDate,
            timeZone,
            humanOnly: hideBots,
          }
        : null,
    [ready, range.isAllTime, range.startDate, range.endDate, timeZone, hideBots]
  );
  const main = useClickReport(source, query);
  const conversions = useConversions(
    source,
    useMemo(
      () =>
        query
          ? { linkIds: null, startDate: query.startDate, endDate: query.endDate, timeZone, humanOnly: hideBots }
          : null,
      [query, timeZone, hideBots]
    )
  );

  // A token that expired while the page was open: back to the password screen.
  const locked = [main.error, main.refreshError, conversions.error, conversions.refreshError].includes(LOCKED_TEXT);
  useEffect(() => {
    if (locked) onLocked();
  }, [locked, onLocked]);

  const report = main.report;
  const firstClickAt = report?.allTime.firstClickAt ?? null;
  useEffect(() => {
    if (firstClickAt) setFirstDate(toAnalyticsDateKey(firstClickAt, timeZone));
  }, [firstClickAt, timeZone]);

  const funnel = conversions.error ? undefined : conversions.funnel;
  const hasConversions = !!funnel?.hasEvents;
  const series = useMemo(
    () => (report ? fillDailySeries(report.series, report.range.startDate, report.range.endDate) : []),
    [report]
  );
  const creatorRows = useMemo(
    () => (report ? buildCreatorRows(report, hasConversions ? funnel : null, { includeEventOnly: hasConversions }) : []),
    [report, funnel, hasConversions]
  );
  const clicksByLink = useMemo(
    () => (report ? Object.fromEntries(report.links.map((row) => [row.linkId, row.clicks])) : null),
    [report]
  );
  const trends = useMemo(
    () =>
      linkStats
        ? Object.fromEntries(
            Object.entries(linkStats.byLink).map(([id, stats]) => [id, hideBots ? stats.humanTrend : stats.trend])
          )
        : null,
    [linkStats, hideBots]
  );
  const linkTitles = useMemo(() => Object.fromEntries(links.map((l) => [l.id, l.link_title])), [links]);
  // The creator dialog lists clicks link by link, so it needs the ids.
  const dialogQuery = useMemo(
    () => (query ? { ...query, linkIds: links.slice(0, 200).map((l) => l.id) } : null),
    [query, links]
  );

  const refreshAll = () => {
    main.refresh();
    conversions.refresh();
  };

  const clicksNoun = hideBots ? "genuine clicks" : "clicks";
  const clicksLabel = hideBots ? "Genuine clicks" : "All clicks";
  const refreshing = main.isRefreshing;
  const updated = main.updatedAt ? formatRelative(new Date(main.updatedAt).toISOString(), now) : null;
  const zoneName = useMemo(() => timeZoneName(timeZone), [timeZone]);
  const rangeText =
    range.rangePreset === "custom"
      ? formatDayRange(range.startDate, range.endDate)
      : range.isAllTime
        ? "All time"
        : `${getDateRangePresetLabel(range.rangePreset)} · ${formatDayRange(range.startDate, range.endDate)}`;
  const hidden = report ? report.traffic.total - report.traffic.human : null;

  // ---- Title block and controls -------------------------------------------------
  const header = (
    <header className="mb-5">
      <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px] sm:leading-9">
        {project.name}
      </h1>
      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500" aria-live="polite">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-emerald-500 print:hidden" />
          Live report
        </span>
        <span aria-hidden>·</span>
        <span className={cn(main.refreshError && "text-rose-700")}>
          {main.refreshError ? "Couldn't refresh" : updated ? `updated ${updated}` : "loading…"}
        </span>
        <Button
          variant="ghost"
          size="sm"
          icon={RefreshCw}
          iconClassName={main.isValidating ? "animate-spin" : undefined}
          label="Refresh the report"
          onClick={refreshAll}
          className="-my-1.5 h-7 w-7 print-hidden"
        />
        {/* On phones the zone takes its own line, so no separator is left dangling at a line end. */}
        <span aria-hidden className="max-sm:hidden">
          ·
        </span>
        <span className="max-sm:basis-full max-sm:first-letter:uppercase">times shown in {zoneName}</span>
      </p>
      <p className="mt-1 hidden text-xs text-slate-700 print:block">
        Period: {rangeText} · {hideBots ? "Genuine clicks (bots hidden)" : "All clicks, including bots"}
      </p>
    </header>
  );

  const controls = (
    <div className="z-30 -mx-4 mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 bg-slate-50/95 px-4 py-2 backdrop-blur-sm sm:sticky sm:top-0 lg:-mx-8 lg:px-8 print-hidden">
      <DateRangePicker
        preset={range.rangePreset}
        startDate={range.startDate}
        endDate={range.endDate}
        minDate={range.allTimeRange.startDate}
        maxDate={range.allTimeRange.endDate}
        onPresetChange={range.applyPreset}
        onCustomRange={range.setCustomRange}
        className="min-w-0 max-sm:flex-1"
      />
      <div className="flex items-center gap-1 sm:ml-auto">
        <Switch
          checked={hideBots}
          onChange={setHideBots}
          label="Hide bots"
          description={
            <span className="tabular-nums">
              {hidden === null ? " " : hideBots ? `${formatNumber(hidden)} hidden` : `${formatNumber(hidden)} included`}
            </span>
          }
        />
        <Tooltip label="Hides clicks from bots and link previews, from servers in data centres, and bursts of repeated clicks. Turn off to count every click.">
          <button
            type="button"
            aria-label="What Hide bots hides"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <Info className="h-4 w-4" aria-hidden />
          </button>
        </Tooltip>
      </div>
    </div>
  );

  const frame = (body: ReactNode) => (
    <div>
      {header}
      {controls}
      {body}
    </div>
  );

  // ---- No links, first load, load error -----------------------------------------
  if (links.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          icon={MousePointerClick}
          title="Nothing to report yet"
          description="No links have been added to this campaign yet. This report fills in as soon as they are."
        />
      </div>
    );
  }
  if (main.error && !locked) {
    return frame(<ErrorState title="Couldn't load the report" message={main.error} onRetry={main.refresh} />);
  }
  if (!report || locked) return frame(<ReportSkeleton />);

  if (report.allTime.clicks === 0) {
    return frame(
      <EmptyState
        icon={MousePointerClick}
        title="No clicks yet"
        description={`None of the ${plural(links.length, "link", "links")} in this campaign has been opened yet. Clicks show up here within seconds.`}
      />
    );
  }

  const { totals, traffic } = report;
  const creatorsCollapsed = !creatorsExpanded && creatorRows.length > 10;
  const topCreator = report.creators.find((row) => row.creator);
  const platforms = new Set(links.map((l) => l.platform)).size;
  const emptyRange = traffic.total === 0;

  const kpis = (
    <StatGroup columns={4} className={cn("mb-6", refreshing && "ui-refreshing")}>
      <Stat
        label={clicksLabel}
        value={totals.clicks}
        delta={
          report.previous ? (
            <span title={`${formatNumber(report.previous.clicks)} in the period before`}>
              <Delta current={totals.clicks} previous={report.previous.clicks} />
            </span>
          ) : undefined
        }
        hint={hideBots ? `of ${formatNumber(traffic.total)} incl. bots` : `${formatNumber(traffic.human)} genuine`}
      />
      <Stat
        label="Unique visitors"
        value={totals.uniqueVisitorsApprox ? `≈ ${formatNumber(totals.uniqueVisitors)}` : totals.uniqueVisitors}
        hint={totals.uniqueVisitors ? `${(totals.clicks / totals.uniqueVisitors).toFixed(1)} clicks each` : undefined}
      />
      <Stat
        label="Creators"
        value={report.creatorCount}
        hint={topCreator ? `Top: ${topCreator.creator}` : undefined}
        title={topCreator ? `Top creator: ${topCreator.creator}, ${formatNumber(topCreator.clicks)} ${clicksNoun}` : undefined}
      />
      {hasConversions && funnel ? (
        <Stat
          label="Revenue"
          value={formatRevenue(funnel.totals.revenue)}
          title={formatRevenue(funnel.totals.revenue)}
          hint={plural(funnel.totals.purchases, "purchase", "purchases")}
        />
      ) : (
        <Stat label="Links" value={links.length} hint={plural(platforms, "platform", "platforms")} />
      )}
    </StatGroup>
  );

  if (emptyRange) {
    const last = report.allTime.lastClickAt;
    return frame(
      <>
        <EmptyState
          icon={CalendarRange}
          title="No clicks in this period"
          description={`${plural(report.allTime.clicks, "click", "clicks")} in all${
            last ? `; the last one on ${formatDay(toAnalyticsDateKey(last, timeZone))}` : ""
          }.`}
          action={
            range.isAllTime ? undefined : (
              <Button variant="secondary" onClick={() => range.applyPreset("all_time")}>
                Show all time
              </Button>
            )
          }
        />
      </>
    );
  }

  return frame(
    <div className="space-y-8">
      <div>
        {kpis}
        <ClicksOverTimeCard
          data={series}
          refreshing={refreshing}
          subtitle={hideBots ? "Genuine clicks, bots hidden" : "All clicks, incl. bots"}
          total={totals.clicks}
          totalHint={report.previous ? `${formatNumber(report.previous.clicks)} in the period before` : undefined}
          valueLabel={clicksNoun}
          className="print-avoid-break"
        />
      </div>

      <section aria-label="Creators" className="report-creators">
        {/* The first creators, then "Show all", so the rest of the report is not 40 rows away. */}
        <div
          className={cn(
            "relative",
            creatorsCollapsed &&
              "max-h-[42rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_85%,transparent)] sm:max-h-[36rem] print:max-h-none print:overflow-visible print:[mask-image:none]"
          )}
        >
          <CreatorLeaderboard
            rows={creatorRows}
            totalClicks={totals.clicks}
            showConversions={hasConversions}
            clicksNoun={clicksNoun}
            onOpen={setCreator}
            refreshing={refreshing}
            compact
          />
        </div>
        {creatorsCollapsed && (
          <Button variant="secondary" className="mt-2 w-full print-hidden" onClick={() => setCreatorsExpanded(true)}>
            {/* Counts creators like the KPI above; "No creator in URL" is a row, not a creator. */}
            Show all {plural(creatorRows.filter((row) => row.creator).length, "creator", "creators")}
          </Button>
        )}
      </section>

      <section aria-labelledby="report-links-heading">
        <div className="mb-3 flex items-baseline gap-2">
          <h2 id="report-links-heading" className="text-base font-semibold tracking-tight text-slate-900">
            Links
          </h2>
          <span className="text-sm tabular-nums text-slate-500">{formatNumber(links.length)}</span>
          <p className="ml-auto text-13 text-slate-500 print-hidden max-sm:hidden">Open a link to see its own report</p>
        </div>
        <ReportLinkList
          links={links}
          clicks={clicksByLink}
          trends={trends}
          trendDays={linkStats?.trendDates.length || 14}
          clicksNoun={clicksNoun}
          onOpen={onOpenLink}
          refreshing={refreshing}
        />
      </section>

      <section aria-label="Audience" className={cn("space-y-4", refreshing && "ui-refreshing")}>
        <GeoBreakdown
          title="Where clicks came from"
          countries={report.countries}
          states={report.states}
          cities={report.cities}
          total={totals.clicks}
          unknown={Math.max(
            0,
            totals.clicks - report.countries.reduce((sum, row) => sum + (row.label.trim() ? row.clicks : 0), 0)
          )}
          valueLabel={clicksNoun}
          className="print-avoid-break"
        />
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          <BreakdownCard
            title="Devices"
            description="What visitors opened the links on"
            tabs={[
              { id: "devices", label: "Devices", items: countItems(report.devices, capitalize), total: totals.clicks },
              { id: "browsers", label: "Browsers", items: countItems(report.browsers), total: totals.clicks },
              { id: "systems", label: "Systems", items: countItems(report.operatingSystems), total: totals.clicks },
            ]}
            limit={6}
            valueLabel={clicksNoun}
            className="print-avoid-break"
          />
          <BreakdownCard
            title="Sent from"
            description="The page a click came from, when the browser said"
            tabs={[
              {
                id: "referrers",
                label: "Referrers",
                items: referrerItems(report.referrers),
                total: totals.clicks,
              },
            ]}
            limit={6}
            valueLabel={clicksNoun}
            className="print-avoid-break"
          />
        </div>
      </section>

      {(hasConversions || conversions.error) && (
        <section aria-labelledby="report-conversions-heading" className="print-avoid-break">
          <h2 id="report-conversions-heading" className="mb-1 text-base font-semibold tracking-tight text-slate-900">
            After the click
          </h2>
          <p className="mb-4 text-13 text-slate-500">
            What the same visitors did on the brand&apos;s website: visits, signups and purchases.
          </p>
          <ConversionsView
            funnel={conversions.funnel}
            owner={false}
            hideBots={hideBots}
            showRevenue={!hasConversions}
            loading={conversions.isLoading}
            refreshing={conversions.isRefreshing}
            error={conversions.error}
            onRetry={conversions.refresh}
          />
        </section>
      )}

      {dialogQuery && (
        <CreatorDetailDialog
          creator={creator}
          onClose={() => setCreator(null)}
          source={source}
          query={dialogQuery}
          funnel={hasConversions ? funnel : null}
          linkTitles={linkTitles}
          scopeClicks={totals.clicks}
        />
      )}
    </div>
  );
}

/** First load: the report's shape, without numbers. */
export function ReportSkeleton({ withHeader = false }: { withHeader?: boolean }) {
  return (
    <LoadingBlock label="Loading report">
      {withHeader && (
        <div className="mb-5" aria-hidden>
          <Skeleton className="h-8 w-72 max-w-full" />
          <Skeleton className="mt-2.5 h-4 w-[28rem] max-w-full" />
          <Skeleton className="mt-3 h-3 w-64 max-w-full" />
          <div className="mt-6 flex items-center justify-between gap-4">
            <Skeleton className="h-9 w-44" />
            <Skeleton className="h-6 w-32" />
          </div>
        </div>
      )}
      <StatGroup columns={4} className="mb-6">
        {[0, 1, 2, 3].map((i) => (
          <Stat key={i} label={<span className="ui-skeleton inline-block h-4 w-24 rounded-md" />} value="" loading />
        ))}
      </StatGroup>
      <div className="space-y-8" aria-hidden>
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    </LoadingBlock>
  );
}
