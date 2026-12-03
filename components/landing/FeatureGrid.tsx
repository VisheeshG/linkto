import type { ReactNode } from "react";
import QRCode from "qrcode";
import { Copy, Download, Link2, Lock, ShieldCheck } from "lucide-react";
import { FunnelChart } from "@/components/charts/FunnelChart";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/components/ui/cn";
import { marketingContainer } from "@/components/marketing/layout";
import { formatNumber } from "@/lib/format";
import { SectionHeader } from "./SectionHeader";
import {
  EXAMPLE_CREATORS,
  EXAMPLE_HIDDEN_REASONS,
  EXAMPLE_LINK,
  EXAMPLE_TOTALS,
  EXAMPLE_TRAFFIC,
} from "./landing-data";

const rupees = (value: number) => `₹${formatNumber(value)}`;

/** One feature: a title, a sentence or two, then its picture (hidden from assistive tech; the text says it). */
function Card({
  title,
  body,
  visual,
  className,
  wide = false,
}: {
  title: string;
  body: ReactNode;
  visual: ReactNode;
  className?: string;
  /** Text and visual side by side on wide screens. */
  wide?: boolean;
}) {
  return (
    <article
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white",
        wide && "md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]",
        className
      )}
    >
      <div className={cn("p-6 sm:p-7", wide && "md:pr-4")}>
        <h3 className="text-base font-semibold tracking-tight text-slate-900">{title}</h3>
        <p className="mt-2 text-[15px] leading-6 text-slate-600">{body}</p>
      </div>
      <div aria-hidden className={cn("mt-auto min-w-0 px-6 pb-6 sm:px-7 sm:pb-7", wide && "md:mt-0 md:pt-7")}>
        {visual}
      </div>
    </article>
  );
}

/** One creator's funnel, from genuine clicks to revenue, drawn by the app's own chart. */
function CreatorFunnel() {
  const c = EXAMPLE_CREATORS[0];
  return (
    <div>
      <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <Avatar name={c.handle} size="md" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{c.handle}</p>
          <p className="truncate font-mono text-xs text-slate-500" translate="no">
            {EXAMPLE_LINK}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs text-slate-500">Revenue</p>
          <p className="text-lg font-semibold tracking-tight text-slate-900">{rupees(c.revenue)}</p>
        </div>
      </div>
      <FunnelChart
        className="mt-4"
        steps={[
          { key: "clicks", label: "Genuine clicks", value: c.clicks },
          { key: "visits", label: "Visits", value: c.visits },
          { key: "signups", label: "Signups", value: c.signups },
          { key: "purchases", label: "Purchases", value: c.purchases },
        ]}
      />
    </div>
  );
}

