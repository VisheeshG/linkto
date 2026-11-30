// Server-side IP geolocation + network (ASN / hosting) lookup for click tracking.
//
// Sources, in order:
// 1. A per-instance cache keyed by IP (successful lookups 6 hours, failures
//    10 minutes). Concurrent lookups of one IP share a single request.
// 2. ip-api.com: the Pro endpoint over HTTPS when IP_API_KEY is set, otherwise
//    the free endpoint (HTTP only, 45 requests per minute per IP, and they ban
//    addresses that keep sending past the limit). The free endpoint's
//    X-Rl / X-Ttl response headers are honoured: no request is sent while the
//    quota is used up. IP_API_URL points both at an ip-api compatible
//    endpoint instead (self-hosted, or a test double).
// 3. ipapi.co as a second provider.
// 4. The platform's geo headers (Vercel, optionally Cloudflare). They also
//    fill whatever a provider left empty.
//
// A lookup never queues behind a struggling provider: each provider has a
// circuit breaker (consecutive failures / timeouts / HTTP 429 switch it off
// for an exponentially growing period, then one probe request decides), the
// number of provider requests in flight per instance is capped, and whenever
// a provider is unavailable the answer comes from the platform headers at
// once.

import { normalizeAsn, type NetworkInfo } from "@/lib/bot-detection";
import { isPublicIp, normalizeIp } from "@/lib/analytics";
import { countryNameFromCode, regionNameFromCode } from "@/lib/geo-regions";
import { TtlCache } from "@/lib/ttl-cache";

export type GeoLookup = {
  country: string | null;
  state: string | null;
  city: string | null;
  network: NetworkInfo | null;
};

const EMPTY_LOOKUP: GeoLookup = {
  country: null,
  state: null,
  city: null,
  network: null,
};

type Env = Record<string, string | undefined>;

export const GEO_CACHE_MAX_ENTRIES = 20_000;
export const GEO_SUCCESS_TTL_MS = 6 * 60 * 60 * 1000;
export const GEO_FAILURE_TTL_MS = 10 * 60 * 1000;
export const GEO_PROVIDER_TIMEOUT_MS = 1500;
export const GEO_MAX_CONCURRENT_REQUESTS = 20;
/** ip-api.com free endpoint: requests per window. */
export const IP_API_FREE_LIMIT = 45;
export const IP_API_FREE_WINDOW_MS = 60_000;
export const BREAKER_FAILURE_THRESHOLD = 3;
export const BREAKER_BASE_BACKOFF_MS = 10_000;
export const BREAKER_MAX_BACKOFF_MS = 5 * 60 * 1000;

const IP_API_FIELDS =
  "status,message,country,regionName,city,isp,org,as,hosting";

const MAX_PLACE_LENGTH = 120;

// ---------------------------------------------------------------------------
// Platform headers
// ---------------------------------------------------------------------------

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function cleanPlace(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, MAX_PLACE_LENGTH) : null;
}

/**
 * Location (and, on Vercel, the network's AS number) from the platform's geo
 * headers.
 *
 * A client can send these headers itself, so each family is only read when
 * the platform that overwrites it is known to be in front of the app:
 * - `x-vercel-ip-*` only when `VERCEL` is set (Vercel replaces client-supplied
 *   copies on every request).
 * - `cf-*` only with `TRUST_CLOUDFLARE_HEADERS=1`. When trusted, Cloudflare's
 *   values win: behind Cloudflare, Vercel's headers describe the Cloudflare
 *   edge that forwarded the request, not the visitor.
 *
 * Region codes become the names the lookup provider uses (lib/geo-regions.ts);
 * an unknown code leaves the state empty.
 */
