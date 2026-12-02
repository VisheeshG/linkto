import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => state.admin }));

// No project has these slugs: every allowed request ends in a 404.
const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };

async function freshModule() {
  vi.resetModules();
  state.admin = { from: () => query };
  return import("@/lib/public-project");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("loadAuthorizedProject rate limit", () => {
  it("answers 429 with Retry-After once a visitor asks too often for one report", async () => {
    vi.stubEnv("VERCEL", "1");
    const { loadAuthorizedProject, PUBLIC_REPORT_RATE_LIMIT } = await freshModule();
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

  it("self-hosted without a trusted proxy, each forwarding header is its own bucket", async () => {
    const { loadAuthorizedProject, PUBLIC_REPORT_RATE_LIMIT } = await freshModule();
    // nginx in front sets X-Real-IP: one heavy reader only uses up their own bucket.
    const request = (ip: string) =>
      new Request("http://localhost/api/public/projects/x", { headers: { "x-real-ip": ip } });

    for (let i = 0; i < PUBLIC_REPORT_RATE_LIMIT; i += 1) {
      expect((await loadAuthorizedProject(request("49.36.1.1"), "x")).response?.status).toBe(404);
    }
    // Over the limit, many more times: none of it reaches the shared ceiling.
    for (let i = 0; i < 3000; i += 1) {
      expect((await loadAuthorizedProject(request("49.36.1.1"), "x")).response?.status).toBe(429);
    }
    expect((await loadAuthorizedProject(request("49.36.1.2"), "x")).response?.status).toBe(404);
    const forwarded = new Request("http://localhost/api/public/projects/x", {
      headers: { "x-forwarded-for": "198.51.100.1, 49.36.1.3" },
    });
    expect((await loadAuthorizedProject(forwarded, "x")).response?.status).toBe(404);
  });

  it("self-hosted without a trusted proxy, made-up headers never get past the per-report ceiling", async () => {
    const { loadAuthorizedProject, PUBLIC_REPORT_SHARED_RATE_LIMIT } = await freshModule();
    // A different made-up address on every request.
    const request = (i: number) =>
      new Request("http://localhost/api/public/projects/x", {
        headers:
          i % 2 === 0
            ? { "x-real-ip": `198.51.${(i >> 8) & 255}.${i & 255}` }
            : { "x-forwarded-for": `198.52.${(i >> 8) & 255}.${i & 255}` },
      });

    for (let i = 0; i < PUBLIC_REPORT_SHARED_RATE_LIMIT; i += 1) {
      expect((await loadAuthorizedProject(request(i), "x")).response?.status).toBe(404);
    }
    for (let i = 0; i < 5; i += 1) {
      const limited = await loadAuthorizedProject(request(100_000 + i), "x");
      expect(limited.response?.status).toBe(429);
      expect(Number(limited.response?.headers.get("Retry-After"))).toBeGreaterThan(0);
    }
    // Requests without any address share the same ceiling.
    const bare = new Request("http://localhost/api/public/projects/x");
    expect((await loadAuthorizedProject(bare, "x")).response?.status).toBe(429);
    // The ceiling is per report.
    expect((await loadAuthorizedProject(request(1), "y")).response?.status).toBe(404);
  });

  it("with TRUSTED_PROXY_HOPS the limit is per visitor and the client-written part is ignored", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    const { loadAuthorizedProject, PUBLIC_REPORT_RATE_LIMIT } = await freshModule();
    // The proxy appended 49.36.1.5; the client wrote everything else.
    const request = (i: number) =>
      new Request("http://localhost/api/public/projects/x", {
        headers: { "x-real-ip": `198.51.100.${i & 255}`, "x-forwarded-for": `198.52.100.${i & 255}, 49.36.1.5` },
      });

    for (let i = 0; i < PUBLIC_REPORT_RATE_LIMIT; i += 1) {
      expect((await loadAuthorizedProject(request(i), "x")).response?.status).toBe(404);
    }
    expect((await loadAuthorizedProject(request(7), "x")).response?.status).toBe(429);
    const otherVisitor = new Request("http://localhost/api/public/projects/x", {
      headers: { "x-forwarded-for": "49.36.1.6" },
    });
    expect((await loadAuthorizedProject(otherVisitor, "x")).response?.status).toBe(404);
  });

  it("with a trusted proxy, visitors are not counted against the per-report ceiling", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    const { loadAuthorizedProject, PUBLIC_REPORT_SHARED_RATE_LIMIT, PUBLIC_REPORT_RATE_LIMIT } = await freshModule();
    const visitors = Math.ceil(PUBLIC_REPORT_SHARED_RATE_LIMIT / PUBLIC_REPORT_RATE_LIMIT) + 1;
    for (let v = 0; v < visitors; v += 1) {
      const request = new Request("http://localhost/api/public/projects/x", {
        headers: { "x-forwarded-for": `49.36.2.${v}` },
      });
      for (let i = 0; i < PUBLIC_REPORT_RATE_LIMIT; i += 1) {
        expect((await loadAuthorizedProject(request, "x")).response?.status).toBe(404);
      }
    }
  });
});
