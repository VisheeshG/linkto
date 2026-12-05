import { cn } from "@/components/ui/cn";
import {
  APP_ICON,
  BRAND_CYAN,
  BRAND_INK,
  LOCKUP_GAP,
  LOCKUP_SCALE,
  LOCKUP_TOP,
  MARK_BOX,
  WORD_WIDTH,
  WORDMARK_PATHS,
  markEdges,
  markPaths,
} from "@/lib/brand-mark";

/**
 * The Linkto logo ("Hinge", drawn in lib/brand-mark.ts): the k mark, and the
 * custom "linkto" wordmark whose k arm runs into the t's crossbar.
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

/** Wordmark units per grid unit of the mark: in the lockup the k stands as tall as the l. */
const WORD_SPAN = 64 * LOCKUP_SCALE;

/**
 * The header lockup: the k, then the "linkto" wordmark, in the founder's
 * proportions (the k as tall as the l, 31.76 grid units between them). The k
 * is cropped to its own box, so its stem sits on the container's left edge.
 * The lockup's accessible name is "Linkto". `size` is the height of the
 * mark's grid (the lockup's box), as before; the k inside it is 81% of that.
 *
 * `wordmarkClassName` goes on the wordmark, e.g. `hidden sm:block` to show
 * the k alone on phones. `variant="tile"` puts the app icon before the
 * wordmark instead of the bare k.
 */
export function Logo({
  size = 28,
  variant = "plain",
  className,
  wordmarkClassName,
}: {
  size?: number;
  variant?: "tile" | "plain";
  className?: string;
  wordmarkClassName?: string;
}) {
  const unit = size / 64;
  const originX = -MARK_BOX.left * unit;
  const k = markPaths(size, originX);
  const edges = markEdges(size, originX);
  const markWidth = (edges.right - edges.left) * unit;
  // Where the l starts, measured from the k's stem (or from the tile's edge).
  const wordStart =
    variant === "tile" ? size * 1.25 : (MARK_BOX.right - MARK_BOX.left + LOCKUP_GAP) * unit;
  const gap = Math.round(wordStart - (variant === "tile" ? size : markWidth));
  // Below 64px the wordmark's baseline (y 160) moves, by under half a pixel, onto a
  // whole pixel, as the k's foot does, so the letters' feet are crisp too.
  const wordScale = size / WORD_SPAN;
  const baseline = (160 - LOCKUP_TOP) * wordScale;
  const wordTop = size >= 64 ? LOCKUP_TOP : 160 - Math.round(baseline) / wordScale;
  return (
    <span role="img" aria-label="Linkto" className={cn("inline-flex shrink-0 items-center", INK, className)}>
      {variant === "tile" ? (
        <LogoMark size={size} variant="tile" />
      ) : (
        <svg
          width={markWidth}
          height={size}
          viewBox={`${edges.left} 0 ${edges.right - edges.left} 64`}
          className="shrink-0"
          aria-hidden
        >
          <path fill="currentColor" d={k.ink} />
          <path fill={BRAND_CYAN} d={k.arm} />
        </svg>
      )}
      <svg
        width={(WORD_WIDTH / WORD_SPAN) * size}
        height={size}
        viewBox={`0 ${wordTop} ${WORD_WIDTH} ${WORD_SPAN}`}
        className={cn("shrink-0", wordmarkClassName)}
        style={{ marginLeft: gap }}
        aria-hidden
      >
        <path fill="currentColor" d={WORDMARK_PATHS.ink} />
        <path fill={BRAND_CYAN} d={WORDMARK_PATHS.ligature} />
      </svg>
    </span>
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
