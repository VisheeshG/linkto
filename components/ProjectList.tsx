"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpRight,
  ChevronsUpDown,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  SearchX,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import type { Project } from "@/lib/supabase";
import {
  Avatar,
  Badge,
  Button,
  DropdownMenu,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Select,
  Skeleton,
  Sparkline,
  cardClasses,
  cn,
  type MenuItem,
} from "@/components/ui";
import { TitleSearchBar } from "@/components/TitleSearchBar";
import { formatCount, formatNumber, formatRelative } from "@/lib/format";
import {
  DEFAULT_SORT_DIRECTION,
  buildProjectRows,
  filterProjectRows,
  sortProjectRows,
  useWorkspace,
  type BrandFilter,
  type ProjectRow,
  type ProjectSort,
  type SortDirection,
} from "@/hooks/useWorkspace";
import { DeleteDialog } from "./dashboard/DeleteDialog";
import { EditProjectDialog } from "./dashboard/EditProjectDialog";
import { MoveProjectDialog } from "./dashboard/MoveProjectDialog";

const PAGE_SIZE = 25;

const SORT_OPTIONS: { id: ProjectSort; label: string }[] = [
  { id: "activity", label: "Recent activity" },
  { id: "clicks", label: "Most clicks (30 days)" },
  { id: "name", label: "Name" },
  { id: "newest", label: "Newest" },
];

type ViewState = { query: string; brand: BrandFilter; sort: ProjectSort; direction: SortDirection };

const DEFAULT_VIEW: ViewState = { query: "", brand: "all", sort: "activity", direction: "desc" };

