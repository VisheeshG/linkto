/**
 * The Linkto mark as vector, for icons and social images rendered with
 * next/og. Same drawing as components/BrandLogo (two chain links with the
 * growth arrow through them), so it stays sharp at 16px.
 */

const ARROW = "M10.2 21.8 22 10M16.2 9.5h6.3v6.3";

/**
 * The mark as an SVG document. `background` fills the 32×32 square with the
 * dark tile (rounded by `radius`); leave it out for a transparent mark.
 */
export function logoMarkSvg({
  background = "#0b1220",
  radius = 8,
  stroke = "#ffffff",
}: { background?: string | null; radius?: number; stroke?: string } = {}): string {
  const tile = background ? `<rect width="32" height="32" rx="${radius}" fill="${background}"/>` : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-label="Linkto">`,
    `<defs>`,
    `<linearGradient id="g" x1="8" y1="24" x2="24" y2="8" gradientUnits="userSpaceOnUse">`,
    `<stop offset="0" stop-color="#3aa0d2"/><stop offset=".5" stop-color="#06c3d4"/><stop offset="1" stop-color="#12dd9d"/>`,
    `</linearGradient>`,
    `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">`,
    `<rect width="32" height="32" fill="#fff"/>`,
    `<path d="${ARROW}" fill="none" stroke="#000" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `</mask>`,
    `</defs>`,
    tile,
    `<g fill="none" stroke="${stroke}" stroke-opacity="0.94" stroke-width="2.1" mask="url(#m)">`,
    `<rect x="4.6" y="14.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 11.8 19)"/>`,
    `<rect x="13" y="8.3" width="14.4" height="9.4" rx="4.7" transform="rotate(-40 20.2 13)"/>`,
    `</g>`,
    `<path d="${ARROW}" fill="none" stroke="url(#g)" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`,
    `</svg>`,
  ].join("");
}

export function logoMarkDataUrl(options?: Parameters<typeof logoMarkSvg>[0]): string {
  return `data:image/svg+xml;base64,${Buffer.from(logoMarkSvg(options)).toString("base64")}`;
}

/** Full-bleed mark for an ImageResponse (favicon, Apple touch icon). */
export function LogoMarkImage({ size, radius = 8 }: { size: number; radius?: number }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoMarkDataUrl({ radius })} width={size} height={size} alt="" />
    </div>
  );
}
