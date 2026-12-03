"use client";

import { Fragment, type ReactNode } from "react";
import { CopyButton, cn } from "@/components/ui";
import { splitTrackingUrl } from "@/lib/creator-handles";

export type TrackingUrlProps = {
  /** A creator's tracking URL, or the template with its "[creator]" placeholder. */
  url: string;
  /** The creator the URL is for; their segment is emphasised. */
  creator?: string | null;
  /** Adds an icon-only copy button after the URL. */
  copyable?: boolean;
  className?: string;
  size?: "sm" | "md";
  /**
   * Show the whole URL, wrapping after its slashes, instead of cutting the
   * middle. For the one URL a panel is about (a preview, "Share this link");
   * rows of many URLs keep the single-line form.
   */
  wrap?: boolean;
};

/** The text with a line-break opportunity after every "/". */
function breakAfterSlashes(text: string): ReactNode {
  const pieces = text.split("/");
  return pieces.map((piece, i) => (
    <Fragment key={i}>
      {piece}
      {i < pieces.length - 1 && (
        <>
          /<wbr />
        </>
      )}
    </Fragment>
  ));
}

/**
 * Compact tracking URL for rows and panels: host in gray, path in mono, and
 * the creator segment set apart (a dashed "creator" chip in a template, the
 * handle in medium weight in a real URL). When space runs out the middle of
 * the URL is cut first, so the creator and what follows stay readable; the
 * full URL is in the title.
 */
export function TrackingUrl({ url, creator, copyable = false, className, size = "md", wrap = false }: TrackingUrlProps) {
  const parts = splitTrackingUrl(url, creator);
  const isReal = parts.creator !== null && !parts.placeholder;
  const copy = copyable && (
    <CopyButton
      text={url}
      iconOnly
      variant="ghost"
      label={isReal ? `Copy URL for ${parts.creator}` : "Copy tracking URL"}
      className="shrink-0"
    />
  );

  if (wrap) {
    return (
      <span className={cn("flex max-w-full min-w-0 items-center gap-1", className)}>
        <span
          translate="no"
          className={cn(
            "min-w-0 font-mono text-slate-700 [overflow-wrap:anywhere]",
            size === "sm" ? "text-xs leading-5" : "text-13 leading-5"
          )}
        >
          <span className="text-slate-500">{breakAfterSlashes(parts.host)}</span>
          {breakAfterSlashes(parts.before)}
          {parts.creator !== null &&
            (parts.placeholder ? (
              <span className="mx-px inline-block rounded border border-dashed border-slate-400 px-1 font-sans text-[0.92em] leading-[1.4] text-slate-600">
                creator
              </span>
            ) : (
              <span className="font-medium text-slate-900">{parts.creator}</span>
            ))}
          {parts.after && breakAfterSlashes(parts.after)}
        </span>
        {copy}
      </span>
    );
  }

  return (
    <span className={cn("flex max-w-full min-w-0 items-center gap-1", className)}>
      <span
        title={url}
        translate="no"
        className={cn(
          "flex min-w-0 items-baseline font-mono whitespace-nowrap text-slate-700",
          size === "sm" ? "text-xs leading-5" : "text-13 leading-5"
        )}
      >
        {/* Gives way first: an ellipsis here is in the middle of the URL. The shrink factor is
            large enough that the creator's share stays under a layout unit, or the creator
            would lose its last letter to an ellipsis of its own. */}
        <span className={cn("truncate", parts.creator === null ? "min-w-0" : "min-w-[2ch] shrink-[10000000]")}>
          <span className="text-slate-500">{parts.host}</span>
          {parts.before}
        </span>
        {parts.creator !== null &&
          (parts.placeholder ? (
            <span className="mx-px shrink-0 rounded border border-dashed border-slate-400 px-1 font-sans text-[0.92em] leading-[1.4] text-slate-600">
              creator
            </span>
          ) : (
            <span className="min-w-0 truncate font-medium text-slate-900">{parts.creator}</span>
          ))}
        {parts.after && <span className="shrink-0">{parts.after}</span>}
      </span>
      {copy}
    </span>
  );
}
