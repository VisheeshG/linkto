// Analytics dates are bucketed in the viewer's own time zone (from their
// browser), so "today" and the daily chart match the viewer's clock.
// Set NEXT_PUBLIC_ANALYTICS_TIME_ZONE (IANA name, e.g. "Asia/Kolkata") to force
// one zone for every viewer instead.

const MAX_TIME_ZONE_LENGTH = 64;
/** IANA names ("Asia/Kolkata", "Etc/GMT-5", "EST5EDT", "UTC") start with a letter. */
const TIME_ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+\-/]*$/;

/**
 * True for a time zone name that the browser, Node and Postgres all read the
 * same way: an IANA name (any case, aliases included) or "UTC".
 *
 * UTC offsets such as "+05:30" are refused although Intl accepts them:
 * Postgres reads a bare offset as a POSIX zone, where the sign means the
 * opposite ("+05:30" is UTC-5:30 there), so the report's days would move by
 * twice the offset.
 */
export function isSupportedTimeZone(value: string | null | undefined): value is string {
  if (!value || value.length > MAX_TIME_ZONE_LENGTH || !TIME_ZONE_NAME.test(value)) return false;
  try {
    const resolved = new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
    return !/^[+-]/.test(resolved);
  } catch {
    return false;
  }
}

/** The time zone analytics are bucketed in for this viewer. */
export function getAnalyticsTimeZone(): string {
  const configured = process.env.NEXT_PUBLIC_ANALYTICS_TIME_ZONE;
  if (isSupportedTimeZone(configured)) return configured;
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isSupportedTimeZone(zone) ? zone : "UTC";
  } catch {
    return "UTC";
  }
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    // An unsupported zone (unknown, or a UTC offset) is read as UTC, as the
    // report queries do, rather than crashing analytics.
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: isSupportedTimeZone(timeZone) ? timeZone : "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** "YYYY-MM-DD" of an instant in the analytics time zone. */
export function toAnalyticsDateKey(
  instant: Date | string,
  timeZone: string = getAnalyticsTimeZone()
): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  const parts = getFormatter(timeZone).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Parses "YYYY-MM-DD" into a local-midnight Date for calendar arithmetic. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Today in the analytics time zone, as a local-midnight Date. */
export function analyticsToday(now: Date = new Date()): Date {
  return parseDateKey(toAnalyticsDateKey(now));
}
