/** 12,34,567 (Indian digit grouping, used across the app). */
export function formatNumber(value: number): string {
  return value.toLocaleString("en-IN");
}

/** Compact form for tight spaces: 950, 12.4K, 1.2L, 3.4Cr. */
export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");
  if (abs >= 1e7) return `${trim(value / 1e7)}Cr`;
  if (abs >= 1e5) return `${trim(value / 1e5)}L`;
  if (abs >= 1e3) return `${trim(value / 1e3)}K`;
  return String(value);
}

/** "2h ago", "3d ago", or a short date for older values. */
export function formatRelative(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const seconds = Math.round((now - then) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: new Date(iso).getFullYear() === new Date(now).getFullYear() ? undefined : "numeric",
  });
}

/** Percentage with no decimals, safe for zero totals. */
export function formatPercent(part: number, total: number): string {
  if (!total) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

/**
 * Share of a whole for labels: "12%", "<1%" for a sliver, ">99%" when it is
 * not quite everything, and "—" when there is nothing to divide by.
 * `precise` keeps one decimal under 10% ("9.1%"), for conversion rates.
 */
export function formatShare(
  part: number,
  total: number,
  options: { precise?: boolean } = {}
): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return "—";
  if (part <= 0) return "0%";
  const pct = (part / total) * 100;
  if (options.precise && pct < 9.95) {
    if (pct < 0.05) return "<0.1%";
    return `${pct.toFixed(1).replace(/\.0$/, "")}%`;
  }
  if (pct < 0.5) return "<1%";
  if (pct > 99.5 && part < total) return ">99%";
  return `${Math.round(pct)}%`;
}

/** The noun that goes with a count: "click" for exactly 1, else "clicks". */
export function nounFor(value: number, pluralNoun: string): string {
  return value === 1 && /[^s]s$/i.test(pluralNoun) ? pluralNoun.slice(0, -1) : pluralNoun;
}

/** "1 click", "2 clicks", "12,34,567 clicks". */
export function formatCount(
  value: number,
  pluralNoun: string,
  format: (value: number) => string = formatNumber
): string {
  return `${format(value)} ${nounFor(value, pluralNoun)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function splitDateKey(key: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/**
 * A "YYYY-MM-DD" day as "12 Oct 2026". Pure string work (no Date, no time
 * zone), so the server and the browser always print the same text.
 */
export function formatDay(
  dateKey: string,
  options: { year?: boolean; weekday?: boolean } = {}
): string {
  const parts = splitDateKey(dateKey);
  if (!parts) return dateKey;
  const { y, m, d } = parts;
  let text = `${d} ${MONTHS[m - 1]}`;
  if (options.year !== false) text += ` ${y}`;
  if (options.weekday) {
    const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    text = `${WEEKDAYS[day]}, ${text}`;
  }
  return text;
}

/** "Nov 2026" for the month a "YYYY-MM-DD" (or "YYYY-MM") key falls in. */
export function formatMonth(dateKey: string, options: { year?: boolean } = {}): string {
  const match = /^(\d{4})-(\d{2})/.exec(dateKey);
  if (!match) return dateKey;
  const month = MONTHS[Number(match[2]) - 1] ?? match[2];
  return options.year === false ? month : `${month} ${match[1]}`;
}

/**
 * A span of days without repeating what the two ends share:
 * "12 Oct 2026", "1 – 30 Nov 2026", "12 Oct – 8 Nov 2026",
 * "28 Dec 2025 – 3 Jan 2026".
 */
export function formatDayRange(startKey: string, endKey: string): string {
  const a = splitDateKey(startKey);
  const b = splitDateKey(endKey);
  if (!a || !b) return startKey === endKey ? startKey : `${startKey} – ${endKey}`;
  if (startKey === endKey) return formatDay(endKey);
  if (a.y !== b.y) return `${formatDay(startKey)} – ${formatDay(endKey)}`;
  if (a.m !== b.m) return `${formatDay(startKey, { year: false })} – ${formatDay(endKey)}`;
  return `${a.d} – ${formatDay(endKey)}`;
}
