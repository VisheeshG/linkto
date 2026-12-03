"use client";

import type { ReactNode } from "react";
import { TrackingUrl } from "@/components/links";
import { cn } from "@/components/ui";
import { siteConfig } from "@/lib/site-config";
import { buildTrackingUrlTemplate } from "@/lib/tracking-url";

/** Stand-ins for the parts of a tracking URL that do not exist yet. */
export const PLACEHOLDER_PROJECT = "project";
export const PLACEHOLDER_LINK = "link";

/** The template of a creator's tracking URL for a brand and project slug. */
export function previewUrl(brandSlug: string | null | undefined, projectSlug: string | null | undefined): string {
  return buildTrackingUrlTemplate({
    baseUrl: siteConfig.url,
    brandSlug: brandSlug || null,
    projectSlug: projectSlug || PLACEHOLDER_PROJECT,
    shortCode: PLACEHOLDER_LINK,
  });
}

/**
 * Shows what the tracking URLs will look like while a brand or project is
 * being named, with one line spelling out the parts.
 */
export function UrlPreview({
  brandSlug,
  projectSlug,
  title = "Creator links will look like",
  caption,
  className,
}: {
  brandSlug?: string | null;
  projectSlug?: string | null;
  title?: ReactNode;
  caption?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5", className)}>
      <p className="text-xs font-medium text-slate-600">{title}</p>
      <TrackingUrl url={previewUrl(brandSlug, projectSlug)} wrap className="mt-1" />
      <p className="mt-1 text-xs leading-5 text-slate-600">
        {caption ??
          (brandSlug
            ? "Brand, project, link, then the creator's handle."
            : "Project, link, then the creator's handle.")}
      </p>
    </div>
  );
}
