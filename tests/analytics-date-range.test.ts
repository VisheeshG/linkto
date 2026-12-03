import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  DATE_RANGE_PRESET_IDS,
  DATE_RANGE_PRESET_OPTIONS,
  getDateRangePresetLabel,
  isDateRangePreset,
  resolveDateRangePreset,
  validateCustomRange,
  type DateRangePreset,
} from "@/lib/analytics-date-range";
import type { LinkClick } from "@/lib/supabase";

const ZONE_VAR = "NEXT_PUBLIC_ANALYTICS_TIME_ZONE";
const originalZone = process.env[ZONE_VAR];

beforeAll(() => {
  process.env[ZONE_VAR] = "Asia/Kolkata";
});

afterAll(() => {
  if (originalZone === undefined) delete process.env[ZONE_VAR];
  else process.env[ZONE_VAR] = originalZone;
});

afterEach(() => {
  vi.useRealTimers();
});

/** Freezes the clock at an instant (UTC). */
function at(isoUtc: string) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(isoUtc));
}

const click = (clickedAt: string) => ({ clicked_at: clickedAt }) as LinkClick;

describe("date range presets", () => {
  it("lists the presets in display order and keeps the retired ids valid", () => {
    expect(DATE_RANGE_PRESET_OPTIONS.map((o) => o.label)).toEqual([
      "Today",
      "Yesterday",
      "Last 7 days",
      "Last 30 days",
      "This month",
      "Last month",
      "Last 90 days",
      "Year to date",
      "All time",
      "Custom range",
    ]);
    const listed = DATE_RANGE_PRESET_OPTIONS.map((o) => o.id);
    expect(listed).not.toContain("this_week");
    expect(listed).not.toContain("last_3_months");
    for (const id of ["this_week", "last_3_months", "all_time", "ytd", "custom", "last_7_days"]) {
      expect(isDateRangePreset(id)).toBe(true);
    }
    expect(isDateRangePreset("last_week")).toBe(false);
    expect(isDateRangePreset(undefined)).toBe(false);
    expect(new Set(DATE_RANGE_PRESET_IDS).size).toBe(12);
  });

  it("names every preset, including the retired ones", () => {
    expect(getDateRangePresetLabel("last_30_days")).toBe("Last 30 days");
    expect(getDateRangePresetLabel("ytd")).toBe("Year to date");
    expect(getDateRangePresetLabel("this_week")).toBe("This week");
    expect(getDateRangePresetLabel("last_3_months")).toBe("Last 3 months");
  });
});

