import { describe, expect, it } from "vitest";
import {
  BREAKER_BASE_BACKOFF_MS,
  BREAKER_MAX_BACKOFF_MS,
  GEO_FAILURE_TTL_MS,
  GEO_SUCCESS_TTL_MS,
  IP_API_FREE_LIMIT,
  createGeoResolver,
  geoFromPlatformHeaders,
  type GeoFetch,
} from "@/lib/geo";
import { regionCodesFor, regionNameFromCode, countryNameFromCode } from "@/lib/geo-regions";
import {
  getClientIpFromRequest,
  getRateLimitClientFromRequest,
  isPublicIp,
  normalizeIp,
  trustedProxyHops,
} from "@/lib/analytics";
import { classifyClick } from "@/lib/bot-detection";

type Env = Record<string, string | undefined>;
type FakeResponse = Awaited<ReturnType<GeoFetch>>;

function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): FakeResponse {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(init.headers),
    json: async () => body,
  };
}

const MUMBAI = {
  status: "success",
  country: "India",
  regionName: "Maharashtra",
  city: "Mumbai",
  isp: "Reliance Jio",
  org: "Jio",
  as: "AS55836 Reliance Jio Infocomm Limited",
  hosting: false,
};

const MUMBAI_GEO = {
  country: "India",
  state: "Maharashtra",
  city: "Mumbai",
  network: { asn: "AS55836", isp: "Reliance Jio", org: "Jio", isHosting: false },
};

const EMPTY = { country: null, state: null, city: null, network: null };

const isIpApi = (url: string) => url.includes("ip-api.com") || url.includes("/json/") && !url.includes("ipapi.co");
const isIpapiCo = (url: string) => url.includes("ipapi.co");

/**
 * Resolver with a fake clock and a scripted fetch. `handler` decides each
 * answer; throwing stands for a timeout or network error.
 */
function setup(
  handler: (url: string) => FakeResponse | Promise<FakeResponse>,
  options: { env?: Env; maxConcurrentRequests?: number; maxCacheEntries?: number } = {}
) {
  const clock = { t: 1_000_000 };
  const calls: string[] = [];
  const env: Env = options.env ?? {};
  const resolver = createGeoResolver({
    now: () => clock.t,
    env: () => env,
    timeoutSignal: () => undefined,
    maxConcurrentRequests: options.maxConcurrentRequests,
    maxCacheEntries: options.maxCacheEntries,
    fetch: async (url) => {
      calls.push(url);
      return handler(url);
    },
  });
  return {
    clock,
    calls,
    env,
    resolver,
    ipApiCalls: () => calls.filter(isIpApi).length,
    ipapiCoCalls: () => calls.filter(isIpapiCo).length,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const noHeaders = new Headers();
const ip = (n: number) => `8.8.${Math.floor(n / 250)}.${(n % 250) + 1}`;

describe("geo cache", () => {
  it("asks the provider once per IP and answers repeats from the cache", async () => {
    const s = setup(() => json(MUMBAI));
    expect(await s.resolver.lookup("49.36.1.1", noHeaders)).toEqual(MUMBAI_GEO);
    expect(await s.resolver.lookup("49.36.1.1", noHeaders)).toEqual(MUMBAI_GEO);
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]).toBe(
      "http://ip-api.com/json/49.36.1.1?fields=status,message,country,regionName,city,isp,org,as,hosting"
    );

    await s.resolver.lookup("49.36.1.2", noHeaders);
    expect(s.calls).toHaveLength(2);
  });

  it("looks a cached IP up again after 6 hours", async () => {
    const s = setup(() => json(MUMBAI));
    await s.resolver.lookup("49.36.1.1", noHeaders);
    s.clock.t += GEO_SUCCESS_TTL_MS - 1;
    await s.resolver.lookup("49.36.1.1", noHeaders);
    expect(s.calls).toHaveLength(1);
    s.clock.t += 1;
    await s.resolver.lookup("49.36.1.1", noHeaders);
    expect(s.calls).toHaveLength(2);
  });

  it("remembers a failed lookup for 10 minutes only", async () => {
    let healthy = false;
    const s = setup(() => (healthy ? json(MUMBAI) : json({}, { status: 500 })));
    expect(await s.resolver.lookup("49.36.1.1", noHeaders)).toEqual(EMPTY);
    expect(s.calls).toHaveLength(2); // ip-api, then ipapi.co

    healthy = true;
    s.clock.t += GEO_FAILURE_TTL_MS - 1;
    expect(await s.resolver.lookup("49.36.1.1", noHeaders)).toEqual(EMPTY);
    expect(s.calls).toHaveLength(2);

    s.clock.t += 1;
    expect(await s.resolver.lookup("49.36.1.1", noHeaders)).toEqual(MUMBAI_GEO);
    expect(s.calls).toHaveLength(3);
  });

  it("caches a provider's definite 'no data' without asking the second provider", async () => {
    const s = setup(() => json({ status: "fail", message: "reserved range" }));
    expect(await s.resolver.lookup("198.51.100.7", noHeaders)).toEqual(EMPTY);
    expect(await s.resolver.lookup("198.51.100.7", noHeaders)).toEqual(EMPTY);
    expect(s.calls).toHaveLength(1);
    // A definite answer is not a provider failure.
    expect(s.resolver.stats().ipApiBreaker).toBe("closed");
  });

  it("evicts the oldest entry beyond the size cap", async () => {
    const s = setup(() => json(MUMBAI), { maxCacheEntries: 2 });
    await s.resolver.lookup(ip(1), noHeaders);
    await s.resolver.lookup(ip(2), noHeaders);
    await s.resolver.lookup(ip(3), noHeaders);
    expect(s.resolver.stats().cacheSize).toBe(2);
    await s.resolver.lookup(ip(1), noHeaders);
    expect(s.calls).toHaveLength(4);
  });

  it("falls back to ipapi.co when ip-api fails", async () => {
    const s = setup((url) =>
      isIpapiCo(url)
        ? json({ country_name: "India", region: "Karnataka", city: "Bengaluru", asn: "AS24560", org: "Airtel" })
        : json({}, { status: 503 })
    );
    expect(await s.resolver.lookup("49.36.1.1", noHeaders)).toEqual({
      country: "India",
      state: "Karnataka",
      city: "Bengaluru",
      network: { asn: "AS24560", isp: "Airtel", org: "Airtel", isHosting: null },
    });
  });
});