/** Every click recorded, the genuine ones counted, the rest kept with a reason. */
function TrafficSplit() {
  const total = EXAMPLE_TRAFFIC.reduce((sum, t) => sum + t.value, 0);
  return (
    <div>
      <p className="flex items-baseline justify-between gap-3 text-13 text-slate-500">
        <span>
          <span className="text-lg font-semibold tracking-tight text-slate-900">
            {formatNumber(EXAMPLE_TOTALS.clicks)}
          </span>{" "}
          counted
        </span>
        <span className="tabular-nums">of {formatNumber(total)}</span>
      </p>
      <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full">
        {EXAMPLE_TRAFFIC.map((t) => (
          <span key={t.key} style={{ width: `${(t.value / total) * 100}%`, background: t.color }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
        {EXAMPLE_TRAFFIC.map((t) => (
          <li key={t.key} className="flex min-w-0 items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: t.color }} />
            <span className="truncate">{t.label}</span>
          </li>
        ))}
      </ul>
      <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-13">
        {EXAMPLE_HIDDEN_REASONS.slice(0, 3).map((r) => (
          <li key={r.reason} className="flex items-center justify-between gap-3 py-2">
            <span className="truncate text-slate-700">{r.reason}</span>
            <span className="tabular-nums text-slate-500">{r.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A switch drawn in its "on" state, as in the app. */
function SwitchOn() {
  return (
    <span className="relative h-5 w-9 shrink-0 rounded-full bg-slate-900">
      <span className="absolute right-0.5 top-0.5 h-4 w-4 rounded-full bg-white" />
    </span>
  );
}

/** The client's side: a live report link, a password, exports. Rows on hairlines, like a settings list. */
function ReportShare() {
  return (
    <ul className="divide-y divide-slate-100 border-y border-slate-100 text-13">
      <li className="flex items-center gap-3 py-3">
        <Link2 className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-slate-500">Report link</span>
          <span className="block truncate font-mono text-slate-900" translate="no">
            linkto.in/acme-diwali
          </span>
        </span>
        <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-xs font-medium text-white">
          <Copy className="h-3 w-3" />
          Copy
        </span>
      </li>
      <li className="flex items-center gap-3 py-3">
        <Lock className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-slate-900">Password</span>
          <span className="block truncate text-xs text-slate-500">Only people you give it to</span>
        </span>
        <SwitchOn />
      </li>
      <li className="flex items-center gap-3 py-3">
        <Download className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="min-w-0 flex-1 font-medium text-slate-900">Export</span>
        <span className="flex shrink-0 gap-1.5">
          {["PDF", "Excel"].map((format) => (
            <span key={format} className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
              {format}
            </span>
          ))}
        </span>
      </li>
    </ul>
  );
}

/** A purchase reported by the brand's server with its secret key, and the setting that trusts only those. */
function ServerPurchase() {
  return (
    <div>
      <pre
        translate="no"
        className="overflow-hidden rounded-lg bg-slate-50 px-3.5 py-3 font-mono text-[11.5px] leading-[1.15rem] text-slate-700"
      >
        <code>
          <span className="font-medium text-slate-900">POST</span>
          {" /api/v1/events\n"}
          <span className="text-slate-500">{"Authorization: Bearer lt_sec_••••\n\n"}</span>
          {"{ "}
          <span className="text-primary-700">{'"event"'}</span>
          {": "}
          <span className="text-primary-700">{'"purchase"'}</span>
          {",\n  "}
          <span className="text-primary-700">{'"amount"'}</span>
          {": 1499,\n  "}
          <span className="text-primary-700">{'"order_id"'}</span>
          {": "}
          <span className="text-primary-700">{'"1001"'}</span>
          {" }"}
        </code>
      </pre>
      <p className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-3 text-13">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
        <span className="min-w-0 flex-1 font-medium leading-tight text-slate-900">
          Only count purchases sent from the server
        </span>
        <SwitchOn />
      </p>
    </div>
  );
}

/** A real, scannable QR code for the example link, drawn as one SVG path at render time. */
function QrMark({ value, className }: { value: string; className?: string }) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
  const size = modules.size;
  let path = "";
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (modules.get(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
  }
  const quiet = 2;
  return (
    <svg
      viewBox={`${-quiet} ${-quiet} ${size + quiet * 2} ${size + quiet * 2}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect x={-quiet} y={-quiet} width={size + quiet * 2} height={size + quiet * 2} fill="#fff" />
      <path d={path} fill="#0f172a" />
    </svg>
  );
}

/** A list of handles in, a link per creator out, each with a QR code. */
function BulkLinks() {
  return (
    <div className="flex items-end gap-5">
      <ul className="min-w-0 flex-1 divide-y divide-slate-100 border-y border-slate-100">
        {EXAMPLE_CREATORS.slice(0, 4).map((c) => (
          <li key={c.handle} className="flex min-w-0 items-center gap-2 py-2">
            <Avatar name={c.handle} size="xs" />
            <span className="min-w-0 truncate font-mono text-xs text-slate-500" translate="no">
              …/k3j9/<span className="font-medium text-slate-900">{c.handle}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="shrink-0 text-center">
        <QrMark value={`https://${EXAMPLE_LINK}`} className="h-24 w-24 rounded-md ring-1 ring-slate-200" />
        <p className="mt-1.5 text-xs text-slate-500">QR for asha</p>
      </div>
    </div>
  );
}

export function FeatureGrid() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-16 py-14 sm:py-20">
      <div className={marketingContainer}>
        <SectionHeader id="features-title" title="The numbers clients ask for">
          Results per creator, click counts without bots, and a report the client can open themselves.
        </SectionHeader>

        <div className="mt-10 grid gap-4 sm:mt-14 md:grid-cols-2 lg:grid-cols-6">
          <Card
            wide
            className="md:col-span-2 lg:col-span-4"
            title="Revenue per creator"
            body="Every visit, signup and purchase lands next to the creator whose link was clicked, with the order value. Rank a campaign's creators by what they sold, not by clicks."
            visual={<CreatorFunnel />}
          />
          <Card
            className="lg:col-span-2"
            title="Genuine clicks only"
            body="WhatsApp and Meta link previews, crawlers, headless browsers and cloud traffic are hidden, each with the reason. One switch shows them."
            visual={<TrafficSplit />}
          />
          <Card
            className="lg:col-span-2"
            title="A live report for the client"
            body="Each campaign has its own report link that updates as sales come in. Add a password, or export to PDF and Excel."
            visual={<ReportShare />}
          />
          <Card
            className="lg:col-span-2"
            title="Verified purchases"
            body="Paying creators on sales? The brand's server reports each order with a secret key, and only those are counted."
            visual={<ServerPurchase />}
          />
          <Card
            className="lg:col-span-2"
            title="Every creator's link at once"
            body="Paste a list of handles and get every creator's link at once, each with a QR code. YouTube, Instagram and Spotify links open in the app on phones."
            visual={<BulkLinks />}
          />
        </div>
        <p className="mt-4 text-xs text-slate-500">Numbers in these illustrations are example data.</p>
      </div>
    </section>
  );
}
