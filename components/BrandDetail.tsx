"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, FolderOpen, Pencil, Plus, RotateCw } from "lucide-react";
import { useHideBotClicks } from "@/hooks/useHideBotClicks";
import { clicksLabel, pickMetrics, useWorkspace } from "@/hooks/useWorkspace";
import { siteConfig } from "@/lib/site-config";
import { formatNumber, formatRelative } from "@/lib/format";
import {
  Avatar,
  Button,
  Delta,
  ErrorState,
  PageHeader,
  Skeleton,
  Stat,
  StatGroup,
  Switch,
  TabPanel,
  Tabs,
} from "./ui";
import { AppPage, PageNotFound } from "./app/AppPage";
import { ProjectList } from "./ProjectList";
import { BrandAnalyticsPanel } from "./BrandAnalyticsPanel";
import { NewProjectDialog } from "./dashboard/NewProjectDialog";
import { EditBrandDialog } from "./dashboard/EditBrandDialog";

const host = siteConfig.url.replace(/^https?:\/\//, "");
const CRUMBS = [{ label: "Dashboard", href: "/dashboard" }];

type Tab = "projects" | "analytics";

/** Re-renders every `ms` so relative times ("2m ago") stay true. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

function absoluteTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function BrandSkeleton() {
  return (
    <AppPage crumbs={CRUMBS}>
      <div role="status" aria-live="polite">
        <span className="sr-only">Loading brand…</span>
        <div aria-hidden className="mb-6 flex items-start gap-3">
          <Skeleton className="h-12 w-12 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
        <Skeleton className="mb-6 h-10 w-56" />
        <StatGroup columns={4}>
          {["Clicks, 30 days", "Projects", "Links", "Last click"].map((name) => (
            <Stat key={name} label={name} value={null} loading />
          ))}
        </StatGroup>
      </div>
    </AppPage>
  );
}

/**
 * One brand: its headline numbers, every project in it (the same list as the
 * dashboard, scoped to the brand) and its analytics. Reads the cached
 * workspace, so arriving from the dashboard renders at once.
 */
export function BrandDetail({ brandId }: { brandId: string }) {
  const router = useRouter();
  const workspace = useWorkspace();
  const { brands, projects, summary, isLoading, statsLoading, statsError } = workspace;
  const [hideBots, setHideBots] = useHideBotClicks();
  const now = useNow(30_000);
  const [tab, setTab] = useState<Tab>("projects");
  const [dialog, setDialog] = useState<"project" | "edit" | null>(null);

  const brand = brands.find((item) => item.id === brandId) ?? null;
  const brandProjects = useMemo(
    () => projects.filter((project) => project.brand_id === brandId),
    [projects, brandId]
  );
  const projectIds = useMemo(() => brandProjects.map((project) => project.id), [brandProjects]);

  if (workspace.error) {
    return (
      <AppPage crumbs={CRUMBS}>
        <ErrorState title="This brand could not be loaded" message={workspace.error} onRetry={() => void workspace.refresh()} />
      </AppPage>
    );
  }
  if (isLoading) return <BrandSkeleton />;
  if (!brand) {
    return (
      <PageNotFound
        title="Brand not found"
        description="It may have been deleted, or it belongs to another account."
        crumbs={CRUMBS}
      />
    );
  }

  const totals = summary.byBrand[brand.id];
  const metrics = pickMetrics(totals, hideBots);
  const statsReady = !statsLoading && !statsError;

  return (
    <AppPage crumbs={[...CRUMBS, { label: brand.name }]}>
      <PageHeader
        icon={<Avatar name={brand.name} size="lg" shape="square" className="h-12 w-12 text-lg" />}
        title={brand.name}
        titleAction={
          <Button variant="ghost" size="sm" icon={Pencil} label="Edit brand" onClick={() => setDialog("edit")} />
        }
        description={
          <>
            {brand.description && <p className="break-words">{brand.description}</p>}
            <p className="mt-1 text-xs text-slate-500">
              Tracking URLs start with{" "}
              <span className="break-all font-mono text-slate-700">
                {host}/{brand.slug}/
              </span>
            </p>
          </>
        }
        actions={
          <Button icon={Plus} onClick={() => setDialog("project")}>
            New project
          </Button>
        }
      />

      {/* The same frame as a project: tabs, with the numbers' controls beside them, then the numbers. */}
      <div className="mb-4 flex items-end justify-between gap-3 border-b border-slate-200">
        <Tabs
          tabs={[
            { id: "projects", label: "Projects", icon: FolderOpen, count: brandProjects.length },
            { id: "analytics", label: "Analytics", icon: BarChart3 },
          ]}
          value={tab}
          onChange={setTab}
          idPrefix="brand"
          label="Brand sections"
          className="-mb-px border-b-0"
        />
        {tab === "projects" && (
          <div className="flex shrink-0 items-center gap-1 pb-1.5 sm:gap-3">
            {workspace.updatedAt && !statsError && (
              <span className="hidden items-center gap-0.5 text-13 text-slate-500 md:flex">
                <span aria-live="polite">
                  {workspace.isRefreshing
                    ? "Updating…"
                    : `Updated ${formatRelative(new Date(workspace.updatedAt).toISOString(), now)}`}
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
        )}
      </div>

      <TabPanel id="projects" active={tab} idPrefix="brand">
        {statsError ? (
          <ErrorState
            className="mb-4"
            title="Click totals could not be loaded"
            message={statsError}
            onRetry={() => void workspace.refresh()}
          />
        ) : (
          <StatGroup columns={4} className="mb-4">
            <Stat
              label={clicksLabel(hideBots)}
              title={`${clicksLabel(hideBots)}, last 30 days`}
              loading={!statsReady}
              value={metrics.last30}
              delta={<Delta current={metrics.last30} previous={metrics.prev30} />}
              hint={`30 days, vs ${formatNumber(metrics.prev30)} before`}
              trend={metrics.trend}
            />
            <Stat label="Projects" value={totals?.projects ?? brandProjects.length} />
            <Stat label="Links" loading={statsLoading} value={totals?.links ?? 0} />
            <Stat
              label="Last click"
              loading={!statsReady}
              value={
                metrics.lastClickAt ? (
                  <time dateTime={metrics.lastClickAt} title={absoluteTime(metrics.lastClickAt)}>
                    {formatRelative(metrics.lastClickAt)}
                  </time>
                ) : (
                  <span className="text-slate-500">—</span>
                )
              }
              hint={metrics.lastClickAt ? undefined : "No clicks yet"}
            />
          </StatGroup>
        )}
        <ProjectList
          hideBots={hideBots}
          brandId={brand.id}
          title={`Projects in ${brand.name}`}
          hideTitle
          onNewProject={() => setDialog("project")}
        />
      </TabPanel>

      <TabPanel id="analytics" active={tab} idPrefix="brand">
        <BrandAnalyticsPanel
          projectIds={projectIds}
          projects={brandProjects}
          brandSlug={brand.slug}
          brandName={brand.name}
        />
      </TabPanel>

      <NewProjectDialog
        open={dialog === "project"}
        onClose={() => setDialog(null)}
        defaultBrandId={brand.id}
        onCreated={(project) => router.push(`/dashboard/${project.id}`)}
      />
      <EditBrandDialog brand={brand} open={dialog === "edit"} onClose={() => setDialog(null)} />
    </AppPage>
  );
}