describe("geo single-flight", () => {
  it("shares one provider request between concurrent lookups of the same IP", async () => {
    const gate = deferred<FakeResponse>();
    const s = setup(() => gate.promise);

    const lookups = Array.from({ length: 25 }, () => s.resolver.lookup("49.36.1.1", noHeaders));
    await Promise.resolve();
    expect(s.calls).toHaveLength(1);
    expect(s.resolver.stats().pendingLookups).toBe(1);

    gate.resolve(json(MUMBAI));
    const results = await Promise.all(lookups);
    expect(results.every((r) => r.city === "Mumbai")).toBe(true);
    expect(s.calls).toHaveLength(1);
    expect(s.resolver.stats().pendingLookups).toBe(0);
  });
});

describe("ip-api free quota", () => {
  it("sends nothing while X-Rl says the quota is used up, and resumes after X-Ttl", async () => {
    const s = setup((url) =>
      isIpapiCo(url)
        ? json({ error: true, reason: "RateLimited" }, { status: 429 })
        : json(MUMBAI, { headers: { "X-Rl": "0", "X-Ttl": "30" } })
    );

    await s.resolver.lookup(ip(1), noHeaders);
    expect(s.ipApiCalls()).toBe(1);
    expect(s.resolver.stats().ipApiQuotaLeft).toBe(0);

    // No quota: ip-api is not contacted, the answer comes from the headers.
    const vercel = new Headers({ "x-vercel-ip-country": "IN", "x-vercel-ip-country-region": "KA" });
    s.env.VERCEL = "1";
    expect(await s.resolver.lookup(ip(2), vercel)).toEqual({
      country: "India",
      state: "Karnataka",
      city: null,
      network: null,
    });
    expect(s.ipApiCalls()).toBe(1);

    s.clock.t += 29_999;
    await s.resolver.lookup(ip(3), noHeaders);
    expect(s.ipApiCalls()).toBe(1);

    s.clock.t += 1;
    await s.resolver.lookup(ip(4), noHeaders);
    expect(s.ipApiCalls()).toBe(2);
  });

  it("does not cache an IP that was skipped for lack of quota", async () => {
    const s = setup((url) =>
      isIpapiCo(url)
        ? json({}, { status: 429 })
        : json(MUMBAI, { headers: { "X-Rl": "0", "X-Ttl": "30" } })
    );
    await s.resolver.lookup(ip(1), noHeaders);
    // ipapi.co fails three times and its breaker opens: from then on the
    // IPs are skipped by every provider.
    for (let n = 2; n <= 5; n++) await s.resolver.lookup(ip(n), noHeaders);
    expect(s.resolver.stats().ipapiCoBreaker).toBe("open");
    expect(await s.resolver.lookup(ip(6), noHeaders)).toEqual(EMPTY);

    s.clock.t += 30_000;
    expect(await s.resolver.lookup(ip(6), noHeaders)).toEqual(MUMBAI_GEO);
  });

  it("stays within 45 requests per minute even before any quota header arrives", async () => {
    const gates: ReturnType<typeof deferred<FakeResponse>>[] = [];
    let held = true;
    const s = setup(
      (url) => {
        if (isIpapiCo(url)) return json({}, { status: 429 });
        if (!held) return json(MUMBAI, { headers: { "X-Rl": "44", "X-Ttl": "60" } });
        const gate = deferred<FakeResponse>();
        gates.push(gate);
        return gate.promise;
      },
      { maxConcurrentRequests: 1000 }
    );

    const lookups = Array.from({ length: 60 }, (_, n) => s.resolver.lookup(ip(n), noHeaders));
    await Promise.resolve();
    expect(s.ipApiCalls()).toBe(IP_API_FREE_LIMIT);

    // Answers arriving out of order never raise the remaining quota.
    gates.forEach((gate, n) =>
      gate.resolve(json(MUMBAI, { headers: { "X-Rl": String(n), "X-Ttl": "60" } }))
    );
    await Promise.all(lookups);
    held = false;
    expect(s.resolver.stats().ipApiQuotaLeft).toBe(0);
    await s.resolver.lookup(ip(100), noHeaders);
    expect(s.ipApiCalls()).toBe(IP_API_FREE_LIMIT);

    s.clock.t += 60_000;
    await s.resolver.lookup(ip(101), noHeaders);
    expect(s.ipApiCalls()).toBe(IP_API_FREE_LIMIT + 1);
  });

  it("applies no quota to the Pro endpoint", async () => {
    const s = setup(() => json(MUMBAI, { headers: { "X-Rl": "0", "X-Ttl": "60" } }), {
      env: { IP_API_KEY: "secret key" },
    });
    for (let n = 0; n < 100; n++) await s.resolver.lookup(ip(n), noHeaders);
    expect(s.ipApiCalls()).toBe(100);
    expect(s.calls[0]).toBe(
      `https://pro.ip-api.com/json/${ip(0)}?fields=status,message,country,regionName,city,isp,org,as,hosting&key=secret%20key`
    );
    expect(s.resolver.stats().ipApiQuotaLeft).toBeNull();
  });

  it("uses IP_API_URL as the endpoint, limited only by the quota headers it sends", async () => {
    let quota: Record<string, string> = {};
    const s = setup((url) => (isIpapiCo(url) ? json({}, { status: 500 }) : json(MUMBAI, { headers: quota })), {
      env: { IP_API_URL: "http://127.0.0.1:8787/" },
    });
    for (let n = 0; n < 60; n++) await s.resolver.lookup(ip(n), noHeaders);
    expect(s.calls).toHaveLength(60);
    expect(s.calls[0]).toBe(
      `http://127.0.0.1:8787/json/${ip(0)}?fields=status,message,country,regionName,city,isp,org,as,hosting`
    );

    quota = { "X-Rl": "0", "X-Ttl": "10" };
    await s.resolver.lookup(ip(60), noHeaders);
    await s.resolver.lookup(ip(61), noHeaders);
    expect(s.calls.filter((url) => url.startsWith("http://127.0.0.1:8787/"))).toHaveLength(61);
  });
});

