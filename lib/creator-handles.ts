/**
 * Creator handles for per-creator tracking URLs.
 *
 * A link has one URL per creator (…/acme/diwali/abc123/asha). Everything here
 * is pure: reading a pasted list of handles, building each creator's URL,
 * exporting the list, and remembering it per link on this device.
 */
import { isValidSubmissionSegment } from "@/lib/slug-utils";
import { buildTrackingUrlTemplate } from "@/lib/tracking-url";

export const MAX_CREATOR_HANDLE_LENGTH = 64;
/** The characters the redirect has always accepted from the QR tool. */
export const CREATOR_HANDLE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
/** Most creators one link's list holds (and stores). */
export const MAX_CREATORS_PER_LINK = 1000;

export type InvalidCreatorEntry = {
  /** What was typed or pasted, after trimming. */
  input: string;
  /** Plain-language reason, written to follow the input ("asha! · only letters…"). */
  reason: string;
  /** A valid handle one step away (stray punctuation removed), when there is one. */
  suggestion?: string;
};

export type ParsedCreatorHandles = {
  /** Valid handles, first spelling of each, in the order they were given. */
  valid: string[];
  invalid: InvalidCreatorEntry[];
  /** Repeats of a handle already in `valid` (any letter case), as given. */
  duplicates: string[];
};

const REASON_SPACE = "has a space";
const REASON_CHARACTERS = "only letters a-z, numbers, dot, dash and underscore";
const REASON_LENGTH = `longer than ${MAX_CREATOR_HANDLE_LENGTH} characters`;
const REASON_TRAILING_DOT = "ends with a dot";
const REASON_EMPTY = "no handle";
const REASON_LINK = "a link we can't read a handle from";

/**
 * Why a single handle cannot be used, or null when it can. A trailing dot is
 * refused although the characters allow it: no platform has such handles, it
 * is nearly always the end of a sentence ("asha, vish, rohan."), and "." or
 * ".." would change the URL's path.
 */
export function validateCreatorHandle(handle: string): string | null {
  if (handle === "") return REASON_EMPTY;
  if (/\s/.test(handle)) return REASON_SPACE;
  if (!/^[A-Za-z0-9._-]+$/.test(handle)) return REASON_CHARACTERS;
  if (handle.length > MAX_CREATOR_HANDLE_LENGTH) return REASON_LENGTH;
  if (handle.endsWith(".")) return REASON_TRAILING_DOT;
  return null;
}

export function isValidCreatorHandle(handle: string): boolean {
  return validateCreatorHandle(handle) === null;
}

const INSTAGRAM_RESERVED = new Set([
  "p", "reel", "reels", "tv", "explore", "stories", "accounts", "direct", "about", "developer", "legal",
]);
const X_RESERVED = new Set([
  "home", "explore", "search", "hashtag", "i", "intent", "share", "settings", "notifications", "messages",
  "compose", "login", "signup",
]);

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function looksLikeLink(token: string): boolean {
  return /^(?:https?:\/\/|www\.)/i.test(token) || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i.test(token);
}

/**
 * The handle in a pasted profile link, when the link can only mean one
 * profile: instagram.com/asha.cooks/, youtube.com/@asha, x.com/asha,
 * tiktok.com/@asha (and threads). Post, video and channel-id links return
 * null rather than a guess.
 */
export function handleFromProfileUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, "");
  const segments = url.pathname.split("/").filter(Boolean).map(decodeSegment);
  const first = segments[0];
  if (!first) return null;

  switch (host) {
    case "instagram.com":
      if (segments.length !== 1 || INSTAGRAM_RESERVED.has(first.toLowerCase())) return null;
      return first.replace(/^@/, "") || null;
    case "x.com":
    case "twitter.com":
      if (segments.length !== 1 || X_RESERVED.has(first.toLowerCase())) return null;
      return first.replace(/^@/, "") || null;
    case "youtube.com":
    case "tiktok.com":
    case "threads.net":
    case "threads.com":
      // "@name" is always the profile, whatever follows (…/@asha/videos).
      return first.startsWith("@") && first.length > 1 ? first.slice(1) : null;
    default:
      return null;
  }
}

/** A valid handle left after removing stray punctuation from both ends, if any. */
function suggestFix(handle: string): string | undefined {
  const trimmed = handle.replace(/^[^A-Za-z0-9_-]+/, "").replace(/[^A-Za-z0-9_-]+$/, "");
  return trimmed !== handle && isValidCreatorHandle(trimmed) ? trimmed : undefined;
}

/**
 * Reads handles from typed or pasted text: separated by commas, semicolons,
 * spaces, tabs or new lines; a leading "@" and wrapping quotes are removed;
 * an unambiguous profile link becomes its handle. Nothing is thrown away
 * silently: every entry ends up in `valid`, `invalid` (with the reason) or
 * `duplicates`.
 */
