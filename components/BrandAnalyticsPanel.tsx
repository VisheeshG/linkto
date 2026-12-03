"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { ErrorState, LoadingBlock, Skeleton } from "@/components/ui";
import { AnalyticsView, type AnalyticsLink } from "@/components/analytics/AnalyticsView";
import { ANALYTICS_DATE_RANGE_STORAGE_KEYS } from "@/hooks/useAnalyticsDateRange";
import { describeLoadError } from "@/hooks/useClickReport";
import { OWNER_CLICK_SOURCE } from "@/lib/click-source";
import { supabase, type Project } from "@/lib/supabase";
import { fetchAllPages } from "@/lib/supabase-pagination";

interface BrandAnalyticsPanelProps {
  projectIds: string[];
  projects?: Pick<Project, "id" | "slug" | "name">[];
  brandSlug?: string | null;
  /** Names the export file and the report title ("Acme Fitness"). */
  brandName?: string;
}

const LINK_COLUMNS = "id, link_title, platform, project_id, short_code, include_submission_in_url";
const PROJECT_ID_CHUNK = 50;

/** Just what the analytics view needs about each link of some projects. */
async function loadBrandLinks(projectIds: string[]): Promise<AnalyticsLink[]> {
  const all: AnalyticsLink[] = [];
  for (let i = 0; i < projectIds.length; i += PROJECT_ID_CHUNK) {
    const chunk = projectIds.slice(i, i + PROJECT_ID_CHUNK);
    all.push(
      ...(await fetchAllPages<AnalyticsLink>(async (from, to) =>
        supabase.from("links").select(LINK_COLUMNS).in("project_id", chunk).order("id", { ascending: true }).range(from, to)
      ))
    );
  }
  return all;
}

/** Every link of a brand's projects in one analytics view. */
export function BrandAnalyticsPanel({ projectIds, projects = [], brandSlug, brandName: name }: BrandAnalyticsPanelProps) {
  const idsKey = [...projectIds].sort().join(",");
  const { data: links, error, mutate } = useSWR(
    idsKey ? ["brand-links", idsKey] : null,
    () => loadBrandLinks(idsKey.split(",")),
    { keepPreviousData: true, revalidateOnFocus: false, dedupingInterval: 30_000 }
  );
  const projectNames = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p.name])), [projects]);
  const brandName = name?.trim() || brandSlug || "brand";

  if (error && !links) {
    return <ErrorState title="Couldn't load this brand's links" message={describeLoadError(error)} onRetry={() => void mutate()} />;
  }
  if (idsKey && !links) {
    return (
      <LoadingBlock label="Loading analytics">
        <Skeleton className="mb-4 h-10" />
        <Skeleton className="mb-6 h-24 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </LoadingBlock>
    );
  }

  return (
    <AnalyticsView
      source={OWNER_CLICK_SOURCE}
      scope="brand"
      links={links ?? []}
      storageKey={ANALYTICS_DATE_RANGE_STORAGE_KEYS.brand}
      projectNames={projectNames}
      brandSlug={brandSlug}
      exportName={brandName}
      reportTitle={`Brand: ${brandName}`}
    />
  );
}
