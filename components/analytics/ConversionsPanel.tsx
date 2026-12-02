"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Target } from "lucide-react";
import { FunnelChart } from "@/components/charts";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Skeleton,
  Stat,
  StatGroup,
  buttonClasses,
  cn,
} from "@/components/ui";
import type { ClickSource } from "@/lib/click-source";
import { formatRate, formatRevenue, type FunnelCounts, type Funnel } from "@/lib/conversions";
import { formatNumber } from "@/lib/format";
import { getAnalyticsTimeZone } from "@/lib/analytics-time";
import { useConversions } from "@/hooks/useClickReport";

export type ConversionsViewProps = {
  /** null while the first load is on its way. */
  funnel: Funnel | null | undefined;
  /** The signed-in owner (offers setup actions when nothing is tracked yet). */
  owner: boolean;
  hideBots: boolean;
  /** Counts for one creator instead of everyone (the creator filter). */
  counts?: FunnelCounts;
  /** Location / device / post filters are active: they do not apply to conversions. */
  clickOnlyFiltersActive?: boolean;
  /** Off where revenue is already a headline number above (the shared report). */
  showRevenue?: boolean;
  loading?: boolean;
  refreshing?: boolean;
  error?: string | null;
  onRetry?: () => void;
  className?: string;
};

/** The explanation shown while a scope has no visits, signups or purchases yet. */
export function NoConversionsYet({ owner, compact = false }: { owner: boolean; compact?: boolean }) {
  return (
    <EmptyState
      icon={Target}
      compact={compact}
      title="No visits, signups or purchases yet"
      description={
        owner
          ? "Clicks are tracked already. To see what people do after the click, add the Linkto snippet to the brand's website. It takes about 10 minutes and is copy-paste."
          : "Clicks are tracked already. Signups and purchases appear here once the brand turns on conversion tracking for its website."
      }
      action={
        owner ? (
          <>
            <Link href="/dashboard/integration" className={buttonClasses({ variant: "primary" })}>
              Set up conversion tracking
            </Link>
            <Link href="/guide" target="_blank" className={buttonClasses({ variant: "secondary" })}>
              Read the guide
            </Link>
          </>
        ) : undefined
      }
    />
  );
}

function ConversionsSkeleton() {
  return (
    <LoadingBlock label="Loading conversions">
      <div className="space-y-4">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    </LoadingBlock>
  );
}

/**
 * What happened after the click: visits, signups, purchases (with how many
 * the site's server verified) and revenue as one KPI line, the funnel from
 * clicks to purchases, and any other events as quiet chips.
 */
