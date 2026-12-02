import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { loadAuthorizedProject } from "@/lib/public-project";
import {
  CLICK_LOG_DEFAULT_LIMIT,
  CLICK_LOG_MAX_LIMIT,
  CLICK_LOG_MAX_LINK_IDS,
  loadClickLogWithClient,
  loadNewestClicksWithClient,
} from "@/lib/click-report";
import {
  INVALID,
  MAX_CURSOR_LENGTH,
  MAX_FILTER_VALUE_LENGTH,
  badRequest,
  invalidInputResponse,
  isUuid,
  jsonResponse,
  linkNotFound,
  linksBelongToProject,
  parseFilters,
  parseFlag,
  parseInstant,
  parseInteger,
} from "../../request-params";

const PAGE_PARAMS = ["limit", "cursor", "from", "to", "human", "filters"];

// GET /api/public/projects/{slug}/clicks?link_id=…
// Clicks of links of a shared project, newest first (no IPs / user agents).
//
// One page:  &limit=1..500&cursor=…&from=<ISO>&to=<ISO>&human=1&filters={…}
//            → { rows, nextCursor }   (from inclusive, to exclusive)
//            link_id may repeat (up to CLICK_LOG_MAX_LINK_IDS): the links'
//            clicks are merged newest first under one cursor, so reading many
//            links costs one request per page of rows, not one per link.
// Without any of those (how the current pages call it), one link_id,
// optionally &creator=…
//            → { clicks }, the newest 50,000 at most, with truncated: true
//              when older clicks were left out.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const search = request.nextUrl.searchParams;

    const linkIdValues = search.getAll("link_id");
    if (linkIdValues.length === 0 || linkIdValues.some((id) => !id)) {
      return badRequest("link_id is required");
    }
    const paged = PAGE_PARAMS.some((name) => search.has(name));
    if (!paged && linkIdValues.length > 1) return badRequest("Only one link_id");
    if (linkIdValues.length > CLICK_LOG_MAX_LINK_IDS) {
      return badRequest(`At most ${CLICK_LOG_MAX_LINK_IDS} link_id values`);
    }
    const linkIds = [...new Set(linkIdValues.map((id) => id.toLowerCase()))];

    const creator = search.get("creator");
    if (creator && creator.length > MAX_FILTER_VALUE_LENGTH) {
      return badRequest("creator is too long");
    }

    const limit = parseInteger(search.get("limit"));
    if (limit === INVALID) return badRequest("limit must be a whole number");
    const cursor = search.get("cursor");
    if (cursor && cursor.length > MAX_CURSOR_LENGTH) return badRequest("Invalid cursor");
    const from = parseInstant(search.get("from"));
    const to = parseInstant(search.get("to"));
    if (from === INVALID || to === INVALID) {
      return badRequest("from and to must be ISO 8601 instants of a real date and time, with a UTC offset");
    }
    const filters = parseFilters(search.get("filters"));
    if (filters === INVALID) {
      return badRequest("filters must be a JSON object of known filters with text values");
    }
    if (creator && filters.creator === undefined) filters.creator = creator;

    const result = await loadAuthorizedProject(request, slug);
    if (result.response) return result.response;

    const admin = getSupabaseAdmin();
    if (
      !linkIds.every(isUuid) ||
      !(await linksBelongToProject(admin, result.project.id, linkIds))
    ) {
      return linkNotFound();
    }

    if (!paged) {
      const { rows, truncated } = await loadNewestClicksWithClient(admin, {
        linkIds,
        filters,
      });
      return jsonResponse(truncated ? { clicks: rows, truncated: true } : { clicks: rows });
    }

    const page = await loadClickLogWithClient(admin, {
      linkIds,
      filters,
      humanOnly: parseFlag(search.get("human")),
      from,
      to,
      cursor: cursor || null,
      limit: Math.min(Math.max(limit ?? CLICK_LOG_DEFAULT_LIMIT, 1), CLICK_LOG_MAX_LIMIT),
    });
    return jsonResponse(page);
  } catch (error) {
    if ((error as { code?: string }).code === "INVALID_CURSOR") {
      return badRequest("Invalid cursor");
    }
    const invalid = invalidInputResponse(error);
    if (invalid) return invalid;
    console.error("Error loading public clicks:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