describe("provider circuit breaker", () => {
  it("opens after consecutive failures, probes once after the back-off, and closes on success", async () => {
    let mode: "down" | "up" = "down";
    const s = setup(
      (url) => {
        if (isIpapiCo(url)) return json({}, { status: 500 });
        if (mode === "down") throw new Error("The operation was aborted due to timeout");
        return json(MUMBAI);
      },
      { env: { IP_API_KEY: "k" } }
    );

    for (let n = 0; n < 3; n++) await s.resolver.lookup(ip(n), noHeaders);
    expect(s.ipApiCalls()).toBe(3);
    expect(s.resolver.stats().ipApiBreaker).toBe("open");

    // Open: skipped without a request.
    await s.resolver.lookup(ip(10), noHeaders);
    s.clock.t += BREAKER_BASE_BACKOFF_MS - 1;
    await s.resolver.lookup(ip(11), noHeaders);
    expect(s.ipApiCalls()).toBe(3);

    // Half-open: exactly one probe; it fails, so the back-off doubles.
    s.clock.t += 1;
    expect(s.resolver.stats().ipApiBreaker).toBe("half-open");
    await s.resolver.lookup(ip(12), noHeaders);
    expect(s.ipApiCalls()).toBe(4);
    expect(s.resolver.stats().ipApiBreaker).toBe("open");
    s.clock.t += BREAKER_BASE_BACKOFF_MS;
    await s.resolver.lookup(ip(13), noHeaders);
    expect(s.ipApiCalls()).toBe(4);

    // Next probe succeeds: closed, and requests flow again.
    s.clock.t += BREAKER_BASE_BACKOFF_MS;
    mode = "up";
    expect(await s.resolver.lookup(ip(14), noHeaders)).toEqual(MUMBAI_GEO);
    expect(s.resolver.stats().ipApiBreaker).toBe("closed");
    await s.resolver.lookup(ip(15), noHeaders);
    await s.resolver.lookup(ip(16), noHeaders);
    expect(s.ipApiCalls()).toBe(7);
  });

  it("lets only one probe through while half-open", async () => {
    let gate: ReturnType<typeof deferred<FakeResponse>> | null = null;
    const s = setup(
      (url) => {
        if (isIpapiCo(url)) return json({}, { status: 500 });
        if (gate) return gate.promise;
        return json({}, { status: 429 });
      },
      { env: { IP_API_KEY: "k" } }
    );
    for (let n = 0; n < 3; n++) await s.resolver.lookup(ip(n), noHeaders);
    expect(s.resolver.stats().ipApiBreaker).toBe("open");

    s.clock.t += BREAKER_BASE_BACKOFF_MS;
    gate = deferred<FakeResponse>();
    const probe = s.resolver.lookup(ip(20), noHeaders);
    const others = await Promise.all([21, 22, 23].map((n) => s.resolver.lookup(ip(n), noHeaders)));
    expect(others).toEqual([EMPTY, EMPTY, EMPTY]);
    expect(s.ipApiCalls()).toBe(4);

    gate.resolve(json(MUMBAI));
    expect(await probe).toEqual(MUMBAI_GEO);
    expect(s.resolver.stats().ipApiBreaker).toBe("closed");
  });

  it("caps the back-off at five minutes", async () => {
    const s = setup(() => json({}, { status: 500 }), { env: { IP_API_KEY: "k" } });
    for (let n = 0; n < 3; n++) await s.resolver.lookup(ip(n), noHeaders);

    // Fail every probe: 10 s, 20 s, 40 s, ... never more than 5 minutes.
    let waited = 0;
    for (let probe = 0; probe < 12; probe++) {
      let step = 0;
      while (s.resolver.stats().ipApiBreaker === "open") {
        s.clock.t += 1000;
        step += 1000;
      }
      waited = step;
      await s.resolver.lookup(ip(100 + probe), noHeaders);
    }
    expect(waited).toBe(BREAKER_MAX_BACKOFF_MS);
  });

  it("a success resets the consecutive-failure count", async () => {
    const answers = [500, 500, 200, 500, 500, 200];
    const s = setup(
      (url) => {
        if (isIpapiCo(url)) return json({}, { status: 500 });
        const status = answers.shift() ?? 200;
        return status === 200 ? json(MUMBAI) : json({}, { status });
      },
      { env: { IP_API_KEY: "k" } }
    );
    for (let n = 0; n < 6; n++) await s.resolver.lookup(ip(n), noHeaders);
    expect(s.resolver.stats().ipApiBreaker).toBe("closed");
    expect(s.ipApiCalls()).toBe(6);
  });
});

