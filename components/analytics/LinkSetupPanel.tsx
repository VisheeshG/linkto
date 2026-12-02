"use client";

import type { ReactNode } from "react";
import { Pencil, Users } from "lucide-react";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { TrackingUrl } from "@/components/links";
import { TrackingQrCode } from "@/components/TrackingQrCode";
import type { Link } from "@/lib/supabase";
import { buildTrackingUrlTemplate } from "@/lib/tracking-url";

export type LinkSetupPanelProps = {
  link: Link;
  projectSlug: string;
  brandSlug?: string | null;
  /** The app's origin; nothing URL-shaped is drawn until it is known. */
  baseUrl: string | null;
  onOpenCreatorLinks: () => void;
  onEditLink?: () => void;
  /** File name prefix for the QR download. */
  fileNamePrefix: string;
};

function formatExpiry(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * How this link is shared and how it is set up: the tracking URL, the
 * creator links builder, a QR code for one creator, and the link's settings.
 */
export function LinkSetupPanel({
  link,
  projectSlug,
  brandSlug = null,
  baseUrl,
  onOpenCreatorLinks,
  onEditLink,
  fileNamePrefix,
}: LinkSetupPanelProps) {
  const includeSubmission = link.include_submission_in_url ?? false;
  const template = baseUrl
    ? buildTrackingUrlTemplate({ baseUrl, brandSlug, projectSlug, shortCode: link.short_code, includeSubmissionInUrl: includeSubmission })
    : null;
  const expired = link.expires_at ? new Date(link.expires_at) <= new Date() : false;

  const settings: { label: string; value: ReactNode }[] = [
    {
      label: "Destination",
      value: (
        <a href={link.destination_url} target="_blank" rel="noopener noreferrer" className="break-all text-primary-700 hover:underline">
          {link.destination_url}
        </a>
      ),
    },
    { label: "Platform", value: link.platform },
    {
      label: "Post number in URL",
      value: includeSubmission ? "Yes: each creator's 1st, 2nd, 3rd post gets its own URL (…/sub1, …/sub2)" : "No",
    },
    { label: "Open in the app on phones", value: link.open_app_on_mobile ? "On" : "Off" },
    { label: "UTM tags", value: link.utm_enabled ? "Added to the destination automatically" : "Off" },
    {
      label: "Conversion tracking",
      value: link.click_id_enabled === false ? "Off: clicks are not matched to signups or sales" : "On",
    },
    {
      label: "Expires",
      value: link.expires_at ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          {formatExpiry(link.expires_at)}
          {expired && <Badge tone="danger">Expired</Badge>}
        </span>
      ) : (
        "Never"
      ),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          title="Share this link"
          description="Every creator gets their own URL: the tracking URL with their handle in place of [creator]."
        />
        {template ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 py-1 pl-3 pr-1">
            <TrackingUrl url={template} copyable wrap className="justify-between" />
          </div>
        ) : (
          <div className="h-10 rounded-lg bg-slate-50" />
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={Users} onClick={onOpenCreatorLinks}>
            Creator links
          </Button>
          <p className="min-w-0 flex-1 text-13 text-slate-500">
            Paste your creators&apos; handles to get every URL at once, as a list, a CSV or QR codes.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Link settings"
          actions={
            onEditLink ? (
              <Button variant="secondary" size="sm" icon={Pencil} onClick={onEditLink}>
                Edit link
              </Button>
            ) : undefined
          }
        />
        <dl className="divide-y divide-slate-100 text-sm">
          {settings.map((row) => (
            <div key={row.label} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
              <dt className="shrink-0 text-slate-500 sm:w-44">{row.label}</dt>
              <dd className="min-w-0 text-slate-900">{row.value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {baseUrl && (
        <div className="lg:col-span-2">
          <TrackingQrCode
            baseUrl={baseUrl}
            brandSlug={brandSlug}
            projectSlug={projectSlug}
            shortCode={link.short_code}
            includeSubmissionInUrl={includeSubmission}
            fileNamePrefix={fileNamePrefix}
          />
        </div>
      )}
    </div>
  );
}
