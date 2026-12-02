import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeSupabase, type Row } from "./helpers/fake-supabase";

// The Excel export of a shared report, end to end: the real export loader
// (loadNewestClicks with a public ClickSource), the real clicks route and the
// real shared-report rate limit, over a database held in memory.

const state = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => state.admin }));

const PROJECT = "00000000-0000-4000-8000-00000000f001";
const uuid = (prefix: string, n: number) => `00000000-0000-4000-${prefix}-${String(n).padStart(12, "0")}`;

function sharedProject(links: number, clicksPerLink: number) {
  const linkRows: Row[] = Array.from({ length: links }, (_, l) => ({ id: uuid("8001", l), project_id: PROJECT }));
  const clickRows: Row[] = [];
  for (let l = 0; l < links; l += 1) {
    for (let k = 0; k < clicksPerLink; k += 1) {
      const n = l * clicksPerLink + k;
      clickRows.push({
        id: uuid("9001", n),
        link_id: linkRows[l].id,
        clicked_at: new Date(Date.parse("2026-11-28T00:00:00Z") + ((n * 7919) % 400_000) * 1000).toISOString(),
        creator_username: "zz",
        traffic_type: "human",
        ip_address: "203.0.113.9",
        user_agent: "secret",
      });
    }
  }
  return {
    linkIds: linkRows.map((row) => row.id as string),
    db: fakeSupabase({
      tables: {
        projects: [{ id: PROJECT, name: "zz-fixes", description: null, slug: "zz-fixes", brand_id: null }],
        project_passwords: [],
        links: linkRows,
        link_clicks: clickRows,
      },
    }),
    clicks: clickRows.length,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  state.admin = null;
});

describe("Excel export of a shared report", () => {
  it("exports every row of a project with 260 links without being rate limited", async () => {
    vi.resetModules();
    // On Vercel the visitor's address is trusted, so the limit is the per-visitor 240 a minute.
    vi.stubEnv("VERCEL", "1");
    const { linkIds, db, clicks } = sharedProject(260, 3);
    state.admin = db.client;
    const { GET } = await import("@/app/api/public/projects/[slug]/clicks/route");
    const { loadNewestClicks, EXCEL_CLICK_ROW_CAP } = await import("@/lib/analytics-export");

    const statuses: number[] = [];
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const request = new NextRequest(new URL(input, "http://localhost"), {
        headers: { ...(init?.headers as Record<string, string> | undefined), "x-real-ip": "198.51.100.20" },
      });
      const response = await GET(request, { params: Promise.resolve({ slug: "zz-fixes" }) });
      statuses.push(response.status);
      return response;
    });

    const rows = await loadNewestClicks(
      { kind: "public", projectSlug: "zz-fixes", accessToken: null },
      {
        linkIds,
        startDate: null,
        endDate: null,
        timeZone: "Asia/Kolkata",
        humanOnly: false,
        cap: EXCEL_CLICK_ROW_CAP,
      }
    );

    expect(rows).toHaveLength(clicks);
    expect(new Set(rows.map((row) => row.id)).size).toBe(clicks);
    for (let i = 1; i < rows.length; i += 1) {
      expect(Date.parse(rows[i - 1].clicked_at)).toBeGreaterThanOrEqual(Date.parse(rows[i].clicked_at));
    }
    expect(JSON.stringify(rows)).not.toMatch(/203\.0\.113\.9|secret/);
    expect(statuses.every((status) => status === 200)).toBe(true);
    // Three requests (groups of 100 links), far below the 240 a minute.
    expect(statuses.length).toBeLessThanOrEqual(6);
  });
});
