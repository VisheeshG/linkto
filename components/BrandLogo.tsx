import { cn } from "@/components/ui/cn";
import {
  APP_ICON,
  BRAND_CYAN,
  BRAND_INK,
  LOCKUP_SCALE,
  LOCKUP_TOP,
  WORD_WIDTH,
  WORDMARK_PATHS,
  markPaths,
} from "@/lib/brand-mark";

/**
 * The Linkto logo ("Hinge", drawn in lib/brand-mark.ts): the custom "linkto"
 * wordmark whose k arm runs into the t's crossbar, and the k mark on its own.
 *
 * Ink parts use `currentColor`, brand ink by default (`text-brand-ink`), so a
 * caller's text colour wins: `text-white` gives the reversed logo for dark
 * grounds (white k and letters, cyan arm). The cyan never changes.
 */
const INK = "text-brand-ink";

type LogoMarkProps = {
  /** Rendered size in pixels (the mark is square). */
  size?: number;
  /**
   * "tile": the app icon, a white k with a cyan arm on an ink rounded square.
   * "plain": the k alone, in the current text colour (brand ink by default) with its cyan arm.
   */
  variant?: "tile" | "plain";
  className?: string;
  /** Accessible name; omit when the mark is decorative or a wordmark sits next to it. */
  title?: string;
};

/** The k mark as a vector, snapped to whole pixels at small sizes so it stays crisp at 16px. */
export function LogoMark({ size = 28, variant = "tile", className, title }: LogoMarkProps) {
  const a11y = title ? { role: "img", "aria-label": title } : { "aria-hidden": true as const };
  if (variant === "plain") {
    const k = markPaths(size);
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" className={cn("shrink-0", INK, className)} {...a11y}>
        <path fill="currentColor" d={k.ink} />
        <path fill={BRAND_CYAN} d={k.arm} />
      </svg>
    );
  }
  // The app icon: the mark at 64% of the tile, centred, snapped to the tile's pixels.
  const inset = (size * (1 - APP_ICON.markScale)) / 2;
  const k = markPaths(size * APP_ICON.markScale, inset, inset);
  const offset = (64 * (1 - APP_ICON.markScale)) / 2;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={cn("shrink-0", className)} {...a11y}>
      <rect width="64" height="64" rx={APP_ICON.radius} fill={BRAND_INK} />
      <g transform={`translate(${offset} ${offset}) scale(${APP_ICON.markScale})`}>
        <path fill="#fff" d={k.ink} />
        <path fill={BRAND_CYAN} d={k.arm} />
      </g>
    </svg>
  );
}

/** Wordmark units per pixel-box unit: the box is the old lockup's 64-unit grid, scaled to the wordmark. */
const WORD_SPAN = 64 * LOCKUP_SCALE;

/**
 * The page logo: the "linkto" wordmark alone. The k is not set beside it: the
 * wordmark already carries the k, and the browser tab shows the mark. `size`
 * is the height of the logo's box (the l is 81% of it), so the wordmark keeps
 * the size it had in the old k + wordmark lockup. Its accessible name is "Linkto".
 */
export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  // Below 64px the wordmark's baseline (y 160) moves, by under half a pixel, onto a
  // whole pixel, so the letters' feet are crisp.
  const wordScale = size / WORD_SPAN;
  const baseline = (160 - LOCKUP_TOP) * wordScale;
  const wordTop = size >= 64 ? LOCKUP_TOP : 160 - Math.round(baseline) / wordScale;
  return (
    <svg
      role="img"
      aria-label="Linkto"
      width={(WORD_WIDTH / WORD_SPAN) * size}
      height={size}
      viewBox={`0 ${wordTop} ${WORD_WIDTH} ${WORD_SPAN}`}
      className={cn("shrink-0", INK, className)}
    >
      <path fill="currentColor" d={WORDMARK_PATHS.ink} />
      <path fill={BRAND_CYAN} d={WORDMARK_PATHS.ligature} />
    </svg>
  );
}

/** @deprecated Use <LogoMark />. Kept so older call sites keep working. */
export function BrandLogo({
  size = 40,
  className = "",
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return <LogoMark size={size} className={className} title="Linkto" />;
}
