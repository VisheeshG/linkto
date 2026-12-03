// Server-only helpers shared by the /api/public/projects routes.

import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getRateLimitClientFromRequest } from "@/lib/analytics";
import { RateLimiter } from "@/lib/rate-limit";
import {
  checkProjectAccess,
  getAccessTokenFromRequest,
} from "@/lib/project-access";

export type PublicProject = {
  id: string;
  name: string;
  description: string | null;
  slug: string;
  brand_id: string | null;
};

/**
 * Requests per visitor (IP) and shared report per minute, across every
 * /api/public/projects route. Opening a report costs about six; changing a
 * filter or the range about three, and a report that includes today refreshes
 * once a minute. An Excel export costs one request per 500 rows plus one per
 * 100 links (at most about 110). 240 leaves a reader far from the limit and
 * stops a script that hammers the service-role queries behind these routes.
 */
export const PUBLIC_REPORT_RATE_LIMIT = 240;
/**
 * Requests per shared report per minute, all together, from visitors whose
 * address is not trusted: self-hosted without TRUSTED_PROXY_HOPS (or one of
 * the other trusted sources, see getClientIpFromRequest). Those visitors still
 * get the per-visitor limit above, keyed on the X-Real-IP / X-Forwarded-For
 * they arrive with, so behind an nginx that sets those headers one heavy
 * reader only uses up their own bucket. A client that forges the headers can
 * spread over many per-visitor buckets, but never past this ceiling, which
 * does not look at the address at all. Visitors with a trusted address are
 * not counted here: their per-visitor limit cannot be escaped.
 */
export const PUBLIC_REPORT_SHARED_RATE_LIMIT = 2400;
const limiter = new RateLimiter(PUBLIC_REPORT_RATE_LIMIT, 60_000);
const sharedLimiter = new RateLimiter(PUBLIC_REPORT_SHARED_RATE_LIMIT, 60_000);

/**
 * Counts one request against the visitor's bucket and, for visitors whose
 * address is not trusted, the report's shared ceiling.
 */
function hitRateLimit(request: Request, slug: string) {
  const report = slug.toLowerCase();
  const client = getRateLimitClientFromRequest(request);
  if (client.trusted) return limiter.hit(`${client.ip}|${report}`);

  // A visitor over their own limit is turned away before touching the
  // ceiling, so one heavy reader cannot use it up for everyone else.
  if (client.ip) {
    const own = limiter.hit(`untrusted:${client.ip}|${report}`);
    if (!own.allowed) return own;
  }
  return sharedLimiter.hit(report);
}

/**
 * Loads a project by slug and enforces its password protection, after a
 * per-visitor rate limit.
 * Returns either the project or a ready-to-send error response.
 */
export async function loadAuthorizedProject(
  request: Request,
  slug: string
): Promise<
  | { project: PublicProject; hasPasswords: boolean; response?: undefined }
  | { project?: undefined; response: NextResponse }
> {
  const rate = hitRateLimit(request, slug);
  if (!rate.allowed) {
    return {
      response: NextResponse.json(
        { error: "Too many requests. Wait a minute and reload the report.", code: "RATE_LIMITED" },
        {
          status: 429,
          headers: { "Cache-Control": "no-store", "Retry-After": String(rate.retryAfterSeconds) },
        }
      ),
    };
  }

  const admin = getSupabaseAdmin();
  const { data: project, error } = await admin
    .from("projects")
    .select("id, name, description, slug, brand_id")
    .eq("slug", slug)
    .maybeSingle();

  if (error) throw error;
  if (!project) {
    return {
      response: NextResponse.json({ error: "Project not found" }, { status: 404 }),
    };
  }

  const access = await checkProjectAccess(
    admin,
    project.id,
    getAccessTokenFromRequest(request)
  );

  if (!access.allowed) {
    return {
      response: NextResponse.json(
        {
          error: "Password required",
          requiresPassword: true,
          project: { name: project.name },
        },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  return { project, hasPasswords: access.hasPasswords };
}
