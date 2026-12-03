// Query-string validation shared by the public report and clicks routes.
// Every value a visitor can send is checked and bounded here.

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REPORT_FILTER_KEYS, isRealTimestamp, type ReportFilters } from "@/lib/click-report";
import { isSupportedTimeZone } from "@/lib/analytics-time";

export const MAX_LINK_IDS = 200;
export const MAX_FILTER_VALUE_LENGTH = 200;
const MAX_FILTERS_PARAM_LENGTH = 2000;
/**
 * Report days must fall in these years. Far outside them the report's
 * previous-period window leaves Postgres's date range ("date out of range").
 */
export const MIN_REPORT_YEAR = 2000;
export const MAX_REPORT_YEAR = 2100;
export const MAX_CURSOR_LENGTH = 8000;

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonResponse(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export function badRequest(message: string): NextResponse {
  return jsonResponse({ error: message }, 400);
}

export function linkNotFound(): NextResponse {
  return jsonResponse({ error: "Link not found" }, 404);
}

/**
 * A 400 for a Postgres "data exception" (SQLSTATE class 22: a value the
 * database could not read, such as an impossible date or a malformed id),
 * null for any other error. Validation should catch these first; this keeps
 * anything it misses an answer about the request rather than a server error.
 */
export function invalidInputResponse(error: unknown): NextResponse | null {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code !== "string" || !/^22[0-9A-Z]{3}$/.test(code)) return null;
  return badRequest("A value in the request is out of range or malformed");
}

/** Marks a value that failed validation (as opposed to one that was not sent). */
export const INVALID = Symbol("invalid");
export type Invalid = typeof INVALID;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** "YYYY-MM-DD" of a real calendar day in MIN_REPORT_YEAR-MAX_REPORT_YEAR; null when not sent. */
export function parseDay(value: string | null): string | null | Invalid {
  if (value === null || value === "") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return INVALID;
  const year = Number(match[1]);
  if (year < MIN_REPORT_YEAR || year > MAX_REPORT_YEAR) return INVALID;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value ? value : INVALID;
}

/**
 * An IANA zone name (or "UTC"); anything else is "UTC". UTC offsets such as
 * "+05:30" count as anything else: Postgres would read them with the sign
 * inverted (see isSupportedTimeZone).
 */
export function parseTimeZone(value: string | null): string {
  return isSupportedTimeZone(value) ? value : "UTC";
}

export function parseFlag(value: string | null): boolean {
  return value === "1" || value === "true";
}

/** A JSON object with only the known filter keys and bounded string values. */
export function parseFilters(value: string | null): ReportFilters | Invalid {
  if (value === null || value === "") return {};
  if (value.length > MAX_FILTERS_PARAM_LENGTH) return INVALID;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return INVALID;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return INVALID;

  const known: readonly string[] = REPORT_FILTER_KEYS;
  const filters: ReportFilters = {};
  for (const [key, entry] of Object.entries(parsed)) {
    if (!known.includes(key)) return INVALID;
    if (typeof entry !== "string" || entry.length > MAX_FILTER_VALUE_LENGTH) return INVALID;
    filters[key as keyof ReportFilters] = entry;
  }
  return filters;
}

const INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

/** An ISO 8601 instant of a real date and time, with an explicit offset; null when not sent. */
export function parseInstant(value: string | null): string | null | Invalid {
  if (value === null || value === "") return null;
  if (!INSTANT.test(value) || !isRealTimestamp(value)) return INVALID;
  return value;
}

/** A whole number; null when not sent. The caller clamps it to its range. */
export function parseInteger(value: string | null): number | null | Invalid {
  if (value === null || value === "") return null;
  return /^\d{1,6}$/.test(value) ? Number(value) : INVALID;
}

/** True when every id is a link of the project. Ids must already be UUIDs. */
export async function linksBelongToProject(
  admin: SupabaseClient,
  projectId: string,
  linkIds: string[]
): Promise<boolean> {
  const wanted = [...new Set(linkIds.map((id) => id.toLowerCase()))];
  const CHUNK = 80;
  let found = 0;
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const { data, error } = await admin
      .from("links")
      .select("id")
      .eq("project_id", projectId)
      .in("id", wanted.slice(i, i + CHUNK));
    if (error) throw error;
    found += (data ?? []).length;
  }
  return found === wanted.length;
}
