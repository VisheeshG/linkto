import { describe, expect, it } from "vitest";
import {
  MAX_CREATORS_PER_LINK,
  addCreatorHandles,
  buildCreatorUrl,
  creatorLinksFileName,
  creatorLinksToCsv,
  creatorLinksToTsv,
  creatorListStorageKey,
  creatorListStore,
  describeAddResult,
  handleFromProfileUrl,
  normalizeSubmission,
  parseCreatorHandles,
  splitTrackingUrl,
  stepSubmission,
  validateCreatorHandle,
} from "@/lib/creator-handles";
import { parseCreatorAndSubmission } from "@/lib/tracking-redirect";
import { buildTrackingUrlTemplate } from "@/lib/tracking-url";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const brokenStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("quota");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("parseCreatorHandles", () => {
  it("splits on commas, spaces, tabs and new lines", () => {
    expect(parseCreatorHandles("asha, vish rohan").valid).toEqual(["asha", "vish", "rohan"]);
    expect(parseCreatorHandles("asha\nvish\r\nrohan\n\n").valid).toEqual(["asha", "vish", "rohan"]);
    expect(parseCreatorHandles("asha\tvish;rohan ,, meera").valid).toEqual(["asha", "vish", "rohan", "meera"]);
  });

  it("returns nothing for empty or separator-only text", () => {
    expect(parseCreatorHandles("")).toEqual({ valid: [], invalid: [], duplicates: [] });
    expect(parseCreatorHandles(" ,\n\t, ")).toEqual({ valid: [], invalid: [], duplicates: [] });
  });

  it("strips a leading @, wrapping quotes and zero-width characters", () => {
    expect(parseCreatorHandles("@asha @@vish").valid).toEqual(["asha", "vish"]);
    expect(parseCreatorHandles('"asha","vish"\n“rohan”').valid).toEqual(["asha", "vish", "rohan"]);
    expect(parseCreatorHandles("﻿asha​, vi‍sh rohan").valid).toEqual(["asha", "vish", "rohan"]);
  });

  it("keeps dots, dashes and underscores", () => {
    expect(parseCreatorHandles("asha.cooks _vish_ fit-with-riya A1").valid).toEqual([
      "asha.cooks",
      "_vish_",
      "fit-with-riya",
      "A1",
    ]);
  });

  it("de-duplicates case-insensitively, keeps the first spelling and reports the repeats", () => {
    const result = parseCreatorHandles("Asha, asha, @ASHA, vish, instagram.com/asha");
    expect(result.valid).toEqual(["Asha", "vish"]);
    expect(result.duplicates).toEqual(["asha", "ASHA", "asha"]);
    expect(result.invalid).toEqual([]);
  });

  it("reads the handle from unambiguous profile links", () => {
    const text = [
      "instagram.com/asha.cooks/",
      "https://www.instagram.com/vish_fit?igsh=abc123",
      "youtube.com/@rohan",
      "https://www.youtube.com/@meera/videos",
      "x.com/kabir",
      "https://twitter.com/Zoya",
      "tiktok.com/@dev",
      "https://m.tiktok.com/@isha/video/7301234567890",
      "threads.net/@tara",
    ].join("\n");
    expect(parseCreatorHandles(text)).toEqual({
      valid: ["asha.cooks", "vish_fit", "rohan", "meera", "kabir", "Zoya", "dev", "isha", "tara"],
      invalid: [],
      duplicates: [],
    });
  });

  it("refuses links that do not name one profile", () => {
    const links = [
      "instagram.com/p/Cx12345/",
      "https://www.instagram.com/reel/Cx12345/",
      "instagram.com/asha/reels/",
      "youtube.com/watch?v=dQw4w9WgXcQ",
      "youtube.com/channel/UC123",
      "youtube.com/c/Asha",
      "x.com/asha/status/123",
      "x.com/home",
      "tiktok.com/asha",
      "https://example.com/asha",
      "https://instagram.com/",
      "asha.cooks/",
    ];
    const result = parseCreatorHandles(links.join(" "));
    expect(result.valid).toEqual([]);
    expect(result.invalid.map((entry) => entry.input)).toEqual(links);
    expect(new Set(result.invalid.map((entry) => entry.reason))).toEqual(
      new Set(["a link we can't read a handle from"])
    );
  });

  it("lists what it cannot use, with a plain reason, and drops nothing", () => {
    const result = parseCreatorHandles("asha, आशा, vish🔥, ro/han, a&b, rohan");
    expect(result.valid).toEqual(["asha", "rohan"]);
    expect(result.invalid).toEqual([
      { input: "आशा", reason: "only letters a-z, numbers, dot, dash and underscore" },
      { input: "vish🔥", reason: "only letters a-z, numbers, dot, dash and underscore", suggestion: "vish" },
      { input: "ro/han", reason: "only letters a-z, numbers, dot, dash and underscore" },
      { input: "a&b", reason: "only letters a-z, numbers, dot, dash and underscore" },
    ]);
  });

  it("limits a handle to 64 characters", () => {
    const ok = "a".repeat(64);
    const long = "b".repeat(65);
    const result = parseCreatorHandles(`${ok} ${long}`);
    expect(result.valid).toEqual([ok]);
    expect(result.invalid).toEqual([{ input: long, reason: "longer than 64 characters" }]);
  });

  it("offers the handle without stray punctuation instead of changing it silently", () => {
    const result = parseCreatorHandles("asha, vish, rohan. (meera) kabir! . .. @ instagram.com/zoya.");
    expect(result.valid).toEqual(["asha", "vish"]);
    expect(result.invalid).toEqual([
      { input: "rohan.", reason: "ends with a dot", suggestion: "rohan" },
      { input: "(meera)", reason: "only letters a-z, numbers, dot, dash and underscore", suggestion: "meera" },
      { input: "kabir!", reason: "only letters a-z, numbers, dot, dash and underscore", suggestion: "kabir" },
      { input: ".", reason: "ends with a dot" },
      { input: "..", reason: "ends with a dot" },
      { input: "@", reason: "no handle" },
      { input: "instagram.com/zoya.", reason: "ends with a dot", suggestion: "zoya" },
    ]);
  });

  it("lists a repeated invalid entry once", () => {
    expect(parseCreatorHandles("a&b a&b a&b").invalid).toHaveLength(1);
  });

  it("handles a 500-line paste", () => {
    const lines = Array.from({ length: 500 }, (_, i) => `@creator_${i}`);
    const result = parseCreatorHandles(lines.join("\n"));
    expect(result.valid).toHaveLength(500);
    expect(result.valid[499]).toBe("creator_499");
    expect(result.invalid).toEqual([]);
  });

  it("only ever returns handles made of URL-safe characters", () => {
    const messy = "asha ?x=1 #tag a%20b ../etc a\\b <b> vish";
    for (const handle of parseCreatorHandles(messy).valid) {
      expect(handle).toMatch(/^[A-Za-z0-9._-]{1,64}$/);
      expect(encodeURIComponent(handle)).toBe(handle);
    }
    expect(parseCreatorHandles(messy).valid).toEqual(["asha", "vish"]);
  });
});

