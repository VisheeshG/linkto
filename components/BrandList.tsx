"use client";

import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import type { Brand } from "@/lib/supabase";
import { Avatar, Button, DropdownMenu, Skeleton, Sparkline, cardClasses, cn } from "@/components/ui";
import { formatCount, formatNumber, formatRelative } from "@/lib/format";
import { siteConfig } from "@/lib/site-config";
import { pickMetrics, useWorkspace } from "@/hooks/useWorkspace";
import { DeleteDialog } from "./dashboard/DeleteDialog";
import { EditBrandDialog } from "./dashboard/EditBrandDialog";

const host = siteConfig.url.replace(/^https?:\/\//, "");

function absoluteTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * The account's brands as a grid of cards (a handful of rich objects): each
 * shows its projects, links and recent clicks, opens the brand when clicked
 * anywhere, and has a "…" menu to edit or delete it.
 */
export function BrandList({
  hideBots,
  highlightId,
}: {
  hideBots: boolean;
  /** A brand just created: its card is outlined for a moment. */
  highlightId?: string | null;
}) {
  const { brands, summary, statsLoading, statsError, deleteBrand } = useWorkspace();
  const [editing, setEditing] = useState<Brand | null>(null);
  const [deleting, setDeleting] = useState<Brand | null>(null);
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const clicksNoun = hideBots ? "genuine clicks" : "clicks incl. bots";

  if (brands.length === 0) return null;
  // Busiest first; ties (and brands without clicks) by name.
  const ordered = [...brands].sort(
    (a, b) =>
      pickMetrics(summary.byBrand[b.id], hideBots).last30 - pickMetrics(summary.byBrand[a.id], hideBots).last30 ||
      a.name.localeCompare(b.name, "en", { sensitivity: "base" })
  );
  const deletingTotals = deleting ? summary.byBrand[deleting.id] : undefined;

  return (
    <>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {ordered.map((brand) => {
          const totals = summary.byBrand[brand.id];
          const metrics = pickMetrics(totals, hideBots);
          const projects = totals?.projects ?? 0;
          return (
            <li key={brand.id}>
              <article
                className={cn(
                  cardClasses,
                  "relative flex h-full flex-col p-4 transition-[border-color,box-shadow] duration-200 hover:border-slate-300 sm:p-5",
                  highlightId === brand.id && "border-primary-400 ring-2 ring-primary-200"
                )}
              >
                <div className="flex items-start gap-3">
                  <Avatar name={brand.name} size="lg" shape="square" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold leading-5 text-slate-900">
                      <Link
                        href={`/dashboard/brands/${brand.id}`}
                        className="line-clamp-2 break-words hover:text-primary-700 after:absolute after:inset-0 after:rounded-xl after:content-['']"
                      >
                        {brand.name}
                      </Link>
                    </h3>
                    <p className="truncate font-mono text-xs leading-5 text-slate-500" title={`${host}/${brand.slug}/…`}>
                      <span className="sr-only">Name in URLs: </span>/{brand.slug}
                    </p>
                  </div>
                  <div className="relative z-10 -mr-1.5 -mt-1">
                    <DropdownMenu
                      label={`Actions for ${brand.name}`}
                      items={[
                        {
                          label: "Edit brand…",
                          description: "Name, name in URLs, description",
                          icon: Pencil,
                          onSelect: () => {
                            setEditing(brand);
                            setDialog("edit");
                          },
                        },
                        { separator: true },
                        {
                          label: "Delete brand",
                          description: "Its projects are kept",
                          icon: Trash2,
                          tone: "danger",
                          onSelect: () => {
                            setDeleting(brand);
                            setDialog("delete");
                          },
                        },
                      ]}
                      trigger={(props) => (
                        <Button
                          {...props}
                          variant="ghost"
                          size="sm"
                          icon={MoreHorizontal}
                          label={`Actions for ${brand.name}`}
                        />
                      )}
                    />
                  </div>
                </div>

                <p className="mb-3 mt-3 text-13 text-slate-600">
                  {formatCount(projects, "projects")}
                  {" · "}
                  {statsLoading ? "… links" : formatCount(totals?.links ?? 0, "links")}
                </p>

                <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-100 pt-3">
                  {statsLoading ? (
                    <div className="space-y-1.5">
                      <Skeleton className="h-6 w-16" />
                      <Skeleton className="h-3 w-32" />
                    </div>
                  ) : statsError ? (
                    <p className="text-13 text-slate-500">Click totals unavailable</p>
                  ) : (
                    <div className="min-w-0">
                      <p className="text-lg font-semibold leading-6 tracking-tight text-slate-900">
                        {formatNumber(metrics.last30)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {clicksNoun}, 30 days
                        {" · "}
                        {metrics.lastClickAt ? (
                          <>
                            last{" "}
                            <time dateTime={metrics.lastClickAt} title={absoluteTime(metrics.lastClickAt)}>
                              {formatRelative(metrics.lastClickAt)}
                            </time>
                          </>
                        ) : (
                          "no clicks yet"
                        )}
                      </p>
                    </div>
                  )}
                  {!statsLoading && !statsError && (
                    <Sparkline data={metrics.trend} className="h-8 w-24 shrink-0" />
                  )}
                </div>
              </article>
            </li>
          );
        })}
      </ul>

      <EditBrandDialog brand={editing} open={dialog === "edit"} onClose={() => setDialog(null)} />
      <DeleteDialog
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        onDelete={async () => {
          if (!deleting) return null;
          const result = await deleteBrand(deleting.id);
          if (!result.ok) return result.message;
          toast.success("Brand deleted");
          return null;
        }}
        title="Delete this brand?"
        description={
          deleting && (
            <>
              <p>
                <strong className="font-semibold text-slate-900">{deleting.name}</strong> will be deleted.
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>
                  {deletingTotals && deletingTotals.projects > 0
                    ? `Its ${formatCount(deletingTotals.projects, "projects")} and their links and clicks are kept; they become projects without a brand.`
                    : "It has no projects."}
                </li>
                {deletingTotals && deletingTotals.links > 0 && (
                  <li>
                    Tracking URLs that start with{" "}
                    <span className="break-all font-mono text-13">
                      {host}/{deleting.slug}/
                    </span>{" "}
                    stop working. Creators would need new links without the brand.
                  </li>
                )}
              </ul>
            </>
          )
        }
        confirmLabel="Delete brand"
      />
    </>
  );
}