/** Search, filter and order survive a visit to a project and back (this tab only). */
function readView(storageKey: string): ViewState {
  if (typeof window === "undefined") return DEFAULT_VIEW;
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as Partial<ViewState> | null;
    if (!stored || typeof stored !== "object") return DEFAULT_VIEW;
    const sort = SORT_OPTIONS.some((option) => option.id === stored.sort) ? stored.sort! : DEFAULT_VIEW.sort;
    return {
      query: typeof stored.query === "string" ? stored.query : "",
      brand: typeof stored.brand === "string" ? stored.brand : "all",
      sort,
      direction: stored.direction === "asc" || stored.direction === "desc" ? stored.direction : DEFAULT_SORT_DIRECTION[sort],
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

function absoluteTime(iso: string | null): string | undefined {
  if (!iso) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function LastClick({ at }: { at: string | null }) {
  if (!at) return <span className="text-slate-500">No clicks yet</span>;
  return (
    <time dateTime={at} title={absoluteTime(at)}>
      {formatRelative(at)}
    </time>
  );
}

/** A brand's tinted initial, or a quiet folder for a project without a brand. */
function RowMark({ row, scoped }: { row: ProjectRow; scoped: boolean }) {
  if (!scoped && row.brand) return <Avatar name={row.brand.name} shape="square" size="sm" className="rounded-md" />;
  return (
    <span aria-hidden className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-slate-400">
      <FolderOpen className="h-4 w-4" />
    </span>
  );
}

function SortHeader({
  label,
  column,
  view,
  onSort,
  align = "left",
  className,
}: {
  label: string;
  column: ProjectSort;
  view: ViewState;
  onSort: (column: ProjectSort) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const active = view.sort === column;
  const Icon = !active ? ChevronsUpDown : view.direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (view.direction === "asc" ? "ascending" : "descending") : "none"}
      className={cn("px-3 py-0 font-medium", align === "right" && "text-right", className)}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={cn(
          "-mx-1.5 inline-flex h-9 items-center gap-1 rounded-md px-1.5 hover:text-slate-900",
          active && "text-slate-900",
          align === "right" && "flex-row-reverse"
        )}
      >
        {label}
        <Icon className={cn("h-3.5 w-3.5 shrink-0", !active && "text-slate-400")} aria-hidden />
      </button>
    </th>
  );
}

/**
 * Every project of the account (or of one brand) as rows in one card: a
 * sortable table from `md` up, a list on phones. Search, brand filter and
 * order sit in the section header; each row opens its project and carries a
 * "…" menu to edit, move or delete it.
 */
export function ProjectList({
  hideBots,
  brandId,
  title = "Projects",
  hideTitle = false,
  onNewProject,
}: {
  /** Which click count to show; say so in the column header. */
  hideBots: boolean;
  /** Show only this brand's projects, without the brand column and filter. */
  brandId?: string;
  title?: string;
  /** Keep the heading for screen readers only (when a tab already names the section). */
  hideTitle?: boolean;
  onNewProject: () => void;
}) {
  const router = useRouter();
  const workspace = useWorkspace();
  const { brands, projects, summary, isLoading, statsLoading, statsError, deleteProject } = workspace;
  const headingId = useId();
  const scoped = brandId !== undefined;
  const storageKey = `linkto:project-list:${brandId ?? "all"}`;

  const [view, setView] = useState<ViewState>(() => readView(storageKey));
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [editing, setEditing] = useState<Project | null>(null);
  const [moving, setMoving] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<ProjectRow | null>(null);
  const [dialog, setDialog] = useState<"edit" | "move" | "delete" | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(view));
    } catch {
      // Private mode or blocked storage: the view simply is not remembered.
    }
  }, [storageKey, view]);

  const update = (patch: Partial<ViewState>) => {
    setView((current) => ({ ...current, ...patch }));
    setLimit(PAGE_SIZE);
  };

  const onSort = (column: ProjectSort) =>
    update(
      view.sort === column
        ? { direction: view.direction === "asc" ? "desc" : "asc" }
        : { sort: column, direction: DEFAULT_SORT_DIRECTION[column] }
    );

  const allRows = useMemo(() => {
    const scopedProjects = scoped ? projects.filter((project) => project.brand_id === brandId) : projects;
    return buildProjectRows(scopedProjects, brands, summary, hideBots);
  }, [scoped, projects, brandId, brands, summary, hideBots]);

  // A brand that no longer exists (deleted since the filter was chosen) filters nothing.
  const brandFilter: BrandFilter =
    scoped || view.brand === "all" || view.brand === "none" || brands.some((brand) => brand.id === view.brand)
      ? scoped
        ? "all"
        : view.brand
      : "all";

  const rows = useMemo(
    () =>
      sortProjectRows(
        filterProjectRows(allRows, { query: view.query, brand: brandFilter }),
        view.sort,
        view.direction
      ),
    [allRows, view.query, brandFilter, view.sort, view.direction]
  );
  const visible = rows.slice(0, limit);
  const filtering = view.query.trim() !== "" || brandFilter !== "all";
  const clicksHeader = hideBots ? "Genuine clicks, 30 days" : "All clicks, 30 days";
  const clicksNoun = hideBots ? "genuine clicks" : "clicks incl. bots";

  const menuFor = (row: ProjectRow): MenuItem[] => {
    const items: MenuItem[] = [
      { label: "Open", icon: ArrowUpRight, onSelect: () => router.push(`/dashboard/${row.project.id}`) },
      {
        label: "Edit details…",
        icon: Pencil,
        onSelect: () => {
          setEditing(row.project);
          setDialog("edit");
        },
      },
    ];
    if (brands.length > 0) {
      items.push({
        label: "Move to brand…",
        icon: ArrowRightLeft,
        onSelect: () => {
          setMoving(row.project);
          setDialog("move");
        },
      });
    }
    items.push(
      { separator: true },
      {
        label: "Delete project",
        description: "Also deletes its links and clicks",
        icon: Trash2,
        tone: "danger",
        onSelect: () => {
          setDeleting(row);
          setDialog("delete");
        },
      }
    );
    return items;
  };

  const rowMenu = (row: ProjectRow) => (
    <DropdownMenu
      label={`Actions for ${row.project.name}`}
      items={menuFor(row)}
      trigger={(props) => (
        <Button {...props} variant="ghost" size="sm" icon={MoreHorizontal} label={`Actions for ${row.project.name}`} />
      )}
    />
  );

  const clicksCell = (row: ProjectRow) =>
    statsLoading ? (
      <Skeleton className="ml-auto h-4 w-14" />
    ) : statsError ? (
      <span className="text-slate-500">—</span>
    ) : (
      formatNumber(row.clicks30)
    );

  const openRow = (event: React.MouseEvent<HTMLElement>, row: ProjectRow) => {
    // The name is the real link; a click anywhere else on the row follows it too.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if ((event.target as HTMLElement).closest("a, button, [role='menu'], input, select")) return;
    if (window.getSelection()?.toString()) return;
    router.push(`/dashboard/${row.project.id}`);
  };

  const controls = (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
      <TitleSearchBar
        value={view.query}
        onChange={(query) => update({ query })}
        placeholder="Search projects…"
        label="Search projects"
        className="col-span-2 sm:w-56"
      />
      {!scoped && brands.length > 0 && (
        <Select
          aria-label="Filter by brand"
          value={brandFilter}
          onChange={(e) => update({ brand: e.target.value })}
          fullWidth={false}
          className="w-full sm:w-auto sm:max-w-44"
        >
          <option value="all">All brands</option>
          {brands.map((brand) => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
          <option value="none">No brand</option>
        </Select>
      )}
      <Select
        aria-label="Sort projects"
        value={SORT_OPTIONS.some((option) => option.id === view.sort) ? view.sort : "activity"}
        onChange={(e) => {
          const sort = e.target.value as ProjectSort;
          update({ sort, direction: DEFAULT_SORT_DIRECTION[sort] });
        }}
        fullWidth={false}
        className={cn("w-full sm:w-auto", (scoped || brands.length === 0) && "col-span-2")}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );

  let body: React.ReactNode;
  if (workspace.error) {
    body = <ErrorState title="Projects could not be loaded" message={workspace.error} onRetry={() => void workspace.refresh()} />;
  } else if (isLoading) {
    body = (
      <LoadingBlock label="Loading projects">
        <div className={cn(cardClasses, "divide-y divide-slate-100 overflow-hidden")}>
          <div className="hidden h-9 bg-slate-50 md:block" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <Skeleton className="h-6 w-6 rounded-md" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="hidden h-4 w-24 md:block" />
              <Skeleton className="hidden h-4 w-10 md:block" />
              <Skeleton className="hidden h-4 w-32 md:block" />
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </div>
      </LoadingBlock>
    );
  } else if (allRows.length === 0) {
    body = (
      <EmptyState
        icon={FolderPlus}
        title={scoped ? "No projects in this brand yet" : "No projects yet"}
        description="A project is one campaign: its links, their analytics and a report you can share with the client."
        action={
          <Button icon={Plus} variant="secondary" onClick={onNewProject}>
            New project
          </Button>
        }
        compact
      />
    );
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon={SearchX}
        title="No projects match"
        description={
          view.query.trim()
            ? `Nothing matches “${view.query.trim()}”${brandFilter !== "all" ? " in this brand filter" : ""}.`
            : "No project fits this brand filter."
        }
        action={
          <Button variant="secondary" onClick={() => update({ query: "", brand: "all" })}>
            Clear filters
          </Button>
        }
        compact
      />
    );
  } else {
    body = (
      // No overflow-hidden on this card: it would clip the row menus that open upward.
      <div className={cn(cardClasses, "relative")}>
        {/* The header row's tint, drawn behind the table so it can follow the card's rounded corners. */}
        <div aria-hidden className="absolute inset-x-0 top-0 hidden h-9 rounded-t-xl bg-slate-50 md:block" />
        {/* md and up: a real table */}
        <table className="relative hidden w-full table-fixed border-collapse text-left md:table">
          <caption className="sr-only">
            {title}, {clicksHeader.toLowerCase()}
          </caption>
          <colgroup>
            <col />
            {!scoped && <col className="hidden w-[17%] lg:table-column" />}
            <col className="w-[9%]" />
            <col className="w-[24%] lg:w-[22%]" />
            <col className="w-[14%]" />
            <col className="w-14" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <SortHeader label="Project" column="name" view={view} onSort={onSort} className="pl-4 sm:pl-5" />
              {!scoped && (
                <th scope="col" className="hidden px-3 py-2 font-medium lg:table-cell">
                  Brand
                </th>
              )}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Links
              </th>
              <SortHeader label={clicksHeader} column="clicks" view={view} onSort={onSort} align="right" />
              <SortHeader label="Last click" column="activity" view={view} onSort={onSort} />
              <th scope="col" className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((row) => (
              <tr
                key={row.project.id}
                onClick={(event) => openRow(event, row)}
                className="cursor-pointer text-13 text-slate-700 transition-colors hover:bg-slate-50 focus-within:bg-slate-50"
              >
                <th scope="row" className="py-2.5 pl-4 pr-3 text-left font-normal sm:pl-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <RowMark row={row} scoped={scoped} />
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/${row.project.id}`}
                        className="block truncate text-sm font-medium text-slate-900 hover:text-primary-700"
                        title={row.project.name}
                      >
                        {row.project.name}
                      </Link>
                      <p className="truncate text-xs text-slate-500">
                        <span className="font-mono">
                          <span className="sr-only">Name in URLs: </span>/{row.project.slug}
                        </span>
                        {/* The brand column starts at lg; between md and lg the brand rides along here. */}
                        {!scoped && (
                          <span className="lg:hidden"> · {row.brand ? row.brand.name : "No brand"}</span>
                        )}
                      </p>
                    </div>
                  </div>
                </th>
                {!scoped && (
                  <td className="hidden px-3 py-2.5 lg:table-cell">
                    {row.brand ? (
                      <Badge className="max-w-full" title={row.brand.name}>
                        <span className="truncate">{row.brand.name}</span>
                      </Badge>
                    ) : (
                      <span className="text-slate-500">No brand</span>
                    )}
                  </td>
                )}
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {statsLoading ? <Skeleton className="ml-auto h-4 w-6" /> : formatNumber(row.links)}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center justify-end gap-3">
                    {!statsLoading && !statsError && (
                      <Sparkline data={row.trend} className="hidden h-6 w-16 shrink-0 lg:block" />
                    )}
                    <span className="min-w-[4ch] text-right font-medium tabular-nums text-slate-900">
                      {clicksCell(row)}
                    </span>
                  </div>
                </td>
                <td className="truncate px-3 py-2.5">
                  {statsLoading ? (
                    <Skeleton className="h-4 w-14" />
                  ) : statsError ? (
                    <span className="text-slate-500">—</span>
                  ) : (
                    <LastClick at={row.lastClickAt} />
                  )}
                </td>
                <td className="py-2.5 pl-1 pr-3 text-right">{rowMenu(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Phones: the same rows as a list */}
        <ul className="divide-y divide-slate-100 md:hidden">
          {visible.map((row) => (
            <li
              key={row.project.id}
              className="relative flex items-start gap-3 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-slate-50"
            >
              <RowMark row={row} scoped={scoped} />
              <div className="min-w-0 flex-1">
                <Link
                  href={`/dashboard/${row.project.id}`}
                  className="block break-words text-sm font-medium text-slate-900 after:absolute after:inset-0 after:content-['']"
                >
                  {row.project.name}
                </Link>
                <p className="truncate text-13 text-slate-500">
                  <span className="font-mono text-xs">
                    <span className="sr-only">Name in URLs: </span>/{row.project.slug}
                  </span>
                  {!scoped && <> · {row.brand ? row.brand.name : "No brand"}</>}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-13 text-slate-500">
                  {statsLoading ? (
                    <Skeleton className="h-4 w-40" />
                  ) : (
                    <>
                      {!statsError && (
                        <>
                          <span>
                            <span className="font-medium tabular-nums text-slate-900">{formatNumber(row.clicks30)}</span>{" "}
                            {clicksNoun}
                          </span>
                          <span aria-hidden>·</span>
                        </>
                      )}
                      <span>{formatCount(row.links, "links")}</span>
                      {!statsError && (
                        <>
                          <span aria-hidden>·</span>
                          <LastClick at={row.lastClickAt} />
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="relative z-10 -mr-1.5 shrink-0">{rowMenu(row)}</div>
            </li>
          ))}
        </ul>

        {rows.length > limit && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-2.5 sm:px-5">
            <p className="text-13 text-slate-500">
              Showing {formatNumber(visible.length)} of {formatNumber(rows.length)}
            </p>
            <Button variant="secondary" size="sm" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
              Show more
            </Button>
          </div>
        )}
      </div>
    );
  }

  const showControls = !workspace.error && !isLoading && allRows.length > 0;
  const deletingTotals = deleting ? summary.byProject[deleting.project.id] : undefined;

  return (
    <section aria-labelledby={headingId}>
      <div
        className={cn(
          "flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between",
          (showControls || !hideTitle) && "mb-3"
        )}
      >
        <h2
          id={headingId}
          className={cn(
            "flex items-baseline gap-2 text-base font-semibold tracking-tight text-slate-900",
            hideTitle && "sr-only"
          )}
        >
          {title}
          {!isLoading && !workspace.error && (
            <span className="text-13 font-normal tabular-nums text-slate-500">
              {filtering ? `${formatNumber(rows.length)} of ${formatNumber(allRows.length)}` : formatNumber(allRows.length)}
            </span>
          )}
        </h2>
        {showControls && controls}
      </div>
      {showControls && hideTitle && (
        <p className="sr-only" role="status">
          {formatCount(rows.length, "projects")} shown
        </p>
      )}

      {body}

      <EditProjectDialog project={editing} open={dialog === "edit"} onClose={() => setDialog(null)} />
      <MoveProjectDialog project={moving} open={dialog === "move"} onClose={() => setDialog(null)} />
      <DeleteDialog
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        onDelete={async () => {
          if (!deleting) return null;
          const result = await deleteProject(deleting.project.id);
          if (!result.ok) return result.message;
          toast.success("Project deleted");
          return null;
        }}
        title="Delete this project?"
        description={
          deleting && (
            <>
              <p>
                <strong className="font-semibold text-slate-900">{deleting.project.name}</strong> will be deleted
                for good, together with:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>
                  {deleting.links === 0
                    ? "its links (it has none yet)"
                    : `its ${formatCount(deleting.links, "links")}${
                        deletingTotals && deletingTotals.all.clicks > 0
                          ? ` and the ${formatCount(deletingTotals.all.clicks, "clicks")} recorded on ${
                              deleting.links === 1 ? "it" : "them"
                            }`
                          : ""
                      }`}
                </li>
                <li>any signups and sales tracked for those links</li>
                <li>its shared client report</li>
              </ul>
              <p className="mt-2">
                Tracking URLs creators already posted will stop working. This cannot be undone.
              </p>
            </>
          )
        }
        confirmLabel="Delete project"
      />
    </section>
  );
}