export function ConversionsView({
  funnel,
  owner,
  hideBots,
  counts,
  clickOnlyFiltersActive = false,
  showRevenue = true,
  loading = false,
  refreshing = false,
  error,
  onRetry,
  className,
}: ConversionsViewProps) {
  // `error` is only set when nothing loaded matches the current inputs.
  if (error) {
    return <ErrorState title="Couldn't load conversions" message={error} onRetry={onRetry} className={className} />;
  }
  if (loading || !funnel) return <ConversionsSkeleton />;
  if (!funnel.hasEvents) {
    return (
      <div className={className}>
        <NoConversionsYet owner={owner} />
      </div>
    );
  }

  const totals = counts ?? funnel.totals;
  const clicksNoun = hideBots ? "genuine clicks" : "clicks";

  return (
    <div className={cn("space-y-4", refreshing && "ui-refreshing", className)}>
      {clickOnlyFiltersActive && (
        <p className="text-13 text-slate-600">
          Location, device and post filters apply to clicks only. Visits, signups and purchases below cover
          every click in the date range{counts ? " for this creator" : ""}.
        </p>
      )}

      <StatGroup columns={showRevenue ? 4 : 3}>
        <Stat label="Visits" value={totals.visits} hint={`${formatRate(totals.visits, totals.clicks)} of ${clicksNoun}`} />
        <Stat label="Signups" value={totals.signups} hint={`${formatRate(totals.signups, totals.clicks)} of ${clicksNoun}`} />
        <Stat
          label="Purchases"
          value={totals.purchases}
          hint={
            totals.verifiedPurchases
              ? `${formatNumber(totals.verifiedPurchases)} verified by server`
              : `${formatRate(totals.purchases, totals.clicks)} of ${clicksNoun}`
          }
        />
        {showRevenue && (
          <Stat
            label="Revenue"
            value={formatRevenue(totals.revenue)}
            title={formatRevenue(totals.revenue)}
            hint={
              totals.purchases
                ? `${formatNumber(totals.purchases)} ${totals.purchases === 1 ? "purchase" : "purchases"}`
                : "No purchases yet"
            }
          />
        )}
      </StatGroup>

      <Card className="print-avoid-break">
        <CardHeader
          title="From click to purchase"
          description={`${hideBots ? "Genuine clicks (bots hidden)" : "All clicks, incl. bots"} and what the same visitors did on the website`}
        />
        <FunnelChart
          steps={[
            { key: "clicks", label: "Clicks", value: totals.clicks },
            { key: "visits", label: "Visits", value: totals.visits, hint: "landed on the website" },
            { key: "signups", label: "Signups", value: totals.signups, hint: "created an account" },
            {
              key: "purchases",
              label: "Purchases",
              value: totals.purchases,
              hint: totals.verifiedPurchases ? `${formatNumber(totals.verifiedPurchases)} verified by server` : "paid",
            },
          ]}
        />
        {totals.verifiedPurchases > 0 && (
          <p className="mt-4 text-xs text-slate-500">
            Verified purchases were reported by the website&apos;s server with its secret key, so they cannot be faked
            from a browser.
          </p>
        )}
        {!counts && funnel.customEvents.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-xs font-medium text-slate-500">Other events</h3>
            <ul className="flex flex-wrap gap-1.5">
              {funnel.customEvents.map((event) => (
                <li
                  key={event.name}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-50 px-2 py-1 text-13 text-slate-700 ring-1 ring-inset ring-slate-200"
                >
                  <span className="font-mono text-xs">{event.name}</span>
                  <span className="font-medium tabular-nums text-slate-900">{formatNumber(event.count)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </div>
  );
}

type Props = {
  source: ClickSource;
  /** Links to report on. `null` on a shared report means the whole project. */
  linkIds: string[] | null;
  /** "YYYY-MM-DD" bounds; omit both for all time. */
  startDate?: string | null;
  endDate?: string | null;
  hideBots: boolean;
  /** Shown when location / device filters are active (they don't apply here). */
  filtersActive?: boolean;
  /** Section heading, for pages where the panel is not inside a tab. */
  title?: string;
  /** Render nothing until there is at least one event (shared reports). */
  hideWhenEmpty?: boolean;
};

/**
 * Clicks → visits → signups → purchases for a set of links, for pages that
 * do not show the full analytics view yet. Shares its data (and cache) with
 * the analytics view through `useConversions`.
 */
export function ConversionsPanel({
  source,
  linkIds,
  startDate = null,
  endDate = null,
  hideBots,
  filtersActive = false,
  title,
  hideWhenEmpty = false,
}: Props) {
  const timeZone = useMemo(() => getAnalyticsTimeZone(), []);
  const linkKey = linkIds === null ? null : linkIds.join(",");
  const query = useMemo(
    () => ({
      linkIds: linkKey === null ? null : linkKey ? linkKey.split(",") : [],
      startDate,
      endDate,
      timeZone,
      humanOnly: hideBots,
    }),
    [linkKey, startDate, endDate, timeZone, hideBots]
  );
  const state = useConversions(source, query);

  if (hideWhenEmpty && !state.funnel?.hasEvents) return null;

  return (
    <section>
      {title && <h2 className="mb-4 text-base font-semibold tracking-tight text-slate-900">{title}</h2>}
      <ConversionsView
        funnel={state.funnel}
        owner={source.kind === "owner"}
        hideBots={hideBots}
        clickOnlyFiltersActive={filtersActive}
        loading={state.isLoading}
        refreshing={state.isRefreshing}
        error={state.error}
        onRetry={state.refresh}
      />
    </section>
  );
}
