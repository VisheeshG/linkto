import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { loadAuthorizedProject } from "@/lib/public-project";
import { fetchAllLinkIdsForProjectId } from "@/lib/supabase-pagination";
import { loadClickReportWithClient } from "@/lib/click-report";
import {
  INVALID,
  MAX_LINK_IDS,
  MAX_REPORT_YEAR,
  MIN_REPORT_YEAR,
  badRequest,
  invalidInputResponse,
  isUuid,
  jsonResponse,
  linkNotFound,
  linksBelongToProject,
  parseDay,
  parseFilters,
  parseFlag,
  parseTimeZone,
} from "../../request-params";

// GET /api/public/projects/{slug}/report
//   ?link_id=…   repeatable; none = every link of the project
//   &start=YYYY-MM-DD&end=YYYY-MM-DD   inclusive days in tz; no start = all time
//   &tz=Asia/Kolkata&human=1&filters={"country":"India"}
// The click report of a shared project (see ClickReport in lib/click-report.ts).
// Aggregates only: no click rows, IPs or user agents.

/**
 * The service role has no statement timeout of its own, so the route bounds
 * the wait: past this the reader is asked for a shorter range (the same
 * REPORT_TOO_LARGE answer as a database timeout).
 */
const REPORT_TIME_LIMIT_MS = 15_000;
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const search = request.nextUrl.searchParams;

    const requestedIds = [...new Set(search.getAll("link_id").map((id) => id.toLowerCase()))];
    if (requestedIds.length > MAX_LINK_IDS) {
      return badRequest(`At most ${MAX_LINK_IDS} link_id values`);
    }
    const startDate = parseDay(search.get("start"));
    const endDate = parseDay(search.get("end"));
    if (startDate === INVALID || endDate === INVALID) {
      return badRequest(
        `start and end must be dates (YYYY-MM-DD) in the years ${MIN_REPORT_YEAR}-${MAX_REPORT_YEAR}`
      );
    }
    if (startDate && endDate && startDate > endDate) {
      return badRequest("start must not be after end");
    }
    const filters = parseFilters(search.get("filters"));
    if (filters === INVALID) {
      return badRequest("filters must be a JSON object of known filters with text values");
    }

    const result = await loadAuthorizedProject(request, slug);
    if (result.response) return result.response;

    const admin = getSupabaseAdmin();
    let linkIds: string[];
    if (requestedIds.length === 0) {
      linkIds = await fetchAllLinkIdsForProjectId(admin, result.project.id);
    } else {
      if (
        !requestedIds.every(isUuid) ||
        !(await linksBelongToProject(admin, result.project.id, requestedIds))
      ) {
        return linkNotFound();
      }
      linkIds = requestedIds;
    }

    const report = await loadClickReportWithClient(admin, {
      linkIds,
      startDate,
      endDate,
      timeZone: parseTimeZone(search.get("tz")),
      humanOnly: parseFlag(search.get("human")),
      filters,
    }, { signal: AbortSignal.timeout(REPORT_TIME_LIMIT_MS) });
    return jsonResponse(report);
  } catch (error) {
    if ((error as Error).name === "AbortError" || (error as Error).name === "TimeoutError") {
      return jsonResponse(
        { error: "This view covers too many clicks to load at once. Try a shorter date range.", code: "REPORT_TOO_LARGE" },
        422
      );
    }
    if ((error as { code?: string }).code === "REPORT_TOO_LARGE") {
      return jsonResponse({ error: (error as Error).message, code: "REPORT_TOO_LARGE" }, 422);
    }
    const invalid = invalidInputResponse(error);
    if (invalid) return invalid;
    console.error("Error loading public report:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