export function geoFromPlatformHeaders(
  headers: Headers,
  env: Env = process.env
): GeoLookup {
  let countryCode: string | null = null;
  let regionCode: string | null = null;
  let city: string | null = null;
  let asn: string | null = null;

  if (env.TRUST_CLOUDFLARE_HEADERS === "1" && headers.get("cf-ipcountry")) {
    countryCode = headers.get("cf-ipcountry");
    regionCode = headers.get("cf-region-code");
    city = headers.get("cf-ipcity");
  } else if (env.VERCEL) {
    countryCode = headers.get("x-vercel-ip-country");
    regionCode = headers.get("x-vercel-ip-country-region");
    const encodedCity = headers.get("x-vercel-ip-city");
    city = encodedCity ? safeDecode(encodedCity) : null;
    asn = normalizeAsn(headers.get("x-vercel-ip-as-number"));
  }

  const country = countryNameFromCode(countryCode);
  return {
    country,
    state: country ? regionNameFromCode(countryCode, regionCode) : null,
    city: cleanPlace(city),
    network: asn ? { asn, isp: null, org: null, isHosting: null } : null,
  };
}

function hasData(geo: GeoLookup): boolean {
  return !!(geo.country || geo.state || geo.city || geo.network);
}

/** Provider data first; the headers fill what the provider left empty. */
function mergeWithHeaders(provider: GeoLookup | null, fromHeaders: GeoLookup): GeoLookup {
  if (!provider) return hasData(fromHeaders) ? fromHeaders : EMPTY_LOOKUP;

  // Never combine a state or city from one country with another country.
  const sameCountry =
    !provider.country || !fromHeaders.country || provider.country === fromHeaders.country;
  const sameState =
    sameCountry &&
    (!provider.state || !fromHeaders.state || provider.state === fromHeaders.state);

  let network = provider.network ?? fromHeaders.network;
  if (network && !network.asn && fromHeaders.network?.asn) {
    network = { ...network, asn: fromHeaders.network.asn };
  }

  return {
    country: provider.country ?? fromHeaders.country,
    state: provider.state ?? (sameCountry ? fromHeaders.state : null),
    city: provider.city ?? (sameState ? fromHeaders.city : null),
    network,
  };
}

// ---------------------------------------------------------------------------
// Circuit breaker and request budget
// ---------------------------------------------------------------------------

type Permit = { probe: boolean };

export type BreakerState = "closed" | "open" | "half-open";

/**
 * Closed: requests pass. After `threshold` consecutive failures it opens and
 * requests are refused for a back-off period that doubles on every further
 * trip (capped). After the period one probe request is let through: success
 * closes the breaker, failure opens it again for the next, longer period.
 */
class CircuitBreaker {
  private failures = 0;
  private trips = 0;
  private open = false;
  private openUntil = 0;
  private probeInFlight = false;

  constructor(private readonly now: () => number) {}

  get state(): BreakerState {
    if (!this.open) return "closed";
    return this.now() < this.openUntil ? "open" : "half-open";
  }

  /** Whether a request would be let through right now (no side effects). */
  get available(): boolean {
    if (!this.open) return true;
    return this.now() >= this.openUntil && !this.probeInFlight;
  }

  acquire(): Permit | null {
    if (!this.open) return { probe: false };
    if (this.now() < this.openUntil || this.probeInFlight) return null;
    this.probeInFlight = true;
    return { probe: true };
  }

  success(permit: Permit): void {
    if (permit.probe) this.probeInFlight = false;
    this.failures = 0;
    this.trips = 0;
    this.open = false;
  }

  failure(permit: Permit): void {
    if (permit.probe) {
      this.probeInFlight = false;
      this.trip();
      return;
    }
    // A request sent before the breaker opened: it already did its counting.
    if (this.open) return;
    this.failures += 1;
    if (this.failures >= BREAKER_FAILURE_THRESHOLD) this.trip();
  }

  private trip(): void {
    const backoff = Math.min(
      BREAKER_BASE_BACKOFF_MS * 2 ** this.trips,
      BREAKER_MAX_BACKOFF_MS
    );
    this.trips += 1;
    this.failures = 0;
    this.open = true;
    this.openUntil = this.now() + backoff;
  }
}