describe("validateCreatorHandle", () => {
  it("accepts what the redirect accepts and explains the rest", () => {
    expect(validateCreatorHandle("asha.cooks_1-x")).toBeNull();
    expect(validateCreatorHandle("")).toBe("no handle");
    expect(validateCreatorHandle("asha cooks")).toBe("has a space");
    expect(validateCreatorHandle("asha@cooks")).toBe("only letters a-z, numbers, dot, dash and underscore");
    expect(validateCreatorHandle("a".repeat(65))).toBe("longer than 64 characters");
    expect(validateCreatorHandle("asha.")).toBe("ends with a dot");
  });
});

describe("handleFromProfileUrl", () => {
  it("returns null for anything that is not a known profile link", () => {
    expect(handleFromProfileUrl("not a url")).toBeNull();
    expect(handleFromProfileUrl("https://linkedin.com/in/asha")).toBeNull();
    expect(handleFromProfileUrl("instagram.com/@asha")).toBe("asha");
    expect(handleFromProfileUrl("youtube.com/@")).toBeNull();
  });
});

describe("addCreatorHandles", () => {
  it("puts the new batch first, in the order given", () => {
    const result = addCreatorHandles(["asha", "vish"], ["rohan", "meera"]);
    expect(result.list).toEqual(["rohan", "meera", "asha", "vish"]);
    expect(result.added).toEqual(["rohan", "meera"]);
  });

  it("skips creators already listed, whatever the letter case", () => {
    const result = addCreatorHandles(["Asha"], ["asha", "ASHA", "vish"]);
    expect(result.list).toEqual(["vish", "Asha"]);
    expect(result.alreadyListed).toEqual(["asha", "ASHA"]);
  });

  it("reports what does not fit under the limit", () => {
    const result = addCreatorHandles(["a", "b"], ["c", "d", "e", "a"], 3);
    expect(result.list).toEqual(["c", "a", "b"]);
    expect(result.overLimit).toEqual(["d", "e"]);
    expect(result.alreadyListed).toEqual(["a"]);
  });

  it("does not mutate its input", () => {
    const existing = ["asha"];
    const result = addCreatorHandles(existing, []);
    expect(result.list).toEqual(["asha"]);
    expect(result.list).not.toBe(existing);
  });
});

