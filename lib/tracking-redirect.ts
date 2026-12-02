import { NextRequest, NextResponse, after } from "next/server";
import { SupabaseClient } from "@supabase/supabase-js";
import { getClientIpFromRequest } from "@/lib/analytics";
import {
  buildMobileAppRedirectHtml,
  resolveMobileAppRedirect,
} from "@/lib/mobile-app-redirect";
import { isValidSubmissionSegment } from "@/lib/slug-utils";
import { parseUserAgent } from "@/lib/user-agent";
import {
  BURST_WINDOW_SECONDS,
  classifyClick,
} from "@/lib/bot-detection";
import { lookupGeo, type GeoLookup, type LookupGeoOptions } from "@/lib/geo";
import { computeVisitorHash } from "@/lib/visitor";
import { applyUtmParameters } from "@/lib/utm";
import { appendClickId, generateClickId } from "@/lib/click-id";
import type { ResolvedLink } from "@/lib/link-resolution";

export type { ResolvedLink, ResolveResult } from "@/lib/link-resolution";
export {
  resolveLinkByBrandProjectAndShortCode,
  resolveLinkByProjectSlugAndShortCode,
  resolveTrackingPath,
  resolveTrackingPathCached,
} from "@/lib/link-resolution";

export function parseCreatorAndSubmission(
  additionalParams: string[],
  link: Pick<ResolvedLink, "submission_number">
): { creatorUsername: string | null; submissionNumber: string | null; valid: boolean } {
  const creatorUsername = additionalParams[0] || null;
  const second = additionalParams[1];

  if (second !== undefined && second !== "") {
    if (!isValidSubmissionSegment(second)) {
      return { creatorUsername, submissionNumber: null, valid: false };
    }
    return {
      creatorUsername,
      submissionNumber: second,
      valid: true,
    };
  }

  return {
    creatorUsername,
    submissionNumber: link.submission_number,
    valid: true,
  };
}

export function isLinkExpired(link: Pick<ResolvedLink, "expires_at">, now = new Date()): boolean {
  return !!link.expires_at && new Date(link.expires_at).getTime() <= now.getTime();
}

