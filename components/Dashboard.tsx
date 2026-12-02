"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Briefcase, ChevronDown, FolderPlus, Plus, RotateCw } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useHideBotClicks } from "@/hooks/useHideBotClicks";
import {
  buildProjectRows,
  clicksLabel,
  firstNameOf,
  onboardingState,
  pickMetrics,
  topProjects,
  useWorkspace,
} from "@/hooks/useWorkspace";
import { BarList, ClicksOverTimeCard } from "@/components/charts";
import { getAnalyticsTimeZone } from "@/lib/analytics-time";
import {
  Button,
  Delta,
  DropdownMenu,
  ErrorState,
  PageHeader,
  Skeleton,
  Stat,
  StatGroup,
  Switch,
  buttonClasses,
  cardClasses,
  cn,
} from "@/components/ui";
import { formatCount, formatNumber, formatRelative } from "@/lib/format";
import { AppPage } from "./app/AppPage";
import { BrandList } from "./BrandList";
import { ProjectList } from "./ProjectList";
import { NewBrandDialog } from "./dashboard/NewBrandDialog";
import { NewProjectDialog } from "./dashboard/NewProjectDialog";
import { ChecklistCard, FirstRunPanel, type OnboardingTargets } from "./dashboard/Onboarding";

type DialogName = "project" | "brand" | null;

