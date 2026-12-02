import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SharedReportError,
  fetchSharedProject,
  readStoredToken,
  storageKey,
  storeToken,
  timeZoneName,
  verifyReportPassword,
} from "@/components/public/report-access";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("stored report token", () => {
  const now = new Date("2026-12-02T10:00:00Z");

  it("returns a token that is still valid", () => {
    storeToken("lumen", "tok", "2026-12-03T10:00:00Z");
    expect(readStoredToken("lumen", now)).toEqual({ token: "tok", expired: false });
  });

  it("drops a token whose time is up and says it expired", () => {
    storeToken("lumen", "tok", "2026-12-02T09:59:59Z");
    expect(readStoredToken("lumen", now)).toEqual({ token: null, expired: true });
    expect(localStorage.getItem(storageKey("lumen"))).toBeNull();
  });

  it("treats a missing or malformed entry as no token, not as expired", () => {
    expect(readStoredToken("lumen", now)).toEqual({ token: null, expired: false });
    localStorage.setItem(storageKey("lumen"), "{not json");
    expect(readStoredToken("lumen", now)).toEqual({ token: null, expired: false });
    localStorage.setItem(storageKey("lumen"), JSON.stringify({ accessToken: "x" }));
    expect(readStoredToken("lumen", now)).toEqual({ token: null, expired: false });
  });
});

describe("fetchSharedProject", () => {
  it("sends the token and returns the project", async () => {
    const fetchMock = vi.fn(async () =>
      json(200, { project: { id: "p", name: "Serum", description: null, slug: "s" }, links: [], linkStats: null })
    );
    vi.stubGlobal("fetch", fetchMock);
    const data = await fetchSharedProject("s", "tok");
    expect(data.project.name).toBe("Serum");
    expect(data.brandSlug).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/public/projects/s", expect.objectContaining({ headers: { Authorization: "Bearer tok" } }));
  });

  it("maps 401 (with the project name), 404, 500 and a lost connection", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(401, { error: "Password required", project: { name: "Serum" } })));
    await expect(fetchSharedProject("s", null)).rejects.toMatchObject({ status: 401, projectName: "Serum" });
    vi.stubGlobal("fetch", vi.fn(async () => json(404, { error: "Project not found" })));
    await expect(fetchSharedProject("s", null)).rejects.toMatchObject({ status: 404 });
    vi.stubGlobal("fetch", vi.fn(async () => json(500, { error: "Internal server error" })));
    await expect(fetchSharedProject("s", null)).rejects.toMatchObject({ status: 500 });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const error = await fetchSharedProject("s", null).catch((e) => e);
    expect(error).toBeInstanceOf(SharedReportError);
    expect(error.status).toBe(0);
    expect(error.message).toMatch(/could not be reached/);
  });
});

describe("verifyReportPassword", () => {
  it("returns the token for the right password", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { valid: true, accessToken: "t", expiresAt: "2026-12-03T00:00:00Z" })));
    expect(await verifyReportPassword("s", "client-demo")).toEqual({ ok: true, accessToken: "t", expiresAt: "2026-12-03T00:00:00Z" });
  });

  it("explains a wrong password, too many attempts (with the server's wait) and a missing report", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(401, { valid: false, error: "Invalid password" })));
    expect(await verifyReportPassword("s", "x")).toMatchObject({ ok: false, reason: "wrong" });
    vi.stubGlobal("fetch", vi.fn(async () => json(429, { valid: false, error: "Too many attempts. Try again in 15 minutes." })));
    expect(await verifyReportPassword("s", "x")).toEqual({
      ok: false,
      reason: "rate_limited",
      message: "Too many attempts. Try again in 15 minutes.",
    });
    vi.stubGlobal("fetch", vi.fn(async () => json(404, { error: "Project not found" })));
    expect(await verifyReportPassword("s", "x")).toMatchObject({ ok: false, reason: "not_found" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await verifyReportPassword("s", "x")).toMatchObject({ ok: false, reason: "failed" });
  });
});

describe("timeZoneName", () => {
  it("names the zone in words and falls back to the IANA name", () => {
    expect(timeZoneName("Asia/Kolkata", new Date("2026-12-02T00:00:00Z"))).toBe("India Standard Time");
    expect(timeZoneName("Not/AZone")).toBe("Not/AZone");
  });
});

describe("fetchSharedProject: protected reports", () => {
  it("treats a 200 { locked: true } answer as the password screen, with the name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json(200, { locked: true, requiresPassword: true, project: { name: "Serum" } }))
    );
    await expect(fetchSharedProject("s", null)).rejects.toMatchObject({ status: 401, projectName: "Serum" });
  });

  it("explains a rate limit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(429, { error: "Too many requests", code: "RATE_LIMITED" })));
    await expect(fetchSharedProject("s", null)).rejects.toMatchObject({ status: 429 });
  });
});