describe("provider concurrency cap", () => {
  it("answers from the headers at once when the cap is reached, without caching a failure", async () => {
    const gates: ReturnType<typeof deferred<FakeResponse>>[] = [];
    const s = setup(
      () => {
        const gate = deferred<FakeResponse>();
        gates.push(gate);
        return gate.promise;
      },
      { maxConcurrentRequests: 2, env: { IP_API_KEY: "k", VERCEL: "1" } }
    );

    const first = s.resolver.lookup(ip(1), noHeaders);
    const second = s.resolver.lookup(ip(2), noHeaders);
    await Promise.resolve();
    expect(s.resolver.stats().inFlightRequests).toBe(2);

    const headers = new Headers({
      "x-vercel-ip-country": "US",
      "x-vercel-ip-country-region": "CA",
      "x-vercel-ip-city": "San%20Francisco",
    });
    expect(await s.resolver.lookup(ip(3), headers)).toEqual({
      country: "United States",
      state: "California",
      city: "San Francisco",
      network: null,
    });
    expect(s.calls).toHaveLength(2);

    gates.forEach((gate) => gate.resolve(json(MUMBAI)));
    await Promise.all([first, second]);
    expect(s.resolver.stats().inFlightRequests).toBe(0);

    // The skipped IP gets its lookup as soon as there is room.
    const third = s.resolver.lookup(ip(3), headers);
    await Promise.resolve();
    expect(s.calls).toHaveLength(3);
    gates[2].resolve(json(MUMBAI));
    expect((await third).city).toBe("Mumbai");
  });

  it("never starts a provider request with skipProviders, but still uses the cache", async () => {
    const s = setup(() => json(MUMBAI));
    expect(await s.resolver.lookup(ip(1), noHeaders, { skipProviders: true })).toEqual(EMPTY);
    expect(s.calls).toHaveLength(0);
    await s.resolver.lookup(ip(1), noHeaders);
    expect(await s.resolver.lookup(ip(1), noHeaders, { skipProviders: true })).toEqual(MUMBAI_GEO);
    expect(s.calls).toHaveLength(1);
  });
});

