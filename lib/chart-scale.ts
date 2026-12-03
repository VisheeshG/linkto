/**
 * Pure maths behind components/charts: day arithmetic, bucketing long ranges,
 * round axis ticks, label thinning and the band layout. No React, no DOM, so
 * all of it is unit-tested (tests/chart-scale.test.ts).
 */

import { formatCompact, formatNumber } from "@/lib/format";

/** One day of a continuous series. `date` is "YYYY-MM-DD". */
export type DailyPoint = { date: string; value: number };

export type BucketUnit = "day" | "week" | "month";

/** A run of consecutive days drawn as one mark. */
export type Bucket = {
  /** First day in the bucket, "YYYY-MM-DD". */
  start: string;
  /** Last day in the bucket (same as `start` for a day). */
  end: string;
  value: number;
  /** How many days the bucket covers. */
  days: number;
  /** A week shorter than 7 days or a month that is cut off by the range. */
  partial: boolean;
};

const DAY_MS = 86_400_000;
/** Guard against a typo such as year 0202 allocating millions of rows. */
const MAX_DAYS = 36_600;

/* ------------------------------------------------------------------ */
/* Days                                                                 */
/* ------------------------------------------------------------------ */

/** UTC midnight of a "YYYY-MM-DD" key in ms, or NaN when it is not a real day. */
export function dayToMs(key: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return NaN;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  // Rejects 2026-02-31, which Date would silently roll into March.
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) {
    return NaN;
  }
  return ms;
}

export function msToDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isDateKey(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(dayToMs(value));
}

