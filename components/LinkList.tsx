"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Copy, ExternalLink, MoreHorizontal, Pencil, Smartphone, Trash2, Users } from "lucide-react";
import toast from "react-hot-toast";
import type { Link } from "@/lib/supabase";
import { buildTrackingUrlTemplate } from "@/lib/tracking-url";
import { canOpenInNativeApp } from "@/lib/mobile-app-redirect";
import { splitDestination, splitDestinationPath } from "@/lib/link-platforms";
import { formatNumber, formatRelative } from "@/lib/format";
import { expiryState, type LinkRowStats } from "@/components/project/project-data";
import {
  Badge,
  Button,
  ConfirmDialog,
  DropdownMenu,
  Skeleton,
  Sparkline,
  cardClasses,
  cn,
  copyText,
} from "@/components/ui";

export type { LinkRowStats } from "@/components/project/project-data";

/** What the owner can do with a row. Leave out for a read-only list (the shared report). */
export type LinkRowActions = {
  /** The row's main action: the creator links builder. */
  onCreatorLinks?: (link: Link) => void;
  onEdit: (link: Link) => void;
  /** Resolves with an error message to show in the confirmation, or null when deleted. */
  onDelete: (link: Link) => Promise<string | null>;
};

export type LinkRowsProps = {
  links: Link[];
  /** Opens a link's analytics; rows are not clickable without it. */
  onSelectLink?: (link: Link) => void;
  /** Href for a row (open in a new tab works); used with onSelectLink. */
  hrefForLink?: (link: Link) => string;
  /** Numbers per link id. Undefined while loading (placeholders are shown). */
  stats?: Record<string, LinkRowStats>;
  /** The numbers could not be loaded: show a dash instead of placeholders. */
  statsUnavailable?: boolean;
  /** What the numbers count, for screen readers and the column title, e.g. "genuine clicks". */
  clicksNoun?: string;
  /** Owner actions; omit for read-only. */
  actions?: LinkRowActions;
  /** Needed for "Copy URL template". */
  projectSlug?: string;
  brandSlug?: string | null;
  /** Rows shown before "Show more" (default 50). */
  pageSize?: number;
  /**
   * How many rows are shown, when the caller keeps it (so it survives the
   * list being unmounted, e.g. a visit to a link and back). Leave out to let
   * the list keep it.
   */
  limit?: number;
  onLimitChange?: (limit: number) => void;
  /** Clock for relative times (lets the page tick). */
  now?: number;
  /** Show the 30-day sparkline column (needs `trend` in stats). Default true. */
  showTrend?: boolean;
  /**
   * Adds a header row naming the columns; the period the counts cover goes
   * under the count title ("all time"). Leave out for no header.
   */
  countPeriod?: string;
  /** Days the sparkline covers, for its column title. */
  trendDays?: number;
  className?: string;
};

/** "3h ago" / "No clicks yet", with the exact time in the title. */
function LastClick({ at, count, now, className }: { at: string | null; count: number; now?: number; className?: string }) {
  if (!at) return count > 0 ? null : <span className={cn("text-slate-500", className)}>No clicks yet</span>;
  return (
    <time dateTime={at} title={new Date(at).toLocaleString("en-IN")} className={cn("text-slate-500", className)}>
      {formatRelative(at, now)}
    </time>
  );
}

