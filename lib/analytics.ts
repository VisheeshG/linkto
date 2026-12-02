// Request helpers for click tracking.

type Env = Record<string, string | undefined>;

const LOOPBACK_IPS = new Set(["::1", "127.0.0.1", "localhost"]);

export function isLoopbackIp(ip: string | null | undefined): boolean {
  if (!ip) return false;
  const normalized = ip.trim().toLowerCase();
  return (
    LOOPBACK_IPS.has(normalized) ||
    normalized.startsWith("::ffff:127.") ||
    normalized.startsWith("127.")
  );
}

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6_CHARS = /^[0-9a-f:]+$/;

function parseIpv4(value: string): number[] | null {
  const match = IPV4_PATTERN.exec(value);
  if (!match) return null;
  const octets = match.slice(1).map(Number);
  return octets.every((octet) => octet <= 255) ? octets : null;
}

/** IPv6 groups (each 0..0xffff) with a trailing dotted IPv4 folded in, or null. */
function parseIpv6(value: string): number[] | null {
  if (value.length > 45 || !value.includes(":")) return null;

  let head = value;
  let tail: number[] = [];
  const lastColon = value.lastIndexOf(":");
  const maybeIpv4 = value.slice(lastColon + 1);
  if (maybeIpv4.includes(".")) {
    const octets = parseIpv4(maybeIpv4);
    if (!octets) return null;
    tail = [(octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]];
    head = value.slice(0, lastColon + 1);
    // "::ffff:" keeps its meaning, "1:2:" becomes "1:2".
    if (!head.endsWith("::")) head = head.slice(0, -1);
  }
  if (!IPV6_CHARS.test(head)) return null;

  const halves = head.split("::");
  if (halves.length > 2) return null;
  const toGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const groups: number[] = [];
    for (const group of part.split(":")) {
      if (group.length === 0 || group.length > 4) return null;
      groups.push(parseInt(group, 16));
    }
    return groups;
  };
  const left = toGroups(halves[0]);
  const right = halves.length === 2 ? toGroups(halves[1]) : [];
  if (!left || !right) return null;

  const explicit = left.length + right.length + tail.length;
  if (halves.length === 2) {
    if (explicit > 7) return null;
    return [...left, ...new Array<number>(8 - explicit).fill(0), ...right, ...tail];
  }
  return explicit === 8 ? [...left, ...tail] : null;
}

/**
 * Canonical-enough form of an IP address taken from a header: trimmed, lower
 * case, without brackets, port or IPv6 zone. Returns null for anything that is
 * not an IP address ("unknown", host names, garbage), so such values are never
 * stored, hashed or sent to a geolocation provider.
 */
export function normalizeIp(value: string | null | undefined): string | null {
  if (!value) return null;
  let ip = value.trim().toLowerCase();
  if (!ip || ip.length > 64) return null;

  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(ip);
  if (bracketed) ip = bracketed[1];
  const zone = ip.indexOf("%");
  if (zone !== -1) ip = ip.slice(0, zone);
  // "203.0.113.7:51234" (IPv4 with a port).
  const withPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip);
  if (withPort) ip = withPort[1];

  return parseIpv4(ip) || parseIpv6(ip) ? ip : null;
}

function isPublicIpv4(octets: number[]): boolean {
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return false; // "this" network, private, loopback
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 168) return false; // private
  if (a === 169 && b === 254) return false; // link-local
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}

/**
 * True only for a syntactically valid, publicly routable address. Loopback
 * (127/8, ::1), private (10/8, 172.16/12, 192.168/16, fc00::/7), link-local
 * (169.254/16, fe80::/10), carrier-grade NAT, multicast and unspecified
 * addresses are not public, and neither is anything that is not an IP.
 */
export function isPublicIp(ip: string | null | undefined): boolean {
  const normalized = normalizeIp(ip);
  if (!normalized) return false;

  const v4 = parseIpv4(normalized);
  if (v4) return isPublicIpv4(v4);

  const groups = parseIpv6(normalized);
  if (!groups) return false;
  const leadingZeros = groups.slice(0, 5).every((group) => group === 0);
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d) addresses.
  if (leadingZeros && (groups[5] === 0xffff || groups[5] === 0)) {
    if (groups[5] === 0 && groups[6] === 0 && groups[7] <= 1) return false; // :: and ::1
    return isPublicIpv4([groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff]);
  }
  if ((groups[0] & 0xfe00) === 0xfc00) return false; // unique local fc00::/7
  if ((groups[0] & 0xffc0) === 0xfe80) return false; // link-local fe80::/10
  if ((groups[0] & 0xff00) === 0xff00) return false; // multicast ff00::/8
  return true;
}

