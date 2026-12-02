"use client";

import { useMemo } from "react";
import { ArrowLeft, ExternalLink, Pencil, Users } from "lucide-react";
import { AppPage, pageContainer } from "@/components/app/AppPage";
import type { Crumb } from "@/components/app/AppHeader";
import { Badge, Button, PageHeader, cn } from "@/components/ui";
import { AnalyticsView, type AnalyticsHeaderTools } from "@/components/analytics/AnalyticsView";
import { ANALYTICS_DATE_RANGE_STORAGE_KEYS } from "@/hooks/useAnalyticsDateRange";
import { OWNER_CLICK_SOURCE, type ClickSource } from "@/lib/click-source";
import type { Link } from "@/lib/supabase";
import { siteConfig } from "@/lib/site-config";

interface AnalyticsProps {
  link: Link;
  onBack: () => void;
  projectSlug: string;
  brandSlug?: string | null;
  /** Defaults to the signed-in owner's Supabase session. */
  clickSource?: ClickSource;
  /** Breadcrumbs for the app header (owner view). */
  crumbs?: Crumb[];
  /** Shown above the title. */
  projectName?: string;
  /** Owner: shows an "Edit" button that opens the project's link editor. */
  onEditLink?: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The destination with its host set apart from the path. */
function Destination({ url }: { url: string }) {
  let host = "";
  let rest = url;
  try {
    const parsed = new URL(url);
    host = parsed.host.replace(/^www\./, "");
    rest = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    // Not a URL we can split: show it whole.
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      className="group inline-flex max-w-full min-w-0 items-center gap-1.5 text-sm text-slate-600 hover:text-primary-700"
    >
      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-primary-700" aria-hidden />
      <span className="truncate">
        {host ? (
          <>
            <span className="font-medium text-slate-900 group-hover:text-primary-700">{host}</span>
            {rest}
          </>
        ) : (
          rest
        )}
      </span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

function expiryBadge(expiresAt: string | null | undefined) {
  if (!expiresAt) return null;
  const at = new Date(expiresAt).getTime();
  if (Number.isNaN(at)) return null;
  const left = at - Date.now();
  if (left <= 0) return <Badge tone="danger">Expired</Badge>;
  if (left <= 7 * DAY_MS) {
    const days = Math.ceil(left / DAY_MS);
    return <Badge tone="warning">{days <= 1 ? "Expires today" : `Expires in ${days} days`}</Badge>;
  }
  return null;
}

/**
 * One link's analytics page: the page frame (app header for the owner, the
 * quiet shared-report bar for clients) around the analytics view.
 */
export function Analytics({
  link,
  onBack,
  projectSlug,
  brandSlug = null,
  clickSource = OWNER_CLICK_SOURCE,
  crumbs,
  projectName,
  onEditLink,
}: AnalyticsProps) {
  const owner = clickSource.kind === "owner";
  const links = useMemo(() => [link], [link]);
  // The project page passes the project as the crumb before the link.
  const eyebrow = owner ? (projectName ?? (crumbs && crumbs.length >= 2 ? crumbs[crumbs.length - 2].label : undefined)) : undefined;

  const header = ({ exportMenu, openCreatorLinks }: AnalyticsHeaderTools) => (
    <PageHeader
      eyebrow={eyebrow}
      title={link.link_title}
      meta={
        <>
          <Badge>{link.platform}</Badge>
          {expiryBadge(link.expires_at)}
          {link.utm_enabled && <Badge tone="info">UTM</Badge>}
        </>
      }
      description={<Destination url={link.destination_url} />}
      actions={
        <>
          {owner && openCreatorLinks && (
            <Button icon={Users} onClick={openCreatorLinks}>
              Creator links
            </Button>
          )}
          {exportMenu}
          {owner && onEditLink && (
            <Button variant="secondary" icon={Pencil} onClick={onEditLink}>
              Edit
            </Button>
          )}
        </>
      }
    />
  );

  const view = (
    <AnalyticsView
      key={link.id}
      source={clickSource}
      scope="link"
      links={links}
      link={link}
      storageKey={owner ? ANALYTICS_DATE_RANGE_STORAGE_KEYS.project : "linkto:analytics-date-range:shared"}
      projectSlug={projectSlug}
      brandSlug={brandSlug}
      onEditLink={onEditLink}
      exportName={link.link_title}
      reportTitle={link.link_title}
      header={header}
    />
  );

  if (owner) return <AppPage crumbs={crumbs}>{view}</AppPage>;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur print-hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4 lg:px-8">
          <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack} className="-ml-2.5">
            All links
          </Button>
          {projectName && (
            <span className="min-w-0 truncate border-l border-slate-200 pl-3 text-sm font-medium text-slate-700">
              {projectName}
            </span>
          )}
        </div>
      </header>
      <main className={cn(pageContainer, "max-w-5xl flex-1 py-6 sm:py-8")}>{view}</main>
      <footer className="py-6 text-center text-xs text-slate-600">
        Powered by{" "}
        <a href={siteConfig.url} className="font-medium text-slate-700 hover:text-primary-700">
          {siteConfig.name}
        </a>
      </footer>
    </div>
  );
}
