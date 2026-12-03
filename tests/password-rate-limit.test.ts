import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as bcrypt from "bcryptjs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabase, type Row } from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase-admin", () => ({ getSupabaseAdmin: () => state.admin }));

import { POST } from "@/app/api/verify-project-password/route";
import { MAX_FAILED_ATTEMPTS, MAX_FAILED_ATTEMPTS_PER_PROJECT } from "@/lib/project-access";

const PASSWORD = "client-demo";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);
let attempts: Row[];

beforeEach(() => {
  vi.stubEnv("PROJECT_ACCESS_SECRET", "test-secret");
  attempts = [];
  const tables: Record<string, Row[]> = {
    projects: [
      { id: "p1", slug: "lumen-vitamin-c" },
      { id: "p2", slug: "other-report" },
    ],
    project_passwords: [
      { id: "pw1", project_id: "p1", password_hash: passwordHash },
      { id: "pw2", project_id: "p2", password_hash: passwordHash },
    ],
    password_attempts: attempts,
  };
  const fake = fakeSupabase({ tables });
  const client = fake.client as unknown as { from: (table: string) => Record<string, unknown> };
  state.admin = {
    from(table: string) {
      return {
        ...client.from(table),
        async insert(row: Row) {
          tables[table].push({ ...row, attempted_at: new Date().toISOString() });
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function attempt(password: string, headers: Record<string, string> = {}, slug = "lumen-vitamin-c") {
  return POST(
    new Request("http://localhost/api/verify-project-password", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ project_slug: slug, password }),
    }) as never
  );
}

async function fail(times: number, headers: (i: number) => Record<string, string>, slug?: string) {
  for (let i = 0; i < times; i += 1) {
    const response = await attempt("wrong", headers(i), slug);
    expect(response.status).toBe(200);
    expect((await response.json()).valid).toBe(false);
  }
}

describe("verify-project-password rate limit", () => {
  it("without a trusted proxy, another visitor's failures do not lock out a correct password", async () => {
    // The reported regression: ten wrong passwords from other addresses.
    await fail(MAX_FAILED_ATTEMPTS, (i) => ({ "x-real-ip": `198.51.100.${i}` }));
    const response = await attempt(PASSWORD, { "x-real-ip": "49.36.1.1" });
    expect(response.status).toBe(200);
    expect((await response.json()).valid).toBe(true);

    // Even when one key is locked, another key's correct password works.
    await fail(MAX_FAILED_ATTEMPTS, () => ({ "x-real-ip": "198.51.100.200" }));
    expect((await attempt(PASSWORD, { "x-real-ip": "198.51.100.200" })).status).toBe(429);
    const other = await attempt(PASSWORD, { "x-forwarded-for": "198.51.100.200, 49.36.1.2" });
    expect((await other.json()).valid).toBe(true);
  });

  it("successes are not failures: many visitors unlocking the report never lock it", async () => {
    for (let i = 0; i < MAX_FAILED_ATTEMPTS_PER_PROJECT + 5; i += 1) {
      const response = await attempt(PASSWORD, { "x-real-ip": "49.36.1.1" });
      expect((await response.json()).valid).toBe(true);
    }
  });

  it("requests without any address do not share a 10-attempt bucket", async () => {
    await fail(MAX_FAILED_ATTEMPTS, () => ({}));
    expect((await (await attempt(PASSWORD)).json()).valid).toBe(true);
  });

  it("with a trusted proxy, made-up headers do not open a new bucket", async () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    // Same real address (appended by the proxy), a new made-up one every time.
    await fail(MAX_FAILED_ATTEMPTS, (i) => ({
      "x-real-ip": `198.51.100.${i}`,
      "x-forwarded-for": `198.52.100.${i}, 49.36.1.5`,
    }));
    const locked = await attempt(PASSWORD, { "x-real-ip": "198.51.100.99", "x-forwarded-for": "198.52.0.1, 49.36.1.5" });
    expect(locked.status).toBe(429);
    // A different real visitor is not affected.
    expect((await (await attempt(PASSWORD, { "x-forwarded-for": "49.36.1.6" })).json()).valid).toBe(true);
  });

  it("forged headers spread guesses over many keys but never past the per-project ceiling", async () => {
    await fail(MAX_FAILED_ATTEMPTS_PER_PROJECT, (i) => ({ "x-real-ip": `198.51.${i >> 8}.${i & 255}` }));
    // The ceiling holds for a fresh key, wrong or correct, without or with a trusted proxy.
    expect((await attempt("wrong", { "x-real-ip": "203.0.113.1" })).status).toBe(429);
    expect((await attempt(PASSWORD, { "x-real-ip": "203.0.113.2" })).status).toBe(429);
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    expect((await attempt(PASSWORD, { "x-forwarded-for": "49.36.9.9" })).status).toBe(429);
    // Nothing more was recorded once the ceiling was reached.
    expect(attempts.filter((row) => row.project_id === "p1")).toHaveLength(MAX_FAILED_ATTEMPTS_PER_PROJECT);
    // Other reports are not affected.
    expect((await (await attempt(PASSWORD, { "x-real-ip": "203.0.113.3" }, "other-report")).json()).valid).toBe(true);
  });

  it("failures older than the window no longer count", async () => {
    await fail(MAX_FAILED_ATTEMPTS_PER_PROJECT, (i) => ({ "x-real-ip": `198.51.${i >> 8}.${i & 255}` }));
    for (const row of attempts) row.attempted_at = new Date(Date.now() - 16 * 60 * 1000).toISOString();
    expect((await (await attempt(PASSWORD, { "x-real-ip": "203.0.113.4" })).json()).valid).toBe(true);
  });
});
