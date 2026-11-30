import { describe, expect, it } from "vitest";
import {
  addDays,
  bandLayout,
  bucketSeries,
  chooseBucketUnit,
  dayToMs,
  diffDays,
  estimateTextWidth,
  fillDailySeries,
  formatTicks,
  isDateKey,
  niceTicks,
  sanitizeValue,
  scaleLinear,
  summarizeBuckets,
  thinLabels,
  type DailyPoint,
} from "@/lib/chart-scale";

/** `count` consecutive days from `start`, each with `value(i)`. */
function days(start: string, count: number, value: (i: number) => number = () => 1): DailyPoint[] {
  return Array.from({ length: count }, (_, i) => ({ date: addDays(start, i), value: value(i) }));
}

describe("day arithmetic", () => {
  it("adds days across month, year and leap-day boundaries", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-11-30", 0)).toBe("2026-11-30");
  });

  it("counts whole days between two keys", () => {
    expect(diffDays("2026-11-01", "2026-11-30")).toBe(29);
    expect(diffDays("2026-11-30", "2026-11-01")).toBe(-29);
    expect(diffDays("2025-10-27", "2026-11-30")).toBe(399);
  });

  it("rejects strings that are not real days", () => {
    expect(isDateKey("2026-11-30")).toBe(true);
    expect(isDateKey("2026-02-31")).toBe(false);
    expect(isDateKey("2026-13-01")).toBe(false);
    expect(isDateKey("30/11/2026")).toBe(false);
    expect(isDateKey("")).toBe(false);
    expect(isDateKey(null)).toBe(false);
    expect(Number.isNaN(dayToMs("nope"))).toBe(true);
  });

  it("treats NaN, negative and non-numeric values as zero", () => {
    expect(sanitizeValue(12)).toBe(12);
    expect(sanitizeValue(NaN)).toBe(0);
    expect(sanitizeValue(-5)).toBe(0);
    expect(sanitizeValue(Infinity)).toBe(0);
    expect(sanitizeValue("7")).toBe(0);
    expect(sanitizeValue(undefined)).toBe(0);
  });
});

describe("fillDailySeries", () => {
  it("fills quiet days with zero across the requested range", () => {
    const filled = fillDailySeries(
      [
        { date: "2026-11-03", clicks: 5 },
        { date: "2026-11-01", clicks: 2 },
      ],
      "2026-11-01",
      "2026-11-05"
    );
    expect(filled).toEqual([
      { date: "2026-11-01", value: 2 },
      { date: "2026-11-02", value: 0 },
      { date: "2026-11-03", value: 5 },
      { date: "2026-11-04", value: 0 },
      { date: "2026-11-05", value: 0 },
    ]);
  });

  it("accepts { date, value } rows and adds up duplicate days", () => {
    const filled = fillDailySeries(
      [
        { date: "2026-11-01", value: 2 },
        { date: "2026-11-01", value: 3 },
      ],
      "2026-11-01",
      "2026-11-01"
    );
    expect(filled).toEqual([{ date: "2026-11-01", value: 5 }]);
  });

  it("uses the data's own first and last day when the range is open (all time)", () => {
    const filled = fillDailySeries(
      [
        { date: "2026-10-30", clicks: 1 },
        { date: "2026-11-02", clicks: 4 },
      ],
      null,
      null
    );
    expect(filled.map((p) => p.date)).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
    expect(filled.map((p) => p.value)).toEqual([1, 0, 0, 4]);
  });

  it("extends an open start to a fixed end", () => {
    const filled = fillDailySeries([{ date: "2026-11-28", clicks: 1 }], null, "2026-11-30");
    expect(filled.map((p) => p.date)).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
  });

  it("ignores rows outside the range, bad dates and bad values", () => {
    const filled = fillDailySeries(
      [
        { date: "2026-10-31", clicks: 99 },
        { date: "garbage", clicks: 99 },
        { date: "2026-11-01", clicks: NaN },
        { date: "2026-11-02", clicks: -4 },
        { date: "2026-11-02", clicks: 6 },
      ],
      "2026-11-01",
      "2026-11-02"
    );
    expect(filled).toEqual([
      { date: "2026-11-01", value: 0 },
      { date: "2026-11-02", value: 6 },
    ]);
  });

  it("returns nothing for an empty open range or a reversed range", () => {
    expect(fillDailySeries([], null, null)).toEqual([]);
    expect(fillDailySeries([{ date: "2026-11-01", clicks: 1 }], "2026-11-05", "2026-11-01")).toEqual([]);
  });

  it("gives a zero row per day for an empty series with a fixed range", () => {
    expect(fillDailySeries([], "2026-11-01", "2026-11-03")).toHaveLength(3);
  });

  it("caps a runaway range instead of allocating millions of rows", () => {
    expect(fillDailySeries([], "0202-01-01", "2026-11-30").length).toBe(36_600);
  });
});