describe("platform geo headers", () => {
  const vercelHeaders = new Headers({
    "x-vercel-ip-country": "IN",
    "x-vercel-ip-country-region": "DL",
    "x-vercel-ip-city": "New%20Delhi",
    "x-vercel-ip-as-number": "55836",
  });

  it("maps Vercel headers to the names the provider uses", () => {
    expect(geoFromPlatformHeaders(vercelHeaders, { VERCEL: "1" })).toEqual({
      country: "India",
      state: "National Capital Territory of Delhi",
      city: "New Delhi",
      network: { asn: "AS55836", isp: null, org: null, isHosting: null },
    });
  });

  it("ignores x-vercel-* headers when not running on Vercel (a client could send them)", () => {
    expect(geoFromPlatformHeaders(vercelHeaders, {})).toEqual(EMPTY);
  });

  it("reads cf-* headers only with TRUST_CLOUDFLARE_HEADERS=1, and then prefers them", () => {
    const headers = new Headers({
      "cf-ipcountry": "us",
      "cf-region-code": "NY",
      "cf-ipcity": "New York",
      "x-vercel-ip-country": "IN",
      "x-vercel-ip-city": "Mumbai",
    });
    expect(geoFromPlatformHeaders(headers, {})).toEqual(EMPTY);
    expect(geoFromPlatformHeaders(headers, { TRUST_CLOUDFLARE_HEADERS: "true" })).toEqual(EMPTY);
    expect(geoFromPlatformHeaders(headers, { VERCEL: "1" }).country).toBe("India");
    expect(geoFromPlatformHeaders(headers, { VERCEL: "1", TRUST_CLOUDFLARE_HEADERS: "1" })).toEqual({
      country: "United States",
      state: "New York",
      city: "New York",
      network: null,
    });
  });

  it("never stores a bare region code, and drops Cloudflare's unknown / Tor countries", () => {
    const headers = new Headers({
      "x-vercel-ip-country": "FR",
      "x-vercel-ip-country-region": "IDF",
    });
    expect(geoFromPlatformHeaders(headers, { VERCEL: "1" })).toEqual({
      country: "France",
      state: null,
      city: null,
      network: null,
    });
    for (const code of ["XX", "T1", "??", ""]) {
      const cf = new Headers({ "cf-ipcountry": code, "cf-region-code": "MH" });
      expect(geoFromPlatformHeaders(cf, { TRUST_CLOUDFLARE_HEADERS: "1" })).toEqual(EMPTY);
    }
  });

  it("feeds the Vercel AS number to the datacenter check", () => {
    const headers = new Headers({ "x-vercel-ip-country": "US", "x-vercel-ip-as-number": "16509" });
    const geo = geoFromPlatformHeaders(headers, { VERCEL: "1" });
    expect(
      classifyClick({
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36",
        acceptLanguage: "en-US",
        network: geo.network,
      })
    ).toEqual({ trafficType: "datacenter", reason: "Amazon AWS network (AS16509)" });
  });

  it("fills what a provider left empty from the headers", async () => {
    const s = setup(() => json({ status: "success", country: "India", as: "", hosting: false }), {
      env: { VERCEL: "1" },
    });
    expect(await s.resolver.lookup("49.36.1.1", vercelHeaders)).toEqual({
      country: "India",
      state: "National Capital Territory of Delhi",
      city: "New Delhi",
      network: { asn: "AS55836", isp: null, org: null, isHosting: false },
    });
  });

  it("does not mix a provider's country with another country's state or city", async () => {
    const s = setup(() => json({ status: "success", country: "Singapore" }), { env: { VERCEL: "1" } });
    const geo = await s.resolver.lookup("49.36.1.1", vercelHeaders);
    expect(geo).toMatchObject({ country: "Singapore", state: null, city: null });
  });

  it("answers from the headers when every provider fails", async () => {
    const s = setup(() => json({}, { status: 500 }), { env: { VERCEL: "1" } });
    expect(await s.resolver.lookup("49.36.1.1", vercelHeaders)).toMatchObject({
      country: "India",
      city: "New Delhi",
    });
  });
});