/** Re-renders every `ms` so relative times ("2m ago") stay true. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

function SectionTitle({ id, title, count, actions }: { id: string; title: string; count?: number; actions?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="flex items-baseline gap-2 text-base font-semibold tracking-tight text-slate-900">
        {title}
        {count !== undefined && <span className="text-13 font-normal tabular-nums text-slate-500">{count}</span>}
      </h2>
      {actions}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-hidden className="grid gap-3 sm:gap-4 lg:grid-cols-3">
      <div className={cn(cardClasses, "p-4 sm:p-5 lg:col-span-2")}>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="mt-4 h-8 w-28" />
        <Skeleton className="mt-4 h-[200px] w-full" />
      </div>
      <div className={cn(cardClasses, "space-y-3 p-4 sm:p-5")}>
        <Skeleton className="h-4 w-28" />
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-7 w-full" />
        ))}
      </div>
    </div>
  );
}

function BrandsSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className={cn(cardClasses, "p-4 sm:p-5")}>
          <div className="flex items-start gap-3">
            <Skeleton className="h-10 w-10 rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
          <Skeleton className="mt-3 h-4 w-36" />
          <Skeleton className="mt-6 h-6 w-20" />
        </div>
      ))}
    </div>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const workspace = useWorkspace();
  const { brands, projects, summary, isLoading, statsLoading, statsError, updatedAt } = workspace;
  const [hideBots, setHideBots] = useHideBotClicks();
  const [dialog, setDialog] = useState<DialogName>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const brandsRef = useRef<HTMLElement>(null);
  const now = useNow(30_000);

  // /dashboard?new=project or ?new=brand (the command palette links here)
  // opens that dialog, then the URL is cleaned so a reload does not reopen it.
  const wanted = searchParams.get("new");
  useEffect(() => {
    if (wanted !== "project" && wanted !== "brand") return;
    setDialog(wanted);
    router.replace(pathname, { scroll: false });
  }, [wanted, router, pathname]);

  useEffect(() => {
    if (!highlight) return;
    brandsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const timer = window.setTimeout(() => setHighlight(null), 2400);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  const firstName = firstNameOf(user?.user_metadata?.full_name);
  const today = useMemo(
    // In the report time zone, like the chart and "today" below it, not the browser's.
    () =>
      new Date(now).toLocaleDateString(undefined, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: getAnalyticsTimeZone(),
      }),
    // The date only changes at midnight; `now` ticks often enough to catch it.
    [now]
  );

  const metrics = pickMetrics(summary.account, hideBots);
  const rows = useMemo(
    () => buildProjectRows(projects, brands, summary, hideBots),
    [projects, brands, summary, hideBots]
  );
  // Every project with clicks: the card shows the first eight, "View all" the rest.
  const top = useMemo(() => topProjects(rows, rows.length), [rows]);
  const chartData = useMemo(
    () => summary.trendDates.map((date, i) => ({ date, value: metrics.trend[i] ?? 0 })),
    [summary.trendDates, metrics.trend]
  );

  const onboarding = onboardingState({
    projects: projects.length,
    brands: brands.length,
    links: summary.account.links,
    clicks: summary.account.all.clicks,
  });
  const step = onboarding.current;
  const targets: OnboardingTargets = useMemo(() => {
    // Add the first link to the newest project; share from the newest one with links.
    const withLinks = projects.find((project) => (summary.byProject[project.id]?.links ?? 0) > 0);
    const project = (step === "share" ? withLinks : projects[0]) ?? projects[0] ?? null;
    return { project: project ? { id: project.id, name: project.name } : null };
  }, [projects, summary.byProject, step]);

  const label = clicksLabel(hideBots);
  const openNewProject = () => setDialog("project");
  const openNewBrand = () => setDialog("brand");

  const firstRun = !isLoading && !workspace.error && onboarding.firstRun;
  const newMenu = (
    <DropdownMenu
      label="Create"
      items={[
        {
          label: "New project",
          description: "A campaign with its own links",
          icon: FolderPlus,
          onSelect: openNewProject,
        },
        {
          label: "New brand",
          description: "Groups a client's projects; appears in URLs",
          icon: Briefcase,
          onSelect: openNewBrand,
        },
      ]}
      trigger={(props) => (
        // On first run the setup card below carries the one filled button.
        <button {...props} type="button" className={buttonClasses({ variant: firstRun ? "secondary" : "primary" })}>
          <Plus className="h-4 w-4" aria-hidden />
          New
          <ChevronDown className="h-4 w-4" aria-hidden />
        </button>
      )}
    />
  );

  const statsReady = !statsLoading && !statsError;
  const topProject = top[0] ?? null;

  let body: React.ReactNode;
  if (workspace.error) {
    body = (
      <ErrorState
        title="Your brands and projects could not be loaded"
        message={workspace.error}
        onRetry={() => void workspace.refresh()}
      />
    );
  } else if (firstRun) {
    body = <FirstRunPanel state={onboarding} targets={targets} onNewProject={openNewProject} />;
  } else {
    body = (
      <div className="space-y-8">
        {/* Link and click counts must be known, or a busy account would see "send your links" while they load. */}
        {!isLoading && user && onboarding.current && (onboarding.current === "project" || statsReady) && (
          <ChecklistCard userId={user.id} state={onboarding} targets={targets} onNewProject={openNewProject} />
        )}

        {/* Nothing to count before the first link: the steps above say what to do. */}
        {(statsLoading || statsError || summary.account.links > 0) && (
          <section aria-labelledby="overview-title" className="space-y-3 sm:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2 id="overview-title" className="text-base font-semibold tracking-tight text-slate-900">
                Last 30 days
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {updatedAt && !statsError && (
                  <span className="flex items-center gap-1 text-13 text-slate-500">
                    <span aria-live="polite">
                      {workspace.isRefreshing ? "Updating…" : `Updated ${formatRelative(new Date(updatedAt).toISOString(), now)}`}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={RotateCw}
                      label="Refresh numbers"
                      onClick={() => void workspace.refresh()}
                      disabled={workspace.isRefreshing}
                    />
                  </span>
                )}
                <Switch checked={hideBots} onChange={setHideBots} label="Hide bots" />
              </div>
            </div>

            {statsError ? (
              <ErrorState
                title="Click totals could not be loaded"
                message={statsError}
                onRetry={() => void workspace.refresh()}
              />
            ) : (
              <>
                <StatGroup columns={4}>
                  <Stat
                    label={label}
                    loading={!statsReady}
                    value={metrics.last30}
                    delta={<Delta current={metrics.last30} previous={metrics.prev30} />}
                    hint={`vs ${formatNumber(metrics.prev30)} before`}
                    trend={metrics.trend}
                  />
                  <Stat
                    label={hideBots ? "Genuine clicks today" : "Clicks today"}
                    loading={!statsReady}
                    value={metrics.today}
                    hint={`yesterday ${formatNumber(metrics.yesterday)}`}
                  />
                  <Stat
                    label="Active links"
                    loading={!statsReady}
                    value={metrics.activeLinks}
                    hint={`of ${formatCount(summary.account.links, "links")}`}
                  />
                  <Stat
                    label="Top project"
                    loading={!statsReady}
                    title={topProject?.project.name}
                    value={
                      topProject ? (
                        <Link
                          href={`/dashboard/${topProject.project.id}`}
                          className="text-lg hover:text-primary-700 sm:text-2xl"
                        >
                          {topProject.project.name}
                        </Link>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )
                    }
                    hint={
                      topProject
                        ? `${formatNumber(topProject.clicks30)} ${hideBots ? "genuine clicks" : "clicks"}`
                        : "No clicks in 30 days"
                    }
                  />
                </StatGroup>

                <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
                  <ClicksOverTimeCard
                    className="min-w-0 lg:col-span-2"
                    title="Clicks, last 30 days"
                    subtitle={hideBots ? "Genuine clicks, bots hidden" : "All clicks, incl. bots"}
                    data={chartData}
                    loading={!statsReady}
                    refreshing={workspace.isRefreshing && statsReady}
                    height={220}
                    emptyText="No clicks in the last 30 days"
                  />
                  <section aria-labelledby="top-projects-title" className={cn(cardClasses, "min-w-0 p-4 sm:p-5")}>
                    <h3 id="top-projects-title" className="text-sm font-semibold text-slate-900">
                      Top projects
                    </h3>
                    <p className="mb-3 text-13 text-slate-500">
                      {hideBots ? "Genuine clicks" : "All clicks"}, last 30 days
                    </p>
                    {!statsReady ? (
                      <div aria-hidden className="space-y-2">
                        {[0, 1, 2, 3, 4].map((i) => (
                          <Skeleton key={i} className="h-7 w-full" />
                        ))}
                      </div>
                    ) : (
                      <BarList
                        title="Top projects"
                        items={top.map((row) => ({
                          key: row.project.id,
                          label: row.project.name,
                          value: row.clicks30,
                          href: `/dashboard/${row.project.id}`,
                        }))}
                        total={metrics.last30}
                        // Eight rows fill the card next to the 30-day chart.
                        limit={8}
                        valueLabel={hideBots ? "genuine clicks" : "clicks"}
                        emptyText="No clicks in the last 30 days"
                      />
                    )}
                  </section>
                </div>
              </>
            )}
          </section>
        )}

        {isLoading ? (
          <section aria-label="Brands">
            <SectionTitle id="brands-title" title="Brands" />
            <BrandsSkeleton />
          </section>
        ) : (
          brands.length > 0 && (
            <section aria-labelledby="brands-title" ref={brandsRef} className="scroll-mt-20">
              <SectionTitle
                id="brands-title"
                title="Brands"
                count={brands.length}
                actions={
                  <Button variant="ghost" size="sm" icon={Plus} onClick={openNewBrand}>
                    New brand
                  </Button>
                }
              />
              <BrandList hideBots={hideBots} highlightId={highlight} />
            </section>
          )
        )}

        <ProjectList hideBots={hideBots} onNewProject={openNewProject} />
      </div>
    );
  }

  return (
    <AppPage>
      <PageHeader
        title={firstName ? `Hi, ${firstName}` : "Dashboard"}
        description={<time dateTime={new Date(now).toISOString().slice(0, 10)}>{today}</time>}
        actions={newMenu}
      />

      {isLoading && !workspace.error ? (
        <div className="space-y-8" role="status" aria-live="polite">
          <span className="sr-only">Loading your dashboard…</span>
          <div className="space-y-3 sm:space-y-4">
            <Skeleton className="h-6 w-32" />
            <StatGroup columns={4}>
              {[label, "Clicks today", "Active links", "Top project"].map((name) => (
                <Stat key={name} label={name} value={null} loading />
              ))}
            </StatGroup>
            <OverviewSkeleton />
          </div>
          <BrandsSkeleton />
          <ProjectList hideBots={hideBots} onNewProject={openNewProject} />
        </div>
      ) : (
        body
      )}

      <NewProjectDialog
        open={dialog === "project"}
        onClose={() => setDialog(null)}
        onCreated={(project) => router.push(`/dashboard/${project.id}`)}
      />
      <NewBrandDialog
        open={dialog === "brand"}
        onClose={() => setDialog(null)}
        onCreated={(brand) => setHighlight(brand.id)}
      />
    </AppPage>
  );
}