export function parseCreatorHandles(text: string): ParsedCreatorHandles {
  const valid: string[] = [];
  const invalid: InvalidCreatorEntry[] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();
  const seenInvalid = new Set<string>();

  const reject = (input: string, reason: string, suggestion?: string) => {
    if (seenInvalid.has(input)) return;
    seenInvalid.add(input);
    invalid.push(suggestion ? { input, reason, suggestion } : { input, reason });
  };

  const tokens = text
    // Zero-width characters ride along in text copied from chats and sheets.
    .replace(/[​-‍⁠]/g, "")
    .split(/[\s,;，、]+/);

  for (const raw of tokens) {
    const token = raw.replace(/^["'`‘’“”]+|["'`‘’“”]+$/g, "");
    if (!token) continue;

    let handle: string;
    if (looksLikeLink(token)) {
      const fromLink = handleFromProfileUrl(token);
      if (fromLink === null) {
        reject(token, REASON_LINK);
        continue;
      }
      handle = fromLink;
    } else {
      handle = token.replace(/^@+/, "");
    }

    const reason = validateCreatorHandle(handle);
    if (reason) {
      reject(token, reason, suggestFix(handle));
      continue;
    }

    const key = handle.toLowerCase();
    if (seen.has(key)) {
      duplicates.push(handle);
      continue;
    }
    seen.add(key);
    valid.push(handle);
  }

  return { valid, invalid, duplicates };
}

export type AddCreatorHandlesResult = {
  /** The new list: this batch first (in the order given), then the earlier ones. */
  list: string[];
  added: string[];
  /** Handles already in the list (any letter case). */
  alreadyListed: string[];
  /** Handles that did not fit under `limit`. */
  overLimit: string[];
};

/** Adds handles to a list, newest batch first, without repeating a creator. */
export function addCreatorHandles(
  existing: readonly string[],
  incoming: readonly string[],
  limit: number = MAX_CREATORS_PER_LINK
): AddCreatorHandlesResult {
  const seen = new Set(existing.map((handle) => handle.toLowerCase()));
  const added: string[] = [];
  const alreadyListed: string[] = [];
  const overLimit: string[] = [];

  for (const handle of incoming) {
    const key = handle.toLowerCase();
    if (seen.has(key)) {
      alreadyListed.push(handle);
    } else if (existing.length + added.length >= limit) {
      overLimit.push(handle);
    } else {
      seen.add(key);
      added.push(handle);
    }
  }

  return { list: added.length ? [...added, ...existing] : [...existing], added, alreadyListed, overLimit };
}

/** One sentence for what an add did: "3 creators added, 1 not added". Empty when nothing happened. */
export function describeAddResult(counts: {
  added: number;
  alreadyListed?: number;
  notAdded?: number;
}): string {
  const { added, alreadyListed = 0, notAdded = 0 } = counts;
  const parts: string[] = [];
  if (added > 0) parts.push(`${added} ${added === 1 ? "creator" : "creators"} added`);
  if (alreadyListed > 0) parts.push(`${alreadyListed} already in the list`);
  if (notAdded > 0) parts.push(`${notAdded} not added`);
  return parts.join(", ");
}

export type CreatorUrlInput = {
  baseUrl: string;
  brandSlug?: string | null;
  projectSlug: string;
  shortCode: string;
  includeSubmissionInUrl?: boolean;
  /** A valid handle (see validateCreatorHandle). */
  creator: string;
  /** "sub1", "sub2", …; only used when the link has a submission segment. Defaults to "sub1". */
  submission?: string | null;
};

/** The URL one creator shares: the tracking URL template with their handle in place. */
export function buildCreatorUrl(input: CreatorUrlInput): string {
  return buildTrackingUrlTemplate({
    baseUrl: input.baseUrl,
    brandSlug: input.brandSlug,
    projectSlug: input.projectSlug,
    shortCode: input.shortCode,
    includeSubmissionInUrl: input.includeSubmissionInUrl,
    // A valid handle is unchanged by encoding; anything else stays one path segment.
    creatorPlaceholder: encodeURIComponent(input.creator),
    submissionPlaceholder:
      input.submission && isValidSubmissionSegment(input.submission) ? input.submission : "sub1",
  });
}

/** "sub3" from "sub3", "SUB3", " 3 " …; null when it is not a submission. */
export function normalizeSubmission(input: string): string | null {
  const value = input.trim().toLowerCase();
  const candidate = /^\d+$/.test(value) ? `sub${value}` : value;
  if (!isValidSubmissionSegment(candidate)) return null;
  // No leading zeros ("sub02"), so the same post always gets the same segment.
  return `sub${Number(candidate.slice(3))}`;
}

/** The next (+1) or previous (-1) submission, never below sub1. */
export function stepSubmission(submission: string, delta: number): string {
  const current = Number(normalizeSubmission(submission)?.slice(3) ?? 1);
  return `sub${Math.max(1, current + delta)}`;
}

export type CreatorLinkRow = { creator: string; url: string };

function csvField(value: string): string {
  return /[",\r\n]|^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV with a header row (RFC 4180: CRLF lines, quotes doubled). */
export function creatorLinksToCsv(rows: readonly CreatorLinkRow[]): string {
  const lines = [["creator", "url"], ...rows.map((row) => [row.creator, row.url])];
  return lines.map((fields) => fields.map(csvField).join(",")).join("\r\n") + "\r\n";
}

/** "handle<TAB>url" lines: pastes as two columns into Sheets and Excel, and reads fine in a chat. */
export function creatorLinksToTsv(rows: readonly CreatorLinkRow[]): string {
  return rows.map((row) => `${row.creator}\t${row.url}`).join("\n");
}

/** A file name from the link's title: "Diwali unboxing" → "diwali-unboxing-creator-links.csv". */
export function creatorLinksFileName(linkTitle: string, extension = "csv", suffix = "creator-links"): string {
  const slug = linkTitle
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${slug ? `${slug}-` : ""}${suffix}.${extension}`;
}

export type TrackingUrlParts = {
  /** Host without the scheme: "linkto.in". */
  host: string;
  /** Path up to and including the slash before the creator: "/acme/diwali/abc123/". */
  before: string;
  /** The creator segment, or null when the URL has none we can point at. */
  creator: string | null;
  /** True when the creator segment is the "[creator]" placeholder of a template. */
  placeholder: boolean;
  /** What follows the creator: "/sub1" or "". */
  after: string;
};

export const CREATOR_PLACEHOLDER = "[creator]";

/** Splits a tracking URL (or template) for display, locating the creator segment. */
export function splitTrackingUrl(url: string, creator?: string | null): TrackingUrlParts {
  const withoutScheme = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const slash = withoutScheme.indexOf("/");
  if (slash === -1) {
    return { host: withoutScheme, before: "", creator: null, placeholder: false, after: "" };
  }
  const host = withoutScheme.slice(0, slash);
  const path = withoutScheme.slice(slash);
  const segments = path.slice(1).split("/");
  const last = segments.length - 1;

  let index = -1;
  if (creator) {
    // The creator is the last segment, or the one before a trailing "sub1".
    if (last >= 1 && isValidSubmissionSegment(segments[last]) && segments[last - 1] === creator) {
      index = last - 1;
    } else {
      index = segments.lastIndexOf(creator);
    }
  }
  const placeholder = index === -1;
  if (placeholder) index = segments.lastIndexOf(CREATOR_PLACEHOLDER);
  if (index === -1) return { host, before: path, creator: null, placeholder: false, after: "" };

  const before = `/${segments.slice(0, index).map((segment) => `${segment}/`).join("")}`;
  const rest = segments.slice(index + 1);
  return {
    host,
    before,
    creator: segments[index],
    placeholder,
    after: rest.length ? `/${rest.join("/")}` : "",
  };
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Reading the property throws when storage is blocked (privacy modes, sandboxed frames).
    return null;
  }
}

function sanitizeStoredHandles(value: unknown): string[] {
  const candidates: unknown[] = Array.isArray(value)
    ? value
    : Array.isArray((value as { handles?: unknown } | null)?.handles)
      ? (value as { handles: unknown[] }).handles
      : [];
  const seen = new Set<string>();
  const handles: string[] = [];
  for (const candidate of candidates) {
    if (handles.length >= MAX_CREATORS_PER_LINK) break;
    if (typeof candidate !== "string" || !isValidCreatorHandle(candidate)) continue;
    const key = candidate.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    handles.push(candidate);
  }
  return handles;
}

export function creatorListStorageKey(linkId: string): string {
  return `linkto:creator-links:${linkId}`;
}

/**
 * The creator list of each link, remembered in this browser's localStorage.
 * Never throws: blocked or full storage and damaged entries read as an empty
 * list, and `set` / `clear` say whether the change was stored.
 */
export const creatorListStore = {
  get(linkId: string, storage: StorageLike | null = browserStorage()): string[] {
    if (!storage) return [];
    try {
      const raw = storage.getItem(creatorListStorageKey(linkId));
      return raw ? sanitizeStoredHandles(JSON.parse(raw)) : [];
    } catch {
      return [];
    }
  },

  set(linkId: string, handles: readonly string[], storage: StorageLike | null = browserStorage()): boolean {
    if (!storage) return false;
    try {
      const clean = sanitizeStoredHandles(handles);
      if (clean.length === 0) {
        storage.removeItem(creatorListStorageKey(linkId));
      } else {
        storage.setItem(creatorListStorageKey(linkId), JSON.stringify({ v: 1, handles: clean }));
      }
      return true;
    } catch {
      return false;
    }
  },

  clear(linkId: string, storage: StorageLike | null = browserStorage()): boolean {
    if (!storage) return false;
    try {
      storage.removeItem(creatorListStorageKey(linkId));
      return true;
    } catch {
      return false;
    }
  },
};
