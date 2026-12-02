import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => state.admin }));

describe("loadAuthorizedProject rate limit", () => {
  it("answers 429 with Retry-After once a visitor asks too often for one report", async () => {
    // No project has this slug: every allowed request ends in a 404.
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };
    state.admin = { from: () => query };
    const { loadAuthorizedProject, PUBLIC_REPORT_RATE_LIMIT } = await import("@/lib/public-project");
    const request = (ip: string) =>
      new Request("http://localhost/api/public/projects/x", { headers: { "x-real-ip": ip } });

    for (let i = 0; i < PUBLIC_REPORT_RATE_LIMIT; i += 1) {
      const result = await loadAuthorizedProject(request("203.0.113.7"), "x");
      expect(result.response?.status).toBe(404);
    }
    const limited = await loadAuthorizedProject(request("203.0.113.7"), "x");
    expect(limited.response?.status).toBe(429);
    expect(Number(limited.response?.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Another visitor, or the same visitor on another report, is not affected.
    expect((await loadAuthorizedProject(request("203.0.113.8"), "x")).response?.status).toBe(404);
    expect((await loadAuthorizedProject(request("203.0.113.7"), "y")).response?.status).toBe(404);
  });
});