describe("resolveDateRangePreset in Asia/Kolkata", () => {
  // Monday 30 Nov 2026, 15:00 IST.
  const NOON = "2026-11-30T09:30:00Z";
  const firstDate = "2025-08-14";

  const expected: Record<DateRangePreset, { startDate: string; endDate: string }> = {
    today: { startDate: "2026-11-30", endDate: "2026-11-30" },
    yesterday: { startDate: "2026-11-29", endDate: "2026-11-29" },
    last_7_days: { startDate: "2026-11-24", endDate: "2026-11-30" },
    last_30_days: { startDate: "2026-11-01", endDate: "2026-11-30" },
    this_month: { startDate: "2026-11-01", endDate: "2026-11-30" },
    last_month: { startDate: "2026-10-01", endDate: "2026-10-31" },
    last_90_days: { startDate: "2026-09-02", endDate: "2026-11-30" },
    ytd: { startDate: "2026-01-01", endDate: "2026-11-30" },
    all_time: { startDate: "2025-08-14", endDate: "2026-11-30" },
    // Monday to Sunday of the current week.
    this_week: { startDate: "2026-11-30", endDate: "2026-12-06" },
    last_3_months: { startDate: "2026-08-30", endDate: "2026-11-30" },
    custom: { startDate: "2026-11-30", endDate: "2026-12-06" },
  };

  for (const preset of Object.keys(expected) as DateRangePreset[]) {
    it(`resolves ${preset}`, () => {
      at(NOON);
      expect(resolveDateRangePreset(preset, { firstDate })).toEqual(expected[preset]);
    });
  }

  it("covers every preset id", () => {
    expect(Object.keys(expected).sort()).toEqual([...DATE_RANGE_PRESET_IDS].sort());
  });

  it("gives ranges of exactly 7, 30 and 90 days", () => {
    at(NOON);
    const length = (preset: DateRangePreset) => {
      const { startDate, endDate } = resolveDateRangePreset(preset, { firstDate });
      return (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
    };
    expect(length("last_7_days")).toBe(7);
    expect(length("last_30_days")).toBe(30);
    expect(length("last_90_days")).toBe(90);
  });

  it("uses the Kolkata calendar day, not the UTC one", () => {
    // 19:00 UTC on 30 Nov is already 00:30 on 1 Dec in India.
    at("2026-11-30T19:00:00Z");
    expect(resolveDateRangePreset("today")).toEqual({ startDate: "2026-12-01", endDate: "2026-12-01" });
    expect(resolveDateRangePreset("yesterday")).toEqual({ startDate: "2026-11-30", endDate: "2026-11-30" });
    expect(resolveDateRangePreset("this_month")).toEqual({ startDate: "2026-12-01", endDate: "2026-12-01" });
    expect(resolveDateRangePreset("last_month")).toEqual({ startDate: "2026-11-01", endDate: "2026-11-30" });
    // 18:00 UTC is 23:30 IST: still the 30th.
    at("2026-11-30T18:00:00Z");
    expect(resolveDateRangePreset("today")).toEqual({ startDate: "2026-11-30", endDate: "2026-11-30" });
  });

  it("handles year and leap-day boundaries", () => {
    at("2027-01-01T06:30:00Z");
    expect(resolveDateRangePreset("yesterday")).toEqual({ startDate: "2026-12-31", endDate: "2026-12-31" });
    expect(resolveDateRangePreset("last_month")).toEqual({ startDate: "2026-12-01", endDate: "2026-12-31" });
    expect(resolveDateRangePreset("ytd")).toEqual({ startDate: "2027-01-01", endDate: "2027-01-01" });
    expect(resolveDateRangePreset("last_7_days")).toEqual({ startDate: "2026-12-26", endDate: "2027-01-01" });
    at("2028-03-01T06:30:00Z");
    expect(resolveDateRangePreset("yesterday")).toEqual({ startDate: "2028-02-29", endDate: "2028-02-29" });
    expect(resolveDateRangePreset("last_month")).toEqual({ startDate: "2028-02-01", endDate: "2028-02-29" });
  });

  it("makes all time just today when there is no data, or the first date is unusable", () => {
    at(NOON);
    const today = { startDate: "2026-11-30", endDate: "2026-11-30" };
    expect(resolveDateRangePreset("all_time", { firstDate: null })).toEqual(today);
    expect(resolveDateRangePreset("all_time", {})).toEqual(today);
    expect(resolveDateRangePreset("all_time", { firstDate: "2027-01-01" })).toEqual(today);
    expect(resolveDateRangePreset("all_time", { firstDate: "not a date" })).toEqual(today);
    expect(resolveDateRangePreset("all_time")).toEqual(today);
  });

  it("still derives all time from an array of clicks", () => {
    at(NOON);
    // 20:00 UTC on 9 Nov is 01:30 on 10 Nov in India.
    const clicks = [click("2026-11-20T10:00:00Z"), click("2026-11-09T20:00:00Z"), click("2026-11-25T00:00:00Z")];
    expect(resolveDateRangePreset("all_time", clicks)).toEqual({ startDate: "2026-11-10", endDate: "2026-11-30" });
    expect(resolveDateRangePreset("all_time", [])).toEqual({ startDate: "2026-11-30", endDate: "2026-11-30" });
    expect(resolveDateRangePreset("last_7_days", clicks)).toEqual({ startDate: "2026-11-24", endDate: "2026-11-30" });
  });

  it("accepts an explicit today instead of the clock", () => {
    const today = new Date(2026, 2, 15);
    expect(resolveDateRangePreset("last_30_days", { today })).toEqual({
      startDate: "2026-02-14",
      endDate: "2026-03-15",
    });
    expect(resolveDateRangePreset("all_time", { today, firstDate: "2026-03-01" })).toEqual({
      startDate: "2026-03-01",
      endDate: "2026-03-15",
    });
  });
});

describe("validateCustomRange", () => {
  const limits = { minDate: "2026-01-10", maxDate: "2026-11-30" };

  it("accepts a range inside the limits, including a single day", () => {
    expect(validateCustomRange("2026-10-12", "2026-11-08", limits)).toBeNull();
    expect(validateCustomRange("2026-11-30", "2026-11-30", limits)).toBeNull();
    expect(validateCustomRange("2020-01-01", "2030-01-01")).toBeNull();
  });

  it("flags an end date before the start date", () => {
    expect(validateCustomRange("2026-11-08", "2026-10-12", limits)).toEqual({
      start: undefined,
      end: "End date is before the start date",
    });
  });

  it("flags dates outside the limits, naming the limit", () => {
    expect(validateCustomRange("2026-01-01", "2026-02-01", limits)?.start).toBe("Earliest is 10 Jan 2026");
    expect(validateCustomRange("2026-11-01", "2026-12-25", limits)?.end).toBe("Latest is 30 Nov 2026");
  });

  it("flags empty and half-typed fields", () => {
    expect(validateCustomRange("", "2026-11-08", limits)?.start).toBe("Enter a start date");
    expect(validateCustomRange("2026-11-08", "", limits)?.end).toBe("Enter an end date");
    expect(validateCustomRange("2026-11", "08/11/2026")).toEqual({
      start: "Enter a start date",
      end: "Enter an end date",
    });
  });
});