describe("describeAddResult", () => {
  it("writes one plain sentence", () => {
    expect(describeAddResult({ added: 3, notAdded: 1 })).toBe("3 creators added, 1 not added");
    expect(describeAddResult({ added: 1 })).toBe("1 creator added");
    expect(describeAddResult({ added: 0, alreadyListed: 2 })).toBe("2 already in the list");
    expect(describeAddResult({ added: 2, alreadyListed: 1, notAdded: 4 })).toBe(
      "2 creators added, 1 already in the list, 4 not added"
    );
    expect(describeAddResult({ added: 0 })).toBe("");
  });
});

describe("buildCreatorUrl", () => {
  const base = { baseUrl: "https://linkto.in/", projectSlug: "diwali", shortCode: "abc123" };

  it("matches the tracking URL template with the handle in place", () => {
    for (const brandSlug of ["acme", null]) {
      for (const includeSubmissionInUrl of [true, false]) {
        const template = buildTrackingUrlTemplate({ ...base, brandSlug, includeSubmissionInUrl });
        expect(buildCreatorUrl({ ...base, brandSlug, includeSubmissionInUrl, creator: "asha.cooks" })).toBe(
          template.replace("[creator]", "asha.cooks")
        );
      }
    }
  });

  it("builds every shape of URL", () => {
    expect(buildCreatorUrl({ ...base, brandSlug: "acme", creator: "asha" })).toBe(
      "https://linkto.in/acme/diwali/abc123/asha"
    );
    expect(buildCreatorUrl({ ...base, creator: "asha" })).toBe("https://linkto.in/diwali/abc123/asha");
    expect(buildCreatorUrl({ ...base, brandSlug: "acme", includeSubmissionInUrl: true, creator: "asha" })).toBe(
      "https://linkto.in/acme/diwali/abc123/asha/sub1"
    );
    expect(
      buildCreatorUrl({ ...base, includeSubmissionInUrl: true, creator: "asha", submission: "sub12" })
    ).toBe("https://linkto.in/diwali/abc123/asha/sub12");
  });

  it("ignores the submission when the link has no submission segment", () => {
    expect(buildCreatorUrl({ ...base, creator: "asha", submission: "sub2" })).toBe(
      "https://linkto.in/diwali/abc123/asha"
    );
  });

  it("falls back to sub1 for a submission the redirect would reject", () => {
    expect(
      buildCreatorUrl({ ...base, includeSubmissionInUrl: true, creator: "asha", submission: "second" })
    ).toBe("https://linkto.in/diwali/abc123/asha/sub1");
  });

  it("keeps anything unexpected inside one path segment", () => {
    expect(buildCreatorUrl({ ...base, creator: "a/b c" })).toBe("https://linkto.in/diwali/abc123/a%2Fb%20c");
  });

  it("is read back by the redirect as the same creator and submission", () => {
    const creators = ["asha", "Asha.Cooks", "_vish_", "fit-with-riya", "sub1", "a".repeat(64)];
    for (const creator of creators) {
      for (const brandSlug of ["acme", null]) {
        for (const submission of [null, "sub1", "sub7"]) {
          const url = buildCreatorUrl({
            ...base,
            brandSlug,
            includeSubmissionInUrl: submission !== null,
            creator,
            submission,
          });
          const segments = new URL(url).pathname.split("/").filter(Boolean);
          // The route resolves the link from the first 3 (branded) or 2 segments; the rest is ours.
          const additional = segments.slice(brandSlug ? 3 : 2);
          const parsed = parseCreatorAndSubmission(additional, { submission_number: "link-default" });
          expect(parsed).toEqual({
            creatorUsername: creator,
            submissionNumber: submission ?? "link-default",
            valid: true,
          });
        }
      }
    }
  });
});

