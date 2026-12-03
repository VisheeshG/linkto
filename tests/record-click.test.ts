import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import {
  MAX_CREATOR_LENGTH,
  MAX_REFERRER_LENGTH,
  MAX_SUBMISSION_LENGTH,
  MAX_USER_AGENT_LENGTH,
  RETRY_MAX_DELAY_MS,
  RETRY_MIN_DELAY_MS,
  RPC_RETRY_PROBE_MS,
  boundText,
  createClickRecorder,
  getInFlightClickRecords,
  handleTrackingRedirect,
  isTransientDbError,
  type ClickContext,
} from "@/lib/tracking-redirect";
import type { GeoLookup, LookupGeoOptions } from "@/lib/geo";
import type { ResolvedLink } from "@/lib/link-resolution";
import { isValidClickId } from "@/lib/click-id";
import { isValidSubmissionSegment } from "@/lib/slug-utils";

// after() needs a request scope; collect the callbacks and run them by hand.
const afterCallbacks: (() => unknown)[] = [];
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (callback: () => unknown) => {
    afterCallbacks.push(callback);
  },
}));

type DbError = { code?: string; message?: string; details?: string };
type Answer = { error?: DbError | null; data?: unknown; status?: number } | Error | Promise<unknown>;
type Row = Record<string, unknown>;

/**
 * Stand-in for the supabase-js client: rpc("record_click"), the burst count
 * (select head count) and insert on link_clicks. Answers are taken from the
 * queues in order; an empty queue answers with success. An Error answer is
 * thrown (a network failure surfacing as an exception).
 */
function fakeDb(script: { rpc?: Answer[]; insert?: Answer[]; recentClicks?: number } = {}) {
  const rpcQueue = [...(script.rpc ?? [])];
  const insertQueue = [...(script.insert ?? [])];
  const rpcCalls: { name: string; click: Row }[] = [];
  const inserts: Row[] = [];
  const counts: { filters: Record<string, unknown> }[] = [];

  const thenable = (next: () => Answer | undefined, fallback: Row) => ({
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve()
        .then(async () => {
          const answer = await next();
          if (answer instanceof Error) throw answer;
          return { error: null, status: 200, ...fallback, ...((answer as Row | undefined) ?? {}) };
        })
        .then(resolve, reject),
  });

  const client = {
    rpc: (name: string, args: { p_click: Row }) => {
      rpcCalls.push({ name, click: args.p_click });
      return thenable(() => rpcQueue.shift(), { data: args.p_click.traffic_type });
    },
    from: (table: string) => {
      if (table !== "link_clicks") throw new Error(`unexpected table ${table}`);
      return {
        select: (_columns: string, options: { count: string; head: boolean }) => {
          expect(options).toEqual({ count: "exact", head: true });
          const call = { filters: {} as Record<string, unknown> };
          counts.push(call);
          const builder = {
            eq: (column: string, value: unknown) => {
              call.filters[column] = value;
              return builder;
            },
            gte: (column: string, value: unknown) => {
              call.filters[`${column}>=`] = value;
              return builder;
            },
            ...thenable(() => undefined, { count: script.recentClicks ?? 0 }),
          };
          return builder;
        },
        insert: (values: Row) => {
          inserts.push(values);
          return thenable(() => insertQueue.shift(), {});
        },
      };
    },
  };

  return { client: client as unknown as SupabaseClient, rpcCalls, inserts, counts };
}

const MISSING_FUNCTION = {
  error: {
    code: "PGRST202",
    message: "Could not find the function public.record_click(p_click) in the schema cache",
  },
  status: 404,
};
const NETWORK_ERROR = { error: { message: "TypeError: fetch failed", code: "" }, status: 0 };
const DUPLICATE_CLICK_ID = {
  error: {
    code: "23505",
    message: 'duplicate key value violates unique constraint "idx_link_clicks_click_id"',
    details: "Key (click_id)=(abc) already exists.",
  },
  status: 409,
};

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const link: ResolvedLink = {
  id: "11111111-1111-4111-8111-111111111111",
  destination_url: "https://shop.example.com/p",
  platform: "YouTube",
  submission_number: null,
  click_id_enabled: true,
  project_slug: "launch",
};

