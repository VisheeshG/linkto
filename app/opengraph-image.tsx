import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { EXAMPLE_TOTALS } from "@/components/landing/landing-data";
import { formatNumber } from "@/lib/format";
import { logoMarkDataUrl } from "@/lib/favicon-image";
import { siteConfig } from "@/lib/site-config";

export const alt = "Linkto: see which creators drive signups and sales";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FONTS = join(process.cwd(), "node_modules/geist/dist/fonts");

/** The home page's headline, one entry per line. */
const HEADLINE = ["See which creators drive", "signups and sales"];
const keepTogether = (text: string) => text.replace(/ /g, "\u00a0");

/** The parts of a creator's link; the creator's handle is the one that is credited. */
const LINK = ["linkto.in/", "acme/", "diwali/", "k3j9/"];
const LINK_PART = { display: "flex", borderBottom: "4px solid transparent", paddingBottom: 2 } as const;

/** The hero picture's KPI row, from the same example campaign. */
const KPIS = [
  ["Genuine clicks", formatNumber(EXAMPLE_TOTALS.clicks)],
  ["Purchases", formatNumber(EXAMPLE_TOTALS.purchases)],
  ["Revenue", `₹${formatNumber(EXAMPLE_TOTALS.revenue)}`],
] as const;

/**
 * The home page's colours. The renderer takes no CSS variables, so these repeat the tokens in
 * app/globals.css: the canvas (slate-50), ink (slate-900), the cyan field (`--color-brand-field`)
 * and the shadow under a picture on it (`--shadow-showcase-field`).
 */
const COLOR = {
  canvas: "#f8fafc",
  ink: "#0f172a",
  lead: "#475569", // slate-600
  muted: "#64748b", // slate-500
  hairline: "#e2e8f0", // slate-200
  rule: "#0a8298", // primary-600, the underline under the creator's handle
  field: "#16b8d4",
} as const;

/**
 * Social sharing card (WhatsApp, LinkedIn, X, Slack link previews): the home page's hero in small.
 * The words on the light canvas, and the campaign's numbers on a white card that comes to rest on
 * a flat band of the cyan field, as the dashboard picture does on the page.
 */
export default async function OpenGraphImage() {
  const [regular, semibold, mono] = await Promise.all([
    readFile(join(FONTS, "geist-sans/Geist-Regular.ttf")),
    readFile(join(FONTS, "geist-sans/Geist-SemiBold.ttf")),
    readFile(join(FONTS, "geist-mono/GeistMono-Regular.ttf")),
  ]);
  const logo = logoMarkDataUrl({ radius: 7 });
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          background: COLOR.canvas,
          color: COLOR.ink,
          fontFamily: "Geist",
        }}
      >
        {/* The cyan field: a flat band across the foot of the card, a third of the way down the numbers. */}
        <div
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 150, display: "flex", background: COLOR.field }}
        />

        <div style={{ display: "flex", flexDirection: "column", padding: "56px 72px 0" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              <img src={logo} width={48} height={48} alt="" style={{ borderRadius: 10 }} />
              <div style={{ display: "flex", marginLeft: 14, fontSize: 30, fontWeight: 600, letterSpacing: -0.5 }}>
                {siteConfig.name}
              </div>
            </div>
            {/* Every part carries the same 3px underline box, so the baselines line up. */}
            <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 24 }}>
              {LINK.map((part) => (
                <div key={part} style={{ ...LINK_PART, borderBottomWidth: 3, color: COLOR.muted }}>
                  {part}
                </div>
              ))}
              <div style={{ ...LINK_PART, borderBottomWidth: 3, color: COLOR.ink, borderBottomColor: COLOR.rule }}>
                asha
              </div>
            </div>
          </div>

          {/* Lines set by hand, words joined by no-break spaces: the renderer otherwise spaces words unevenly. */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 52,
              fontSize: 76,
              fontWeight: 600,
              lineHeight: 1.04,
              letterSpacing: -3,
            }}
          >
            {HEADLINE.map((line) => (
              <div key={line} style={{ display: "flex" }}>
                {keepTogether(line)}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 28, color: COLOR.lead }}>
            {keepTogether("Branded creator links, tracked from the click to the purchase.")}
          </div>
        </div>

        {/* The numbers, as the hero picture's KPI row: hairline cells on white, half on the canvas, half on the cyan. */}
        <div
          style={{
            position: "absolute",
            left: 72,
            right: 72,
            bottom: 64,
            display: "flex",
            background: "#ffffff",
            borderRadius: 16,
            border: "1px solid rgba(15, 23, 42, 0.1)",
            boxShadow: "0 10px 24px -6px rgba(1, 41, 50, 0.3), 0 28px 56px -16px rgba(1, 41, 50, 0.38)",
          }}
        >
          {KPIS.map(([label, value], i) => (
            <div
              key={label}
              style={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                padding: "22px 28px",
                borderLeft: i === 0 ? "none" : `1px solid ${COLOR.hairline}`,
              }}
            >
              <div style={{ display: "flex", fontSize: 20, color: COLOR.muted }}>{keepTogether(label)}</div>
              <div style={{ display: "flex", marginTop: 4, fontSize: 40, fontWeight: 600, letterSpacing: -1 }}>
                {value}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: semibold, weight: 600, style: "normal" },
        { name: "Geist Mono", data: mono, weight: 400, style: "normal" },
      ],
    }
  );
}