describe("submission helpers", () => {
  it("normalizes what people type", () => {
    expect(normalizeSubmission("sub2")).toBe("sub2");
    expect(normalizeSubmission(" SUB3 ")).toBe("sub3");
    expect(normalizeSubmission("4")).toBe("sub4");
    expect(normalizeSubmission("sub007")).toBe("sub7");
    expect(normalizeSubmission("")).toBeNull();
    expect(normalizeSubmission("sub")).toBeNull();
    expect(normalizeSubmission("second")).toBeNull();
    expect(normalizeSubmission("sub-1")).toBeNull();
  });

  it("steps forwards and backwards, never below sub1", () => {
    expect(stepSubmission("sub1", 1)).toBe("sub2");
    expect(stepSubmission("sub10", -1)).toBe("sub9");
    expect(stepSubmission("sub1", -1)).toBe("sub1");
    expect(stepSubmission("nonsense", 1)).toBe("sub2");
  });
});

describe("creatorLinksToCsv", () => {
  it("writes a header row and one CRLF-terminated line per creator", () => {
    expect(
      creatorLinksToCsv([
        { creator: "asha", url: "https://linkto.in/acme/diwali/abc123/asha" },
        { creator: "vish", url: "https://linkto.in/acme/diwali/abc123/vish" },
      ])
    ).toBe(
      "creator,url\r\n" +
        "asha,https://linkto.in/acme/diwali/abc123/asha\r\n" +
        "vish,https://linkto.in/acme/diwali/abc123/vish\r\n"
    );
  });

  it("writes only the header for an empty list", () => {
    expect(creatorLinksToCsv([])).toBe("creator,url\r\n");
  });

  it("quotes commas, quotes, line breaks and outer spaces", () => {
    expect(
      creatorLinksToCsv([
        { creator: 'a,"b"', url: "https://x.test/?q=1,2" },
        { creator: "two\nlines", url: " padded " },
      ])
    ).toBe('creator,url\r\n"a,""b""","https://x.test/?q=1,2"\r\n"two\nlines"," padded "\r\n');
  });
});

describe("creatorLinksToTsv", () => {
  it("writes handle, tab, url on each line with no header", () => {
    expect(
      creatorLinksToTsv([
        { creator: "asha", url: "https://linkto.in/d/a/asha" },
        { creator: "vish", url: "https://linkto.in/d/a/vish" },
      ])
    ).toBe("asha\thttps://linkto.in/d/a/asha\nvish\thttps://linkto.in/d/a/vish");
    expect(creatorLinksToTsv([])).toBe("");
  });
});

describe("creatorLinksFileName", () => {
  it("names the file after the link", () => {
    expect(creatorLinksFileName("Diwali unboxing: YouTube (Hindi)")).toBe(
      "diwali-unboxing-youtube-hindi-creator-links.csv"
    );
    expect(creatorLinksFileName("Café launch", "csv")).toBe("cafe-launch-creator-links.csv");
    expect(creatorLinksFileName("दिवाली")).toBe("creator-links.csv");
    expect(creatorLinksFileName("x".repeat(200)).length).toBeLessThanOrEqual(60 + "-creator-links.csv".length);
    expect(creatorLinksFileName("Diwali", "png", "asha-qr")).toBe("diwali-asha-qr.png");
  });
});

