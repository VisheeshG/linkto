"use client";

import { useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { CalendarRange, Info, Link2, MousePointerClick, SearchX, Users } from "lucide-react";
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  Delta,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Skeleton,
  Stat,
  StatGroup,
  TabPanel,
  Tabs,
  Tooltip,
  cn,
  type TabItem,
} from "@/components/ui";
import {
  BarList,
  BreakdownCard,
  ClicksOverTimeCard,
  GeoBreakdown,
  fillDailySeries,
  type BarListItem,
} from "@/components/charts";
import { CreatorLinksDialog } from "@/components/links";
import type { ClickSource } from "@/lib/click-source";
import type { Link } from "@/lib/supabase";
import type { ReportFilters, ReportQuery } from "@/lib/click-report";
import { getAnalyticsTimeZone, toAnalyticsDateKey } from "@/lib/analytics-time";
import {
  NO_CREATOR_LABEL,
  activeFilterEntries,
  capitalize,
  postLabel,
  toggleFilter,
  withPlace,
} from "@/lib/click-filters";
import { buildCreatorUrl, isValidCreatorHandle } from "@/lib/creator-handles";
import { UNKNOWN_CREATOR, formatRevenue, formatRate, type FunnelCounts } from "@/lib/conversions";
import { formatDay, formatNumber } from "@/lib/format";
import { buildCreatorRows, conversionTotals } from "@/lib/analytics-export";
import { useClickReport, useConversions } from "@/hooks/useClickReport";
import { useHideBotClicks } from "@/hooks/useHideBotClicks";
import { useAnalyticsDateRange } from "@/hooks/useAnalyticsDateRange";
import { FilterRow } from "./FilterRow";
import { CreatorLeaderboard } from "./CreatorLeaderboard";
import { CreatorDetailDialog } from "./CreatorDetailDialog";
import { ConversionsView } from "./ConversionsPanel";
import { ExportMenu } from "./ExportMenu";
import { LinkSetupPanel } from "./LinkSetupPanel";
import { TrafficMixCard } from "./TrafficMixCard";
import { cityItems, countItems, countryItems, parsePlaceKey, selectedPlaceKeys, stateItems } from "./report-items";

export type AnalyticsScope = "link" | "project" | "brand";

export type AnalyticsLink = Pick<
  Link,
  "id" | "link_title" | "platform" | "project_id" | "short_code" | "include_submission_in_url"
>;

/** Controls the view hands to a page header it does not own. */
export type AnalyticsHeaderTools = {
  /** The Export menu, wired to the report on screen. */
  exportMenu: ReactNode;
  /** Opens the creator links builder (link scope, owner); null elsewhere. */
  openCreatorLinks: (() => void) | null;
};

export type AnalyticsViewProps = {
  source: ClickSource;
  scope: AnalyticsScope;
  /** Links in scope (one for "link"). */
  links: AnalyticsLink[];
  /** localStorage bucket for the date-range preference. */
  storageKey: string;
  /** brand scope: project id → name, for the "Top projects" list. */
  projectNames?: Record<string, string>;
  /** Called when a link row is chosen in project / brand scope. */
  onOpenLink?: (linkId: string) => void;
  /** link scope: context for creator URLs and the Setup tab. */
  projectSlug?: string;
  brandSlug?: string | null;
  link?: Link;
  onEditLink?: () => void;
  /** Export file name prefix. */
  exportName: string;
  /** Name of the report in exported files (defaults to `exportName`). */
  reportTitle?: string;
  /**
   * Renders the page header above the filter row, with the Export menu and
   * the creator links opener to place in it. Without it the Export menu sits
   * in the filter row.
   */
  header?: (tools: AnalyticsHeaderTools) => ReactNode;
};

type TabId = "overview" | "creators" | "conversions" | "audience" | "setup";
const TAB_IDS: TabId[] = ["overview", "creators", "conversions", "audience", "setup"];