describe("bucketing", () => {
  it("picks day, week or month from the number of days", () => {
    expect(chooseBucketUnit(1)).toBe("day");
    expect(chooseBucketUnit(62)).toBe("day");
    expect(chooseBucketUnit(63)).toBe("week");
    expect(chooseBucketUnit(400)).toBe("week");
    expect(chooseBucketUnit(401)).toBe("month");
  });

  it("keeps one bucket per day for short ranges", () => {
    const { unit, buckets } = bucketSeries(days("2026-11-01", 30, (i) => i));
    expect(unit).toBe("day");
    expect(buckets).toHaveLength(30);
    expect(buckets[4]).toEqual({ start: "2026-11-05", end: "2026-11-05", value: 4, days: 1, partial: false });
  });

  it("groups 90 days into 7-day buckets that end on the last day", () => {
    const { unit, buckets } = bucketSeries(days("2026-09-02", 90));
    expect(unit).toBe("week");
    // 90 = 6 + 12 × 7: only the first bucket is short.
    expect(buckets).toHaveLength(13);
    expect(buckets[0]).toMatchObject({ start: "2026-09-02", end: "2026-09-07", days: 6, value: 6, partial: true });
    expect(buckets.slice(1).every((b) => b.days === 7 && b.value === 7 && !b.partial)).toBe(true);
    expect(buckets[12]).toMatchObject({ start: "2026-11-24", end: "2026-11-30" });
  });

  it("has no short bucket when the days divide evenly into weeks", () => {
    const { buckets } = bucketSeries(days("2026-01-01", 70));
    expect(buckets).toHaveLength(10);
    expect(buckets.some((b) => b.partial)).toBe(false);
  });

  it("groups more than 400 days into calendar months and marks cut-off months", () => {
    // 2025-10-15 … 2026-11-30 is 412 days.
    const series = days("2025-10-15", 412);
    expect(series[series.length - 1].date).toBe("2026-11-30");
    const { unit, buckets } = bucketSeries(series);
    expect(unit).toBe("month");
    expect(buckets).toHaveLength(14);
    expect(buckets[0]).toEqual({ start: "2025-10-15", end: "2025-10-31", value: 17, days: 17, partial: true });
    expect(buckets[1]).toEqual({ start: "2025-11-01", end: "2025-11-30", value: 30, days: 30, partial: false });
    expect(buckets[4]).toMatchObject({ start: "2026-02-01", end: "2026-02-28", days: 28, partial: false });
    expect(buckets[13]).toMatchObject({ start: "2026-11-01", end: "2026-11-30", partial: false });
  });

  it("marks the last month partial when the range stops mid-month", () => {
    const { buckets } = bucketSeries(days("2025-01-01", 410));
    const last = buckets[buckets.length - 1];
    expect(last.start).toBe("2026-02-01");
    expect(last.end).toBe("2026-02-14");
    expect(last.partial).toBe(true);
    expect(buckets[0].partial).toBe(false);
  });

  it("never loses or invents a value", () => {
    for (const count of [1, 7, 30, 62, 63, 90, 365, 400, 401, 800]) {
      const series = days("2024-01-01", count, (i) => (i * 37) % 11);
      const expected = series.reduce((sum, p) => sum + p.value, 0);
      const { buckets } = bucketSeries(series);
      expect(buckets.reduce((sum, b) => sum + b.value, 0)).toBe(expected);
      expect(buckets.reduce((sum, b) => sum + b.days, 0)).toBe(count);
    }
  });

  it("cleans bad values and skips bad dates", () => {
    const { buckets } = bucketSeries([
      { date: "2026-11-01", value: NaN },
      { date: "oops", value: 5 },
      { date: "2026-11-02", value: -3 },
      { date: "2026-11-03", value: 4 },
    ]);
    expect(buckets.map((b) => b.value)).toEqual([0, 0, 4]);
  });

  it("handles an empty series and a forced unit", () => {
    expect(bucketSeries([])).toEqual({ unit: "day", buckets: [] });
    expect(bucketSeries(days("2026-11-01", 14), "week").buckets).toHaveLength(2);
  });

  it("summarises total, peak and range", () => {
    const { buckets } = bucketSeries(days("2026-11-01", 5, (i) => [3, 9, 0, 9, 1][i]));
    const summary = summarizeBuckets(buckets);
    expect(summary.total).toBe(22);
    // The first of two equal peaks.
    expect(summary.peak?.start).toBe("2026-11-02");
    expect(summary.start).toBe("2026-11-01");
    expect(summary.end).toBe("2026-11-05");
    expect(summarizeBuckets(bucketSeries(days("2026-11-01", 3, () => 0)).buckets).peak).toBeNull();
    expect(summarizeBuckets([])).toEqual({ total: 0, peak: null, start: null, end: null });
  });
});