describe("addresses that are never geolocated", () => {
  const privateAddresses = [
    "10.0.0.1",
    "10.255.255.255",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.10",
    "127.0.0.1",
    "127.8.9.10",
    "169.254.10.10",
    "::1",
    "fc00::1",
    "fd12:3456:789a::1",
    "fe80::1ff:fe23:4567:890a",
    "::ffff:192.168.0.1",
    "::ffff:127.0.0.1",
    "0.0.0.0",
    "::",
  ];

  it("sends no request for loopback, private and link-local addresses", async () => {
    const s = setup(() => json(MUMBAI), { env: { VERCEL: "1" } });
    const headers = new Headers({ "x-vercel-ip-country": "IN" });
    for (const address of privateAddresses) {
      expect(isPublicIp(address), address).toBe(false);
      expect(await s.resolver.lookup(address, noHeaders), address).toEqual(EMPTY);
      expect((await s.resolver.lookup(address, headers)).country, address).toBe("India");
    }
    expect(await s.resolver.lookup(null, noHeaders)).toEqual(EMPTY);
    expect(await s.resolver.lookup("unknown", noHeaders)).toEqual(EMPTY);
    expect(await s.resolver.lookup("example.com/x?y", noHeaders)).toEqual(EMPTY);
    expect(s.calls).toHaveLength(0);
  });

  it("treats ordinary addresses as public", () => {
    for (const address of [
      "8.8.8.8",
      "49.36.1.1",
      "172.15.0.1",
      "172.32.0.1",
      "192.169.0.1",
      "100.63.0.1",
      "2401:4900:1c00::1",
      "2001:4860:4860::8888",
      "::ffff:8.8.8.8",
    ]) {
      expect(isPublicIp(address), address).toBe(true);
    }
    expect(isPublicIp("100.64.0.1")).toBe(false); // carrier-grade NAT
  });
});

describe("region and country names", () => {
  it("names every Indian state and union territory", () => {
    const expected: Record<string, string> = {
      AP: "Andhra Pradesh",
      AR: "Arunachal Pradesh",
      AS: "Assam",
      BR: "Bihar",
      CG: "Chhattisgarh",
      GA: "Goa",
      GJ: "Gujarat",
      HR: "Haryana",
      HP: "Himachal Pradesh",
      JH: "Jharkhand",
      KA: "Karnataka",
      KL: "Kerala",
      MP: "Madhya Pradesh",
      MH: "Maharashtra",
      MN: "Manipur",
      ML: "Meghalaya",
      MZ: "Mizoram",
      NL: "Nagaland",
      OD: "Odisha",
      PB: "Punjab",
      RJ: "Rajasthan",
      SK: "Sikkim",
      TN: "Tamil Nadu",
      TS: "Telangana",
      TR: "Tripura",
      UP: "Uttar Pradesh",
      UK: "Uttarakhand",
      WB: "West Bengal",
      AN: "Andaman and Nicobar Islands",
      CH: "Chandigarh",
      DH: "Dadra and Nagar Haveli and Daman and Diu",
      DL: "National Capital Territory of Delhi",
      JK: "Jammu and Kashmir",
      LA: "Ladakh",
      LD: "Lakshadweep",
      PY: "Puducherry",
    };
    expect(Object.keys(expected)).toHaveLength(36); // 28 states + 8 union territories
    for (const [code, name] of Object.entries(expected)) {
      expect(regionNameFromCode("IN", code), code).toBe(name);
    }
    // Codes from before the 2023 ISO update are still sent by some networks.
    expect(regionNameFromCode("IN", "TG")).toBe("Telangana");
    expect(regionNameFromCode("IN", "OR")).toBe("Odisha");
    expect(regionNameFromCode("IN", "CT")).toBe("Chhattisgarh");
    expect(regionNameFromCode("IN", "UT")).toBe("Uttarakhand");
  });

  it("names every US state and DC", () => {
    const codes = regionCodesFor("US");
    expect(codes).toHaveLength(51);
    expect(new Set(codes.map((code) => regionNameFromCode("US", code))).size).toBe(51);
    expect(regionNameFromCode("US", "DC")).toBe("District of Columbia");
    expect(regionNameFromCode("US", "CA")).toBe("California");
    expect(regionNameFromCode("US", "NY")).toBe("New York");
  });

  it("accepts prefixed and lower-case codes and rejects unknown ones", () => {
    expect(regionNameFromCode("IN", "IN-MH")).toBe("Maharashtra");
    expect(regionNameFromCode("in", "ka")).toBe("Karnataka");
    expect(regionNameFromCode("IN", "ZZ")).toBeNull();
    expect(regionNameFromCode("FR", "IDF")).toBeNull();
    expect(regionNameFromCode("IN", null)).toBeNull();
    expect(regionNameFromCode("IN", "constructor")).toBeNull();
    // The same code means different places in different countries.
    expect(regionNameFromCode("US", "GA")).toBe("Georgia");
    expect(regionNameFromCode("IN", "GA")).toBe("Goa");
  });

  it("names countries", () => {
    expect(countryNameFromCode("IN")).toBe("India");
    expect(countryNameFromCode("us")).toBe("United States");
    expect(countryNameFromCode("HK")).toBe("Hong Kong");
    expect(countryNameFromCode("XX")).toBeNull();
    expect(countryNameFromCode("IND")).toBeNull();
    expect(countryNameFromCode(null)).toBeNull();
  });
});

