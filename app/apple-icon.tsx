import { ImageResponse } from "next/og";
import { LogoMarkImage } from "@/lib/favicon-image";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS rounds the corners itself, so the tile is square here. */
export default function AppleIcon() {
  return new ImageResponse(<LogoMarkImage size={180} radius={0} />, size);
}