/** The active tab, kept in the URL hash so reload and back keep it. */
function useHashTab(allowed: TabId[]): [TabId, (tab: TabId) => void] {
  const [tab, setTabState] = useState<TabId>("overview");
  const allowedKey = allowed.join(",");

  useEffect(() => {
    const read = () => {
      const fromHash = window.location.hash.replace(/^#/, "") as TabId;
      setTabState(allowedKey.split(",").includes(fromHash) ? fromHash : "overview");
    };
    read();
    window.addEventListener("hashchange", read);
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener("hashchange", read);
      window.removeEventListener("popstate", read);
    };
  }, [allowedKey]);

  const setTab = useCallback((next: TabId) => {
    setTabState(next);
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, "", `${pathname}${search}${next === "overview" ? "" : `#${next}`}`);
  }, []);

  return [tab, setTab];
}

/** The app's origin, known after mount (so server and client markup agree). */
function useOrigin(): string | null {
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  return origin;
}

const EMPTY_FILTERS: ReportFilters = {};
const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`;

/**
 * The analytics view for one link, every link of a project, or every link of
 * a brand: one filter row (date range, filters, Hide bots), four headline
 * numbers, then Overview, Creators, Conversions, Audience and (for an owner's
 * link) Setup. Every number comes from one aggregated report.
 */
export function AnalyticsView({
  source,
  scope,
  links,
  storageKey,
  projectNames,
  onOpenLink,
  projectSlug,
  brandSlug = null,
  link,
  onEditLink,
  exportName,
  reportTitle,
  header,
}: AnalyticsViewProps) {
  const owner = source.kind === "owner";
  const timeZone = useMemo(() => getAnalyticsTimeZone(), []);
  const origin = useOrigin();
  const [hideBots, setHideBots] = useHideBotClicks();
  const [filters, setFilters] = useState<ReportFilters>(EMPTY_FILTERS);
  const [firstDate, setFirstDate] = useState<string | null>(null);
  const range = useAnalyticsDateRange(storageKey, { firstDate });
  // The saved range is read in an effect; wait one render so the first
  // request already uses it.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const showSetup = scope === "link" && owner && !!link && !!projectSlug;
  const tabIds = useMemo(() => TAB_IDS.filter((id) => id !== "setup" || showSetup), [showSetup]);
  const [tab, setTab] = useHashTab(tabIds);
  const [creator, setCreator] = useState<string | null>(null);
  const [creatorLinksOpen, setCreatorLinksOpen] = useState(false);

  const linkKey = links.map((l) => l.id).join(",");
  const query = useMemo<ReportQuery | null>(() => {
    if (!ready || !linkKey) return null;
    return {
      linkIds: linkKey.split(","),
      startDate: range.isAllTime ? null : range.startDate,
      endDate: range.isAllTime ? null : range.endDate,
      timeZone,
      humanOnly: hideBots,
      filters,
    };
  }, [ready, linkKey, range.isAllTime, range.startDate, range.endDate, timeZone, hideBots, filters]);

  const main = useClickReport(source, query);
  const filtered = activeFilterEntries(filters).length > 0;
  const unfilteredQuery = useMemo(() => (query && filtered ? { ...query, filters: EMPTY_FILTERS } : null), [query, filtered]);
  const unfiltered = useClickReport(source, unfilteredQuery);
  const options = filtered ? unfiltered.report : main.report;

  const conversionsQuery = useMemo(
    () =>
      query
        ? {
            // A shared report reads a whole project with `null`; a link is one id.
            linkIds: source.kind === "public" && scope !== "link" ? null : query.linkIds,
            startDate: query.startDate,
            endDate: query.endDate,
            timeZone,
            humanOnly: hideBots,
          }
        : null,
    [query, source.kind, scope, timeZone, hideBots]
  );
  const conversions = useConversions(source, conversionsQuery);
  // A failed load for the current inputs must not leave older numbers in the headline.
  const funnel = conversions.error ? undefined : conversions.funnel;
  const hasConversions = !!funnel?.hasEvents;

  const report = main.report;
  const firstClickAt = report?.allTime.firstClickAt ?? null;
  useEffect(() => {
    if (firstClickAt) setFirstDate(toAnalyticsDateKey(firstClickAt, timeZone));
  }, [firstClickAt, timeZone]);

  const linkTitles = useMemo(() => Object.fromEntries(links.map((l) => [l.id, l.link_title])), [links]);
  const creatorRows = useMemo(
    () =>
      report
        ? buildCreatorRows(report, hasConversions ? funnel : null, { includeEventOnly: hasConversions && !filtered })
        : [],
    [report, funnel, hasConversions, filtered]
  );
  const series = useMemo(
    () => (report ? fillDailySeries(report.series, report.range.startDate, report.range.endDate) : []),
    [report]
  );

  const openCreatorLinks = showSetup ? () => setCreatorLinksOpen(true) : null;
  const creatorUrl = useCallback(
    (handle: string) =>
      showSetup && origin && link && projectSlug && isValidCreatorHandle(handle)
        ? buildCreatorUrl({
            baseUrl: origin,
            brandSlug,
            projectSlug,
            shortCode: link.short_code,
            includeSubmissionInUrl: link.include_submission_in_url ?? false,
            creator: handle,
          })
        : null,
    [showSetup, origin, link, projectSlug, brandSlug]
  );

  const projectCount = new Set(links.map((l) => l.project_id)).size;
  const exportMenu = (
    <ExportMenu
      source={source}
      query={query}
      exportName={exportName}
      input={
        report && report.allTime.clicks > 0
          ? {
              title: reportTitle ?? exportName,
              scopeLabel:
                scope === "link"
                  ? "One link"
                  : scope === "project"
                    ? `Project · ${plural(links.length, "link", "links")}`
                    : `Brand · ${plural(projectCount, "project", "projects")}, ${plural(links.length, "link", "links")}`,
              report,
              funnel: hasConversions ? (funnel ?? null) : null,
              hideBots,
              filters,
              linkTitles,
            }
          : null
      }
    />
  );

  const refreshAll = () => {
    main.refresh();
    conversions.refresh();
  };
  const clicksNoun = hideBots ? "genuine clicks" : "clicks";
  const clicksLabel = hideBots ? "Genuine clicks" : "All clicks";
  const refreshing = main.isRefreshing;

  const filterRow = (
    <FilterRow
      range={{
        preset: range.rangePreset,
        startDate: range.startDate,
        endDate: range.endDate,
        minDate: range.allTimeRange.startDate,
        maxDate: range.allTimeRange.endDate,
        onPresetChange: range.applyPreset,
        onCustomRange: range.setCustomRange,
      }}
      filters={filters}
      onFiltersChange={setFilters}
      options={options}
      optionsLoading={filtered ? unfiltered.isLoading : main.isLoading}
      hideBots={hideBots}
      onHideBotsChange={setHideBots}
      hiddenByBotSwitch={report ? report.traffic.total - report.traffic.human : null}
      updatedAt={main.updatedAt}
      refreshing={main.isValidating}
      refreshFailed={!!main.refreshError}
      onRefresh={refreshAll}
      actions={header ? undefined : exportMenu}
    />
  );

  const dialogs = (
    <>
      {query && (
        <CreatorDetailDialog
          creator={creator}
          onClose={() => setCreator(null)}
          source={source}
          query={query}
          funnel={hasConversions ? funnel : null}
          linkTitles={linkTitles}
          scopeClicks={report?.totals.clicks ?? 0}
        />
      )}
      {showSetup && link && projectSlug && (
        <CreatorLinksDialog
          open={creatorLinksOpen}
          onClose={() => setCreatorLinksOpen(false)}
          link={link}
          projectSlug={projectSlug}
          brandSlug={brandSlug}
          baseUrl={origin ?? undefined}
          knownCreators={(options?.creators ?? []).map((row) => row.creator).filter(Boolean)}
        />
      )}
    </>
  );

  const frame = (body: ReactNode, withFilters = true) => (
    <div>
      {header?.({ exportMenu: report && report.allTime.clicks === 0 ? null : exportMenu, openCreatorLinks })}
      {withFilters && filterRow}
      {body}
      {dialogs}
    </div>
  );

  // ---- No links, first load, load error ----------------------------------
  if (links.length === 0) {
    return (
      <div>
        {header?.({ exportMenu: null, openCreatorLinks: null })}
        <EmptyState
          icon={Link2}
          title="No links yet"
          description={
            scope === "brand"
              ? "Add a link to one of this brand's projects. Clicks from every project show up here together."
              : "Create a link for this project and share it with creators. Its clicks show up here."
          }
        />
      </div>
    );
  }

  // `error` is only set when nothing on screen matches the current inputs
  // (the previous report would be for other filters or dates).
  if (main.error) {
    return frame(<ErrorState title="Couldn't load analytics" message={main.error} onRetry={main.refresh} />);
  }

  if (!report) return frame(<AnalyticsSkeleton />);

  const setupPanel =
    showSetup && link && projectSlug ? (
      <LinkSetupPanel
        link={link}
        projectSlug={projectSlug}
        brandSlug={brandSlug}
        baseUrl={origin}
        onOpenCreatorLinks={() => setCreatorLinksOpen(true)}
        onEditLink={onEditLink}
        fileNamePrefix={exportName}
      />
    ) : null;

  // ---- Never clicked ----------------------------------------------------------
  if (report.allTime.clicks === 0) {
    return frame(
      showSetup ? (
        <div className="space-y-6">
          <EmptyState
            icon={MousePointerClick}
            title="Share this link with creators"
            description="Give every creator their own URL. Clicks show up here within seconds of someone opening one."
            action={
              <Button icon={Users} onClick={() => setCreatorLinksOpen(true)}>
                Creator links
              </Button>
            }
          />
          {setupPanel}
        </div>
      ) : (
        <EmptyState
          icon={MousePointerClick}
          title="No clicks yet"
          description={
            scope === "link"
              ? "Nobody has opened this link yet. Clicks show up here within seconds."
              : `None of the ${plural(links.length, "link", "links")} here has been opened yet. Clicks show up here within seconds.`
          }
        />
      ),
      false
    );
  }

  // ---- Clicks exist, none in this range ---------------------------------------
  if (report.traffic.total === 0 && !filtered) {
    const last = report.allTime.lastClickAt;
    return frame(
      <EmptyState
        icon={CalendarRange}
        title="No clicks in this range"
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
    );
  }

  // ---- The report ---------------------------------------------------------------
  const { totals, traffic } = report;
  const topCreator = report.creators.find((row) => row.creator);
  const topCity = report.cities.find((row) => row.city.trim());
  const creatorFunnel =
    filters.creator !== undefined && funnel
      ? (funnel.creators.find((row) => row.creator === (filters.creator || UNKNOWN_CREATOR)) ?? null)
      : null;
  const after = hasConversions ? conversionTotals(funnel, filters.creator) : null;
  const clickOnlyFilters = activeFilterEntries(filters).some(([key]) => key !== "creator");
  const noMatch = filtered && totals.clicks === 0;

  const tabs: TabItem<TabId>[] = [
    { id: "overview", label: "Overview" },
    { id: "creators", label: "Creators", count: report.creatorCount },
    { id: "conversions", label: "Conversions" },
    { id: "audience", label: "Audience" },
    ...(showSetup ? [{ id: "setup" as const, label: "Setup" }] : []),
  ];
  const idPrefix = `analytics-${scope}`;
  const select = (key: keyof ReportFilters) => (item: BarListItem) => setFilters((f) => toggleFilter(f, key, item.key));

  const selectPlace = (item: BarListItem, tabId: string) => {
    const selected = selectedPlaceKeys(filters)[tabId];
    if (selected === item.key) {
      // Chosen again: step back one level.
      const place = parsePlaceKey(item.key);
      setFilters((f) =>
        withPlace(f, tabId === "cities" ? { country: place.country, state: place.state } : tabId === "states" ? { country: place.country } : {})
      );
    } else {
      setFilters((f) => withPlace(f, parsePlaceKey(item.key)));
    }
  };

  const kpis = (
    <StatGroup columns={4} className={cn("mb-6", refreshing && "ui-refreshing")}>
      <Stat
        label={clicksLabel}
        value={totals.clicks}
        delta={report.previous ? <DeltaVs current={totals.clicks} previous={report.previous.clicks} /> : undefined}
        hint={hideBots ? `of ${formatNumber(traffic.total)} incl. bots` : `${formatNumber(traffic.human)} genuine`}
        trend={series.length > 1 && series.length <= 120 ? series.map((p) => p.value) : undefined}
      />
      <Stat
        label={
          totals.uniqueVisitorsApprox ? (
            <span className="inline-flex items-center gap-1">
              Unique visitors
              <Tooltip label="An estimate: this range has too many clicks to count every visitor exactly.">
                <button type="button" aria-label="About this estimate" className="rounded text-slate-400 hover:text-slate-600">
                  <Info className="h-3.5 w-3.5" aria-hidden />
                </button>
              </Tooltip>
            </span>
          ) : (
            "Unique visitors"
          )
        }
        value={totals.uniqueVisitorsApprox ? `≈ ${formatNumber(totals.uniqueVisitors)}` : totals.uniqueVisitors}
        hint={totals.uniqueVisitors ? `${(totals.clicks / totals.uniqueVisitors).toFixed(1)} clicks each` : undefined}
      />
      <Stat
        label="Creators"
        value={report.creatorCount}
        hint={topCreator ? `Top: ${topCreator.creator} · ${formatNumber(topCreator.clicks)}` : undefined}
        title={topCreator ? `Top creator: ${topCreator.creator}, ${formatNumber(topCreator.clicks)} ${clicksNoun}` : undefined}
      />
      {after ? (
        <Stat
          label="Revenue"
          value={formatRevenue(after.revenue)}
          title={
            clickOnlyFilters
              ? `${formatRevenue(after.revenue)}. Location, device and post filters apply to clicks only, not to purchases.`
              : formatRevenue(after.revenue)
          }
          hint={
            clickOnlyFilters ? (
              <>{plural(after.purchases, "purchase", "purchases")} · not filtered</>
            ) : (
              <>
                {plural(after.purchases, "purchase", "purchases")} · {formatRate(after.purchases, totals.clicks)}
                <span className="max-sm:hidden"> of clicks</span>
              </>
            )
          }
        />
      ) : (
        <Stat
          label="Top city"
          value={topCity?.city ?? "—"}
          title={topCity?.city}
          hint={topCity ? `${formatNumber(topCity.clicks)} ${clicksNoun}` : undefined}
        />
      )}
    </StatGroup>
  );

  const topCreatorsCard = (
    <Card className="print-avoid-break">
      <CardHeader title="Top creators" description={`By ${clicksNoun}. Choose one to filter by it.`} />
      <BarList
        title="Top creators"
        items={report.creators.slice(0, 6).map((row) => ({
          key: row.creator,
          label: row.creator || NO_CREATOR_LABEL,
          value: row.clicks,
          leading: <Avatar name={row.creator || "?"} size="xs" />,
        }))}
        total={totals.clicks}
        limit={6}
        onSelect={select("creator")}
        selectedKey={filters.creator}
        emptyText="No creator clicks in this range"
      />
      {report.creatorCount > 0 && (
        <Button variant="ghost" size="sm" className="-ml-2.5 mt-2" onClick={() => setTab("creators")}>
          All {plural(report.creatorCount, "creator", "creators")}
        </Button>
      )}
    </Card>
  );

  const locationsCard = (
    <BreakdownCard
      title="Top locations"
      description={`By ${clicksNoun}. Choose one to filter by it.`}
      tabs={[
        { id: "cities", label: "Cities", items: cityItems(report.cities), total: totals.clicks },
        { id: "states", label: "States", items: stateItems(report.states), total: totals.clicks },
        { id: "countries", label: "Countries", items: countryItems(report.countries), total: totals.clicks },
      ]}
      limit={6}
      onSelect={selectPlace}
      selectedKeys={selectedPlaceKeys(filters)}
    />
  );

  const trafficCard = (
    <TrafficMixCard
      traffic={traffic}
      wide={scope !== "link"}
      className={scope === "project" ? "md:col-span-2 xl:col-span-3" : scope === "brand" ? "xl:col-span-2" : undefined}
    />
  );

  const linkHref = (id: string) => {
    const projectId = links.find((l) => l.id === id)?.project_id;
    return owner && projectId ? `/dashboard/${projectId}?link_id=${id}` : undefined;
  };
  // Rows are real links (open in a new tab works); a plain click opens the link in place.
  const openLinkOnClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!onOpenLink || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as HTMLElement).closest("a");
    const id = anchor ? new URL(anchor.href).searchParams.get("link_id") : null;
    if (!id) return;
    event.preventDefault();
    onOpenLink(id);
  };

  const topLinksCard =
    scope !== "link" ? (
      <Card className="print-avoid-break">
        <CardHeader title="Top links" description={`By ${clicksNoun}. Choose one to open its analytics.`} />
        <div onClickCapture={openLinkOnClick}>
          <BarList
            title="Top links"
            items={report.links.map((row) => {
              const l = links.find((x) => x.id === row.linkId);
              return {
                key: row.linkId,
                label: l?.link_title ?? "Deleted link",
                // BarList never shortens the second text: keep it short.
                sublabel: scope === "project" ? l?.platform : undefined,
                value: row.clicks,
                href: linkHref(row.linkId),
              };
            })}
            total={totals.clicks}
            limit={6}
            emptyText="No link clicks in this range"
          />
        </div>
      </Card>
    ) : null;

  const topProjectsCard =
    scope === "brand"
      ? (() => {
          const byProject = new Map<string, number>();
          for (const row of report.links) {
            const projectId = links.find((l) => l.id === row.linkId)?.project_id;
            if (projectId) byProject.set(projectId, (byProject.get(projectId) ?? 0) + row.clicks);
          }
          return (
            <Card className="print-avoid-break">
              <CardHeader title="Top projects" description={`By ${clicksNoun}`} />
              <BarList
                title="Top projects"
                items={[...byProject.entries()].map(([id, clicks]) => ({
                  key: id,
                  label: projectNames?.[id] ?? "Project",
                  value: clicks,
                  href: owner ? `/dashboard/${id}` : undefined,
                }))}
                total={totals.clicks}
                limit={6}
                emptyText="No project clicks in this range"
              />
            </Card>
          );
        })()
      : null;

  const overview = (
    <div className="space-y-4">
      <ClicksOverTimeCard
        data={series}
        refreshing={refreshing}
        subtitle={hideBots ? "Genuine clicks, bots hidden" : "All clicks, incl. bots"}
        total={totals.clicks}
        totalHint={report.previous ? `${formatNumber(report.previous.clicks)} in the period before` : undefined}
        valueLabel={clicksNoun}
      />
      <div className={cn("grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3", refreshing && "ui-refreshing")}>
        {scope === "brand" && topProjectsCard}
        {topLinksCard}
        {topCreatorsCard}
        {locationsCard}
        {trafficCard}
      </div>
    </div>
  );

  const showPosts = report.submissions.length > 1;
  const audience = (
    <div className={cn("space-y-4", refreshing && "ui-refreshing")}>
      <GeoBreakdown
        countries={report.countries}
        states={report.states}
        cities={report.cities}
        total={totals.clicks}
        unknown={Math.max(0, totals.clicks - report.countries.reduce((sum, row) => sum + (row.label.trim() ? row.clicks : 0), 0))}
        onFilter={(place) => setFilters((f) => withPlace(f, place))}
        active={{ country: filters.country, state: filters.state, city: filters.city }}
        valueLabel={clicksNoun}
      />
      <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
        <TechnologyCard report={report} filters={filters} onFilters={setFilters} total={totals.clicks} />
        <BreakdownCard
          title="Referrers"
          description="The page a click came from, when the browser said"
          tabs={[{ id: "referrers", label: "Referrers", items: countItems(report.referrers, (v) => v, "Direct / unknown"), total: totals.clicks }]}
          limit={6}
        />
        {showPosts && (
          <BreakdownCard
            title="Posts"
            description="A creator's 1st, 2nd, 3rd post for this link. Choose one to filter by it."
            tabs={[
              {
                id: "posts",
                label: "Posts",
                items: countItems(report.submissions, postLabel, "No post number"),
                total: totals.clicks,
              },
            ]}
            sort="none"
            limit={6}
            onSelect={select("submission")}
            selectedKeys={{ posts: filters.submission }}
          />
        )}
      </div>
    </div>
  );

  const conversionsCounts: FunnelCounts | undefined =
    filters.creator !== undefined
      ? (creatorFunnel ?? { clicks: 0, visits: 0, signups: 0, purchases: 0, verifiedPurchases: 0, revenue: {} })
      : undefined;

  return frame(
    <>
      {kpis}
      <Tabs tabs={tabs} value={tab} onChange={setTab} idPrefix={idPrefix} label="Analytics sections" className="mb-5" />

      {noMatch && tab !== "conversions" && tab !== "setup" ? (
        <EmptyState
          icon={SearchX}
          title="No clicks match these filters"
          description="Remove a filter or choose a longer date range."
          action={
            <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <TabPanel id="overview" active={tab} idPrefix={idPrefix}>
            {overview}
          </TabPanel>
          <TabPanel id="creators" active={tab} idPrefix={idPrefix}>
            <CreatorLeaderboard
              rows={creatorRows}
              totalClicks={totals.clicks}
              showConversions={hasConversions}
              clicksNoun={clicksNoun}
              showTrackingHint={owner && !conversions.isLoading && !hasConversions}
              onOpen={setCreator}
              creatorUrl={showSetup ? creatorUrl : undefined}
              refreshing={refreshing}
              actions={
                openCreatorLinks ? (
                  <Button variant="secondary" size="sm" icon={Users} onClick={openCreatorLinks}>
                    Creator links
                  </Button>
                ) : undefined
              }
            />
          </TabPanel>
          <TabPanel id="audience" active={tab} idPrefix={idPrefix}>
            {audience}
          </TabPanel>
        </>
      )}
      <TabPanel id="conversions" active={tab} idPrefix={idPrefix}>
        <ConversionsView
          funnel={conversions.funnel}
          owner={owner}
          hideBots={hideBots}
          counts={conversionsCounts}
          clickOnlyFiltersActive={clickOnlyFilters}
          loading={conversions.isLoading}
          refreshing={conversions.isRefreshing}
          error={conversions.error}
          onRetry={conversions.refresh}
        />
      </TabPanel>
      {setupPanel && (
        <TabPanel id="setup" active={tab} idPrefix={idPrefix}>
          {setupPanel}
        </TabPanel>
      )}
    </>
  );
}

/** Change against the same number of days just before the range. */
function DeltaVs({ current, previous }: { current: number; previous: number }) {
  return (
    <span title={`${formatNumber(previous)} in the period before`}>
      <Delta current={current} previous={previous} />
    </span>
  );
}

/** Devices / Browsers / Operating systems. Devices and browsers filter the page; systems cannot be filtered by. */
function TechnologyCard({
  report,
  filters,
  onFilters,
  total,
}: {
  report: NonNullable<ReturnType<typeof useClickReport>["report"]>;
  filters: ReportFilters;
  onFilters: (update: (filters: ReportFilters) => ReportFilters) => void;
  total: number;
}) {
  const [tab, setTab] = useState("devices");
  const key = tab === "devices" ? "device" : tab === "browsers" ? "browser" : null;
  return (
    <BreakdownCard
      title="Technology"
      description={key ? "Choose one to filter by it" : "What visitors opened the link on"}
      tab={tab}
      onTabChange={setTab}
      tabs={[
        { id: "devices", label: "Devices", items: countItems(report.devices, capitalize), total },
        { id: "browsers", label: "Browsers", items: countItems(report.browsers), total },
        { id: "systems", label: "Systems", items: countItems(report.operatingSystems), total },
      ]}
      limit={6}
      onSelect={key ? (item) => onFilters((f) => toggleFilter(f, key, item.key)) : undefined}
      selectedKeys={{ devices: filters.device, browsers: filters.browser }}
    />
  );
}

function AnalyticsSkeleton() {
  return (
    <LoadingBlock label="Loading analytics">
      <StatGroup columns={4} className="mb-6">
        {[0, 1, 2, 3].map((i) => (
          <Stat key={i} label={<span className="ui-skeleton inline-block h-4 w-24 rounded-md" />} value="" loading />
        ))}
      </StatGroup>
      <div className="mb-5 flex h-10 gap-5 border-b border-slate-200" aria-hidden>
        {["w-16", "w-20", "w-24", "w-16"].map((w, i) => (
          <Skeleton key={i} className={cn("mt-3 h-4", w)} />
        ))}
      </div>
      <div className="space-y-4" aria-hidden>
        <Skeleton className="h-80 rounded-xl" />
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      </div>
    </LoadingBlock>
  );
}
