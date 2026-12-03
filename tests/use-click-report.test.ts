import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { describeLoadError, isTooLargeError, rangeIncludesToday, REPORT_TOO_LARGE_TEXT } from "@/hooks/useClickReport";

describe("load errors", () => {
  it("turns a statement timeout, directly or through the public API, into the friendly text", () => {
    expect(isTooLargeError({ code: "57014", message: "canceling statement due to statement timeout" })).toBe(true);
    expect(isTooLargeError(Object.assign(new Error("x"), { code: "REPORT_TOO_LARGE" }))).toBe(true);
    expect(describeLoadError({ code: "57014" })).toBe(REPORT_TOO_LARGE_TEXT);
    expect(REPORT_TOO_LARGE_TEXT).toBe("This view covers too many clicks to filter at once. Try a shorter date range.");
  });

  it("explains a lost connection and a locked report", () => {
    expect(describeLoadError(new TypeError("Failed to fetch"))).toMatch(/could not be reached/);
    expect(describeLoadError(Object.assign(new Error("Failed to load report (401)"), { status: 401 }))).toMatch(/password/);
  });

  it("explains a rate limit and hides bare HTTP statuses", () => {
    expect(describeLoadError(Object.assign(new Error("Failed to load report (429)"), { status: 429 }))).toMatch(/Wait a minute/);
    expect(describeLoadError(Object.assign(new Error("Failed to load report (500)"), { status: 500 }))).toBe(
      "Something went wrong while loading. Try again."
    );
  });
});

describe("live ranges", () => {
  const now = new Date("2026-12-02T20:00:00Z"); // 3 Dec in India
  it("is live when the range reaches today in the report's zone", () => {
    expect(rangeIncludesToday(null, "Asia/Kolkata", now)).toBe(true);
    expect(rangeIncludesToday("2026-12-03", "Asia/Kolkata", now)).toBe(true);
    expect(rangeIncludesToday("2026-12-02", "Asia/Kolkata", now)).toBe(false);
    expect(rangeIncludesToday("2026-12-02", "UTC", now)).toBe(true);
  });
});
