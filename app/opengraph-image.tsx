import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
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

/**
 * The home page hero's colours. The renderer takes no CSS variables, so the deep teal repeats
 * `--color-brand-deep` (app/globals.css), and the lighter text is white at 75% and 60% on it, worked out.
 */
const COLOR = {
  deep: "#07363f",
  lead: "#c1cdcf", // white/75 on the teal: 8.0:1
  muted: "#9cafb2", // white/60 on the teal: 5.7:1
  cyan: "#1bcff0", // primary-400, the underline under the creator's handle
} as const;

/** Social sharing card (WhatsApp, LinkedIn, X, Slack link previews): the home page's hero, a flat deep teal block. */
export default async function OpenGraphImage() {
  const [regular, semibold, mono] = await Promise.all([
    readFile(join(FONTS, "geist-sans/Geist-Regular.ttf")),
    readFile(join(FONTS, "geist-sans/Geist-SemiBold.ttf")),
    readFile(join(FONTS, "geist-mono/GeistMono-Regular.ttf")),
  ]);
  // The mark without its dark tile, which would sink into the teal.
  const logo = logoMarkDataUrl({ background: null });
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: COLOR.deep,
          color: "#ffffff",
          fontFamily: "Geist",
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <img src={logo} width={56} height={56} alt="" />
          <div style={{ display: "flex", marginLeft: 16, fontSize: 34, fontWeight: 600, letterSpacing: -0.5 }}>
            {siteConfig.name}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          {/* Lines set by hand, words joined by no-break spaces: the renderer otherwise spaces words unevenly. */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 80,
              fontWeight: 600,
              lineHeight: 1.04,
              letterSpacing: -3.2,
            }}
          >
            {HEADLINE.map((line) => (
              <div key={line} style={{ display: "flex" }}>
                {keepTogether(line)}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 32, color: COLOR.lead }}>
            {keepTogether("Branded creator links, tracked from the click to the purchase.")}
          </div>
        </div>

        {/* Every part carries the same 4px underline box, so the baselines line up. */}
        <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 30 }}>
          {LINK.map((part) => (
            <div key={part} style={{ ...LINK_PART, color: COLOR.muted }}>
              {part}
            </div>
          ))}
          <div style={{ ...LINK_PART, color: "#ffffff", borderBottomColor: COLOR.cyan }}>asha</div>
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