describe("niceTicks", () => {
  it("returns 3 to 5 round ticks from zero that cover the maximum", () => {
    const cases = [1, 2, 3, 4, 5, 7, 9, 10, 11, 37, 99, 100, 101, 250, 999, 1000, 1234, 9999, 10000, 45000, 123456789, 5e9];
    for (const max of cases) {
      const ticks = niceTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.length).toBeGreaterThanOrEqual(3);
      expect(ticks.length).toBeLessThanOrEqual(5);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      expect(ticks.every((t) => Number.isInteger(t))).toBe(true);
      const step = ticks[1];
      expect(ticks.every((t, i) => t === step * i)).toBe(true);
      // The step is 1, 2, 2.5 or 5 times a power of ten.
      const mantissa = step / 10 ** Math.floor(Math.log10(step));
      expect([1, 2, 2.5, 5]).toContain(Number(mantissa.toFixed(6)));
    }
  });

  it("picks the expected steps", () => {
    expect(niceTicks(1)).toEqual([0, 1, 2]);
    expect(niceTicks(3)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(100)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(101)).toEqual([0, 50, 100, 150]);
    expect(niceTicks(1234)).toEqual([0, 500, 1000, 1500]);
    expect(niceTicks(123456789)).toEqual([0, 50_000_000, 100_000_000, 150_000_000]);
  });

  it("copes with zero, negative and non-finite maxima", () => {
    expect(niceTicks(0)).toEqual([0, 1, 2]);
    expect(niceTicks(-10)).toEqual([0, 1, 2]);
    expect(niceTicks(NaN)).toEqual([0, 1, 2]);
    expect(niceTicks(Infinity)).toEqual([0, 1, 2]);
  });

  it("allows fractional steps when asked", () => {
    expect(niceTicks(0.3, { integer: false })).toEqual([0, 0.1, 0.2, 0.3]);
    expect(niceTicks(1, { integer: false })).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
});

describe("formatTicks", () => {
  it("prints full numbers while the axis stays under 10,000", () => {
    expect(formatTicks([0, 2500, 5000, 7500])).toEqual(["0", "2,500", "5,000", "7,500"]);
  });

  it("switches the whole axis to compact once it reaches 10,000", () => {
    expect(formatTicks([0, 2500, 5000, 7500, 10000])).toEqual(["0", "2.5K", "5K", "7.5K", "10K"]);
    expect(formatTicks([0, 250000, 500000])).toEqual(["0", "2.5L", "5L"]);
    expect(formatTicks(niceTicks(123456789))).toEqual(["0", "5Cr", "10Cr", "15Cr"]);
  });
});

describe("thinLabels", () => {
  const evenly = (count: number, width: number, labelWidth: number) =>
    Array.from({ length: count }, (_, i) => ({ center: ((i + 0.5) * width) / count, width: labelWidth }));

  const noOverlap = (
    labels: { center: number; width: number }[],
    kept: { index: number; left: number }[],
    gap: number
  ) =>
    kept.every((label, i) => i === 0 || kept[i - 1].left + labels[kept[i - 1].index].width + gap <= label.left);

  it("keeps every label when they all fit", () => {
    const labels = evenly(7, 700, 40);
    expect(thinLabels(labels, { min: 0, max: 700 }).map((l) => l.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("always keeps the first and last and never lets labels touch", () => {
    for (const [count, width] of [
      [30, 300],
      [30, 600],
      [45, 280],
      [58, 320],
      [62, 1100],
      [13, 260],
      [2, 200],
      [400, 500],
    ] as const) {
      const labels = evenly(count, width, 42);
      const kept = thinLabels(labels, { min: 0, max: width, gap: 12 });
      expect(kept[0].index).toBe(0);
      expect(kept[kept.length - 1].index).toBe(count - 1);
      expect(noOverlap(labels, kept, 12)).toBe(true);
      expect(kept.every((l) => l.left >= 0 && l.left + 42 <= width)).toBe(true);
    }
  });

  it("spaces the kept labels evenly, apart from the last", () => {
    const labels = evenly(30, 600, 42);
    const kept = thinLabels(labels, { min: 0, max: 600, gap: 12 }).map((l) => l.index);
    const inner = kept.slice(0, -1);
    const stride = inner[1] - inner[0];
    expect(inner.every((index, i) => index === i * stride)).toBe(true);
  });

  it("nudges edge labels inside the bounds", () => {
    const kept = thinLabels(
      [
        { center: 5, width: 40 },
        { center: 295, width: 40 },
      ],
      { min: 0, max: 300 }
    );
    expect(kept).toEqual([
      { index: 0, left: 0 },
      { index: 1, left: 260 },
    ]);
  });

  it("falls back to the first label when even two do not fit", () => {
    const labels = evenly(5, 60, 42);
    expect(thinLabels(labels, { min: 0, max: 60 }).map((l) => l.index)).toEqual([0]);
  });

  it("handles zero and one label", () => {
    expect(thinLabels([], { min: 0, max: 100 })).toEqual([]);
    expect(thinLabels([{ center: 50, width: 40 }], { min: 0, max: 100 })).toEqual([{ index: 0, left: 30 }]);
  });
});

describe("scales", () => {
  it("maps values linearly and clamps to the domain", () => {
    const y = scaleLinear(200, 100);
    expect(y(0)).toBe(0);
    expect(y(50)).toBe(25);
    expect(y(200)).toBe(100);
    expect(y(500)).toBe(100);
    expect(y(-10)).toBe(0);
    expect(y(NaN)).toBe(0);
    expect(scaleLinear(0, 100)(5)).toBe(100);
  });

  it("caps columns at 24px and leaves air around them", () => {
    const band = bandLayout(3, 600);
    expect(band.step).toBe(200);
    expect(band.barWidth).toBe(24);
    expect(band.center(0)).toBe(100);
    expect(band.center(2)).toBe(500);
  });

  it("keeps a 2px gap between tight columns and never collapses them", () => {
    const tight = bandLayout(45, 270);
    expect(tight.step).toBe(6);
    expect(tight.barWidth).toBe(4);
    expect(bandLayout(400, 200).barWidth).toBe(1);
  });

  it("finds the slot under a pointer and clamps outside the plot", () => {
    const band = bandLayout(10, 100);
    expect(band.indexAt(0)).toBe(0);
    expect(band.indexAt(9.9)).toBe(0);
    expect(band.indexAt(10)).toBe(1);
    expect(band.indexAt(99)).toBe(9);
    expect(band.indexAt(-50)).toBe(0);
    expect(band.indexAt(1000)).toBe(9);
    expect(band.indexAt(NaN)).toBe(0);
    expect(bandLayout(0, 0).indexAt(5)).toBe(0);
  });

  it("estimates label widths on the generous side", () => {
    expect(estimateTextWidth("")).toBe(0);
    expect(estimateTextWidth("12 Nov")).toBeGreaterThan(30);
    expect(estimateTextWidth("12 Nov")).toBeLessThan(50);
    expect(estimateTextWidth("7,500")).toBeGreaterThanOrEqual(estimateTextWidth("750"));
  });
});