function parseHeaderInt(value: string | null): number | null {
  if (value === null || !/^\s*\d+\s*$/.test(value)) return null;
  return parseInt(value, 10);
}

/**
 * Request quota of the ip-api endpoint, driven by its X-Rl (requests left)
 * and X-Ttl (seconds until the window resets) response headers. Requests in
 * flight count against the quota, so a burst cannot overshoot it while the
 * first answers are still on their way. `assumedLimit` is the quota assumed
 * before any header has been seen (Infinity: none, for endpoints that only
 * limit when they say so).
 */
class RequestBudget {
  private remaining: number;
  private resetAt: number | null = null;
  private inFlight = 0;

  constructor(
    private readonly now: () => number,
    private readonly assumedLimit: number
  ) {
    this.remaining = assumedLimit;
  }

  private roll(): void {
    if (this.resetAt !== null && this.now() >= this.resetAt) {
      this.remaining = this.assumedLimit;
      this.resetAt = null;
    }
  }

  get left(): number {
    this.roll();
    return Math.max(0, this.remaining - this.inFlight);
  }

  sent(): void {
    this.roll();
    this.inFlight += 1;
    if (this.resetAt === null && Number.isFinite(this.assumedLimit)) {
      this.resetAt = this.now() + IP_API_FREE_WINDOW_MS;
    }
  }

  /** `headers` is null when no response arrived (timeout, network error). */
  settled(headers: Headers | null): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.roll();

    const left = headers ? parseHeaderInt(headers.get("x-rl")) : null;
    const ttl = headers ? parseHeaderInt(headers.get("x-ttl")) : null;
    if (left === null || ttl === null) {
      // No quota headers: count the request ourselves.
      this.remaining = Math.max(0, this.remaining - 1);
      return;
    }

    const reportedReset = this.now() + ttl * 1000;
    // X-Ttl only counts down within a window, so a jump up means a new one.
    const newWindow = this.resetAt === null || reportedReset > this.resetAt + 5000;
    // Answers can arrive out of order: within a window only ever go down.
    this.remaining = newWindow ? left : Math.min(this.remaining, left);
    this.resetAt = reportedReset;
  }
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

type FetchResponse = {
  ok: boolean;
  status: number;
  headers: Headers;
  json(): Promise<unknown>;
};

export type GeoFetch = (
  url: string,
  init: { signal?: AbortSignal }
) => Promise<FetchResponse>;

type ProviderOutcome =
  | { kind: "ok"; geo: GeoLookup }
  /** The provider answered: it knows nothing about this address. */
  | { kind: "no-data" }
  /** Timeout, network error, HTTP error or an unreadable answer. */
  | { kind: "failure" };

type ProviderResult = { outcome: ProviderOutcome; headers: Headers | null };

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseIpApi(data: unknown): ProviderOutcome {
  if (!data || typeof data !== "object") return { kind: "failure" };
  const d = data as Record<string, unknown>;
  if (d.status !== "success") {
    // "private range", "reserved range", "invalid query": a definite answer.
    return d.status === "fail" ? { kind: "no-data" } : { kind: "failure" };
  }
  return {
    kind: "ok",
    geo: {
      country: text(d.country),
      state: text(d.regionName),
      city: text(d.city),
      network: {
        asn: normalizeAsn(typeof d.as === "string" ? d.as : null),
        isp: text(d.isp),
        org: text(d.org),
        isHosting: typeof d.hosting === "boolean" ? d.hosting : null,
      },
    },
  };
}

