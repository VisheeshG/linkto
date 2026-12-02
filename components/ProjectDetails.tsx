"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR, { unstable_serialize, useSWRConfig, type SWRConfiguration } from "swr";
import toast from "react-hot-toast";
import { ArrowUpDown, BarChart3, Filter, Link2, List, Pencil, Plus, RotateCw, Share2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase, type Brand, type Link, type Project } from "@/lib/supabase";
import { loadLinkStats, type LinkStatsResult, type ReportQuery } from "@/lib/click-report";
import { OWNER_CLICK_SOURCE } from "@/lib/click-source";
import { getAnalyticsTimeZone } from "@/lib/analytics-time";
import { useClickReport } from "@/hooks/useClickReport";
import { fetchAllLinksForProjectId, fetchAllPages } from "@/lib/supabase-pagination";
import { formatNumber, formatRelative } from "@/lib/format";
import { destinationKey } from "@/lib/link-platforms";
import { useHideBotClicks } from "@/hooks/useHideBotClicks";
import { escapeLike, useWorkspaceCache, workspaceKeys } from "@/hooks/useWorkspace";
import { AppPage, PageSkeleton } from "./app/AppPage";
import type { Crumb } from "./app/AppHeader";
import { Analytics } from "./Analytics";
import { LinkRows } from "./LinkList";
import { TitleSearchBar } from "./TitleSearchBar";
import { ProjectAnalytics } from "./analytics/ProjectAnalytics";
import { CreatorLinksDialog } from "./links";
import {
  Button,
  Delta,
  DropdownMenu,
  EmptyState,
  ErrorState,
  PageHeader,
  Stat,
  StatGroup,
  Switch,
  TabPanel,
  Tabs,
  cardClasses,
  cn,
} from "./ui";
import { LinkFormDialog, type LinkFormResult, type LinkFormValues } from "./project/LinkFormDialog";
import { EditDetailsDialog, type DetailsSaveResult } from "./project/EditDetailsDialog";
import { ShareAccessDialog } from "./project/ShareAccessDialog";
import {
  LINK_SORT_LABELS,
  PROJECT_TREND_DAYS,
  adjustStats,
  distinctPlatforms,
  filterAndSortLinks,
  idsFingerprint,
  linkIdFromSearch,
  projectKeys,
  projectKpis,
  rowStatsById,
  type LinkSort,
} from "./project/project-data";

type TabId = "links" | "analytics";
type StatsData = LinkStatsResult & { loadedAt: number };

interface ProjectDetailsProps {
  project: Project;
  onProjectUpdated?: (project: Project) => void;
}

const SHARED: SWRConfiguration = {
  keepPreviousData: true,
  revalidateOnFocus: true,
  focusThrottleInterval: 60_000,
  dedupingInterval: 10_000,
};

const SORTS: LinkSort[] = ["clicks", "recent", "newest", "name"];
const ROW_PAGE = 50;

function errorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const text = (error as { message?: unknown }).message;
    if (typeof text === "string" && text) return text;
  }
  return fallback;
}