describe("splitTrackingUrl", () => {
  it("finds the creator in a real URL", () => {
    expect(splitTrackingUrl("https://linkto.in/acme/diwali/abc123/asha", "asha")).toEqual({
      host: "linkto.in",
      before: "/acme/diwali/abc123/",
      creator: "asha",
      placeholder: false,
      after: "",
    });
    expect(splitTrackingUrl("http://localhost:3000/diwali/abc123/asha/sub2", "asha")).toEqual({
      host: "localhost:3000",
      before: "/diwali/abc123/",
      creator: "asha",
      placeholder: false,
      after: "/sub2",
    });
  });

  it("picks the creator segment even when another segment has the same text", () => {
    expect(splitTrackingUrl("https://linkto.in/asha/asha/asha/asha/sub1", "asha").before).toBe("/asha/asha/asha/");
    expect(splitTrackingUrl("https://linkto.in/acme/diwali/abc123/sub1/sub1", "sub1")).toMatchObject({
      before: "/acme/diwali/abc123/",
      creator: "sub1",
      after: "/sub1",
    });
    expect(splitTrackingUrl("https://linkto.in/diwali/abc123/sub1", "sub1")).toMatchObject({
      before: "/diwali/abc123/",
      creator: "sub1",
      after: "",
    });
  });

  it("finds the placeholder in a template", () => {
    expect(splitTrackingUrl("https://linkto.in/acme/diwali/abc123/[creator]/sub1")).toEqual({
      host: "linkto.in",
      before: "/acme/diwali/abc123/",
      creator: "[creator]",
      placeholder: true,
      after: "/sub1",
    });
    expect(splitTrackingUrl("https://linkto.in/diwali/abc123/[creator]", "asha").placeholder).toBe(true);
  });

  it("puts the pieces back together", () => {
    const urls = [
      ["https://linkto.in/acme/diwali/abc123/asha/sub1", "asha"],
      ["https://linkto.in/diwali/abc123/[creator]", null],
      ["https://linkto.in/diwali/abc123/other", "asha"],
      ["linkto.in", null],
      ["https://linkto.in/", null],
    ] as const;
    for (const [url, creator] of urls) {
      const parts = splitTrackingUrl(url, creator);
      expect(`${parts.host}${parts.before}${parts.creator ?? ""}${parts.after}`).toBe(url.replace(/^https?:\/\//, ""));
    }
  });

  it("has no creator segment when none can be found", () => {
    expect(splitTrackingUrl("https://linkto.in/diwali/abc123/other", "asha")).toMatchObject({
      before: "/diwali/abc123/other",
      creator: null,
    });
  });
});

describe("creatorListStore", () => {
  it("remembers a list per link", () => {
    const storage = memoryStorage();
    expect(creatorListStore.set("link-1", ["asha", "vish"], storage)).toBe(true);
    expect(creatorListStore.set("link-2", ["rohan"], storage)).toBe(true);
    expect(creatorListStore.get("link-1", storage)).toEqual(["asha", "vish"]);
    expect(creatorListStore.get("link-2", storage)).toEqual(["rohan"]);
    expect(creatorListStore.get("link-3", storage)).toEqual([]);
  });

  it("clears one link's list", () => {
    const storage = memoryStorage();
    creatorListStore.set("link-1", ["asha"], storage);
    creatorListStore.set("link-2", ["rohan"], storage);
    expect(creatorListStore.clear("link-1", storage)).toBe(true);
    expect(creatorListStore.get("link-1", storage)).toEqual([]);
    expect(creatorListStore.get("link-2", storage)).toEqual(["rohan"]);
  });

  it("removes the entry when the list becomes empty", () => {
    const storage = memoryStorage();
    creatorListStore.set("link-1", ["asha"], storage);
    creatorListStore.set("link-1", [], storage);
    expect(storage.data.has(creatorListStorageKey("link-1"))).toBe(false);
  });

  it("reads damaged or foreign data as an empty list", () => {
    const key = creatorListStorageKey("link-1");
    for (const raw of ["{not json", "null", "42", '"asha"', '{"handles":"asha"}', "{}"]) {
      expect(creatorListStore.get("link-1", memoryStorage({ [key]: raw }))).toEqual([]);
    }
  });

  it("keeps only valid, distinct handles from stored data", () => {
    const key = creatorListStorageKey("link-1");
    const raw = JSON.stringify({ v: 1, handles: ["asha", 7, null, "has space", "ASHA", "vish", "../x", { a: 1 }] });
    expect(creatorListStore.get("link-1", memoryStorage({ [key]: raw }))).toEqual(["asha", "vish"]);
    // A bare array (an earlier shape) reads the same way.
    expect(creatorListStore.get("link-1", memoryStorage({ [key]: '["asha","vish"]' }))).toEqual(["asha", "vish"]);
  });

  it("caps the list at 1,000 handles, on write and on read", () => {
    const many = Array.from({ length: 1200 }, (_, i) => `creator${i}`);
    const storage = memoryStorage();
    creatorListStore.set("link-1", many, storage);
    const stored = creatorListStore.get("link-1", storage);
    expect(stored).toHaveLength(MAX_CREATORS_PER_LINK);
    expect(stored[999]).toBe("creator999");
    const oversized = memoryStorage({ [creatorListStorageKey("link-2")]: JSON.stringify(many) });
    expect(creatorListStore.get("link-2", oversized)).toHaveLength(MAX_CREATORS_PER_LINK);
  });

  it("never throws when storage is blocked, full or missing", () => {
    expect(creatorListStore.get("link-1", brokenStorage)).toEqual([]);
    expect(creatorListStore.set("link-1", ["asha"], brokenStorage)).toBe(false);
    expect(creatorListStore.clear("link-1", brokenStorage)).toBe(false);
    expect(creatorListStore.get("link-1", null)).toEqual([]);
    expect(creatorListStore.set("link-1", ["asha"], null)).toBe(false);
    expect(creatorListStore.clear("link-1", null)).toBe(false);
    // No window in this environment: the default storage is simply absent.
    expect(creatorListStore.get("link-1")).toEqual([]);
    expect(creatorListStore.set("link-1", ["asha"])).toBe(false);
  });
});
