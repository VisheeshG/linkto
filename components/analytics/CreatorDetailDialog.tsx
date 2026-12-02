"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar, Button, Dialog, ErrorState, Skeleton, Stat, StatGroup, cn } from "@/components/ui";
import { BreakdownCard, TimeSeriesChart, fillDailySeries } from "@/components/charts";
import type { ClickSource } from "@/lib/click-source";
import type { LinkClick } from "@/lib/supabase";
import { dayRangeToInstants, loadClickLog, type ReportQuery } from "@/lib/click-report";
import { TRAFFIC_TYPE_LABELS, describeBotReason } from "@/lib/bot-detection";
import { formatRate, formatRevenue, type Funnel } from "@/lib/conversions";
import { formatDayRange, formatNumber, formatRelative, formatShare } from "@/lib/format";
import { NO_CREATOR_LABEL, activeFilterEntries, capitalize, filterValueLabel, FILTER_DIMENSIONS, postLabel } from "@/lib/click-filters";
import { conversionTotals, createClickPager, formatInstant, type ClickPager } from "@/lib/analytics-export";
import { describeLoadError, useClickReport } from "@/hooks/useClickReport";
import { cityItems, countItems, countryItems, stateItems } from "./report-items";

/** Clicks per "Load more". */
const LOG_PAGE = 100;

export type CreatorDetailDialogProps = {
  /** The creator to show ("" = clicks without a creator); null closes the dialog. */
  creator: string | null;
  onClose: () => void;
  source: ClickSource;
  /** The page's report query: links, range, zone, bot switch and filters. */
  query: ReportQuery;
  /** Conversions for the same scope and range, when it tracks them. */
  funnel?: Funnel | null;
  /** Link id → title; adds a Link column to the click log when there are several. */
  linkTitles: Record<string, string>;
  /** Clicks of every creator in the page's report, for this creator's share. */
  scopeClicks: number;
};

type LogState = { rows: LinkClick[]; loading: boolean; error: string | null; done: boolean };