function messagePage(status: number, title: string, body: string, ownHint?: string): NextResponse {
  // What the visitor can do about it, by status.
  const hint =
    ownHint ??
    (status === 404
      ? "If you typed the address, check it for typos. Otherwise ask whoever shared it for a new link."
      : status === 410
        ? "The campaign behind it has ended. Ask whoever shared it if there is a newer link."
        : "Nothing is wrong on your side.");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${title} · Linkto</title>
<style>
:root{--bg:#f8fafc;--card:#fff;--line:#e2e8f0;--ink:#0f172a;--text:#475569;--meta:#64748b;--link:#0b6677}
@media (prefers-color-scheme:dark){:root{--bg:#020617;--card:#0f172a;--line:#1e293b;--ink:#f1f5f9;--text:#cbd5e1;--meta:#94a3b8;--link:#67e8f9}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px 16px;background:var(--bg);color:var(--text);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:400px;padding:32px 24px;text-align:center;background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgb(15 23 42/.06)}
svg{display:block;margin:0 auto 20px}
h1{margin:0 0 6px;color:var(--ink);font-size:20px;line-height:1.3;font-weight:600;letter-spacing:-.01em}
p{margin:0}
.hint{margin-top:8px;color:var(--meta);font-size:14px}
a{display:inline-block;margin-top:24px;color:var(--link);font-weight:500;text-decoration:none;border-radius:6px}
a:hover{text-decoration:underline}
a:focus-visible{outline:2px solid var(--link);outline-offset:3px}
</style>
</head>
<body>
<main>
<svg width="40" height="40" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="g" x1="8" y1="24" x2="24" y2="8" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3aa0d2"/><stop offset=".5" stop-color="#06c3d4"/><stop offset="1" stop-color="#12dd9d"/></linearGradient><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="#fff"/><path d="M10.2 21.8 22 10M16.2 9.5h6.3v6.3" fill="none" stroke="#000" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/></mask></defs><rect width="32" height="32" rx="8" fill="#0b1220"/><g fill="none" stroke="#fff" stroke-opacity=".94" stroke-width="2.1" mask="url(#m)"><rect x="4.6" y="14.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 11.8 19)"/><rect x="13" y="8.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 20.2 13)"/></g><path d="M10.2 21.8 22 10M16.2 9.5h6.3v6.3" fill="none" stroke="url(#g)" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
<h1>${title}</h1>
<p>${body}</p>
<p class="hint">${hint}</p>
<a href="/">Go to Linkto</a>
</main>
</body>
</html>`;
  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function linkNotFoundResponse(): NextResponse {
  return messagePage(
    404,
    "Link not found",
    "This tracking link doesn&#39;t exist or has been removed."
  );
}

/**
 * An address under one of the app's own sections (/dashboard/…, /guide/…)
 * that no page answers: it was never a tracking link, so do not call it one.
 */
export function pageNotFoundResponse(): NextResponse {
  return messagePage(
    404,
    "Page not found",
    "There is no page at this address.",
    "It may be mistyped, or the page has moved."
  );
}

/**
 * Server misconfiguration or database failure. Deliberately distinct from
 * "not found" so a broken deploy is visible (503) instead of looking like
 * deleted links.
 */
export function serviceUnavailableResponse(): NextResponse {
  const res = messagePage(
    503,
    "Temporarily unavailable",
    "We couldn&#39;t open this link right now. Please try again in a few minutes."
  );
  res.headers.set("Retry-After", "60");
  return res;
}

function linkExpiredResponse(): NextResponse {
  return messagePage(
    410,
    "Link expired",
    "This tracking link is no longer active."
  );
}

export type ClickContext = {
  link: ResolvedLink;
  creatorUsername: string | null;
  submissionNumber: string | null;
  userAgent: string;
  ip: string | null;
  method: string;
  acceptLanguage: string | null;
  referrer: string | null;
  headers: Headers;
  /**
   * ID stored with the click (and appended to the destination URL when
   * conversion tracking is on). It is the idempotency key that makes a retry
   * safe, so one is generated when the caller gives none.
   */
  clickId?: string | null;
  /** When the request arrived. Defaults to the time recording starts. */
  clickedAt?: Date | string | null;
};

type DbError = { code?: string; message?: string; details?: string | null };
type DbResult = { error: DbError | null; status?: number; data?: unknown; count?: number | null };

export const MAX_USER_AGENT_LENGTH = 1000;
export const MAX_REFERRER_LENGTH = 2000;
export const MAX_CREATOR_LENGTH = 160;
export const MAX_SUBMISSION_LENGTH = 40;
const MAX_IP_LENGTH = 64;

/** Above this many clicks being recorded at once, new clicks skip the external geo lookup. */
export const RECORD_HIGH_WATER_MARK = 500;
/** How long a missing record_click() function is remembered before probing again. */
export const RPC_RETRY_PROBE_MS = 5 * 60 * 1000;
export const RETRY_MIN_DELAY_MS = 150;
export const RETRY_MAX_DELAY_MS = 400;
/** A database call that has not answered by then is aborted (and retried once). */
export const DB_TIMEOUT_MS = 6000;

/**
 * Bounds one stored text value: NUL characters (which Postgres text cannot
 * hold, and which would make the whole insert fail) are removed and the
 * value is cut to `max` UTF-16 units without splitting a surrogate pair.
 */
export function boundText(value: string | null | undefined, max: number): string | null {
  if (value === null || value === undefined) return null;
  let text = value.includes("\u0000") ? value.replace(/\u0000/g, "") : value;
  if (text.length > max) {
    text = text.slice(0, max);
    const last = text.charCodeAt(text.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
  }
  return text;
}

/** The click_id column is missing (conversion-tracking migration not run yet). */
function isMissingClickIdColumn(error: DbError): boolean {
  return (
    (error.code === "PGRST204" || error.code === "42703") &&
    /click_id/.test(error.message ?? "")
  );
}

/** A second insert of the same click (a retry whose first attempt did land). */
function isDuplicateClickId(error: DbError): boolean {
  return (
    error.code === "23505" && /click_id/.test(`${error.message ?? ""} ${error.details ?? ""}`)
  );
}

/**
 * record_click() cannot be used: it does not exist yet (PostgREST PGRST202,
 * Postgres 42883), or it exists but fails on a missing object or privilege
 * (the rest of class 42). Nothing was stored in either case, so the two-step
 * path takes over.
 */
function isRpcUnavailable(error: DbError): boolean {
  const code = error.code ?? "";
  if (code === "PGRST202" || code.startsWith("42")) return true;
  if (/^(22|23)/.test(code)) return false;
  return /could not find the function|does not exist/i.test(error.message ?? "");
}

/**
 * Worth one retry: the request may never have reached the database, or the
 * database was briefly unable to answer. Never true for errors a retry cannot
 * fix (bad data, constraint violations, missing objects, auth).
 */
export function isTransientDbError(error: DbError, status?: number): boolean {
  const code = error.code ?? "";
  if (/^(22|23|42)/.test(code)) return false;
  // PostgREST: could not reach the database / connection pool timeout.
  if (/^PGRST00[0-3]$/.test(code)) return true;
  // Postgres: connection failure, out of resources, serialization failure or
  // deadlock, cancelled / shutting down.
  if (/^(08|53|40|57)/.test(code)) return true;
  if (status !== undefined) {
    if (status >= 500 || status === 0 || status === 408 || status === 429) return true;
    if (status >= 400) return false;
  }
  if (code) return false;
  return /fetch failed|network|timed? ?out|abort|econn|enotfound|eai_again|socket|terminated/i.test(
    error.message ?? ""
  );
}

export type RecordClickOutcome = {
  /** The click is in the database (including "was already there"). */
  stored: boolean;
  /** Which path stored it, or was tried last. */
  via: "rpc" | "insert";
  /** Traffic type as stored, when known. */
  trafficType: string | null;
  /** The external geo lookup was skipped because the instance was behind. */
  geoSkipped: boolean;
};

export type ClickRecorderOptions = {
  lookupGeo?: (
    ip: string | null,
    headers: Headers,
    options?: LookupGeoOptions
  ) => Promise<GeoLookup>;
  now?: () => number;
  /** Uniform in [0, 1): jitter of the retry delay. */
  random?: () => number;
  sleep?: (ms: number) => Promise<void>;
  highWaterMark?: number;
  /** Signal that aborts a database call after `ms` (tests: return undefined). */
  timeoutSignal?: (ms: number) => AbortSignal | undefined;
};

type AbortableQuery<T> = PromiseLike<T> & { abortSignal?: (signal: AbortSignal) => PromiseLike<T> };

const EMPTY_GEO: GeoLookup = { country: null, state: null, city: null, network: null };

/**
 * Builds the function that stores one click, with its own in-flight counter
 * and its own memory of whether record_click() exists. The app uses one
 * recorder per server instance (`recordClick` below).
 */
export function createClickRecorder(options: ClickRecorderOptions = {}) {
  const geoLookup = options.lookupGeo ?? lookupGeo;
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const highWaterMark = options.highWaterMark ?? RECORD_HIGH_WATER_MARK;
  const timeoutSignal =
    options.timeoutSignal ?? ((ms: number) => AbortSignal.timeout(ms));

  let inFlight = 0;
  let rpcUnavailableUntil = 0;
  let clickIdColumnMissingUntil = 0;

  /** Runs one database call; a thrown error becomes an ordinary error result. */
  async function attempt(run: () => AbortableQuery<DbResult>): Promise<DbResult> {
    try {
      const query = run();
      const signal = timeoutSignal(DB_TIMEOUT_MS);
      return await (signal && typeof query.abortSignal === "function"
        ? query.abortSignal(signal)
        : query);
    } catch (error) {
      return {
        error: { message: error instanceof Error ? `${error.name}: ${error.message}` : String(error) },
        status: 0,
      };
    }
  }

  /** One retry after a short jittered pause, for transient failures only. */
  async function attemptWithRetry(run: () => AbortableQuery<DbResult>): Promise<DbResult> {
    const first = await attempt(run);
    if (!first.error || !isTransientDbError(first.error, first.status)) return first;
    await sleep(RETRY_MIN_DELAY_MS + random() * (RETRY_MAX_DELAY_MS - RETRY_MIN_DELAY_MS));
    return attempt(run);
  }

  async function countRecentClicks(
    supabase: SupabaseClient,
    linkId: string,
    visitorHash: string | null
  ): Promise<number> {
    if (!visitorHash) return 0;
    const result = await attempt(
      () =>
        supabase
          .from("link_clicks")
          .select("id", { count: "exact", head: true })
          .eq("link_id", linkId)
          .eq("visitor_hash", visitorHash)
          .gte(
            "clicked_at",
            new Date(now() - BURST_WINDOW_SECONDS * 1000).toISOString()
          ) as unknown as AbortableQuery<DbResult>
    );
    // The burst rule is a refinement: never lose the click over it.
    return result.error ? 0 : (result.count ?? 0);
  }

  /**
   * Geo lookup + bot classification + one database round trip
   * (record_click). Runs after the response is sent. Never throws.
   */
  async function recordClick(
    supabase: SupabaseClient,
    ctx: ClickContext
  ): Promise<RecordClickOutcome> {
    inFlight += 1;
    try {
      // Behind on background work: do not add slow external lookups to the
      // pile. The click itself is always stored.
      const geoSkipped = inFlight > highWaterMark;
      const useRpc = now() >= rpcUnavailableUntil;

      const { deviceType, browser, os } = parseUserAgent(ctx.userAgent);
      const visitorHash = computeVisitorHash(ctx.ip, ctx.userAgent);

      const [geo, recentBeforeInsert] = await Promise.all([
        geoLookup(ctx.ip, ctx.headers, { skipProviders: geoSkipped }).catch(() => EMPTY_GEO),
        // The two-step path needs the burst count; start it alongside geo.
        useRpc ? null : countRecentClicks(supabase, ctx.link.id, visitorHash),
      ]);

      const signals = {
        userAgent: ctx.userAgent,
        method: ctx.method,
        acceptLanguage: ctx.acceptLanguage,
        network: geo.network,
      };
      // Without the burst rule: record_click() applies it inside the database.
      const classification = classifyClick(signals);

      const clickedAt = ctx.clickedAt ? new Date(ctx.clickedAt) : new Date(now());
      const row = {
        link_id: ctx.link.id,
        platform_name: ctx.link.platform,
        creator_username: boundText(ctx.creatorUsername, MAX_CREATOR_LENGTH) || null,
        // From the URL it has passed isValidSubmissionSegment ("sub" + digits,
        // of any length); cut, it still is one.
        submission_number: boundText(ctx.submissionNumber, MAX_SUBMISSION_LENGTH) || null,
        user_agent: boundText(ctx.userAgent, MAX_USER_AGENT_LENGTH),
        ip_address: boundText(ctx.ip, MAX_IP_LENGTH),
        referrer: boundText(ctx.referrer, MAX_REFERRER_LENGTH),
        country: geo.country,
        state: geo.state,
        city: geo.city,
        device_type: deviceType,
        browser,
        os,
        asn: geo.network?.asn ?? null,
        isp: geo.network?.org || geo.network?.isp || null,
        is_hosting: geo.network?.isHosting ?? null,
        visitor_hash: visitorHash,
        traffic_type: classification.trafficType as string,
        bot_reason: classification.reason,
        clicked_at: (Number.isNaN(clickedAt.getTime()) ? new Date(now()) : clickedAt).toISOString(),
        click_id: ctx.clickId || generateClickId(),
      };

      if (useRpc) {
        const result = await attemptWithRetry(
          () =>
            supabase.rpc("record_click", { p_click: row }) as unknown as AbortableQuery<DbResult>
        );
        if (!result.error) {
          return {
            stored: true,
            via: "rpc",
            trafficType: typeof result.data === "string" ? result.data : row.traffic_type,
            geoSkipped,
          };
        }
        if (!isRpcUnavailable(result.error)) {
          console.error("Tracking error:", result.error);
          return { stored: false, via: "rpc", trafficType: null, geoSkipped };
        }
        // Not migrated yet: use the two-step path, and look again in a few
        // minutes so applying the migration needs no redeploy.
        rpcUnavailableUntil = now() + RPC_RETRY_PROBE_MS;
        console.warn(
          `[redirect] record_click() is not usable (${result.error.code ?? "no code"}); storing clicks with count + insert for ${RPC_RETRY_PROBE_MS / 60000} minutes`
        );
      }

      // Two-step path: burst count, then insert.
      if (row.traffic_type === "human") {
        const recent =
          recentBeforeInsert ?? (await countRecentClicks(supabase, ctx.link.id, visitorHash));
        const withBurst = classifyClick({ ...signals, recentClicksFromVisitor: recent });
        row.traffic_type = withBurst.trafficType;
        row.bot_reason = withBurst.reason;
      }

      const insert = (values: Record<string, unknown>) => () =>
        supabase.from("link_clicks").insert(values) as unknown as AbortableQuery<DbResult>;

      let result: DbResult | null = null;
      if (now() >= clickIdColumnMissingUntil) {
        result = await attemptWithRetry(insert(row));
        if (result.error && isDuplicateClickId(result.error)) {
          // An earlier attempt did land: the click is stored exactly once.
          return { stored: true, via: "insert", trafficType: null, geoSkipped };
        }
        if (result.error && isMissingClickIdColumn(result.error)) {
          clickIdColumnMissingUntil = now() + RPC_RETRY_PROBE_MS;
          result = null;
        }
      }
      if (!result) {
        // Never lose a click because the schema is behind the code. Without
        // the click_id column nothing makes a second insert safe, so this
        // one is not retried.
        const withoutClickId: Record<string, unknown> = { ...row };
        delete withoutClickId.click_id;
        result = await attempt(insert(withoutClickId));
      }

      if (result.error) {
        console.error("Tracking error:", result.error);
        return { stored: false, via: "insert", trafficType: null, geoSkipped };
      }
      return { stored: true, via: "insert", trafficType: row.traffic_type, geoSkipped };
    } catch (error) {
      console.error("Tracking error:", error);
      return { stored: false, via: "insert", trafficType: null, geoSkipped: false };
    } finally {
      inFlight -= 1;
    }
  }

  return {
    recordClick,
    /** Clicks currently being recorded by this recorder. */
    inFlight: () => inFlight,
  };
}

const defaultRecorder = createClickRecorder();

/** Stores one click. Runs after the response is sent; never throws. */
export const recordClick = defaultRecorder.recordClick;

/** Clicks this server instance is recording right now (background work). */
export function getInFlightClickRecords(): number {
  return defaultRecorder.inFlight();
}

export function handleTrackingRedirect(
  request: NextRequest,
  supabase: SupabaseClient,
  link: ResolvedLink,
  additionalParams: string[],
  options: { /** When the request arrived; stored as the click time. */ receivedAt?: Date } = {}
): NextResponse {
  const receivedAt = options.receivedAt ?? new Date();

  const parsed = parseCreatorAndSubmission(additionalParams, link);
  if (!parsed.valid) {
    return linkNotFoundResponse();
  }

  if (isLinkExpired(link, receivedAt)) {
    return linkExpiredResponse();
  }

  const userAgent = request.headers.get("user-agent") || "";
  const { deviceType, os } = parseUserAgent(userAgent);

  const utmUrl = link.utm_enabled
    ? applyUtmParameters(link.destination_url, {
        platform: link.platform,
        projectSlug: link.project_slug,
        creatorUsername: parsed.creatorUsername,
        submissionNumber: parsed.submissionNumber,
      })
    : link.destination_url;

  const isMobileDevice = deviceType === "mobile" || deviceType === "tablet";
  const appTargets =
    link.open_app_on_mobile && isMobileDevice
      ? resolveMobileAppRedirect(utmUrl, os)
      : null;
  const opensApp = !!appTargets && !!(appTargets.appUrl || appTargets.androidIntent);

  // Every click gets an ID: stored with the row, it is what makes a retried
  // write count once. It only travels to the destination when conversion
  // tracking is on, and never into an app deep link (a native app cannot
  // report conversions back, so those keep their exact URL).
  const clickId = generateClickId();
  const appendedClickId = link.click_id_enabled && !opensApp ? clickId : null;

  // Record the click after the response is sent so the visitor never waits
  // on geolocation or the database.
  after(() =>
    recordClick(supabase, {
      link,
      creatorUsername: parsed.creatorUsername,
      submissionNumber: parsed.submissionNumber,
      userAgent,
      ip: getClientIpFromRequest(request),
      method: request.method,
      acceptLanguage: request.headers.get("accept-language"),
      referrer: request.headers.get("referer"),
      headers: request.headers,
      clickId,
      clickedAt: receivedAt,
    }).catch((error) => console.error("Tracking error:", error))
  );

  if (opensApp && appTargets) {
    return new NextResponse(buildMobileAppRedirectHtml(appTargets), {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.redirect(
    appendedClickId ? appendClickId(utmUrl, appendedClickId) : utmUrl,
    {
      status: 307,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
