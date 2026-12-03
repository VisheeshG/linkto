import { describe, expect, it, vi } from "vitest";
import { getAnalyticsTimeZone, isSupportedTimeZone } from "@/lib/analytics-time";

describe("isSupportedTimeZone", () => {
  it("accepts IANA names in any case, their aliases and UTC", () => {
    for (const zone of [
      "UTC",
      "utc",
      "Etc/UTC",
      "GMT",
      "Asia/Kolkata",
      "asia/kolkata",
      "Asia/Calcutta",
      "Asia/Kathmandu",
      "America/Argentina/Buenos_Aires",
      "America/Port-au-Prince",
      "Etc/GMT+5",
      "Etc/GMT-14",
      "EST5EDT",
      "Europe/Kyiv",
    ]) {
      expect(isSupportedTimeZone(zone), zone).toBe(true);
    }
  });

  it("accepts every zone the runtime lists", () => {
    const zones = Intl.supportedValuesOf("timeZone");
    expect(zones.length).toBeGreaterThan(300);
    expect(zones.filter((zone) => !isSupportedTimeZone(zone))).toEqual([]);
  });

  it("refuses UTC offsets, which Postgres reads with the sign inverted, and anything unknown", () => {
    for (const zone of ["+05:30", "-08:00", "+0530", "+05", "-00:00", "Mars/Olympus", "", " UTC", "Asia/Kolkata; drop", "x".repeat(65)]) {
      expect(isSupportedTimeZone(zone), zone).toBe(false);
    }
    expect(isSupportedTimeZone(null)).toBe(false);
    expect(isSupportedTimeZone(undefined)).toBe(false);
  });

  it("getAnalyticsTimeZone falls back to UTC for an offset", () => {
    vi.stubEnv("NEXT_PUBLIC_ANALYTICS_TIME_ZONE", "+05:30");
    try {
      expect(getAnalyticsTimeZone()).not.toBe("+05:30");
      vi.stubEnv("NEXT_PUBLIC_ANALYTICS_TIME_ZONE", "Asia/Kolkata");
      expect(getAnalyticsTimeZone()).toBe("Asia/Kolkata");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
