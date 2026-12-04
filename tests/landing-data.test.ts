import { describe, expect, it } from "vitest";
import { classifyClick, TRAFFIC_TYPE_LABELS } from "@/lib/bot-detection";
import { isValidClickId } from "@/lib/click-id";
import {
  EXAMPLE_CREATORS,
  EXAMPLE_DAILY_CLICKS,
  EXAMPLE_HIDDEN,
  EXAMPLE_HIDDEN_REASONS,
  EXAMPLE_LINK,
  EXAMPLE_QR_TARGET,
  EXAMPLE_REPORT_LINK,
  EXAMPLE_TOTALS,
  EXAMPLE_TRAFFIC,
  URL_SEGMENTS,
} from "@/components/landing/landing-data";

// The home page shows one example campaign in several pictures. A visitor who
// adds the numbers up should find they agree, and every label should be one
// the product really shows.

const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const network = (asn: string) => ({ asn, isp: null, org: null, isHosting: null });

describe("home page example data", () => {
  it("ranks the creators by revenue, each funnel narrowing step by step", () => {
    const revenues = EXAMPLE_CREATORS.map((c) => c.revenue);
    expect(revenues).toEqual([...revenues].sort((a, b) => b - a));
    for (const c of EXAMPLE_CREATORS) {
      expect(c.visits).toBeLessThanOrEqual(c.clicks);
      expect(c.signups).toBeLessThanOrEqual(c.visits);
      expect(c.purchases).toBeLessThanOrEqual(c.signups);
    }
  });

  it("spreads exactly the genuine clicks over the 30 days of the chart", () => {
    expect(EXAMPLE_DAILY_CLICKS).toHaveLength(30);
    expect(EXAMPLE_DAILY_CLICKS.reduce((a, b) => a + b, 0)).toBe(EXAMPLE_TOTALS.clicks);
  });

  it("adds the hidden clicks up by type and by reason", () => {
    expect(EXAMPLE_TOTALS.allClicks).toBe(EXAMPLE_TOTALS.clicks + EXAMPLE_TOTALS.hidden);
    expect(EXAMPLE_TRAFFIC.reduce((sum, t) => sum + t.value, 0)).toBe(EXAMPLE_TOTALS.allClicks);
    for (const type of ["bot", "datacenter", "suspicious"] as const) {
      const byReason = EXAMPLE_HIDDEN_REASONS.filter((r) => r.type === type).reduce((sum, r) => sum + r.count, 0);
      expect(byReason).toBe(EXAMPLE_HIDDEN[type]);
    }
  });

  it("uses the reasons and type names the classifier really records", () => {
    const recorded = [
      classifyClick({ userAgent: "WhatsApp/2.23.20.0" }),
      classifyClick({ userAgent: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" }),
      classifyClick({ userAgent: CHROME, network: network("AS16509") }),
      classifyClick({ userAgent: CHROME.replace("Chrome/", "HeadlessChrome/") }),
      classifyClick({ userAgent: CHROME, network: network("396982") }),
      classifyClick({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }),
      classifyClick({ userAgent: CHROME, acceptLanguage: "" }),
    ];
    expect(EXAMPLE_HIDDEN_REASONS.map((r) => ({ trafficType: r.type, reason: r.reason }))).toEqual(recorded);
    for (const t of EXAMPLE_TRAFFIC) {
      expect(t.label).toBe(TRAFFIC_TYPE_LABELS[t.key]);
    }
  });

  it("keeps the links consistent and the QR code away from a claimable address", () => {
    expect(EXAMPLE_LINK).toBe(`linkto.in/${URL_SEGMENTS.map((s) => s.value).join("/")}`);
    // The shared report lives at the campaign's (project's) slug.
    const campaign = URL_SEGMENTS.find((s) => s.key === "campaign")?.value;
    expect(EXAMPLE_REPORT_LINK).toBe(`linkto.in/${campaign}`);
    expect(new URL(EXAMPLE_QR_TARGET).pathname).toBe("/");
    // The click ID in the server example must pass the events API's check.
    expect(isValidClickId("k3J9xQ2m")).toBe(true);
  });
});