/** "2026-01-31" + 1 → "2026-02-01". Calendar days, no time zones involved. */
export function addDays(key: string, amount: number): string {
  const ms = dayToMs(key);
  if (Number.isNaN(ms)) return key;
  return msToDay(ms + Math.round(amount) * DAY_MS);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function diffDays(from: string, to: string): number {
  return Math.round((dayToMs(to) - dayToMs(from)) / DAY_MS);
}

/** Counts cannot be negative or NaN; anything else becomes 0. */
export function sanitizeValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Turns a sparse series (only the days that had activity, in any order) into
 * a continuous one with a zero for every quiet day.
 *
 * Accepts report rows shaped `{ date, clicks }` as well as `{ date, value }`.
 * Pass `null` for `startDate` ("all time") to start at the first day that has
 * data, and `null` for `endDate` to stop at the last one. Days outside the
 * range and rows with an unreadable date are ignored; duplicate days add up.
 */
export function fillDailySeries(
  series: readonly { date: string; clicks?: number | null; value?: number | null }[],
  startDate?: string | null,
  endDate?: string | null
): DailyPoint[] {
  const byDay = new Map<string, number>();
  let first: string | null = null;
  let last: string | null = null;
  for (const row of series) {
    if (!row || !isDateKey(row.date)) continue;
    const amount = sanitizeValue(row.value ?? row.clicks);
    byDay.set(row.date, (byDay.get(row.date) ?? 0) + amount);
    if (first === null || row.date < first) first = row.date;
    if (last === null || row.date > last) last = row.date;
  }

  const start = startDate && isDateKey(startDate) ? startDate : first;
  const end = endDate && isDateKey(endDate) ? endDate : last;
  if (!start || !end || start > end) return [];

  const days = Math.min(diffDays(start, end) + 1, MAX_DAYS);
  const startMs = dayToMs(start);
  const filled: DailyPoint[] = new Array(days);
  for (let i = 0; i < days; i += 1) {
    const date = msToDay(startMs + i * DAY_MS);
    filled[i] = { date, value: byDay.get(date) ?? 0 };
  }
  return filled;
}

/* ------------------------------------------------------------------ */
/* Bucketing                                                            */
/* ------------------------------------------------------------------ */

/** Up to this many days are drawn one mark per day. */
export const MAX_DAILY_POINTS = 62;
/** Up to this many days are drawn as 7-day buckets; beyond it, by month. */
export const MAX_WEEKLY_DAYS = 400;
/** Up to this many buckets are drawn as columns; beyond it, as a line. */
export const MAX_COLUMN_BUCKETS = 45;

export function chooseBucketUnit(dayCount: number): BucketUnit {
  if (dayCount <= MAX_DAILY_POINTS) return "day";
  if (dayCount <= MAX_WEEKLY_DAYS) return "week";
  return "month";
}

function lastDayOfMonth(key: string): string {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  return msToDay(Date.UTC(y, m, 0));
}

/**
 * Groups a continuous daily series so a long range stays readable.
 *
 * - day: one bucket per day.
 * - week: 7-day buckets counted back from the last day, so the most recent
 *   bucket is always a full week and only the first one can be short. (A short
 *   bucket at the end would read as a drop that is not in the data.)
 * - month: calendar months. The first and last are marked `partial` when the
 *   range cuts them off.
 */
export function bucketSeries(
  data: readonly DailyPoint[],
  unit: BucketUnit = chooseBucketUnit(data.length)
): { unit: BucketUnit; buckets: Bucket[] } {
  const days = data.filter((point) => point && isDateKey(point.date));
  if (days.length === 0) return { unit, buckets: [] };

  if (unit === "day") {
    return {
      unit,
      buckets: days.map((point) => ({
        start: point.date,
        end: point.date,
        value: sanitizeValue(point.value),
        days: 1,
        partial: false,
      })),
    };
  }

  const buckets: Bucket[] = [];
  const push = (from: number, to: number, partial: boolean) => {
    let value = 0;
    for (let i = from; i < to; i += 1) value += sanitizeValue(days[i].value);
    buckets.push({
      start: days[from].date,
      end: days[to - 1].date,
      value,
      days: to - from,
      partial,
    });
  };

  if (unit === "week") {
    const head = days.length % 7;
    if (head > 0) push(0, head, true);
    for (let i = head; i < days.length; i += 7) push(i, i + 7, false);
    return { unit, buckets };
  }

  let from = 0;
  for (let i = 1; i <= days.length; i += 1) {
    if (i === days.length || days[i].date.slice(0, 7) !== days[from].date.slice(0, 7)) {
      const startsOnFirst = days[from].date.endsWith("-01");
      const endsOnLast = days[i - 1].date === lastDayOfMonth(days[i - 1].date);
      push(from, i, !(startsOnFirst && endsOnLast));
      from = i;
    }
  }
  return { unit, buckets };
}

/** Total, largest bucket and covered range, for captions and labels. */
export function summarizeBuckets(buckets: readonly Bucket[]): {
  total: number;
  peak: Bucket | null;
  start: string | null;
  end: string | null;
} {
  let total = 0;
  let peak: Bucket | null = null;
  for (const bucket of buckets) {
    total += bucket.value;
    if (bucket.value > 0 && (!peak || bucket.value > peak.value)) peak = bucket;
  }
  return {
    total,
    peak,
    start: buckets[0]?.start ?? null,
    end: buckets[buckets.length - 1]?.end ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Axis ticks                                                           */
/* ------------------------------------------------------------------ */

const TICK_STEPS = [1, 2, 2.5, 5];

/**
 * Round y-axis ticks from 0 that cover `max`: always 3 to 5 of them, on steps
 * of 1, 2, 2.5 or 5 × 10ⁿ. Counts get whole-number ticks (`integer`, the
 * default), so a chart whose largest value is 1 reads 0 / 1 / 2 rather than
 * 0 / 0.5 / 1.
 */
export function niceTicks(max: number, options: { integer?: boolean } = {}): number[] {
  const integer = options.integer ?? true;
  const top = Number.isFinite(max) && max > 0 ? max : 0;
  if (top === 0) return integer ? [0, 1, 2] : [0, 0.5, 1];

  const maxIntervals = 4;
  let exponent = Math.floor(Math.log10(top / maxIntervals)) - 1;
  if (integer) exponent = Math.max(exponent, 0);
  for (let guard = 0; guard < 400; guard += 1, exponent += 1) {
    for (const base of TICK_STEPS) {
      const step = base * 10 ** exponent;
      if (integer && !Number.isInteger(step)) continue;
      // The epsilon keeps 0.3 / 0.1 from counting as 3.0000000000000004 steps.
      const needed = Math.ceil(top / step - 1e-9);
      if (needed > maxIntervals) continue;
      const intervals = Math.max(needed, 2);
      const precision = Math.max(0, -exponent + 1);
      return Array.from({ length: intervals + 1 }, (_, i) =>
        Number((i * step).toFixed(precision))
      );
    }
  }
  return [0, top / 2, top];
}

/**
 * Tick labels in one style per axis: full numbers while the axis stays under
 * 10,000 ("0", "2,500", "5,000"), compact once it reaches it ("0", "10K",
 * "2.5L", "1Cr").
 */
export function formatTicks(ticks: readonly number[]): string[] {
  const top = ticks.length ? ticks[ticks.length - 1] : 0;
  const format = top >= 10_000 ? formatCompact : formatNumber;
  return ticks.map((tick) => format(tick));
}

/* ------------------------------------------------------------------ */
/* Layout                                                               */
/* ------------------------------------------------------------------ */

/**
 * Rough width of a label in px, erring on the wide side so thinned labels
 * never touch. Good for the short Latin strings an axis carries.
 */
export function estimateTextWidth(text: string, fontSize = 11): number {
  let em = 0;
  for (const char of text) {
    if (/[MWmw@%]/.test(char)) em += 0.86;
    else if (/[A-Z]/.test(char)) em += 0.7;
    else if (/[0-9]/.test(char)) em += 0.63;
    else if (/[\s.,:;'’|il]/.test(char)) em += 0.32;
    else em += 0.58;
  }
  return Math.ceil(em * fontSize);
}

/**
 * Picks which x labels to draw so none collide. The first and the last label
 * are always kept; in between, every n-th label for the smallest n that leaves
 * `gap` px between neighbours. Labels are centred on their mark and nudged
 * inward at the edges so they stay inside `[min, max]`.
 *
 * Returns the kept indices with the left edge of each label.
 */
export function thinLabels(
  labels: readonly { center: number; width: number }[],
  bounds: { min: number; max: number; gap?: number }
): { index: number; left: number }[] {
  const count = labels.length;
  if (count === 0) return [];
  const gap = bounds.gap ?? 12;
  const leftOf = (i: number) => {
    const { center, width } = labels[i];
    const highest = Math.max(bounds.min, bounds.max - width);
    return Math.min(Math.max(center - width / 2, bounds.min), highest);
  };
  const place = (index: number) => ({ index, left: leftOf(index) });
  const clear = (a: number, b: number) => leftOf(a) + labels[a].width + gap <= leftOf(b);

  if (count === 1) return [place(0)];
  const last = count - 1;
  if (!clear(0, last)) return [place(0)];

  for (let stride = 1; stride < count; stride += 1) {
    const picked: number[] = [];
    for (let i = 0; i < last; i += stride) picked.push(i);
    // The last label always wins: drop inner labels that would touch it.
    while (picked.length > 1 && !clear(picked[picked.length - 1], last)) picked.pop();
    picked.push(last);
    let fits = true;
    for (let i = 1; i < picked.length && fits; i += 1) fits = clear(picked[i - 1], picked[i]);
    if (fits) return picked.map(place);
  }
  return [place(0), place(last)];
}

/** Maps a value in `[0, domainMax]` to a pixel offset in `[0, rangePx]`. */
export function scaleLinear(domainMax: number, rangePx: number): (value: number) => number {
  const top = Number.isFinite(domainMax) && domainMax > 0 ? domainMax : 1;
  return (value: number) => (Math.min(Math.max(sanitizeValue(value), 0), top) / top) * rangePx;
}

export type BandLayout = {
  /** Width of one slot (mark plus the air around it). */
  step: number;
  /** Width of the mark itself: never wider than `maxBar`, never touching. */
  barWidth: number;
  /** Centre of slot `index`. */
  center: (index: number) => number;
  /** Slot under an x position, clamped to the first and last slot. */
  indexAt: (x: number) => number;
};

/**
 * Evenly divides `width` into `count` slots. Marks are capped at `maxBar`
 * (24px) so a 3-bar chart does not turn into three slabs, and keep a `gap`
 * (2px) of surface between neighbours when the slots get tight.
 */
export function bandLayout(
  count: number,
  width: number,
  options: { maxBar?: number; gap?: number; minBar?: number } = {}
): BandLayout {
  const { maxBar = 24, gap = 2, minBar = 1 } = options;
  const slots = Math.max(1, Math.floor(count));
  const usable = Math.max(0, width);
  const step = usable / slots;
  const barWidth = Math.min(maxBar, Math.max(minBar, step - gap));
  return {
    step,
    barWidth,
    center: (index: number) => (index + 0.5) * step,
    indexAt: (x: number) => {
      if (step <= 0 || !Number.isFinite(x)) return 0;
      return Math.min(slots - 1, Math.max(0, Math.floor(x / step)));
    },
  };
}
