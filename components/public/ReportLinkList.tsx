"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { ChevronRight } from "lucide-react";
import { Badge, Button, Card, Skeleton, Sparkline, cn } from "@/components/ui";
import type { Link } from "@/lib/supabase";
import { formatNumber } from "@/lib/format";
import { splitDestinationPath } from "@/lib/link-platforms";

/** Rows shown before "Show all"; printing always shows every row. */
const INITIAL_ROWS = 8;

export type ReportLink = Pick<Link, "id" | "link_title" | "platform" | "destination_url" | "expires_at">;

/** "acme.com/summer?src=yt": the destination without the scheme and "www.". */
export function displayDestination(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${parsed.host.replace(/^www\./, "")}${path}${parsed.search}`;
  } catch {
    return url;
  }
}

function PhoneDestination({ url }: { url: string }) {
  const { head, last, query } = splitDestinationPath(url);
  return (
    <span className="flex min-w-0 sm:hidden print:hidden" title={url}>
      <span className="sr-only">Opens </span>
      {head && <span className="min-w-[2ch] shrink-[1000] truncate">{head}</span>}
      {last && <span className="max-w-full shrink-0 truncate whitespace-pre font-medium text-slate-600">{last}</span>}
      {query && <span className="min-w-[2ch] shrink-[100] truncate whitespace-pre">{query}</span>}
    </span>
  );
}

function isExpired(expiresAt: string | null | undefined, now: number): boolean {
  if (!expiresAt) return false;
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && at <= now;
}

/**
 * The links of a shared report as one compact, read-only list: title,
 * platform, where it leads, a two-week trend and clicks in the chosen range.
 * A row opens that link's analytics (`?link_id=` in the address, so it can
 * also be opened in a new tab).
 */
export function ReportLinkList({
  links,
  clicks,
  trends,
  trendDays,
  clicksNoun,
  onOpen,
  loading = false,
  refreshing = false,
}: {
  links: ReportLink[];
  /** Clicks per link id in the report's range; null while loading. */
  clicks: Record<string, number> | null;
  /** Daily clicks per link id, oldest first. */
  trends: Record<string, number[]> | null;
  trendDays: number;
  /** "genuine clicks" or "clicks". */
  clicksNoun: string;
  onOpen: (linkId: string) => void;
  loading?: boolean;
  refreshing?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const now = Date.now();

  const rows = useMemo(() => {
    const list = [...links];
    if (clicks) {
      list.sort(
        (a, b) => (clicks[b.id] ?? 0) - (clicks[a.id] ?? 0) || a.link_title.localeCompare(b.link_title)
      );
    }
    return list;
  }, [links, clicks]);

  const open = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(id);
  };

  const hidden = expanded ? 0 : Math.max(0, rows.length - INITIAL_ROWS);

  return (
    <Card padded={false} className={cn(refreshing && "ui-refreshing")}>
      <div className="flex items-center gap-4 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-500 sm:px-5">
        <span className="flex-1">Link</span>
        <span className="hidden w-24 text-right sm:block">Last {trendDays} days</span>
        <span className="whitespace-nowrap text-right sm:w-24">
          {clicksNoun.charAt(0).toUpperCase() + clicksNoun.slice(1)}
        </span>
        <span className="w-4 print:hidden" aria-hidden />
      </div>
      <ul className="divide-y divide-slate-100">
        {rows.map((link, index) => {
          const value = clicks?.[link.id] ?? 0;
          const trend = trends?.[link.id];
          const expired = isExpired(link.expires_at, now);
          return (
            <li
              key={link.id}
              className={cn(
                "group relative flex items-center gap-4 px-4 py-3 hover:bg-slate-50 sm:px-5 print-avoid-break",
                index >= rows.length - hidden && "hidden print:flex"
              )}
            >
              <div className="min-w-0 flex-1">
                <a
                  href={`?link_id=${encodeURIComponent(link.id)}`}
                  onClick={(event) => open(event, link.id)}
                  className="line-clamp-2 text-sm font-medium text-slate-900 [overflow-wrap:anywhere] after:absolute after:inset-0 group-hover:text-primary-700 sm:line-clamp-1 print:line-clamp-none"
                  title={link.link_title}
                >
                  {link.link_title}
                </a>
                <div className="mt-1 flex min-w-0 items-center gap-2 text-13 text-slate-500">
                  <Badge className="shrink-0">{link.platform}</Badge>
                  {expired && (
                    <Badge tone="danger" className="shrink-0">
                      Expired
                    </Badge>
                  )}
                  <span className="min-w-0 truncate max-sm:hidden print:whitespace-normal print:break-all" title={link.destination_url}>
                    <span className="sr-only">Opens </span>
                    {displayDestination(link.destination_url)}
                  </span>
                  {/* Phones: the path without the shared host, cut before its last segment. */}
                  <PhoneDestination url={link.destination_url} />
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-4 sm:gap-6">
                <span className="hidden w-24 sm:block">
                  {trend && trend.length > 1 ? (
                    <Sparkline data={trend} className="h-7 w-24" />
                  ) : null}
                </span>
                <span className="min-w-12 text-right sm:w-24">
                  {loading ? (
                    <Skeleton className="ml-auto h-5 w-12" />
                  ) : (
                    <span className="text-sm font-semibold tabular-nums text-slate-900">
                      {formatNumber(value)}
                      <span className="sr-only"> {value === 1 ? clicksNoun.replace(/s$/, "") : clicksNoun}</span>
                    </span>
                  )}
                </span>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-600 print:hidden"
                  aria-hidden
                />
              </div>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <div className="border-t border-slate-100 px-2.5 py-2 sm:px-3.5 print-hidden">
          <Button variant="ghost" size="sm" onClick={() => setExpanded(true)}>
            Show all {formatNumber(rows.length)} links
          </Button>
        </div>
      )}
    </Card>
  );
}