describe("client IP", () => {
  const request = (headers: Record<string, string>) =>
    new Request("https://linkto.in/p/l/creator", { headers });

  it("on Vercel reads only the headers Vercel overwrites", () => {
    const env = { VERCEL: "1" };
    const forged = {
      "cf-connecting-ip": "1.1.1.1",
      "true-client-ip": "2.2.2.2",
      "x-vercel-forwarded-for": "49.36.1.1",
      "x-real-ip": "49.36.1.1",
      "x-forwarded-for": "49.36.1.1",
    };
    expect(getClientIpFromRequest(request(forged), env)).toBe("49.36.1.1");
    // Client-supplied cf-* / true-client-ip never win, even alone.
    expect(
      getClientIpFromRequest(request({ "cf-connecting-ip": "1.1.1.1", "true-client-ip": "2.2.2.2" }), env)
    ).toBeNull();
    expect(
      getClientIpFromRequest(request({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "49.36.1.9, 10.0.0.1" }), env)
    ).toBe("49.36.1.9");
  });

  it("off Vercel, without a trusted proxy setting, believes no forwarding header", () => {
    // Any of these can be typed by the client.
    const forged: Record<string, string>[] = [
      { "x-real-ip": "198.51.100.77" },
      { "x-forwarded-for": "198.51.100.78" },
      { "x-forwarded-for": "49.36.1.2, 10.0.0.1" },
      { "x-vercel-forwarded-for": "1.1.1.1", "x-real-ip": "49.36.1.1" },
      { "cf-connecting-ip": "49.36.7.7", "true-client-ip": "49.36.7.8" },
    ];
    for (const headers of forged) {
      expect(getClientIpFromRequest(request(headers), {})).toBeNull();
    }
  });

  it("with TRUSTED_PROXY_HOPS takes the right-most X-Forwarded-For entry the client did not write", () => {
    const one = { TRUSTED_PROXY_HOPS: "1" };
    // nginx appended the address it saw; the client wrote the rest.
    expect(getClientIpFromRequest(request({ "x-forwarded-for": "49.36.1.5" }), one)).toBe("49.36.1.5");
    expect(getClientIpFromRequest(request({ "x-forwarded-for": "198.51.100.1, 1.2.3.4, 49.36.1.5" }), one)).toBe(
      "49.36.1.5"
    );
    // X-Real-IP is not read, so it cannot pick the address either.
    expect(
      getClientIpFromRequest(request({ "x-real-ip": "198.51.100.77", "x-forwarded-for": "49.36.1.5" }), one)
    ).toBe("49.36.1.5");
    expect(getClientIpFromRequest(request({ "x-real-ip": "198.51.100.77" }), one)).toBeNull();

    // A load balancer and nginx: the second entry from the right.
    const two = { TRUSTED_PROXY_HOPS: "2" };
    expect(getClientIpFromRequest(request({ "x-forwarded-for": "198.51.100.1, 49.36.1.6, 10.0.0.2" }), two)).toBe(
      "49.36.1.6"
    );
    // Fewer entries than proxies: the left-most is the best that is known.
    expect(getClientIpFromRequest(request({ "x-forwarded-for": "49.36.1.7" }), two)).toBe("49.36.1.7");
    // The trusted entry is not an address: nothing, rather than a client-written one.
    expect(getClientIpFromRequest(request({ "x-forwarded-for": "49.36.1.8, unknown" }), one)).toBeNull();
  });

  it("ignores a TRUSTED_PROXY_HOPS that is not 1-10, and on Vercel", () => {
    const headers = { "x-forwarded-for": "198.51.100.1, 49.36.1.5" };
    for (const value of ["", "0", "-1", "11", "1.5", "abc", "one"]) {
      expect(getClientIpFromRequest(request(headers), { TRUSTED_PROXY_HOPS: value })).toBeNull();
    }
    expect(trustedProxyHops({ TRUSTED_PROXY_HOPS: " 3 " })).toBe(3);
    expect(trustedProxyHops({})).toBe(0);
    // Vercel keeps its own rules: it overwrites X-Forwarded-For with one address.
    expect(
      getClientIpFromRequest(request({ "x-vercel-forwarded-for": "49.36.1.9", "x-forwarded-for": "49.36.1.9" }), {
        VERCEL: "1",
        TRUSTED_PROXY_HOPS: "2",
      })
    ).toBe("49.36.1.9");
  });

  it("reads Cloudflare headers only when told to trust them", () => {
    const headers = { "cf-connecting-ip": "49.36.7.7", "x-forwarded-for": "172.70.1.1" };
    expect(getClientIpFromRequest(request(headers), {})).toBeNull();
    expect(getClientIpFromRequest(request(headers), { TRUSTED_PROXY_HOPS: "1" })).toBe("172.70.1.1");
    expect(getClientIpFromRequest(request(headers), { TRUST_CLOUDFLARE_HEADERS: "1" })).toBe("49.36.7.7");
    expect(getClientIpFromRequest(request(headers), { VERCEL: "1", TRUST_CLOUDFLARE_HEADERS: "1" })).toBe(
      "49.36.7.7"
    );
  });

  it("skips values that are not IP addresses", () => {
    const vercel = { VERCEL: "1" };
    expect(getClientIpFromRequest(request({ "x-real-ip": "unknown", "x-forwarded-for": "49.36.1.1" }), vercel)).toBe(
      "49.36.1.1"
    );
    expect(getClientIpFromRequest(request({ "x-forwarded-for": "'; drop table--" }), vercel)).toBeNull();
    expect(
      getClientIpFromRequest(request({ "x-forwarded-for": "'; drop table--" }), { TRUSTED_PROXY_HOPS: "1" })
    ).toBeNull();
    expect(getClientIpFromRequest(request({}), vercel)).toBeNull();
  });

  it("rate-limit key: a configured trusted source still ignores made-up headers", () => {
    const forged = { "x-real-ip": "198.51.100.77", "x-forwarded-for": "198.51.100.1, 49.36.1.5" };
    expect(getRateLimitClientFromRequest(request(forged), { TRUSTED_PROXY_HOPS: "1" })).toEqual({
      ip: "49.36.1.5",
      trusted: true,
    });
    // The trusted header is missing (origin reached directly): no key, never a client-written one.
    expect(getRateLimitClientFromRequest(request({ "x-real-ip": "198.51.100.77" }), { TRUSTED_PROXY_HOPS: "1" })).toEqual(
      { ip: null, trusted: false }
    );
    expect(
      getRateLimitClientFromRequest(request({ "x-real-ip": "198.51.100.77" }), { TRUST_CLOUDFLARE_HEADERS: "1" })
    ).toEqual({ ip: null, trusted: false });
    expect(
      getRateLimitClientFromRequest(request({ "cf-connecting-ip": "49.36.7.7", "x-real-ip": "198.51.100.77" }), {
        TRUST_CLOUDFLARE_HEADERS: "1",
      })
    ).toEqual({ ip: "49.36.7.7", trusted: true });
    expect(getRateLimitClientFromRequest(request({ "x-real-ip": "49.36.1.1" }), { VERCEL: "1" })).toEqual({
      ip: "49.36.1.1",
      trusted: true,
    });
  });

  it("rate-limit key: without a trusted source, one untrusted key per forwarding header", () => {
    const key = (headers: Record<string, string>) => getRateLimitClientFromRequest(request(headers), {});
    // nginx: proxy_set_header X-Real-IP $remote_addr.
    expect(key({ "x-real-ip": "49.36.1.1", "x-forwarded-for": "198.51.100.1, 49.36.1.1" })).toEqual({
      ip: "49.36.1.1",
      trusted: false,
    });
    // Only X-Forwarded-For: the right-most entry, the one the nearest proxy appended.
    expect(key({ "x-forwarded-for": "198.51.100.1, 49.36.1.2" })).toEqual({ ip: "49.36.1.2", trusted: false });
    expect(key({ "x-real-ip": "unknown", "x-forwarded-for": "49.36.1.3" })).toEqual({ ip: "49.36.1.3", trusted: false });
    expect(key({ "x-forwarded-for": "49.36.1.4, garbage" })).toEqual({ ip: null, trusted: false });
    expect(key({})).toEqual({ ip: null, trusted: false });
    // The stored / geolocated address stays trusted-only.
    expect(getClientIpFromRequest(request({ "x-real-ip": "49.36.1.1" }), {})).toBeNull();
  });

  it("normalizes brackets, ports, zones and case", () => {
    expect(normalizeIp(" 49.36.1.1 ")).toBe("49.36.1.1");
    expect(normalizeIp("49.36.1.1:51234")).toBe("49.36.1.1");
    expect(normalizeIp("[2401:4900:1C00::1]:443")).toBe("2401:4900:1c00::1");
    expect(normalizeIp("FE80::1%eth0")).toBe("fe80::1");
    expect(normalizeIp("::ffff:10.0.0.1")).toBe("::ffff:10.0.0.1");
    for (const bad of ["", "localhost", "999.1.1.1", "1.2.3", "1:2", ":::", "12345::1", "1::2::3", "a".repeat(100)]) {
      expect(normalizeIp(bad), bad).toBeNull();
    }
  });
});