/** Newest-first clicks of one creator over every link in scope, a page at a time. */
function useClickLog(source: ClickSource, query: ReportQuery | null) {
  const [state, setState] = useState<LogState>({ rows: [], loading: false, error: null, done: false });
  const pager = useRef<ClickPager | null>(null);
  const generation = useRef(0);
  const key = query ? JSON.stringify([query.linkIds, query.startDate, query.endDate, query.timeZone, query.humanOnly, query.filters]) : null;

  const loadMore = useCallback(async () => {
    const current = pager.current;
    if (!current) return;
    const mine = generation.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const rows = await current.next(LOG_PAGE);
      if (mine !== generation.current) return;
      setState((s) => ({ rows: [...s.rows, ...rows], loading: false, error: null, done: current.done() || rows.length < LOG_PAGE }));
    } catch (error) {
      if (mine !== generation.current) return;
      setState((s) => ({ ...s, loading: false, error: describeLoadError(error) }));
    }
  }, []);

  useEffect(() => {
    generation.current += 1;
    pager.current = null;
    setState({ rows: [], loading: false, error: null, done: false });
    if (!key || !query) return;
    const { from, to } = dayRangeToInstants(query.startDate, query.endDate, query.timeZone);
    pager.current = createClickPager(
      query.linkIds,
      (linkIds, cursor, limit) =>
        loadClickLog(source, { linkIds, cursor, limit, from, to, humanOnly: query.humanOnly, filters: query.filters }),
      { pageSize: LOG_PAGE }
    );
    void loadMore();
    // `key` stands for `query`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, source, loadMore]);

  return { ...state, loadMore };
}

/**
 * One creator in the current scope, range and filters: headline numbers,
 * clicks over time, where and on what they were opened, what happened after
 * the click, and every click, newest first.
 */
export function CreatorDetailDialog({
  creator,
  onClose,
  source,
  query,
  funnel,
  linkTitles,
  scopeClicks,
}: CreatorDetailDialogProps) {
  const open = creator !== null;
  const creatorQuery = useMemo<ReportQuery | null>(
    () => (creator === null ? null : { ...query, filters: { ...query.filters, creator } }),
    [creator, query]
  );
  const { report, isLoading, isRefreshing, error, refresh } = useClickReport(source, creatorQuery);
  const log = useClickLog(source, open ? creatorQuery : null);
  const name = creator || NO_CREATOR_LABEL;
  const noun = query.humanOnly ? "Genuine clicks" : "All clicks";
  const after = funnel?.hasEvents && creator !== null ? conversionTotals(funnel, creator) : null;
  const otherFilters = activeFilterEntries(query.filters).filter(([key]) => key !== "creator");
  const multiLink = Object.keys(linkTitles).length > 1;
  const zone = query.timeZone;

  const series = useMemo(
    () => (report ? fillDailySeries(report.series, report.range.startDate, report.range.endDate) : []),
    [report]
  );
  const topCity = report?.cities.find((row) => row.city.trim());
  const busy = isLoading || !report;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={
        <span className="flex min-w-0 items-center gap-2.5">
          <Avatar name={creator || "?"} size="md" />
          <span className={cn("truncate", !creator && "text-slate-500")}>{name}</span>
        </span>
      }
      description={
        <>
          {noun}
          {report ? ` · ${formatDayRange(report.range.startDate, report.range.endDate)}` : ""}
          {otherFilters.length > 0 &&
            ` · ${otherFilters
              .map(([key, value]) => `${FILTER_DIMENSIONS.find((d) => d.key === key)?.label}: ${filterValueLabel(key, value)}`)
              .join(", ")}`}
        </>
      }
    >
      {open && (
        <div className="space-y-4">
          {error && !report ? (
            <ErrorState title="Couldn't load this creator" message={error} onRetry={refresh} />
          ) : (
            <div className={cn("space-y-4", isRefreshing && "ui-refreshing")}>
              <StatGroup columns={4}>
                <Stat
                  label={noun}
                  value={report?.totals.clicks ?? 0}
                  loading={busy}
                  hint={report ? `${formatShare(report.totals.clicks, scopeClicks)} of all creators` : undefined}
                />
                <Stat
                  label="Unique visitors"
                  value={
                    report
                      ? `${report.totals.uniqueVisitorsApprox ? "≈ " : ""}${formatNumber(report.totals.uniqueVisitors)}`
                      : 0
                  }
                  loading={busy}
                  hint={
                    report && report.totals.uniqueVisitors
                      ? `${(report.totals.clicks / report.totals.uniqueVisitors).toFixed(1)} clicks each`
                      : undefined
                  }
                />
                <Stat
                  label="Last click"
                  value={formatRelative(report?.totals.lastClickAt) ?? "—"}
                  loading={busy}
                  hint={report?.totals.lastClickAt ? formatInstant(report.totals.lastClickAt, zone) : undefined}
                />
                {after ? (
                  <Stat
                    label="Revenue"
                    value={formatRevenue(after.revenue)}
                    title={formatRevenue(after.revenue)}
                    loading={busy}
                    hint={`${formatNumber(after.purchases)} purchases · ${formatNumber(after.signups)} signups`}
                  />
                ) : (
                  <Stat
                    label="Top city"
                    value={topCity?.city ?? "—"}
                    title={topCity?.city}
                    loading={busy}
                    hint={topCity ? `${formatNumber(topCity.clicks)} clicks` : undefined}
                  />
                )}
              </StatGroup>

              <section aria-label="Clicks over time" className="rounded-xl border border-slate-200 p-4">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">Clicks over time</h3>
                <TimeSeriesChart data={series} height={150} loading={busy} label={`${name}: clicks over time`} />
              </section>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <BreakdownCard
                  title="Locations"
                  loading={busy}
                  limit={5}
                  tabs={[
                    { id: "cities", label: "Cities", items: cityItems(report?.cities ?? []), total: report?.totals.clicks },
                    { id: "states", label: "States", items: stateItems(report?.states ?? []), total: report?.totals.clicks },
                    { id: "countries", label: "Countries", items: countryItems(report?.countries ?? []), total: report?.totals.clicks },
                  ]}
                />
                <BreakdownCard
                  title="Devices"
                  loading={busy}
                  limit={5}
                  tabs={[
                    { id: "devices", label: "Devices", items: countItems(report?.devices ?? [], capitalize), total: report?.totals.clicks },
                    { id: "browsers", label: "Browsers", items: countItems(report?.browsers ?? []), total: report?.totals.clicks },
                    { id: "os", label: "Systems", items: countItems(report?.operatingSystems ?? []), total: report?.totals.clicks },
                  ]}
                />
              </div>

              {after && (
                <section aria-labelledby="creator-conversions" className="rounded-xl border border-slate-200 p-4">
                  <h3 id="creator-conversions" className="text-sm font-semibold text-slate-900">
                    After the click
                  </h3>
                  <p className="mt-0.5 text-13 text-slate-500">
                    Visits, signups and purchases from this creator&apos;s links
                    {otherFilters.length > 0 ? " (location, device and post filters do not apply)" : ""}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                    {[
                      ["Visits", formatNumber(after.visits)],
                      ["Signups", formatNumber(after.signups)],
                      [
                        "Purchases",
                        `${formatNumber(after.purchases)}${after.verifiedPurchases ? ` (${formatNumber(after.verifiedPurchases)} verified)` : ""}`,
                      ],
                      ["Click → purchase", report ? formatRate(after.purchases, report.totals.clicks) : "—"],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-slate-500">{label}</dt>
                        <dd className="text-sm font-semibold tabular-nums text-slate-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
            </div>
          )}

          <ClickLog
            rows={log.rows}
            loading={log.loading}
            error={log.error}
            done={log.done}
            onMore={log.loadMore}
            total={report?.totals.clicks}
            timeZone={zone}
            linkTitles={multiLink ? linkTitles : null}
          />
        </div>
      )}
    </Dialog>
  );
}

function ClickLog({
  rows,
  loading,
  error,
  done,
  onMore,
  total,
  timeZone,
  linkTitles,
}: {
  rows: LinkClick[];
  loading: boolean;
  error: string | null;
  done: boolean;
  onMore: () => void;
  total: number | undefined;
  timeZone: string;
  linkTitles: Record<string, string> | null;
}) {
  const traffic = (click: LinkClick) => TRAFFIC_TYPE_LABELS[click.traffic_type ?? "human"] ?? TRAFFIC_TYPE_LABELS.human;
  const place = (click: LinkClick) => [click.city, click.country].filter(Boolean).join(", ") || "Unknown";
  const time = (click: LinkClick) => formatInstant(click.clicked_at, timeZone);

  return (
    <section aria-labelledby="creator-click-log" className="rounded-xl border border-slate-200">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-3">
        <h3 id="creator-click-log" className="text-sm font-semibold text-slate-900">
          Every click
        </h3>
        <p className="text-xs text-slate-500" role="status">
          {rows.length > 0 &&
            `Newest first · ${formatNumber(rows.length)}${total !== undefined ? ` of ${formatNumber(total)}` : ""} shown`}
        </p>
      </div>

      {rows.length === 0 && loading ? (
        <div className="space-y-2 px-4 pb-4" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-7" />
          ))}
        </div>
      ) : rows.length === 0 && !error ? (
        <p className="px-4 pb-6 pt-2 text-center text-13 text-slate-500">No clicks in this range</p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 border-t border-slate-100 sm:hidden">
            {rows.map((click) => (
              <li key={click.id} className="px-4 py-2.5 text-13">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium text-slate-900">{place(click)}</span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500">{time(click)}</span>
                </div>
                <p className="truncate text-xs text-slate-500">
                  {[
                    linkTitles ? linkTitles[click.link_id] : null,
                    click.submission_number ? postLabel(click.submission_number) : null,
                    click.device_type ? capitalize(click.device_type) : null,
                    click.browser,
                    traffic(click),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
          <div
            className="hidden max-h-[28rem] overflow-auto border-t border-slate-100 sm:block"
            tabIndex={0}
            role="region"
            aria-label="Click log"
          >
            <table className="w-full text-13">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500 shadow-[inset_0_-1px_0_theme(colors.slate.200)]">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Time</th>
                  {linkTitles && <th scope="col" className="px-3 py-2 font-medium">Link</th>}
                  <th scope="col" className="px-3 py-2 font-medium">Post</th>
                  <th scope="col" className="px-3 py-2 font-medium">City</th>
                  <th scope="col" className="px-3 py-2 font-medium">Country</th>
                  <th scope="col" className="px-3 py-2 font-medium">Device</th>
                  <th scope="col" className="px-3 py-2 font-medium">Browser</th>
                  <th scope="col" className="px-3 py-2 font-medium">Traffic type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {rows.map((click) => (
                  <tr key={click.id}>
                    <th scope="row" className="whitespace-nowrap px-4 py-1.5 text-left font-normal tabular-nums text-slate-900">
                      {time(click)}
                    </th>
                    {linkTitles && (
                      <td className="max-w-40 truncate px-3 py-1.5" title={linkTitles[click.link_id]}>
                        {linkTitles[click.link_id] ?? ""}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-3 py-1.5">
                      {click.submission_number ? postLabel(click.submission_number) : "—"}
                    </td>
                    <td className="max-w-40 truncate px-3 py-1.5">{click.city || "—"}</td>
                    <td className="max-w-40 truncate px-3 py-1.5">{click.country || "—"}</td>
                    <td className="px-3 py-1.5">{click.device_type ? capitalize(click.device_type) : "—"}</td>
                    <td className="px-3 py-1.5">{click.browser || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-1.5" title={click.bot_reason ? describeBotReason(click.bot_reason) : undefined}>
                      {traffic(click)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {error && (
        <p className="border-t border-slate-100 px-4 py-3 text-13 text-rose-700" role="alert">
          {error}
        </p>
      )}
      {(!done || error) && rows.length > 0 && (
        <div className="border-t border-slate-100 p-3 text-center">
          <Button variant="secondary" size="sm" loading={loading} onClick={onMore}>
            {error ? "Try again" : `Load ${LOG_PAGE} more`}
          </Button>
        </div>
      )}
      {error && rows.length === 0 && (
        <div className="p-3 text-center">
          <Button variant="secondary" size="sm" loading={loading} onClick={onMore}>
            Try again
          </Button>
        </div>
      )}
    </section>
  );
}