function parseIpapiCo(data: unknown): ProviderOutcome {
  if (!data || typeof data !== "object") return { kind: "failure" };
  const d = data as Record<string, unknown>;
  if (d.error) {
    return /reserved|invalid ip/i.test(String(d.reason ?? ""))
      ? { kind: "no-data" }
      : { kind: "failure" };
  }
  return {
    kind: "ok",
    geo: {
      country: text(d.country_name),
      state: text(d.region),
      city: text(d.city),
      network: {
        asn: normalizeAsn(typeof d.asn === "string" ? d.asn : null),
        isp: text(d.org),
        org: text(d.org),
        isHosting: null,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Resolver
// ---------------------------------------------------------------------------

export type GeoResolverOptions = {
  fetch?: GeoFetch;
  now?: () => number;
  /** Environment to read IP_API_KEY, IP_API_URL, VERCEL, ... from. */
  env?: () => Env;
  maxCacheEntries?: number;
  maxConcurrentRequests?: number;
  /** Signal that aborts a provider request after `ms` (tests: return undefined). */
  timeoutSignal?: (ms: number) => AbortSignal | undefined;
};

export type LookupGeoOptions = {
  /**
   * Answer from the cache and the platform headers only; never start a
   * provider request. Used when the instance is already behind on
   * background work.
   */
  skipProviders?: boolean;
};

export type GeoResolverStats = {
  cacheSize: number;
  inFlightRequests: number;
  pendingLookups: number;
  ipApiBreaker: BreakerState;
  ipapiCoBreaker: BreakerState;
  /** Requests left in the ip-api quota window; null when no quota applies. */
  ipApiQuotaLeft: number | null;
};

type Provider = {
  breaker: CircuitBreaker;
  budget: () => RequestBudget | null;
  url: (ip: string) => string;
  parse: (data: unknown) => ProviderOutcome;
};

export function createGeoResolver(options: GeoResolverOptions = {}) {
  const now = options.now ?? Date.now;
  const env = options.env ?? (() => process.env);
  const doFetch: GeoFetch = options.fetch ?? ((url, init) => fetch(url, init));
  const maxConcurrent = options.maxConcurrentRequests ?? GEO_MAX_CONCURRENT_REQUESTS;
  const timeoutSignal =
    options.timeoutSignal ?? ((ms: number) => AbortSignal.timeout(ms));

  /** `geo: null` records a failed lookup. */
  const cache = new TtlCache<{ geo: GeoLookup | null }>(
    options.maxCacheEntries ?? GEO_CACHE_MAX_ENTRIES,
    now
  );
  const pending = new Map<string, Promise<GeoLookup | null>>();
  let inFlightRequests = 0;

  // The quota belongs to an endpoint: start over when the configuration
  // changes (only ever happens in tests).
  let budget: RequestBudget | null = null;
  let budgetFor = "";
  const ipApiBudget = (): RequestBudget | null => {
    const { IP_API_KEY: key, IP_API_URL: customUrl } = env();
    if (key) return null; // Pro endpoint: unlimited
    const endpoint = customUrl?.trim() || "free";
    if (!budget || budgetFor !== endpoint) {
      // A custom endpoint is only limited when it sends quota headers.
      budget = new RequestBudget(now, endpoint === "free" ? IP_API_FREE_LIMIT : Infinity);
      budgetFor = endpoint;
    }
    return budget;
  };

  const ipApi: Provider = {
    breaker: new CircuitBreaker(now),
    budget: ipApiBudget,
    url: (ip) => {
      const { IP_API_KEY: key, IP_API_URL: customUrl } = env();
      const base =
        customUrl?.trim().replace(/\/+$/, "") ||
        (key ? "https://pro.ip-api.com" : "http://ip-api.com");
      const query = `fields=${IP_API_FIELDS}${key ? `&key=${encodeURIComponent(key)}` : ""}`;
      return `${base}/json/${encodeURIComponent(ip)}?${query}`;
    },
    parse: parseIpApi,
  };

  const ipapiCo: Provider = {
    breaker: new CircuitBreaker(now),
    budget: () => null,
    url: (ip) => `https://ipapi.co/${encodeURIComponent(ip)}/json/`,
    parse: parseIpapiCo,
  };

  const providers = [ipApi, ipapiCo];

  async function request(provider: Provider, ip: string): Promise<ProviderResult> {
    try {
      const response = await doFetch(provider.url(ip), {
        signal: timeoutSignal(GEO_PROVIDER_TIMEOUT_MS),
      });
      if (!response.ok) return { outcome: { kind: "failure" }, headers: response.headers };
      return { outcome: provider.parse(await response.json()), headers: response.headers };
    } catch {
      return { outcome: { kind: "failure" }, headers: null };
    }
  }

  /**
   * One request to one provider, or null when it may not be sent right now
   * (concurrency cap reached, quota used up, breaker open).
   */
  async function tryProvider(provider: Provider, ip: string): Promise<ProviderOutcome | null> {
    if (inFlightRequests >= maxConcurrent) return null;
    const providerBudget = provider.budget();
    if (providerBudget && providerBudget.left <= 0) return null;
    const permit = provider.breaker.acquire();
    if (!permit) return null;

    inFlightRequests += 1;
    providerBudget?.sent();
    let result: ProviderResult = { outcome: { kind: "failure" }, headers: null };
    try {
      result = await request(provider, ip);
    } finally {
      inFlightRequests -= 1;
      providerBudget?.settled(result.headers);
      if (result.outcome.kind === "failure") provider.breaker.failure(permit);
      else provider.breaker.success(permit);
    }
    return result.outcome;
  }

  async function queryProviders(ip: string): Promise<GeoLookup | null> {
    let attempted = 0;
    let skipped = 0;
    let definiteNoData = false;

    for (const provider of providers) {
      const outcome = await tryProvider(provider, ip);
      if (!outcome) {
        skipped += 1;
        continue;
      }
      attempted += 1;
      if (outcome.kind === "ok") {
        cache.set(ip, { geo: outcome.geo }, GEO_SUCCESS_TTL_MS);
        return outcome.geo;
      }
      if (outcome.kind === "no-data") {
        definiteNoData = true;
        break;
      }
    }

    // Remember a failure only when this address really was tried everywhere
    // (or a provider said it has nothing): an address that was merely skipped
    // for lack of quota deserves a lookup as soon as there is room again.
    if (definiteNoData || (attempted > 0 && skipped === 0)) {
      cache.set(ip, { geo: null }, GEO_FAILURE_TTL_MS);
    }
    return null;
  }

  async function lookup(
    ip: string | null,
    headers: Headers,
    lookupOptions: LookupGeoOptions = {}
  ): Promise<GeoLookup> {
    const fromHeaders = geoFromPlatformHeaders(headers, env());

    // Loopback, private and link-local addresses (and anything that is not
    // an IP address) are never sent to a provider.
    const key = normalizeIp(ip);
    if (!key || !isPublicIp(key)) return mergeWithHeaders(null, fromHeaders);

    const cached = cache.get(key);
    if (cached) return mergeWithHeaders(cached.geo, fromHeaders);
    if (lookupOptions.skipProviders) return mergeWithHeaders(null, fromHeaders);

    let shared = pending.get(key);
    if (!shared) {
      shared = queryProviders(key)
        .catch(() => null)
        .finally(() => pending.delete(key));
      pending.set(key, shared);
    }
    return mergeWithHeaders(await shared, fromHeaders);
  }

  function stats(): GeoResolverStats {
    return {
      cacheSize: cache.size,
      inFlightRequests,
      pendingLookups: pending.size,
      ipApiBreaker: ipApi.breaker.state,
      ipapiCoBreaker: ipapiCo.breaker.state,
      ipApiQuotaLeft: ipApiBudget()?.left ?? null,
    };
  }

  return { lookup, stats, clearCache: () => cache.clear() };
}

const defaultResolver = createGeoResolver();

/**
 * Location and network of an IP address. Never throws and never waits on a
 * provider that is unavailable; see the top of this file for the sources.
 */
export function lookupGeo(
  ip: string | null,
  headers: Headers,
  options?: LookupGeoOptions
): Promise<GeoLookup> {
  return defaultResolver.lookup(ip, headers, options);
}

/** Cache, breaker and quota state of this instance's resolver. */
export function geoResolverStats(): GeoResolverStats {
  return defaultResolver.stats();
}