/** Host, then the path cut in the middle so its end stays readable. */
function DestinationLine({
  url,
  prefix,
  onClick,
  className,
}: {
  url: string;
  prefix?: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const { host, head, tail } = splitDestination(url);
  const phone = splitDestinationPath(url);
  return (
    // Above the stretched title button so the full URL shows on hover; a click still opens the link.
    <p
      className={cn("relative z-10 flex min-w-0 text-13 leading-5 text-slate-500", onClick && "cursor-pointer", className)}
      title={url}
      onClick={onClick}
    >
      {prefix}
      {/* Phones: the path without the host (a project's links share one); the start of the path and the
          query give way, so the last segment, which tells links apart, stays readable. */}
      {phone.head && <span className="min-w-[2ch] shrink-[1000] truncate sm:hidden">{phone.head}</span>}
      {phone.last && <span className="max-w-full shrink-0 truncate whitespace-pre font-medium text-slate-600 sm:hidden">{phone.last}</span>}
      {phone.query && <span className="min-w-[2ch] shrink-[100] truncate whitespace-pre sm:hidden">{phone.query}</span>}
      {/* Wider: the start of the path gives way first, so the host and the end of the path stay readable. */}
      <span className="hidden min-w-[3ch] truncate font-medium text-slate-600 sm:inline">{host}</span>
      <span className="hidden min-w-0 shrink-[1000] truncate sm:inline">{head}</span>
      {tail && <span className="hidden min-w-[3ch] truncate whitespace-pre sm:inline">{tail}</span>}
    </p>
  );
}

function StateBadges({ link, now, compact = false }: { link: Link; now?: number; compact?: boolean }) {
  const expiry = expiryState(link.expires_at, now);
  // "Opens app" only when it will actually happen (the destination is on a supported app).
  const opensApp = Boolean(link.open_app_on_mobile) && canOpenInNativeApp(link.destination_url);
  return (
    <>
      {expiry && (
        <Badge tone={expiry.kind === "expired" ? "danger" : expiry.kind === "soon" ? "warning" : "neutral"}>
          {expiry.label}
        </Badge>
      )}
      {!compact && link.utm_enabled && <Badge>UTM</Badge>}
      {!compact && opensApp && (
        <Badge icon={Smartphone} title="Opens in the app on phones">
          Opens app
        </Badge>
      )}
    </>
  );
}

/**
 * The rows of a link list, inside one card: platform, title (the click
 * target for the whole row), destination, state badges, clicks with a
 * 30-day sparkline and the last click, then the row's actions. Shows
 * `pageSize` rows, then "Show more". At phone width a row becomes two lines
 * and keeps its count and main action.
 */
export function LinkRows({
  links,
  onSelectLink,
  hrefForLink,
  stats,
  statsUnavailable = false,
  clicksNoun = "clicks",
  actions,
  projectSlug,
  brandSlug = null,
  pageSize = 50,
  limit: controlledLimit,
  onLimitChange,
  now,
  showTrend = true,
  countPeriod,
  trendDays = 30,
  className,
}: LinkRowsProps) {
  const [ownLimit, setOwnLimit] = useState(pageSize);
  const limit = controlledLimit ?? ownLimit;
  const setLimit = (next: number) => (onLimitChange ? onLimitChange(next) : setOwnLimit(next));
  const [pendingDelete, setPendingDelete] = useState<Link | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const firstNewRef = useRef<number | null>(null);


  // After "Show more", move focus to the first new row so keyboard users continue there.
  useEffect(() => {
    const index = firstNewRef.current;
    if (index === null) return;
    firstNewRef.current = null;
    listRef.current?.querySelectorAll<HTMLElement>("[data-row-title]")[index]?.focus();
  }, [limit]);

  const visible = links.slice(0, limit);
  const remaining = links.length - visible.length;

  const templateFor = (link: Link) =>
    projectSlug
      ? buildTrackingUrlTemplate({
          baseUrl: window.location.origin,
          brandSlug,
          projectSlug,
          shortCode: link.short_code,
          includeSubmissionInUrl: link.include_submission_in_url ?? false,
        })
      : "";

  const select = (link: Link) => onSelectLink?.(link);

  const countTitle = clicksNoun.charAt(0).toUpperCase() + clicksNoun.slice(1);
  // The actions column has a fixed width so the header can line up with it.
  const actionsWidth = actions ? (actions.onCreatorLinks ? "sm:w-[4.25rem] lg:w-[10.5rem]" : "sm:w-8") : "";

  return (
    <>
      {countPeriod && (
        <div
          aria-hidden
          className="flex items-end gap-3 border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs font-medium leading-4 text-slate-500 sm:gap-4 sm:px-5"
        >
          <span className="hidden w-24 shrink-0 sm:block">Platform</span>
          <span className="min-w-0 flex-1">Link</span>
          <span className="shrink-0 text-right sm:w-28">
            {countTitle}
            <span className="block font-normal">
              {countPeriod}
              <span className="hidden sm:inline"> · last click</span>
            </span>
          </span>
          {showTrend && <span className="hidden w-20 shrink-0 text-right md:block">Last {trendDays} days</span>}
          {actions && <span className={cn("hidden shrink-0 sm:block", actionsWidth)} />}
        </div>
      )}
      <ul ref={listRef} className={cn("divide-y divide-slate-100", className)}>
        {visible.map((link) => {
          const row = stats?.[link.id];
          const count = row?.clicks ?? 0;
          const countText = `${formatNumber(count)} ${count === 1 ? clicksNoun.replace(/s$/, "") : clicksNoun}${
            countPeriod ? `, ${countPeriod}` : ""
          }`;
          const href = hrefForLink?.(link);
          const titleClass =
            "block min-w-0 truncate text-left text-sm font-medium text-slate-900 outline-none after:absolute after:inset-0 after:content-[''] hover:text-primary-700 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary-500";
          const title = onSelectLink ? (
            href ? (
              <a
                href={href}
                data-row-title
                className={titleClass}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                  event.preventDefault();
                  select(link);
                }}
              >
                {link.link_title}
              </a>
            ) : (
              <button type="button" data-row-title className={titleClass} onClick={() => select(link)}>
                {link.link_title}
              </button>
            )
          ) : (
            <span className="block min-w-0 truncate text-sm font-medium text-slate-900">{link.link_title}</span>
          );

          return (
            <li
              key={link.id}
              className={cn(
                // Phones: a two-line grid (title | count, destination | actions); a single line from 640px.
                "relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 sm:flex sm:gap-4 sm:px-5 sm:py-2.5",
                onSelectLink && "hover:bg-slate-50"
              )}
            >
              <div className="hidden w-24 shrink-0 sm:block">
                <Badge className="max-w-full truncate" title={link.platform}>
                  {link.platform}
                </Badge>
              </div>

              <div className="min-w-0 flex-1 max-sm:contents">
                <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-1.5">
                  <h3 className="min-w-0 truncate" title={link.link_title}>
                    {title}
                  </h3>
                  <span className="hidden shrink-0 items-center gap-1 sm:flex">
                    <StateBadges link={link} now={now} />
                  </span>
                </div>
                <DestinationLine
                  className="col-start-1 row-start-2"
                  url={link.destination_url}
                  onClick={onSelectLink ? () => select(link) : undefined}
                  prefix={
                    <span className="mr-1 flex shrink-0 items-center gap-1 sm:hidden">
                      <span className="text-slate-600">{link.platform}</span>
                      <StateBadges link={link} now={now} compact />
                      <span aria-hidden>·</span>
                    </span>
                  }
                />
              </div>

              <div className={cn("col-start-2 row-start-1 shrink-0 text-right", countPeriod ? "sm:w-28" : "sm:w-24")}>
                {stats ? (
                  <>
                    {/* The exact count at every width: rounding on phones only made the two views disagree. */}
                    <p className="text-sm font-semibold tabular-nums text-slate-900" title={countText}>
                      <span aria-hidden>{formatNumber(count)}</span>
                      <span className="sr-only">{countText}</span>
                    </p>
                    <p className="hidden truncate text-xs leading-5 sm:block">
                      <LastClick at={row?.lastClickAt ?? null} count={count} now={now} />
                    </p>
                  </>
                ) : statsUnavailable ? (
                  <p className="text-sm text-slate-500" title="Clicks could not be loaded">
                    —<span className="sr-only">Clicks could not be loaded</span>
                  </p>
                ) : (
                  <span className="flex flex-col items-end gap-1.5" aria-hidden>
                    <Skeleton className="h-4 w-10" />
                    <Skeleton className="hidden h-3 w-14 sm:block" />
                  </span>
                )}
              </div>

              {showTrend && (
                <div className="hidden w-20 shrink-0 md:block">
                  {stats ? (
                    <Sparkline data={row?.trend ?? []} muted={count === 0} className="h-7 w-20" />
                  ) : statsUnavailable ? null : (
                    <Skeleton className="h-7 w-20" />
                  )}
                </div>
              )}

              {actions && (
                // An open menu must sit above the next rows' actions (each row's actions are their own layer).
                <div
                  className={cn(
                    "relative z-10 col-start-2 row-start-2 flex shrink-0 items-center justify-end gap-1 has-[[aria-expanded=true]]:z-30 max-sm:-mr-1.5",
                    actionsWidth
                  )}
                >
                  {actions.onCreatorLinks && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Users}
                        onClick={() => actions.onCreatorLinks?.(link)}
                        className="hidden lg:inline-flex"
                        aria-label={`Creator links for ${link.link_title}`}
                      >
                        Creator links
                      </Button>
                      <span className="lg:hidden">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Users}
                          label={`Creator links for ${link.link_title}`}
                          onClick={() => actions.onCreatorLinks?.(link)}
                        />
                      </span>
                    </>
                  )}
                  <DropdownMenu
                    label={`Actions for ${link.link_title}`}
                    items={[
                      { label: "Edit link", icon: Pencil, onSelect: () => actions.onEdit(link) },
                      {
                        label: "Copy URL template",
                        description: "With a [creator] placeholder",
                        icon: Copy,
                        onSelect: () => {
                          void copyText(templateFor(link)).then((ok) => {
                            if (ok) toast.success("URL template copied");
                          });
                        },
                      },
                      {
                        label: "Open destination",
                        icon: ExternalLink,
                        onSelect: () => window.open(link.destination_url, "_blank", "noopener,noreferrer"),
                      },
                      { separator: true },
                      {
                        label: "Delete link",
                        description: "Also deletes its clicks",
                        icon: Trash2,
                        tone: "danger" as const,
                        onSelect: () => setPendingDelete(link),
                      },
                    ]}
                    trigger={(props) => (
                      <button
                        {...props}
                        type="button"
                        aria-label={`More actions for ${link.link_title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 pointer-coarse:h-9 pointer-coarse:w-9"
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {remaining > 0 && (
        <div className="border-t border-slate-100 px-4 py-2.5 text-center sm:px-5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              firstNewRef.current = limit;
              setLimit(limit + pageSize);
            }}
          >
            Show {formatNumber(Math.min(remaining, pageSize))} more
            <span className="text-slate-500">of {formatNumber(remaining)}</span>
          </Button>
        </div>
      )}

      {actions && (
        <ConfirmDialog
          open={pendingDelete !== null}
          onClose={() => setPendingDelete(null)}
          // A failed delete answers with the reason and keeps the confirmation open.
          onConfirm={() => (pendingDelete ? actions.onDelete(pendingDelete) : null)}
          title="Delete this link?"
          description={
            <p>
              <strong className="font-semibold text-slate-900">{pendingDelete?.link_title}</strong> and all of its
              clicks will be deleted. Creator URLs already shared for it will stop working. This cannot be undone.
            </p>
          }
          confirmLabel="Delete link"
        />
      )}
    </>
  );
}

interface LinkListProps {
  links: Link[];
  onSelectLink: (link: Link) => void;
  /** Kept for compatibility; deleting happens through LinkRows' actions. */
  onDeleteLink?: (linkId: string) => void | Promise<void>;
  onEditLink?: (link: Link) => void;
  projectSlug: string;
  brandSlug?: string | null;
  readOnly?: boolean;
  enableSelectInReadOnly?: boolean;
  /** Clicks per link id. Undefined while loading (shows a placeholder). */
  clickCounts?: Record<string, number>;
  /** Explains what the count includes, e.g. "Genuine clicks (bots hidden)". */
  clickCountTitle?: string;
}

/**
 * The older list API (used by the shared report): plain click counts and an
 * optional read-only mode, drawn with LinkRows inside one card. New screens
 * should use LinkRows directly.
 */
export function LinkList({
  links,
  onSelectLink,
  onDeleteLink,
  onEditLink,
  projectSlug,
  brandSlug = null,
  readOnly = false,
  enableSelectInReadOnly = false,
  clickCounts,
  clickCountTitle = "Clicks",
}: LinkListProps) {
  const selectable = !readOnly || enableSelectInReadOnly;
  const stats = clickCounts
    ? Object.fromEntries(
        links.map((link) => [
          link.id,
          { clicks: clickCounts[link.id] ?? 0, allClicks: clickCounts[link.id] ?? 0, lastClickAt: null, trend: [] },
        ])
      )
    : undefined;
  const actions: LinkRowActions | undefined =
    !readOnly && onEditLink && onDeleteLink
      ? {
          onEdit: onEditLink,
          onDelete: async (link) => {
            try {
              await onDeleteLink(link.id);
              return null;
            } catch (error) {
              return error instanceof Error ? error.message : "The link could not be deleted.";
            }
          },
        }
      : undefined;
  return (
    <div className={cn(cardClasses, "overflow-hidden")}>
      <LinkRows
        links={links}
        onSelectLink={selectable ? onSelectLink : undefined}
        stats={stats}
        clicksNoun={clickCountTitle.toLowerCase().replace(/\s*\(.*\)$/, "")}
        actions={actions}
        projectSlug={projectSlug}
        brandSlug={brandSlug}
        showTrend={false}
      />
    </div>
  );
}