function context(overrides: Partial<ClickContext> = {}): ClickContext {
  return {
    link,
    creatorUsername: "alice",
    submissionNumber: "sub2",
    userAgent: CHROME,
    ip: "49.36.1.1",
    method: "GET",
    acceptLanguage: "en-IN,en;q=0.9",
    referrer: "https://www.youtube.com/",
    headers: new Headers(),
    clickId: "click-id-0001",
    clickedAt: new Date("2026-11-29T10:00:00.000Z"),
    ...overrides,
  };
}

const GEO: GeoLookup = {
  country: "India",
  state: "Maharashtra",
  city: "Mumbai",
  network: { asn: "AS55836", isp: "Reliance Jio", org: "Jio", isHosting: false },
};

function recorder(options: { highWaterMark?: number; geo?: () => Promise<GeoLookup> } = {}) {
  const clock = { t: Date.parse("2026-11-29T10:00:05.000Z") };
  const sleeps: number[] = [];
  const geoCalls: (LookupGeoOptions | undefined)[] = [];
  const random = { value: 0.5 };
  const instance = createClickRecorder({
    now: () => clock.t,
    random: () => random.value,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    timeoutSignal: () => undefined,
    highWaterMark: options.highWaterMark,
    lookupGeo: async (_ip, _headers, lookupOptions) => {
      geoCalls.push(lookupOptions);
      return options.geo ? options.geo() : GEO;
    },
  });
  return { ...instance, clock, sleeps, geoCalls, random };
}

