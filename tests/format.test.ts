import { describe, expect, it } from "vitest";
import {
  formatCompact,
  formatCount,
  formatDay,
  formatDayRange,
  formatMonth,
  formatNumber,
  formatShare,
  nounFor,
} from "@/lib/format";

describe("formatShare", () => {
  it("rounds to whole percents", () => {
    expect(formatShare(12, 100)).toBe("12%");
    expect(formatShare(1, 3)).toBe("33%");
    expect(formatShare(100, 100)).toBe("100%");
    expect(formatShare(150, 100)).toBe("150%");
  });

  it("never prints a bare 0% when there is nothing to divide by", () => {
    expect(formatShare(0, 0)).toBe("—");
    expect(formatShare(5, 0)).toBe("—");
    expect(formatShare(5, -1)).toBe("—");
    expect(formatShare(NaN, 10)).toBe("—");
    expect(formatShare(5, NaN)).toBe("—");
  });

  it("is honest about slivers and near-wholes", () => {
    expect(formatShare(0, 100)).toBe("0%");
    expect(formatShare(1, 1000)).toBe("<1%");
    expect(formatShare(999, 1000)).toBe(">99%");
    expect(formatShare(995, 1000)).toBe("100%");
  });

  it("keeps one decimal under 10% for conversion rates", () => {
    expect(formatShare(91, 1000, { precise: true })).toBe("9.1%");
    expect(formatShare(50, 1000, { precise: true })).toBe("5%");
    expect(formatShare(620, 1000, { precise: true })).toBe("62%");
    expect(formatShare(1, 100000, { precise: true })).toBe("<0.1%");
    expect(formatShare(0, 0, { precise: true })).toBe("—");
  });
});

describe("counts", () => {
  it("drops the plural s for exactly one", () => {
    expect(formatCount(1, "clicks")).toBe("1 click");
    expect(formatCount(0, "clicks")).toBe("0 clicks");
    expect(formatCount(1234567, "clicks")).toBe("12,34,567 clicks");
    expect(nounFor(1, "purchases")).toBe("purchase");
    expect(nounFor(1, "access")).toBe("access");
    expect(nounFor(2, "days")).toBe("days");
    expect(formatCount(1500, "visits", formatCompact)).toBe("1.5K visits");
  });

  it("groups digits the Indian way", () => {
    expect(formatNumber(123456789)).toBe("12,34,56,789");
  });
});

describe("dates", () => {
  it("prints a day without relying on a time zone", () => {
    expect(formatDay("2026-11-30")).toBe("30 Nov 2026");
    expect(formatDay("2026-01-05", { year: false })).toBe("5 Jan");
    expect(formatDay("2026-11-30", { weekday: true })).toBe("Mon, 30 Nov 2026");
    expect(formatDay("2024-02-29", { weekday: true, year: false })).toBe("Thu, 29 Feb");
    expect(formatDay("garbage")).toBe("garbage");
  });

  it("prints a month", () => {
    expect(formatMonth("2026-11-30")).toBe("Nov 2026");
    expect(formatMonth("2026-01-01", { year: false })).toBe("Jan");
  });

  it("does not repeat what both ends of a range share", () => {
    expect(formatDayRange("2026-10-12", "2026-11-08")).toBe("12 Oct – 8 Nov 2026");
    expect(formatDayRange("2026-11-01", "2026-11-30")).toBe("1 – 30 Nov 2026");
    expect(formatDayRange("2025-12-28", "2026-01-03")).toBe("28 Dec 2025 – 3 Jan 2026");
    expect(formatDayRange("2026-11-30", "2026-11-30")).toBe("30 Nov 2026");
    expect(formatDayRange("", "2026-11-30")).toBe(" – 2026-11-30");
  });
});