/** Most proxies TRUSTED_PROXY_HOPS can name; more is a configuration mistake. */
const MAX_TRUSTED_PROXY_HOPS = 10;

/**
 * TRUSTED_PROXY_HOPS as a number of proxies (1-10), or 0 when it is not set
 * or not a whole number in that range.
 */
export function trustedProxyHops(env: Env = process.env): number {
  const value = env.TRUSTED_PROXY_HOPS?.trim();
  if (!value || !/^\d{1,2}$/.test(value)) return 0;
  const hops = Number(value);
  return hops >= 1 && hops <= MAX_TRUSTED_PROXY_HOPS ? hops : 0;
}

/**
 * The address the outermost of `hops` trusted proxies saw, from
 * X-Forwarded-For. Each proxy appends the address it received the request
 * from, so the right-most `hops` entries were written by the trusted proxies
 * and everything to their left came from the client, who can write anything.
 * The entry `hops` places from the right is therefore the right-most one the
 * client could not choose. With fewer entries than that (the request skipped
 * an outer proxy), the left-most entry is the best that is known.
 */
function forwardedForHop(headers: Headers, hops: number): string | null {
  const entries = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  if (entries.length === 0) return null;
  return entries[Math.max(0, entries.length - hops)];
}

/**
 * The visitor's IP address, from request headers, or null when no header can
 * be trusted.
 *
 * Any header can be sent by the client, so a header is only read when the
 * platform in front of the app is known to overwrite it. Trust order:
 *
 * 1. `TRUST_CLOUDFLARE_HEADERS=1` (opt-in, for deployments whose only public
 *    entry is Cloudflare): `cf-connecting-ip`, then `true-client-ip`.
 *    Cloudflare replaces client-supplied copies. Never set this when the
 *    origin can also be reached directly, or visitors can pick their own IP.
 * 2. On Vercel (`VERCEL` is set by the platform): `x-vercel-forwarded-for`,
 *    then `x-real-ip`, then the first entry of `x-forwarded-for`. Vercel
 *    overwrites all three with the address it saw, so a client cannot choose
 *    its own IP there. `cf-*` / `true-client-ip` are ignored on Vercel unless
 *    rule 1 is switched on, because Vercel passes them through untouched.
 * 3. `TRUSTED_PROXY_HOPS=N` (opt-in, for self-hosting behind N reverse
 *    proxies that each append to `x-forwarded-for`, such as nginx with
 *    `$proxy_add_x_forwarded_for`): the `x-forwarded-for` entry N places from
 *    the right, the right-most address the client did not write.
 * 4. Anything else (self-hosted without that setting, local `next start`):
 *    null. `x-real-ip` and `x-forwarded-for` are then whatever the client
 *    sent, so they are not read: a visitor could otherwise pick a new address
 *    for every request and slip past the per-visitor limits, the click burst
 *    rule and unique-visitor counts.
 *
 * Values that are not IP addresses are skipped.
 */
export function getClientIpFromRequest(
  request: Request,
  env: Env = process.env
): string | null {
  const headers = request.headers;
  const first = (name: string) => headers.get(name)?.split(",")[0];
  const candidates: (string | null | undefined)[] = [];

  if (env.TRUST_CLOUDFLARE_HEADERS === "1") {
    candidates.push(headers.get("cf-connecting-ip"), headers.get("true-client-ip"));
  }
  if (env.VERCEL) {
    candidates.push(
      first("x-vercel-forwarded-for"),
      headers.get("x-real-ip"),
      first("x-forwarded-for")
    );
  } else {
    const hops = trustedProxyHops(env);
    if (hops > 0) candidates.push(forwardedForHop(headers, hops));
  }

  for (const value of candidates) {
    const ip = normalizeIp(value);
    if (ip) return ip;
  }

  return null;
}