let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  afterCallbacks.length = 0;
});
afterEach(() => {
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

describe("recordClick with record_click()", () => {
  it("stores the click in one round trip, with no burst count of its own", async () => {
    const db = fakeDb({ rpc: [{ data: "suspicious" }] });
    const r = recorder();
    const outcome = await r.recordClick(db.client, context());

    expect(outcome).toEqual({ stored: true, via: "rpc", trafficType: "suspicious", geoSkipped: false });
    expect(db.counts).toHaveLength(0);
    expect(db.inserts).toHaveLength(0);
    expect(db.rpcCalls).toHaveLength(1);
    expect(db.rpcCalls[0].name).toBe("record_click");
    expect(db.rpcCalls[0].click).toEqual({
      link_id: link.id,
      platform_name: "YouTube",
      creator_username: "alice",
      submission_number: "sub2",
      user_agent: CHROME,
      ip_address: "49.36.1.1",
      referrer: "https://www.youtube.com/",
      country: "India",
      state: "Maharashtra",
      city: "Mumbai",
      device_type: "desktop",
      browser: "Chrome",
      os: "Windows",
      asn: "AS55836",
      isp: "Jio",
      is_hosting: false,
      visitor_hash: expect.stringMatching(/^[0-9a-f]{32}$/),
      // The burst rule is the function's job: sent as plain "human".
      traffic_type: "human",
      bot_reason: null,
      // The time the request arrived, not the time of the write.
      clicked_at: "2026-11-29T10:00:00.000Z",
      click_id: "click-id-0001",
    });
  });

  it("classifies bots and datacenters itself", async () => {
    const db = fakeDb();
    const r = recorder();
    await r.recordClick(db.client, context({ userAgent: "curl/8.5.0" }));
    await r.recordClick(db.client, context({ method: "HEAD" }));
    expect(db.rpcCalls.map((call) => [call.click.traffic_type, call.click.bot_reason])).toEqual([
      ["bot", "HTTP library"],
      ["bot", "HEAD request"],
    ]);
  });

  it("always sends a click id and a click time, even when the caller has none", async () => {
    const db = fakeDb();
    const r = recorder();
    await r.recordClick(db.client, context({ clickId: null, clickedAt: null }));
    await r.recordClick(db.client, context({ clickId: undefined, clickedAt: undefined }));
    const [first, second] = db.rpcCalls.map((call) => call.click);
    expect(isValidClickId(first.click_id)).toBe(true);
    expect(isValidClickId(second.click_id)).toBe(true);
    expect(first.click_id).not.toBe(second.click_id);
    expect(first.clicked_at).toBe("2026-11-29T10:00:05.000Z");
  });

  it("stores the click even when the geo lookup throws", async () => {
    const db = fakeDb();
    const r = recorder({ geo: () => Promise.reject(new Error("boom")) });
    const outcome = await r.recordClick(db.client, context());
    expect(outcome.stored).toBe(true);
    expect(db.rpcCalls[0].click).toMatchObject({ country: null, asn: null, traffic_type: "human" });
  });
});

describe("recordClick before the migration (no record_click function)", () => {
  it("falls back to count + insert, and applies the burst rule itself", async () => {
    const db = fakeDb({ rpc: [MISSING_FUNCTION], recentClicks: 7 });
    const r = recorder();
    const outcome = await r.recordClick(db.client, context());

    expect(outcome).toEqual({ stored: true, via: "insert", trafficType: "suspicious", geoSkipped: false });
    expect(db.rpcCalls).toHaveLength(1);
    expect(db.counts).toHaveLength(1);
    expect(db.counts[0].filters).toMatchObject({
      link_id: link.id,
      "clicked_at>=": "2026-11-29T09:59:05.000Z",
    });
    expect(db.inserts).toHaveLength(1);
    expect(db.inserts[0]).toMatchObject({
      click_id: "click-id-0001",
      clicked_at: "2026-11-29T10:00:00.000Z",
      traffic_type: "suspicious",
      bot_reason: "Burst: 7 clicks in 60s",
    });
    // The same row the function would have received.
    expect(Object.keys(db.inserts[0]).sort()).toEqual(Object.keys(db.rpcCalls[0].click).sort());
  });

  it.each([
    ["Postgres 42883", { code: "42883", message: "function record_click(jsonb) does not exist" }],
    ["message only", { message: "Could not find the function public.record_click" }],
    ["message only (does not exist)", { message: "function public.record_click does not exist" }],
  ])("recognises a missing function by %s", async (_label, error) => {
    const db = fakeDb({ rpc: [{ error, status: 404 }] });
    const outcome = await recorder().recordClick(db.client, context());
    expect(outcome).toMatchObject({ stored: true, via: "insert" });
    expect(db.inserts).toHaveLength(1);
  });

  it("remembers the missing function for 5 minutes, then probes again", async () => {
    const db = fakeDb({ rpc: [MISSING_FUNCTION, MISSING_FUNCTION] });
    const r = recorder();

    await r.recordClick(db.client, context({ clickId: "click-id-0001" }));
    expect(db.rpcCalls).toHaveLength(1);

    // Within 5 minutes: straight to count + insert, no wasted RPC.
    r.clock.t += RPC_RETRY_PROBE_MS - 1;
    await r.recordClick(db.client, context({ clickId: "click-id-0002" }));
    expect(db.rpcCalls).toHaveLength(1);
    expect(db.inserts).toHaveLength(2);

    // After 5 minutes: probe. Still missing, so fall back and wait again.
    r.clock.t += 1;
    await r.recordClick(db.client, context({ clickId: "click-id-0003" }));
    expect(db.rpcCalls).toHaveLength(2);
    expect(db.inserts).toHaveLength(3);
    await r.recordClick(db.client, context({ clickId: "click-id-0004" }));
    expect(db.rpcCalls).toHaveLength(2);

    // Migration applied meanwhile: the next probe succeeds and the RPC is
    // used from then on, without a redeploy.
    r.clock.t += RPC_RETRY_PROBE_MS;
    await r.recordClick(db.client, context({ clickId: "click-id-0005" }));
    await r.recordClick(db.client, context({ clickId: "click-id-0006" }));
    expect(db.rpcCalls).toHaveLength(4);
    expect(db.inserts).toHaveLength(4);
    expect(db.counts).toHaveLength(4);
  });

  it("treats a duplicate click id as already stored", async () => {
    const db = fakeDb({ rpc: [MISSING_FUNCTION], insert: [DUPLICATE_CLICK_ID] });
    const outcome = await recorder().recordClick(db.client, context());
    expect(outcome).toMatchObject({ stored: true, via: "insert" });
    expect(db.inserts).toHaveLength(1);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("retries the insert once; a first attempt that did land is not counted twice", async () => {
    const db = fakeDb({ rpc: [MISSING_FUNCTION], insert: [NETWORK_ERROR, DUPLICATE_CLICK_ID] });
    const r = recorder();
    const outcome = await r.recordClick(db.client, context());
    expect(outcome.stored).toBe(true);
    expect(db.inserts).toHaveLength(2);
    expect(db.inserts[0].click_id).toBe(db.inserts[1].click_id);
    expect(r.sleeps).toHaveLength(1);
  });

  it("keeps the click when the click_id column is missing too, and remembers that", async () => {
    const missingColumn = {
      error: { code: "PGRST204", message: "Could not find the 'click_id' column of 'link_clicks'" },
      status: 400,
    };
    const db = fakeDb({ rpc: [MISSING_FUNCTION], insert: [missingColumn] });
    const r = recorder();
    expect((await r.recordClick(db.client, context())).stored).toBe(true);
    expect(db.inserts).toHaveLength(2);
    expect(db.inserts[0]).toHaveProperty("click_id");
    expect(db.inserts[1]).not.toHaveProperty("click_id");

    await r.recordClick(db.client, context());
    expect(db.inserts).toHaveLength(3);
    expect(db.inserts[2]).not.toHaveProperty("click_id");
  });

  it("does not retry an insert that has no click id to make it safe", async () => {
    const missingColumn = {
      error: { code: "42703", message: 'column "click_id" of relation "link_clicks" does not exist' },
      status: 400,
    };
    const db = fakeDb({ rpc: [MISSING_FUNCTION], insert: [missingColumn, NETWORK_ERROR] });
    const r = recorder();
    expect((await r.recordClick(db.client, context())).stored).toBe(false);
    expect(db.inserts).toHaveLength(2);
    expect(r.sleeps).toHaveLength(0);
  });
});

describe("recordClick retries", () => {
  it("retries once after a jittered pause on a network error, with the same click id", async () => {
    const db = fakeDb({ rpc: [NETWORK_ERROR, { data: "human" }] });
    const r = recorder();
    r.random.value = 0.5;
    const outcome = await r.recordClick(db.client, context());

    expect(outcome).toMatchObject({ stored: true, via: "rpc" });
    expect(db.rpcCalls).toHaveLength(2);
    expect(db.rpcCalls[0].click).toEqual(db.rpcCalls[1].click);
    expect(r.sleeps).toEqual([275]);
    expect(db.inserts).toHaveLength(0);
  });

  it("keeps the pause between 150 and 400 ms", async () => {
    const r = recorder();
    for (const value of [0, 0.999999]) {
      r.random.value = value;
      await r.recordClick(fakeDb({ rpc: [NETWORK_ERROR] }).client, context());
    }
    expect(r.sleeps[0]).toBe(RETRY_MIN_DELAY_MS);
    expect(r.sleeps[1]).toBeGreaterThan(399);
    expect(r.sleeps[1]).toBeLessThan(RETRY_MAX_DELAY_MS);
  });

  it("retries a thrown error, a timeout and a 5xx", async () => {
    for (const failure of [
      new TypeError("fetch failed"),
      { error: { message: "TimeoutError: The operation was aborted due to timeout" }, status: 0 },
      { error: { code: "PGRST002", message: "Could not query the database for the schema cache" }, status: 503 },
      { error: { code: "57014", message: "canceling statement due to statement timeout" }, status: 500 },
      { error: { message: "Bad Gateway" }, status: 502 },
    ]) {
      const db = fakeDb({ rpc: [failure] });
      const r = recorder();
      expect((await r.recordClick(db.client, context())).stored).toBe(true);
      expect(db.rpcCalls).toHaveLength(2);
      expect(r.sleeps).toHaveLength(1);
    }
  });

  it("gives up after one retry", async () => {
    const db = fakeDb({ rpc: [NETWORK_ERROR, NETWORK_ERROR, { data: "human" }] });
    const r = recorder();
    const outcome = await r.recordClick(db.client, context());
    expect(outcome).toMatchObject({ stored: false, via: "rpc" });
    expect(db.rpcCalls).toHaveLength(2);
    expect(db.inserts).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("never retries a constraint error", async () => {
    const foreignKey = {
      error: {
        code: "23503",
        message: 'insert or update on table "link_clicks" violates foreign key constraint',
      },
      status: 409,
    };
    const db = fakeDb({ rpc: [foreignKey] });
    const r = recorder();
    const outcome = await r.recordClick(db.client, context());
    expect(outcome).toMatchObject({ stored: false, via: "rpc" });
    expect(db.rpcCalls).toHaveLength(1);
    expect(db.inserts).toHaveLength(0);
    expect(r.sleeps).toHaveLength(0);
  });

  it("classifies errors", () => {
    expect(isTransientDbError({ message: "TypeError: fetch failed" }, 0)).toBe(true);
    expect(isTransientDbError({ code: "PGRST003", message: "Timed out acquiring connection" }, 504)).toBe(true);
    expect(isTransientDbError({ code: "53300", message: "too many connections" }, 500)).toBe(true);
    expect(isTransientDbError({ code: "08006", message: "connection failure" })).toBe(true);
    expect(isTransientDbError({ code: "40P01", message: "deadlock detected" }, 500)).toBe(true);
    expect(isTransientDbError({ message: "socket hang up" })).toBe(true);
    expect(isTransientDbError({ code: "23505", message: "duplicate key" }, 409)).toBe(false);
    expect(isTransientDbError({ code: "23503", message: "foreign key" }, 500)).toBe(false);
    expect(isTransientDbError({ code: "22P02", message: "invalid input syntax" }, 400)).toBe(false);
    expect(isTransientDbError({ code: "42501", message: "permission denied" }, 403)).toBe(false);
    expect(isTransientDbError({ code: "PGRST301", message: "JWT expired" }, 401)).toBe(false);
    expect(isTransientDbError({ message: "Bad Request" }, 400)).toBe(false);
  });
});

describe("recordClick input bounds", () => {
  it("truncates oversized values before storing", async () => {
    const db = fakeDb();
    await recorder().recordClick(
      db.client,
      context({
        userAgent: `${CHROME} ${"x".repeat(9000)}`,
        referrer: `https://example.com/?q=${"r".repeat(9000)}`,
        creatorUsername: "c".repeat(5000),
        submissionNumber: `sub${"9".repeat(500)}`,
      })
    );
    const click = db.rpcCalls[0].click as Record<string, string>;
    expect(click.user_agent).toHaveLength(MAX_USER_AGENT_LENGTH);
    expect(MAX_USER_AGENT_LENGTH).toBe(1000);
    expect(click.referrer).toHaveLength(MAX_REFERRER_LENGTH);
    expect(MAX_REFERRER_LENGTH).toBe(2000);
    expect(click.creator_username).toHaveLength(MAX_CREATOR_LENGTH);
    expect(MAX_CREATOR_LENGTH).toBe(160);
    expect(click.submission_number).toHaveLength(MAX_SUBMISSION_LENGTH);
    expect(isValidSubmissionSegment(click.submission_number)).toBe(true);
    // Parsed from the full user agent, before truncation.
    expect(click.browser).toBe("Chrome");
  });

  it("removes NUL characters and never splits a surrogate pair", () => {
    expect(boundText("a\u0000b\u0000", 10)).toBe("ab");
    expect(boundText("ab😀", 3)).toBe("ab");
    expect(boundText("ab😀", 4)).toBe("ab😀");
    expect(boundText("short", 10)).toBe("short");
    expect(boundText(null, 10)).toBeNull();
    expect(boundText(undefined, 10)).toBeNull();
  });

  it("stores an empty creator as null", async () => {
    const db = fakeDb();
    await recorder().recordClick(db.client, context({ creatorUsername: "\u0000", submissionNumber: null }));
    expect(db.rpcCalls[0].click).toMatchObject({ creator_username: null, submission_number: null });
  });
});

describe("recordClick backlog", () => {
  it("counts clicks in flight and skips the external geo lookup above the high-water mark", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const db = fakeDb({ rpc: Array.from({ length: 5 }, () => gate.then(() => ({ data: "human" }))) });
    const r = recorder({ highWaterMark: 3 });

    expect(r.inFlight()).toBe(0);
    const pending = Array.from({ length: 5 }, (_, n) =>
      r.recordClick(db.client, context({ clickId: `click-id-000${n}` }))
    );
    expect(r.inFlight()).toBe(5);
    expect(r.geoCalls).toEqual([
      { skipProviders: false },
      { skipProviders: false },
      { skipProviders: false },
      { skipProviders: true },
      { skipProviders: true },
    ]);

    release();
    const outcomes = await Promise.all(pending);
    // Geo is skipped under pressure; the insert never is.
    expect(outcomes.map((o) => o.stored)).toEqual([true, true, true, true, true]);
    expect(outcomes.map((o) => o.geoSkipped)).toEqual([false, false, false, true, true]);
    expect(db.rpcCalls).toHaveLength(5);
    expect(r.inFlight()).toBe(0);

    await r.recordClick(db.client, context());
    expect(r.geoCalls.at(-1)).toEqual({ skipProviders: false });
  });

  it("releases the slot when recording fails", async () => {
    const db = fakeDb({ rpc: [new Error("boom"), new Error("boom")] });
    const r = recorder();
    expect((await r.recordClick(db.client, context())).stored).toBe(false);
    expect(r.inFlight()).toBe(0);
  });

  it("exposes the app-wide counter", () => {
    expect(getInFlightClickRecords()).toBe(0);
  });
});

describe("handleTrackingRedirect", () => {
  const request = (headers: Record<string, string> = {}) =>
    new NextRequest("https://linkto.in/launch/yt/alice", {
      headers: { "user-agent": CHROME, "accept-language": "en-IN", ...headers },
    });
  const receivedAt = new Date("2026-11-29T09:00:00.000Z");

  it("redirects with the click id appended when conversion tracking is on", async () => {
    const db = fakeDb();
    const response = handleTrackingRedirect(request(), db.client, link, ["alice"], { receivedAt });
    expect(response.status).toBe(307);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const location = new URL(response.headers.get("location")!);
    const appended = location.searchParams.get("lt_id");
    expect(isValidClickId(appended)).toBe(true);

    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]();
    expect(db.rpcCalls).toHaveLength(1);
    expect(db.rpcCalls[0].click).toMatchObject({
      click_id: appended,
      clicked_at: "2026-11-29T09:00:00.000Z",
      creator_username: "alice",
    });
  });

  it("stores a click id even when it is not appended to the destination", async () => {
    const db = fakeDb();
    const response = handleTrackingRedirect(
      request(),
      db.client,
      { ...link, click_id_enabled: false },
      ["alice"],
      { receivedAt }
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://shop.example.com/p");

    await afterCallbacks[0]();
    expect(isValidClickId(db.rpcCalls[0].click.click_id)).toBe(true);
  });

  it("keeps an app deep link free of the click id but still stores one", async () => {
    const db = fakeDb();
    const iphone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    const response = handleTrackingRedirect(
      request({ "user-agent": iphone }),
      db.client,
      { ...link, destination_url: "https://www.youtube.com/watch?v=abc123", open_app_on_mobile: true },
      ["alice"],
      { receivedAt }
    );
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain("lt_id");

    await afterCallbacks[0]();
    expect(isValidClickId(db.rpcCalls[0].click.click_id)).toBe(true);
  });

  it("answers 404 / 410 without recording", () => {
    const db = fakeDb();
    expect(handleTrackingRedirect(request(), db.client, link, ["alice", "evil"]).status).toBe(404);
    expect(
      handleTrackingRedirect(
        request(),
        db.client,
        { ...link, expires_at: "2026-11-29T09:00:00.000Z" },
        ["alice"],
        { receivedAt }
      ).status
    ).toBe(410);
    expect(afterCallbacks).toHaveLength(0);
  });
});
