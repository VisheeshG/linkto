"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Skeleton, buttonClasses, cn } from "@/components/ui";

type QrState = { url: string; dataUrl: string | null; failed: boolean };

/**
 * PNG data URL of a QR code for `url` (512px, error correction M). Nothing
 * is generated, and the qrcode library is not even loaded, until a URL is
 * passed. A result is only ever returned for the URL it was made from.
 */
export function useQrDataUrl(url: string | null, size = 512): { dataUrl: string | null; failed: boolean } {
  const [state, setState] = useState<QrState | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    import("qrcode")
      .then((qrcode) => qrcode.toDataURL(url, { width: size, margin: 2, errorCorrectionLevel: "M" }))
      .then((dataUrl) => {
        if (!cancelled) setState({ url, dataUrl, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ url, dataUrl: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [url, size]);

  const current = state && state.url === url ? state : null;
  return { dataUrl: current?.dataUrl ?? null, failed: current?.failed ?? false };
}

/** The QR image on a white tile; a skeleton while it is being drawn. Size it with `className`. */
export function QrCodeImage({
  dataUrl,
  failed = false,
  alt,
  className,
}: {
  dataUrl: string | null;
  failed?: boolean;
  alt: string;
  className?: string;
}) {
  const frame = cn(
    "flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white",
    className
  );
  if (failed) {
    return (
      <div role="img" aria-label="QR code unavailable" className={frame}>
        <span className="px-2 text-center text-xs text-slate-600">Couldn&apos;t draw the QR code</span>
      </div>
    );
  }
  if (!dataUrl) {
    return (
      <div className={frame} role="status" aria-label="Drawing the QR code">
        <Skeleton className="h-full w-full rounded-none" />
      </div>
    );
  }
  return (
    <div className={frame}>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL, not optimizable */}
      <img src={dataUrl} alt={alt} width={512} height={512} className="h-full w-full" />
    </div>
  );
}

/** "Download PNG" for a generated QR code; inert until the image exists. */
export function QrDownloadLink({
  dataUrl,
  fileName,
  className,
}: {
  dataUrl: string | null;
  fileName: string;
  className?: string;
}) {
  const classes = buttonClasses({ variant: "secondary", size: "sm", className });
  if (!dataUrl) {
    return (
      <a role="link" aria-disabled="true" className={classes}>
        <Download className="h-4 w-4 shrink-0" aria-hidden />
        Download PNG
      </a>
    );
  }
  return (
    <a href={dataUrl} download={fileName} className={classes}>
      <Download className="h-4 w-4 shrink-0" aria-hidden />
      Download PNG
    </a>
  );
}
