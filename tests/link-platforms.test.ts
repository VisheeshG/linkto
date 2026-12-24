import { describe, expect, it } from "vitest";
import {
  destinationKey,
  destinationProblem,
  guessPlatformFromUrl,
  parseDestination,
  platformChoice,
  splitDestination,
  splitDestinationPath,
  withScheme,
} from "@/lib/link-platforms";

describe("guessPlatformFromUrl", () => {
  it("recognises the common platforms and their short hosts", () => {
    expect(guessPlatformFromUrl("https://www.instagram.com/p/abc")).toBe("Instagram");
    expect(guessPlatformFromUrl("https://youtu.be/dQw4w9WgXcQ")).toBe("YouTube");
    expect(guessPlatformFromUrl("https://m.youtube.com/watch?v=1")).toBe("YouTube");
    expect(guessPlatformFromUrl("https://music.youtube.com/watch?v=1")).toBe("YouTube");
    expect(guessPlatformFromUrl("https://twitter.com/acme/status/1")).toBe("X");
    expect(guessPlatformFromUrl("https://x.com/acme")).toBe("X");
    expect(guessPlatformFromUrl("https://fb.watch/abc")).toBe("Facebook");
    expect(guessPlatformFromUrl("https://m.facebook.com/acme")).toBe("Facebook");
    expect(guessPlatformFromUrl("https://asha.substack.com/p/notes")).toBe("Newsletter");
    expect(guessPlatformFromUrl("https://www.tiktok.com/@acme")).toBe("TikTok");
    expect(guessPlatformFromUrl("https://open.spotify.com/show/1")).toBe("Spotify");
  });

  it("works without a scheme and ignores case", () => {
    expect(guessPlatformFromUrl("Instagram.com/acme")).toBe("Instagram");
    expect(guessPlatformFromUrl("WWW.YOUTUBE.COM/@acme")).toBe("YouTube");
  });

  it("does not guess for a brand's own site or look-alike hosts", () => {
    expect(guessPlatformFromUrl("https://acme-fitness.test/products/whey")).toBeNull();
    expect(guessPlatformFromUrl("https://notinstagram.com/x")).toBeNull();
    expect(guessPlatformFromUrl("https://instagram.com.evil.test/x")).toBeNull();
    expect(guessPlatformFromUrl("not a url")).toBeNull();
    expect(guessPlatformFromUrl("")).toBeNull();
  });
});

describe("platformChoice", () => {
  it("maps saved platforms onto the form's choices", () => {
    expect(platformChoice("YouTube")).toBe("YouTube");
    expect(platformChoice("youtube")).toBe("YouTube");
    expect(platformChoice(" newsletter ")).toBe("Newsletter");
    expect(platformChoice("Twitter")).toBe("X");
    expect(platformChoice("Podcast")).toBe("Other");
    expect(platformChoice("")).toBe("Other");
  });
});

describe("withScheme / parseDestination", () => {
  it("adds https:// to a pasted address without a scheme", () => {
    expect(withScheme("acme.in/offer")).toBe("https://acme.in/offer");
    expect(withScheme("  acme.in  ")).toBe("https://acme.in");
    expect(withScheme("//acme.in/x")).toBe("https://acme.in/x");
    expect(withScheme("localhost:3000/x")).toBe("https://localhost:3000/x");
    expect(withScheme("http://acme.in")).toBe("http://acme.in");
    expect(withScheme("")).toBe("");
  });

  it("accepts web addresses and returns host and path", () => {
    expect(parseDestination("acme.in/offer?x=1#top")).toEqual({
      ok: true,
      url: "https://acme.in/offer?x=1#top",
      host: "acme.in",
      path: "/offer?x=1#top",
    });
    expect(parseDestination("https://acme.in/")).toMatchObject({ ok: true, path: "" });
  });

  it("rejects what is not an http(s) address", () => {
    expect(parseDestination("")).toEqual({ ok: false, reason: "empty" });
    expect(parseDestination("   ")).toEqual({ ok: false, reason: "empty" });
    expect(parseDestination("mailto:a@b.co")).toEqual({ ok: false, reason: "scheme" });
    expect(parseDestination("ftp://acme.in")).toEqual({ ok: false, reason: "scheme" });
    expect(parseDestination("acme")).toEqual({ ok: false, reason: "invalid" });
    expect(parseDestination("acme .in")).toEqual({ ok: false, reason: "invalid" });
    expect(parseDestination("https://")).toEqual({ ok: false, reason: "invalid" });
  });

  it("explains each problem in words", () => {
    expect(destinationProblem("empty")).toMatch(/Enter/);
    expect(destinationProblem("scheme")).toMatch(/https:\/\//);
    expect(destinationProblem("invalid")).toMatch(/web address/);
  });
});

describe("splitDestination", () => {
  it("keeps the host and the end of a long path", () => {
    const parts = splitDestination("https://www.acme-fitness.test/products/whey-isolate-chocolate?ch=yt");
    expect(parts.host).toBe("acme-fitness.test");
    expect(parts.head + parts.tail).toBe("/products/whey-isolate-chocolate?ch=yt");
    expect(parts.tail).toBe("chocolate?ch=yt".slice(-14));
  });

  it("does not split short paths or unparseable values", () => {
    expect(splitDestination("https://acme.in/shop")).toEqual({ host: "acme.in", head: "/shop", tail: "" });
    expect(splitDestination("nonsense")).toEqual({ host: "", head: "nonsense", tail: "" });
  });
});

describe("destinationKey", () => {
  it("treats a trailing slash and host case as the same destination", () => {
    expect(destinationKey("https://Acme.in/shop/")).toBe(destinationKey("https://acme.in/shop"));
    expect(destinationKey("acme.in")).toBe(destinationKey("https://acme.in/"));
    expect(destinationKey("https://acme.in/shop/?a=1")).toBe(destinationKey("https://acme.in/shop?a=1"));
  });

  it("keeps different paths, queries and schemes apart", () => {
    expect(destinationKey("https://acme.in/a")).not.toBe(destinationKey("https://acme.in/b"));
    expect(destinationKey("https://acme.in/a?x=1")).not.toBe(destinationKey("https://acme.in/a?x=2"));
    expect(destinationKey("http://acme.in/a")).not.toBe(destinationKey("https://acme.in/a"));
  });
});

describe("splitDestinationPath", () => {
  it("drops the host and sets the last segment apart from the query", () => {
    expect(splitDestinationPath("https://acme.example.com/products/serum?ref=campaign")).toEqual({
      head: "/products/",
      last: "serum",
      query: "?ref=campaign",
    });
  });

  it("keeps only the end of a very long last segment", () => {
    const parts = splitDestinationPath("https://acme.in/p/whey-isolate-chocolate-flavour-2kg?ch=yt", 20);
    expect(parts.head + parts.last + parts.query).toBe("/p/whey-isolate-chocolate-flavour-2kg?ch=yt");
    expect(parts.last).toHaveLength(20);
  });

  it("handles one-segment paths, bare hosts and unparseable values", () => {
    expect(splitDestinationPath("https://acme.in/shop")).toEqual({ head: "", last: "/shop", query: "" });
    expect(splitDestinationPath("https://www.acme.in/?a=1")).toEqual({ head: "", last: "", query: "?a=1" });
    expect(splitDestinationPath("https://www.acme.in/")).toEqual({ head: "acme.in", last: "", query: "" });
    expect(splitDestinationPath("nonsense")).toEqual({ head: "nonsense", last: "", query: "" });
  });
});
