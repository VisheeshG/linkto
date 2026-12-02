import { NextRequest } from "next/server";
import { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { RESERVED_SLUGS } from "@/lib/slug-utils";
import {
  handleTrackingRedirect,
  linkNotFoundResponse,
  pageNotFoundResponse,
  resolveTrackingPathCached,
  serviceUnavailableResponse,
} from "@/lib/tracking-redirect";

/**
 * Tracking redirects (single dynamic tree to satisfy Next.js segment naming):
 * - Branded: /{brandSlug}/{projectSlug}/{shortCode}/{creator}[/sub1]
 * - Legacy:  /{projectSlug}/{shortCode}/{creator}[/sub1]
 *
 * HEAD requests are served by this GET handler too; they are recorded and
 * classified as bot traffic.
 *
 * 404 only when the link genuinely does not exist. Misconfiguration or a
 * database error returns 503 and logs the cause with a "[redirect]" prefix.
 */
export async function GET(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{
      projectSlug: string;
      path: string[];
    }>;
  }
) {
  // The click time is when the request arrived, not when the row is written.
  const receivedAt = new Date();

  // /dashboard/x/y, /guide/x …: a mistyped app address, never a tracking link
  // (reserved names cannot be brand or project slugs).
  const { projectSlug: first } = await params;
  if (RESERVED_SLUGS.has(first.toLowerCase())) return pageNotFoundResponse();

  let supabase: SupabaseClient;
  try {
    supabase = getSupabaseAdmin();
  } catch (error) {
    console.error(
      "[redirect] config error:",
      error instanceof Error ? error.message : error
    );
    return serviceUnavailableResponse();
  }

  try {
    const { projectSlug: firstSegment, path } = await params;
    const { result, additionalParams } = await resolveTrackingPathCached(
      supabase,
      firstSegment,
      path
    );

    if (result.status === "error") {
      console.error(
        `[redirect] could not resolve /${[firstSegment, ...path].join("/")}: ${result.error}`
      );
      return serviceUnavailableResponse();
    }
    if (result.status === "not_found") {
      return linkNotFoundResponse();
    }

    return handleTrackingRedirect(
      request,
      supabase,
      result.link,
      additionalParams,
      { receivedAt }
    );
  } catch (error) {
    console.error("[redirect] unexpected error:", error);
    return serviceUnavailableResponse();
  }
}
