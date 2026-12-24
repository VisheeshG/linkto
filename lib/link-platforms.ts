/**
 * Platforms a creator posts a link on, guessed from a destination URL, and
 * the small URL helpers the link form and the link rows share.
 */

/** The choices offered in the link form, in this order; anything else is "Other". */
export const COMMON_PLATFORMS = ["Instagram", "YouTube", "X", "Facebook", "Newsletter", "Website"] as const;
export type CommonPlatform = (typeof COMMON_PLATFORMS)[number];

type HostRule = { platform: string; hosts: string[] };

// Matched against the host without "www."; a rule also covers its subdomains.
const HOST_RULES: HostRule[] = [
  { platform: "Instagram", hosts: ["instagram.com", "instagr.am", "ig.me"] },
  { platform: "YouTube", hosts: ["youtube.com", "youtu.be", "youtube-nocookie.com"] },
  { platform: "X", hosts: ["x.com", "twitter.com", "t.co"] },
  { platform: "Facebook", hosts: ["facebook.com", "fb.com", "fb.watch", "fb.me", "m.me"] },
  {
    platform: "Newsletter",
    hosts: ["substack.com", "beehiiv.com", "buttondown.email", "buttondown.com", "convertkit.com", "kit.com", "list-manage.com", "mailchi.mp", "ghost.io"],
  },
  { platform: "TikTok", hosts: ["tiktok.com"] },
  { platform: "LinkedIn", hosts: ["linkedin.com", "lnkd.in"] },
  { platform: "Spotify", hosts: ["spotify.com", "spotify.link"] },
  { platform: "Pinterest", hosts: ["pinterest.com", "pin.it"] },
  { platform: "Threads", hosts: ["threads.net", "threads.com"] },
  { platform: "Snapchat", hosts: ["snapchat.com"] },
  { platform: "Telegram", hosts: ["t.me", "telegram.me"] },
  { platform: "WhatsApp", hosts: ["whatsapp.com", "wa.me"] },
];

/** "www.YouTube.com" → "youtube.com". */
export function bareHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}

/**
 * The platform a destination belongs to when its host is recognisable
 * ("https://youtu.be/x" → "YouTube"), or null. A brand's own site is not
 * guessed as "Website": the link may well be posted on Instagram.
 */
export function guessPlatformFromUrl(url: string): string | null {
  const parsed = parseDestination(url);
  if (!parsed.ok) return null;
  const host = bareHost(parsed.host);
  for (const rule of HOST_RULES) {
    if (rule.hosts.some((candidate) => host === candidate || host.endsWith(`.${candidate}`))) {
      return rule.platform;
    }
  }
  return null;
}

/** Which form choice a saved platform maps to (case-insensitive), or "Other". */
export function platformChoice(platform: string): CommonPlatform | "Other" {
  const clean = platform.trim().toLowerCase();
  if (clean === "twitter") return "X";
  return COMMON_PLATFORMS.find((option) => option.toLowerCase() === clean) ?? "Other";
}

/**
 * Adds "https://" to something typed or pasted without a scheme
 * ("acme.in/shop" → "https://acme.in/shop"); trims spaces. Leaves anything
 * with a scheme (or empty) alone.
 */
export function withScheme(input: string): string {
  const value = input.trim();
  if (!value) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/:]+:\d+(\/|$)/.test(value)) return value;
  if (value.startsWith("//")) return `https:${value}`;
  return `https://${value}`;
}

export type ParsedDestination =
  | { ok: true; url: string; host: string; path: string }
  | { ok: false; reason: "empty" | "invalid" | "scheme" };

/**
 * Validates a destination as the link form does: http(s) only, a host with a
 * dot (or localhost), no spaces. `url` is the normalised value to save.
 */
export function parseDestination(input: string): ParsedDestination {
  const value = withScheme(input);
  if (!value) return { ok: false, reason: "empty" };
  if (/\s/.test(value)) return { ok: false, reason: "invalid" };
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return { ok: false, reason: "scheme" };
  const host = parsed.hostname;
  if (!host || (!host.includes(".") && host !== "localhost") || host.startsWith(".") || host.endsWith("..")) {
    return { ok: false, reason: "invalid" };
  }
  const path = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}${parsed.hash}`;
  return { ok: true, url: value, host: parsed.host, path };
}

/** The sentence shown under the destination field for a problem. */
export function destinationProblem(reason: "empty" | "invalid" | "scheme"): string {
  switch (reason) {
    case "empty":
      return "Enter where the link should go.";
    case "scheme":
      return "Use a web address that starts with http:// or https://.";
    default:
      return "That doesn't look like a web address. Check it, e.g. acme.in/offer.";
  }
}

/**
 * A destination split for a one-line display that is cut in the middle:
 * the host, the start of the path (which gives way first) and its last few
 * characters (which stay visible). Unparseable values come back whole.
 */
export function splitDestination(url: string, tailLength = 14): { host: string; head: string; tail: string } {
  const parsed = parseDestination(url);
  if (!parsed.ok) return { host: "", head: url, tail: "" };
  const host = bareHost(parsed.host);
  const path = parsed.path;
  if (path.length <= tailLength + 4) return { host, head: path, tail: "" };
  return { host, head: path.slice(0, path.length - tailLength), tail: path.slice(-tailLength) };
}

/**
 * A destination for a narrow (phone) line, where the links of one project
 * usually share a host and the host alone would fill the line: the path
 * without the host, split into the start of the path (which gives way
 * first), its last segment (which tells links apart and stays visible) and
 * the query and hash (cut at the end). The host is shown only when there is
 * no path. Unparseable values come back whole.
 */
export function splitDestinationPath(
  url: string,
  maxLast = 24
): { head: string; last: string; query: string } {
  const parsed = parseDestination(url);
  if (!parsed.ok) return { head: url, last: "", query: "" };
  const path = parsed.path;
  if (!path) return { head: bareHost(parsed.host), last: "", query: "" };
  const end = path.search(/[?#]/);
  const pathname = end === -1 ? path : path.slice(0, end);
  const query = end === -1 ? "" : path.slice(end);
  let cut = pathname.lastIndexOf("/") + 1;
  if (pathname.length - cut > maxLast) cut = pathname.length - maxLast;
  // One segment ("/shop"): nothing to cut before it.
  if (cut <= 1) return { head: "", last: pathname, query };
  return { head: pathname.slice(0, cut), last: pathname.slice(cut), query };
}

/** Comparable form of a destination for duplicate checks: no trailing slash, host lower-cased. */
export function destinationKey(url: string): string {
  const parsed = parseDestination(url);
  if (!parsed.ok) return url.trim();
  const host = parsed.host.toLowerCase();
  const scheme = parsed.url.slice(0, parsed.url.indexOf(":")).toLowerCase();
  return `${scheme}://${host}${parsed.path.replace(/\/(?=$|[?#])/, "")}`;
}
