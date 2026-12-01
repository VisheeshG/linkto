"use client";

import { useState } from "react";
import { QrCode } from "lucide-react";
import { Card, CardHeader, Field, Input } from "@/components/ui";
import { QrCodeImage, QrDownloadLink, useQrDataUrl } from "@/components/links/QrCode";
import { SubmissionPicker } from "@/components/links/SubmissionPicker";
import { TrackingUrl } from "@/components/links/TrackingUrl";
import { buildCreatorUrl, validateCreatorHandle } from "@/lib/creator-handles";

type TrackingQrCodeProps = {
  baseUrl: string;
  brandSlug: string | null;
  projectSlug: string;
  shortCode: string;
  includeSubmissionInUrl: boolean;
  fileNamePrefix: string;
};

/** QR code for a creator-specific tracking URL (print, posters, packaging). */
export function TrackingQrCode({
  baseUrl,
  brandSlug,
  projectSlug,
  shortCode,
  includeSubmissionInUrl,
  fileNamePrefix,
}: TrackingQrCodeProps) {
  const [creator, setCreator] = useState("");
  const [submission, setSubmission] = useState("sub1");

  const handle = creator.trim().replace(/^@+/, "");
  const problem = handle ? validateCreatorHandle(handle) : null;
  const url =
    handle && !problem
      ? buildCreatorUrl({
          baseUrl,
          brandSlug,
          projectSlug,
          shortCode,
          includeSubmissionInUrl,
          creator: handle,
          submission,
        })
      : null;
  const { dataUrl, failed } = useQrDataUrl(url);

  return (
    <Card>
      <CardHeader
        title="QR code"
        description="For posters, packaging and events. Scans are tracked like any other click."
        icon={QrCode}
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <div className="min-w-0 flex-1 space-y-3">
          <Field
            label="Creator"
            hint="Scans are counted as this creator's clicks."
            error={problem ? `Can't use this handle: ${problem}.` : undefined}
          >
            <Input
              value={creator}
              onChange={(e) => setCreator(e.target.value)}
              placeholder="e.g. asha.cooks"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="font-mono"
            />
          </Field>
          {includeSubmissionInUrl && <SubmissionPicker value={submission} onChange={setSubmission} />}
          {url && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 py-1 pr-1 pl-3">
              <TrackingUrl url={url} creator={handle} copyable className="justify-between" />
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-center gap-3">
          {url ? (
            <QrCodeImage dataUrl={dataUrl} failed={failed} alt={`QR code for ${handle}'s tracking URL`} className="h-40 w-40" />
          ) : (
            <div className="hidden h-40 w-40 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-xs leading-5 text-slate-500 sm:flex">
              Enter a creator to draw their code
            </div>
          )}
          {url && <QrDownloadLink dataUrl={dataUrl} fileName={`${fileNamePrefix}_${handle}_qr.png`} />}
        </div>
      </div>
    </Card>
  );
}
