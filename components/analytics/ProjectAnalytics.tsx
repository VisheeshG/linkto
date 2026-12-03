"use client";

import { useMemo } from "react";
import type { Project } from "@/lib/supabase";
import { OWNER_CLICK_SOURCE, type ClickSource } from "@/lib/click-source";
import { ANALYTICS_DATE_RANGE_STORAGE_KEYS } from "@/hooks/useAnalyticsDateRange";
import { AnalyticsView, type AnalyticsHeaderTools, type AnalyticsLink } from "./AnalyticsView";

export type ProjectAnalyticsProps = {
  project: Pick<Project, "id" | "name" | "slug">;
  /** Every link of the project (id, title, platform, project, short code, post setting). */
  links: AnalyticsLink[];
  brandSlug?: string | null;
  /** A link row was chosen (Top links): open that link's analytics. */
  onOpenLink?: (linkId: string) => void;
  /** Defaults to the signed-in owner. */
  source?: ClickSource;
  /** Optional page header that receives the Export menu (see AnalyticsView). */
  header?: (tools: AnalyticsHeaderTools) => React.ReactNode;
};

/** All links of one project in one analytics view (scope "project"). */
export function ProjectAnalytics({
  project,
  links,
  brandSlug = null,
  onOpenLink,
  source = OWNER_CLICK_SOURCE,
  header,
}: ProjectAnalyticsProps) {
  const sorted = useMemo(() => [...links].sort((a, b) => a.id.localeCompare(b.id)), [links]);
  return (
    <AnalyticsView
      key={project.id}
      source={source}
      scope="project"
      links={sorted}
      storageKey={ANALYTICS_DATE_RANGE_STORAGE_KEYS.project}
      projectSlug={project.slug}
      brandSlug={brandSlug}
      onOpenLink={onOpenLink}
      exportName={project.name}
      reportTitle={project.name}
      header={header}
    />
  );
}
