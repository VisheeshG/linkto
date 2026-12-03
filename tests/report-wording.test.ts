import { describe, expect, it } from "vitest";
import { groupReferrers, referrerSource } from "@/lib/referrer-sources";
import { describeBotReason, groupBotReasons } from "@/lib/bot-detection";
import { describeLoadFailure, describeSaveFailure } from "@/lib/describe-error";

describe("referrerSource", () => {
  it("names the app behind its many hosts", () => {
    expect(referrerSource("l.instagram.com")).toBe("Instagram");
    expect(referrerSource("instagram.com")).toBe("Instagram");
    expect(referrerSource("com.instagram.android")).toBe("Instagram");
    expect(referrerSource("m.youtube.com")).toBe("YouTube");
    expect(referrerSource("com.google.android.youtube")).toBe("YouTube");
    expect(referrerSource("lm.facebook.com")).toBe("Facebook");
    expect(referrerSource("t.co")).toBe("X (Twitter)");
    expect(referrerSource("mail.google.com")).toBe("Gmail");
    expect(referrerSource("google.co.uk")).toBe("Google Search");
  });

  it("counts only google.com itself as Google Search, not other Google products", () => {
    expect(referrerSource("www.google.com")).toBe("Google Search");
    expect(referrerSource("google.com")).toBe("Google Search");
    expect(referrerSource("docs.google.com")).toBe("Google Docs");
    expect(referrerSource("drive.google.com")).toBe("Google Drive");
    expect(referrerSource("sites.google.com")).toBe("Google Sites");
    expect(referrerSource("play.google.com")).toBe("Google Play");
    expect(referrerSource("calendar.google.com")).toBe("calendar.google.com");
    expect(referrerSource("mail.google.com")).toBe("Gmail");
  });

  it("keeps unknown websites, hides unknown package names, and keeps blank as blank", () => {
    expect(referrerSource("blog.example.in")).toBe("blog.example.in");
    expect(referrerSource("www.example.com")).toBe("example.com");
    expect(referrerSource("com.example.reader")).toBe("Other app");
    expect(referrerSource("")).toBe("");
  });
});

describe("groupReferrers", () => {
  it("merges hosts of one source so the real leader leads", () => {
    const rows = groupReferrers([
      { label: "", clicks: 26 },
      { label: "l.instagram.com", clicks: 22 },
      { label: "instagram.com", clicks: 14 },
      { label: "youtube.com", clicks: 10 },
      { label: "com.instagram.android", clicks: 4 },
      { label: "m.youtube.com", clicks: 2 },
    ]);
    expect(rows).toEqual([
      { label: "Instagram", clicks: 40 },
      { label: "", clicks: 26 },
      { label: "YouTube", clicks: 12 },
    ]);
  });
});

describe("describeBotReason", () => {
  it("turns detection jargon into plain words", () => {
    expect(describeBotReason("Missing Accept-Language header")).toBe("Browser sent no language: likely automated");
    expect(describeBotReason("Amazon AWS network (AS16509)")).toBe("Cloud server: Amazon AWS");
    expect(describeBotReason("Hosting network: Datacamp Limited")).toBe("Cloud server: Datacamp Limited");
    expect(describeBotReason("Burst: 7 clicks in 60s")).toBe("Many clicks from one visitor within a minute");
    expect(describeBotReason("WhatsApp link preview")).toBe("WhatsApp link preview");
  });

  it("merges reasons that read the same", () => {
    expect(
      groupBotReasons([
        { label: "Amazon AWS network (AS16509)", clicks: 5 },
        { label: "Burst: 5 clicks in 60s", clicks: 2 },
        { label: "Amazon AWS network (AS14618)", clicks: 3 },
        { label: "Burst: 6 clicks in 60s", clicks: 2 },
      ])
    ).toEqual([
      { label: "Cloud server: Amazon AWS", clicks: 8 },
      { label: "Many clicks from one visitor within a minute", clicks: 4 },
    ]);
  });
});

describe("describeLoadFailure", () => {
  it("never shows the raw error", () => {
    expect(describeLoadFailure(new TypeError("Failed to fetch"))).toBe(
      "Linkto could not be reached. Check your connection and try again."
    );
    expect(describeLoadFailure({ message: "relation \"links\" does not exist", code: "42P01" })).toBe(
      "Something went wrong on our side. Try again in a moment."
    );
    expect(describeLoadFailure({ message: "JWT expired", code: "PGRST301" })).toMatch(/session has expired/);
  });

  it("keeps a server message for saves, but not a network failure", () => {
    expect(describeSaveFailure({ message: "A brand with this name already exists." }, "Try again.")).toBe(
      "A brand with this name already exists."
    );
    expect(describeSaveFailure(new TypeError("Failed to fetch"), "Try again.")).toMatch(/could not be reached/);
    expect(describeSaveFailure(null, "Try again.")).toBe("Try again.");
  });
});