/** Re-renders every `ms` so relative times ("2m ago") stay true. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

async function fetchBrand(brandId: string): Promise<Pick<Brand, "id" | "name" | "slug"> | null> {
  const { data, error } = await supabase.from("brands").select("id, name, slug").eq("id", brandId).maybeSingle();
  if (error) throw error;
  return data;
}

function ProjectDetailsContent({ project, onProjectUpdated }: ProjectDetailsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { cache, mutate } = useSWRConfig();
  const workspaceCache = useWorkspaceCache();
  const [hideBots, setHideBots] = useHideBotClicks();
  const now = useNow(30_000);

  /* ---------------- data ---------------- */

  const cachedBrand = useMemo(() => {
    if (!user || !project.brand_id) return undefined;
    const brands = cache.get(unstable_serialize(workspaceKeys.brands(user.id)))?.data as Brand[] | undefined;
    return brands?.find((brand) => brand.id === project.brand_id);
  }, [cache, user, project.brand_id]);

  const brandQuery = useSWR(
    project.brand_id ? projectKeys.brand(project.brand_id) : null,
    () => fetchBrand(project.brand_id!),
    { ...SHARED, fallbackData: cachedBrand }
  );
  const brand = project.brand_id ? (brandQuery.data ?? null) : null;
  const brandSlug = brand?.slug ?? null;

  const linksKey = projectKeys.links(project.id);
  const linksQuery = useSWR(linksKey, () => fetchAllLinksForProjectId(supabase, project.id), SHARED);
  const links = linksQuery.data;

  const linkIds = useMemo(() => (links ? links.map((link) => link.id).sort() : null), [links]);
  const statsKey = linkIds ? projectKeys.stats(project.id, idsFingerprint(linkIds)) : null;
  const statsQuery = useSWR<StatsData>(
    statsKey,
    async () => ({
      ...(await loadLinkStats(supabase, linkIds!, { trendDays: PROJECT_TREND_DAYS })),
      loadedAt: Date.now(),
    }),
    // Totals include today: refresh on focus and while open, at most once a minute.
    { ...SHARED, dedupingInterval: 60_000, refreshInterval: 60_000 }
  );
  const stats = statsQuery.data;
  const statsFailed = Boolean(statsQuery.error && !stats);

  const rowStats = useMemo(() => (links ? rowStatsById(links, stats, hideBots) : undefined), [links, stats, hideBots]);
  const kpis = useMemo(() => projectKpis(links ?? [], stats, hideBots), [links, stats, hideBots]);
  const platforms = useMemo(() => distinctPlatforms(links ?? []), [links]);

  /** Puts changed links (and stats with them) into the cache, so totals change without a reload. */
  const putLinks = useCallback(
    async (next: Link[], change: { add?: string[]; remove?: string[]; edit?: Link }) => {
      const nextKey = projectKeys.stats(project.id, idsFingerprint(next.map((link) => link.id)));
      const adjusted = adjustStats(stats, change);
      if (adjusted) await mutate(nextKey, { ...adjusted, loadedAt: stats!.loadedAt }, { revalidate: false });
      await linksQuery.mutate(next, { revalidate: false });
      // Keep the dashboard's copy of the account's links in step, without reloading it.
      for (const id of change.add ?? []) {
        const added = next.find((link) => link.id === id);
        if (added) void workspaceCache.upsertLink(added);
      }
      if (change.edit) void workspaceCache.upsertLink(change.edit);
      for (const id of change.remove ?? []) void workspaceCache.removeLink(id);
    },
    [linksQuery, mutate, project.id, stats, workspaceCache]
  );

  /* ---------------- URL state ---------------- */

  const selectedId = linkIdFromSearch(new URLSearchParams(searchParams.toString()));
  const selectedLink = selectedId && links ? (links.find((link) => link.id === selectedId) ?? null) : null;
  const tab: TabId = searchParams.get("tab") === "analytics" ? "analytics" : "links";
  const listHref = tab === "analytics" ? `${pathname}?tab=analytics` : pathname;
  const linkHref = useCallback((id: string) => `${pathname}?link_id=${encodeURIComponent(id)}`, [pathname]);

  // The list's search, sort and filter live here, so they survive a visit to a link and back.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<LinkSort>("clicks");
  const [platform, setPlatform] = useState<string | null>(null);
  const [rowLimit, setRowLimit] = useState(ROW_PAGE);
  // A new search or filter starts again from the first page.
  useEffect(() => setRowLimit(ROW_PAGE), [query, platform]);
  const listScroll = useRef<number | null>(null);
  const wasSelected = useRef(false);

  const setTab = (next: TabId) => {
    router.replace(next === "analytics" ? `${pathname}?tab=analytics` : pathname, { scroll: false });
  };

  const openLink = useCallback(
    (id: string) => {
      listScroll.current = window.scrollY;
      router.push(linkHref(id));
    },
    [linkHref, router]
  );

  const backToList = useCallback(() => router.push(listHref), [listHref, router]);

  // Older links used a bare "?<uuid>": keep them working, and write the current form.
  useEffect(() => {
    if (selectedId && !searchParams.get("link_id")) router.replace(linkHref(selectedId), { scroll: false });
  }, [selectedId, searchParams, router, linkHref]);

  // A link that no longer exists (deleted elsewhere): back to the list.
  useEffect(() => {
    if (selectedId && links && !selectedLink) router.replace(listHref, { scroll: false });
  }, [selectedId, links, selectedLink, router, listHref]);

  // Back from a link's analytics: return to where the list was.
  useLayoutEffect(() => {
    const isSelected = Boolean(selectedLink);
    if (wasSelected.current && !isSelected && listScroll.current !== null) {
      const y = listScroll.current;
      // "instant": the page scrolls smoothly by default, which a restore must not do.
      window.scrollTo({ top: y, behavior: "instant" });
      // Again after the browser's own scroll handling for history navigation.
      window.requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
    }
    if (isSelected && !wasSelected.current) window.scrollTo({ top: 0, behavior: "instant" });
    wasSelected.current = isSelected;
  }, [selectedLink]);

  /* ---------------- dialogs ---------------- */

  const [showNewLink, setShowNewLink] = useState(false);
  const [editingLink, setEditingLink] = useState<Link | null>(null);
  const [creatorLinksFor, setCreatorLinksFor] = useState<Link | null>(null);
  // The dialog stays mounted after closing so it can return focus to the button that opened it.
  const [creatorLinksLink, setCreatorLinksLink] = useState<Link | null>(null);
  useEffect(() => {
    if (creatorLinksFor) setCreatorLinksLink(creatorLinksFor);
  }, [creatorLinksFor]);

  // Creators who already have genuine clicks anywhere in this project are
  // offered in the creator links builder as one-click additions. Loaded only
  // while the builder is open.
  const knownCreatorsQuery = useMemo<ReportQuery | null>(
    () =>
      creatorLinksFor && linkIds?.length
        ? {
            linkIds,
            startDate: null,
            endDate: null,
            timeZone: getAnalyticsTimeZone(),
            humanOnly: true,
            filters: {},
          }
        : null,
    [creatorLinksFor, linkIds]
  );
  const knownCreatorsReport = useClickReport(OWNER_CLICK_SOURCE, knownCreatorsQuery).report;
  const knownCreators = useMemo(
    () => (knownCreatorsReport?.creators ?? []).map((row) => row.creator).filter(Boolean),
    [knownCreatorsReport]
  );
  const [showEditProject, setShowEditProject] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  // /dashboard/<id>?new=link (the dashboard checklist links here) opens the form, then the URL is cleaned.
  const wantsNewLink = searchParams.get("new") === "link";
  useEffect(() => {
    if (!wantsNewLink) return;
    setShowNewLink(true);
    router.replace(pathname, { scroll: false });
  }, [wantsNewLink, router, pathname]);

  /* ---------------- mutations ---------------- */

  /** Another link of this project with the same destination, asked of the database (the list may be stale). */
  const findDuplicate = async (url: string, exceptId?: string) => {
    const rows = await fetchAllPages<Pick<Link, "id" | "link_title" | "destination_url">>(async (from, to) =>
      supabase
        .from("links")
        .select("id, link_title, destination_url")
        .eq("project_id", project.id)
        .order("id", { ascending: true })
        .range(from, to)
    );
    const key = destinationKey(url);
    return rows.find((row) => row.id !== exceptId && destinationKey(row.destination_url) === key) ?? null;
  };

  const duplicateResult = (existing: { id: string; link_title: string }): LinkFormResult => ({
    ok: false,
    field: "destination_url",
    message: `This destination is already in this project as “${existing.link_title}”. Use that link, or change the address.`,
    existing: { id: existing.id, title: existing.link_title },
  });

  const createLink = async (values: LinkFormValues): Promise<LinkFormResult> => {
    try {
      const existing = await findDuplicate(values.destination_url);
      if (existing) return duplicateResult(existing);
      const { short_code: shortCode, click_id_enabled: clickId, ...rest } = values;
      if (!shortCode) return { ok: false, message: "The link's address is not ready yet. Try again in a moment." };
      const { data, error } = await supabase
        .from("links")
        .insert({
          ...rest,
          project_id: project.id,
          short_code: shortCode,
          // Creators' first post; later posts are /sub2, /sub3… when the option is on.
          submission_number: "sub1",
          ...(clickId === undefined ? {} : { click_id_enabled: clickId }),
        })
        .select()
        .single();
      if (error) throw error;
      const wasEmpty = (links?.length ?? 0) === 0;
      await putLinks([data, ...(links ?? [])], { add: [data.id] });
      toast.success("Link created");
      // The next thing anyone needs after their first link: each creator's own URL.
      if (wasEmpty) setCreatorLinksFor(data);
      return true;
    } catch (error) {
      return { ok: false, message: errorMessage(error, "The link could not be created. Try again.") };
    }
  };

  const updateLink = async (link: Link, values: LinkFormValues): Promise<LinkFormResult> => {
    try {
      const existing = await findDuplicate(values.destination_url, link.id);
      if (existing) return duplicateResult(existing);
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { short_code: _unused, ...payload } = values;
      const { data, error } = await supabase.from("links").update(payload).eq("id", link.id).select().single();
      if (error) throw error;
      await putLinks((links ?? []).map((item) => (item.id === link.id ? data : item)), { edit: data });
      toast.success("Link saved");
      return true;
    } catch (error) {
      return { ok: false, message: errorMessage(error, "The link could not be saved. Try again.") };
    }
  };

  const deleteLink = async (link: Link): Promise<string | null> => {
    try {
      // Clicks go with it (ON DELETE CASCADE).
      const { error } = await supabase.from("links").delete().eq("id", link.id);
      if (error) throw error;
      await putLinks((links ?? []).filter((item) => item.id !== link.id), { remove: [link.id] });
      toast.success("Link deleted");
      return null;
    } catch (error) {
      return errorMessage(error, "The link could not be deleted. Try again.");
    }
  };

  const saveProject = async (values: { name: string; description: string }): Promise<DetailsSaveResult> => {
    if (!user) return { ok: false, message: "Sign in again to edit this project." };
    try {
      const { data: same, error: lookupError } = await supabase
        .from("projects")
        .select("id")
        .eq("user_id", user.id)
        .ilike("name", escapeLike(values.name))
        .neq("id", project.id)
        .limit(1);
      if (lookupError) throw lookupError;
      if (same && same.length > 0) {
        return { ok: false, field: "name", message: `You already have a project called “${values.name}”.` };
      }
      const { data, error } = await supabase
        .from("projects")
        .update({ name: values.name, description: values.description || null })
        .eq("id", project.id)
        .select()
        .single();
      if (error) throw error;
      const saved: Project = { ...data, brand_id: data.brand_id ?? null };
      onProjectUpdated?.(saved);
      void workspaceCache.putProject(saved);
      toast.success("Project saved");
      return { ok: true };
    } catch (error) {
      return { ok: false, message: errorMessage(error, "The project could not be saved. Try again.") };
    }
  };

  /* ---------------- render ---------------- */

  const crumbs: Crumb[] = [
    { label: "Dashboard", href: "/dashboard" },
    ...(brand ? [{ label: brand.name, href: `/dashboard/brands/${brand.id}` }] : []),
  ];

  const dialogs = (
    <>
      <LinkFormDialog
        open={showNewLink}
        onClose={() => setShowNewLink(false)}
        projectSlug={project.slug}
        brandSlug={brandSlug}
        onSubmit={createLink}
        onOpenExisting={openLink}
      />
      <LinkFormDialog
        open={editingLink !== null}
        onClose={() => setEditingLink(null)}
        link={editingLink}
        projectSlug={project.slug}
        brandSlug={brandSlug}
        onSubmit={(values) => (editingLink ? updateLink(editingLink, values) : Promise.resolve(true as const))}
        onOpenExisting={openLink}
      />
      {(creatorLinksFor ?? creatorLinksLink) && (
        <CreatorLinksDialog
          open={creatorLinksFor !== null}
          onClose={() => setCreatorLinksFor(null)}
          link={(creatorLinksFor ?? creatorLinksLink)!}
          projectSlug={project.slug}
          brandSlug={brandSlug}
          knownCreators={knownCreators}
        />
      )}
      <EditDetailsDialog
        open={showEditProject}
        onClose={() => setShowEditProject(false)}
        title="Edit project"
        nameLabel="Project name"
        initial={{ name: project.name, description: project.description ?? "" }}
        onSave={saveProject}
      />
      <ShareAccessDialog
        open={showShare}
        onClose={() => setShowShare(false)}
        projectId={project.id}
        projectName={project.name}
        projectSlug={project.slug}
        projectUrl={origin ? `${origin}/${project.slug}` : `/${project.slug}`}
      />
    </>
  );

  // A link's analytics, chosen from the list or opened from a shared URL.
  if (selectedId && (!links || selectedLink)) {
    if (!selectedLink) {
      return linksQuery.error ? (
        <AppPage crumbs={[...crumbs, { label: project.name, href: pathname }]}>
          <ErrorState
            title="Couldn't load this link"
            message={errorMessage(linksQuery.error, "Check your connection and try again.")}
            onRetry={() => void linksQuery.mutate()}
          />
        </AppPage>
      ) : (
        <PageSkeleton label="Loading link" />
      );
    }
    return (
      <>
        <Analytics
          key={selectedLink.id}
          link={selectedLink}
          onBack={backToList}
          projectSlug={project.slug}
          brandSlug={brandSlug}
          projectName={project.name}
          onEditLink={() => setEditingLink(selectedLink)}
          crumbs={[...crumbs, { label: project.name, href: listHref }, { label: selectedLink.link_title }]}
        />
        {dialogs}
      </>
    );
  }

  const clicksLabel = hideBots ? "Genuine clicks" : "All clicks";
  const statsReady = Boolean(stats);
  const lastClickLink = kpis.lastClickLinkId ? links?.find((link) => link.id === kpis.lastClickLinkId) : null;
  const refreshing = statsQuery.isValidating || linksQuery.isValidating;
  // Inputs changed (bots switch aside, which needs no reload) and the numbers on screen are older.
  const statsStale = Boolean(stats && statsKey && statsQuery.isLoading);
  const empty = links !== undefined && links.length === 0;

  const visible = links
    ? filterAndSortLinks(links, { query, platform, sort, stats: rowStats })
    : [];
  const filtered = query.trim() !== "" || platform !== null;

  const header = (
    <PageHeader
      eyebrow={
        brand ? (
          <NextLink href={`/dashboard/brands/${brand.id}`} className="text-primary-700 hover:underline">
            {brand.name}
          </NextLink>
        ) : undefined
      }
      title={project.name}
      meta={
        <Button
          variant="ghost"
          size="sm"
          icon={Pencil}
          label="Edit project name and description"
          onClick={() => setShowEditProject(true)}
        />
      }
      description={project.description ? <p className="max-w-3xl break-words">{project.description}</p> : undefined}
      actions={
        <>
          <Button variant="secondary" icon={Share2} onClick={() => setShowShare(true)}>
            Share report
          </Button>
          {/* With no links yet the empty state below carries the one filled button. */}
          <Button
            variant={links && links.length === 0 ? "secondary" : "primary"}
            icon={Plus}
            onClick={() => setShowNewLink(true)}
          >
            New link
          </Button>
        </>
      }
    />
  );

  let body: React.ReactNode;
  if (linksQuery.error && !links) {
    body = (
      <ErrorState
        title="Couldn't load this project's links"
        message={errorMessage(linksQuery.error, "Check your connection and try again.")}
        onRetry={() => void linksQuery.mutate()}
      />
    );
  } else if (empty) {
    body = (
      <EmptyState
        icon={Link2}
        title="Add the first link"
        description="A link is one destination (a product, video or page); every creator gets their own URL for it, so you see who drove each click."
        action={
          <Button icon={Plus} onClick={() => setShowNewLink(true)}>
            New link
          </Button>
        }
      />
    );
  } else {
    const sortMenu = (
      <DropdownMenu
        label="Sort links"
        items={SORTS.map((id) => ({ label: LINK_SORT_LABELS[id], checked: sort === id, onSelect: () => setSort(id) }))}
        trigger={(props) => (
          <button
            {...props}
            type="button"
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-13 font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 pointer-coarse:h-9"
          >
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" aria-hidden />
            <span className="sr-only">Sort: </span>
            {LINK_SORT_LABELS[sort]}
          </button>
        )}
      />
    );
    const platformMenu =
      platforms.length > 1 ? (
        <DropdownMenu
          label="Filter by platform"
          items={[
            { label: "All platforms", checked: platform === null, onSelect: () => setPlatform(null) },
            { separator: true },
            ...platforms.map((name) => ({
              label: name,
              description: `${formatNumber(
                links!.filter((link) => link.platform.trim().toLowerCase() === name.toLowerCase()).length
              )} links`,
              checked: platform?.toLowerCase() === name.toLowerCase(),
              onSelect: () => setPlatform(name),
            })),
          ]}
          trigger={(props) => (
            <button
              {...props}
              type="button"
              className={cn(
                "inline-flex h-8 max-w-40 items-center gap-1.5 rounded-md px-2 text-13 font-medium hover:bg-slate-100 pointer-coarse:h-9",
                platform ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:text-slate-900"
              )}
            >
              <Filter className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
              <span className="sr-only">Platform: </span>
              <span className="truncate">{platform ?? "All platforms"}</span>
            </button>
          )}
        />
      ) : null;

    const linksPanel = (
      <div className={cn(cardClasses, "overflow-hidden")}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-slate-100 px-3 py-2 sm:px-4">
          <TitleSearchBar
            value={query}
            onChange={setQuery}
            placeholder="Search links…"
            className="min-w-0 flex-1 basis-48 sm:max-w-xs"
          />
          <div className="ml-auto flex items-center gap-1">
            {platformMenu}
            {sortMenu}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {links ? `${formatNumber(visible.length)} of ${formatNumber(links.length)} links shown` : ""}
        </p>
        {links && visible.length === 0 ? (
          <EmptyState
            compact
            className="rounded-none border-0 shadow-none"
            title={query.trim() ? `No links match “${query.trim()}”` : `No ${platform} links`}
            description={filtered && platform && query.trim() ? `Only ${platform} links are shown.` : undefined}
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setPlatform(null);
                }}
              >
                Show all links
              </Button>
            }
          />
        ) : links ? (
          <div className={cn(statsStale && "ui-refreshing")}>
            <LinkRows
              links={visible}
              onSelectLink={(link) => openLink(link.id)}
              hrefForLink={(link) => linkHref(link.id)}
              stats={rowStats && stats ? rowStats : undefined}
              statsUnavailable={statsFailed}
              clicksNoun={hideBots ? "genuine clicks" : "clicks"}
              projectSlug={project.slug}
              brandSlug={brandSlug}
              now={now}
              pageSize={ROW_PAGE}
              limit={rowLimit}
              onLimitChange={setRowLimit}
              actions={{
                onCreatorLinks: setCreatorLinksFor,
                onEdit: setEditingLink,
                onDelete: deleteLink,
              }}
            />
          </div>
        ) : (
          <LinkRowsSkeleton />
        )}
      </div>
    );

    const kpiRow = (
      <>
        {statsFailed ? (
          <ErrorState
            title="Click totals could not be loaded"
            message={errorMessage(statsQuery.error, "Check your connection and try again.")}
            onRetry={() => void statsQuery.mutate()}
            className="mb-4"
          />
        ) : (
          <StatGroup columns={4} className={cn("mb-4", statsStale && "ui-refreshing")}>
            <Stat
              label={clicksLabel}
              loading={!statsReady}
              value={kpis.clicks}
              trend={kpis.trend}
              hint={hideBots ? `All time · ${formatNumber(kpis.allClicks)} incl. bots` : "All time, incl. bots"}
            />
            <Stat
              label="Last 7 days"
              loading={!statsReady}
              value={kpis.last7}
              delta={<Delta current={kpis.last7} previous={kpis.prev7} />}
              hint={`vs ${formatNumber(kpis.prev7)} before`}
            />
            <Stat
              label="Links"
              loading={!links}
              value={links?.length ?? 0}
              hint={`${platforms.length} ${platforms.length === 1 ? "platform" : "platforms"}`}
            />
            <Stat
              label="Last click"
              loading={!statsReady}
              value={kpis.lastClickAt ? formatRelative(kpis.lastClickAt, now) : "No clicks yet"}
              title={kpis.lastClickAt ? new Date(kpis.lastClickAt).toLocaleString("en-IN") : undefined}
              hint={lastClickLink ? `on ${lastClickLink.link_title}` : undefined}
            />
          </StatGroup>
        )}

      </>
    );

    body = (
      <>
        <div
          className={cn(
            "top-14 z-20 mb-4 flex items-end justify-between gap-3 border-b border-slate-200 bg-slate-50/95 backdrop-blur-sm",
            // The analytics filter row takes the sticky spot from 640px up.
            tab === "links" ? "sticky" : "max-sm:sticky"
          )}
        >
          <Tabs<TabId>
            tabs={[
              { id: "links", label: "Links", icon: List, count: links?.length },
              { id: "analytics", label: "Analytics", icon: BarChart3 },
            ]}
            value={tab}
            onChange={setTab}
            idPrefix="project"
            label="Project sections"
            className="-mb-px border-b-0"
          />
          {tab === "links" && (
            <div className="flex shrink-0 items-center gap-1 pb-1.5 sm:gap-3">
              {stats && (
                <span className="hidden items-center gap-0.5 text-13 text-slate-500 md:flex">
                  <span aria-live="polite">
                    {refreshing ? "Updating…" : `Updated ${formatRelative(new Date(stats.loadedAt).toISOString(), now)}`}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={RotateCw}
                    label="Refresh numbers"
                    onClick={() => void Promise.all([linksQuery.mutate(), statsQuery.mutate()])}
                    disabled={refreshing}
                  />
                </span>
              )}
              <Switch checked={hideBots} onChange={setHideBots} label="Hide bots" />
            </div>
          )}
        </div>

        <TabPanel id="links" active={tab} idPrefix="project">
          {kpiRow}
          {linksPanel}
        </TabPanel>
        <TabPanel id="analytics" active={tab} idPrefix="project">
          {links && (
            <ProjectAnalytics project={project} links={links} brandSlug={brandSlug} onOpenLink={openLink} />
          )}
        </TabPanel>
      </>
    );
  }

  return (
    <>
      <AppPage crumbs={[...crumbs, { label: project.name }]}>
        {header}
        {body}
      </AppPage>
      {dialogs}
    </>
  );
}

function LinkRowsSkeleton() {
  return (
    <div role="status" aria-live="polite" className="divide-y divide-slate-100">
      <span className="sr-only">Loading links…</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3 sm:px-5" aria-hidden>
          <div className="ui-skeleton hidden h-5 w-16 rounded-md sm:block" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="ui-skeleton h-4 w-2/5 rounded" />
            <div className="ui-skeleton h-3 w-3/5 rounded" />
          </div>
          <div className="ui-skeleton h-8 w-14 rounded" />
          <div className="ui-skeleton hidden h-7 w-20 rounded md:block" />
        </div>
      ))}
    </div>
  );
}

export function ProjectDetails({ project, onProjectUpdated }: ProjectDetailsProps) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading project" />}>
      <ProjectDetailsContent project={project} onProjectUpdated={onProjectUpdated} />
    </Suspense>
  );
}
