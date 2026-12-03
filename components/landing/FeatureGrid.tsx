import { Fragment, type CSSProperties, type ReactNode } from "react";
import QRCode from "qrcode";
import { Copy, Download, Link2, Lock, Send, ShieldCheck } from "lucide-react";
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
  EXAMPLE_QR_TARGET,
  EXAMPLE_REPORT_LINK,
  EXAMPLE_TOTALS,
  EXAMPLE_TRAFFIC,
} from "./landing-data";

const rupees = (value: number) => `₹${formatNumber(value)}`;

/**
 * A picture's ruled list. Beside its text on tablets the feature's own
 * hairline sits 24px above it, so the list drops its top rule there instead
 * of doubling that line.
 */
const ruledList = "divide-y divide-slate-200 border-y border-slate-200 md:max-lg:border-t-0";

/** A framed feature: a title, a sentence or two, then its picture (hidden from assistive tech; the text says it). */
function Card({
  title,
  body,
  visual,
  className,
}: {
  title: string;
  body: ReactNode;
  visual: ReactNode;
  className?: string;
}) {
  return (
    <article className={cn("flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white", className)}>
      <div className="p-6 sm:p-8">
        <h3 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h3>
        <p className="mt-2 max-w-xl text-pretty text-[15px] leading-6 text-slate-600">{body}</p>
      </div>
      <div aria-hidden className="min-w-0 px-6 pb-6 pt-2 sm:px-8 sm:pb-8">
        {visual}
      </div>
    </article>
  );
}

/**
 * A feature set straight on the page, under a hairline: the text, then its
 * picture. Side by side on tablets; in three columns on wide screens, where
 * the columns share rows so the pictures start on one line.
 */
function Feature({ title, body, visual }: { title: string; body: ReactNode; visual: ReactNode }) {
  return (
    <article className="grid min-w-0 gap-y-6 border-t border-slate-200 pt-6 md:grid-cols-2 md:gap-x-10 lg:row-span-2 lg:grid-cols-1 lg:grid-rows-subgrid">
      <div>
        <h3 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h3>
        <p className="mt-2 text-pretty text-[15px] leading-6 text-slate-600">{body}</p>
      </div>
      <div aria-hidden className="min-w-0">
        {visual}
      </div>
    </article>
  );
}

/**
 * One creator's results: who, their link, what they sold, then the funnel
 * from genuine clicks to purchases, drawn by the app's own chart. The first
 * bar takes the cyan that genuine clicks have in the traffic card beside it.
 */
function CreatorFunnel() {
  const c = EXAMPLE_CREATORS[0];
  return (
    <div>
      <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
        <Avatar name={c.handle} size="md" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{c.handle}</p>
          {/* May wrap after a slash on phones; the handle at the end must stay visible. */}
          <p className="font-mono text-xs text-slate-500" translate="no">
            {EXAMPLE_LINK.split("/").map((part, i, parts) => (
              <Fragment key={i}>
                {i === parts.length - 1 ? <span className="text-slate-900">{part}</span> : `${part}/`}
                {i < parts.length - 1 && <wbr />}
              </Fragment>
            ))}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs text-slate-500">Revenue</p>
          <p className="text-lg font-semibold tracking-tight text-slate-900">{rupees(c.revenue)}</p>
        </div>
      </div>
      <div style={{ "--funnel-1": "var(--traffic-human)" } as CSSProperties}>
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
    </div>
  );
}

/** Every click recorded, the genuine ones counted, the rest kept with a reason. */
function TrafficSplit() {
  const total = EXAMPLE_TRAFFIC.reduce((sum, t) => sum + t.value, 0);
  const shown = EXAMPLE_HIDDEN_REASONS.slice(0, 3);
  const rest = EXAMPLE_HIDDEN_REASONS.slice(3);
  const restCount = rest.reduce((sum, r) => sum + r.count, 0);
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
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {EXAMPLE_TRAFFIC.map((t) => (
          <li key={t.key} className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: t.color }} />
            {t.label}
          </li>
        ))}
      </ul>
      <ul className="mt-4 divide-y divide-slate-100 border-y border-slate-100 text-13">
        {shown.map((r) => (
          <li key={r.reason} className="flex items-center justify-between gap-3 py-2">
            <span className="truncate text-slate-700">{r.reason}</span>
            <span className="tabular-nums text-slate-500">{formatNumber(r.count)}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 py-2">
          <span className="text-slate-500">{rest.length} more reasons</span>
          <span className="tabular-nums text-slate-500">{formatNumber(restCount)}</span>
        </li>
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

function Chips({ items }: { items: string[] }) {
  return (
    <span className="flex shrink-0 gap-1.5">
      {items.map((item) => (
        <span key={item} className="rounded-md bg-white px-2 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
          {item}
        </span>
      ))}
    </span>
  );
}

/**
 * The client's side, as the app's Share report dialog offers it: the live
 * report link, a password, exports and sending it on. Rows on hairlines,
 * straight on the page.
 */
function ReportShare() {
  return (
    <ul className={cn(ruledList, "text-13")}>
      <li className="flex items-center gap-3 py-3">
        <Link2 className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-slate-500">Report link</span>
          <span className="block truncate font-mono text-slate-900" translate="no">
            {EXAMPLE_REPORT_LINK}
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
        <Chips items={["PDF", "Excel"]} />
      </li>
      <li className="flex items-center gap-3 py-3">
        <Send className="h-4 w-4 shrink-0 text-slate-500" />
        <span className="min-w-0 flex-1 font-medium text-slate-900">Send by</span>
        <Chips items={["WhatsApp", "Email"]} />
      </li>
    </ul>
  );
}

/**
 * A purchase reported by the brand's server with its secret key, and the
 * setting that trusts only those. Phones get the setting alone.
 */
function ServerPurchase() {
  return (
    <div>
      <pre
        translate="no"
        className="mb-5 hidden overflow-hidden border-l-2 border-slate-200 pl-4 font-mono text-[12px] leading-5 text-slate-700 sm:block"
      >
        <code>
          <span className="font-medium text-slate-900">POST</span>
          {" /api/v1/events\n"}
          <span className="text-slate-500">{"Authorization: Bearer lt_sec_…\n\n"}</span>
          {"{ "}
          <span className="text-primary-700">{'"event"'}</span>
          {": "}
          <span className="text-primary-700">{'"purchase"'}</span>
          {",\n  "}
          <span className="text-primary-700">{'"click_id"'}</span>
          {": "}
          <span className="text-primary-700">{'"k3J9xQ2m"'}</span>
          {",\n  "}
          <span className="text-primary-700">{'"amount"'}</span>
          {": 1499,\n  "}
          <span className="text-primary-700">{'"order_id"'}</span>
          {": "}
          <span className="text-primary-700">{'"1001"'}</span>
          {" }"}
        </code>
      </pre>
      <p className="flex items-center gap-3 border-y border-slate-200 py-3 text-13">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
        <span className="min-w-0 flex-1 text-pretty font-medium leading-tight text-slate-900">
          Only count purchases sent from the server
        </span>
        <SwitchOn />
      </p>
    </div>
  );
}

/** A real, scannable QR code, drawn as one SVG path at render time. */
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
      <ul className={cn(ruledList, "min-w-0 flex-1")}>
        {EXAMPLE_CREATORS.map((c) => (
          <li key={c.handle} className="flex min-w-0 items-center gap-2 py-2">
            <Avatar name={c.handle} size="xs" />
            <span className="min-w-0 truncate font-mono text-xs text-slate-500" translate="no">
              …/k3j9/<span className="font-medium text-slate-900">{c.handle}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="shrink-0 text-center">
        <QrMark value={EXAMPLE_QR_TARGET} className="h-24 w-24 rounded-md ring-1 ring-slate-200" />
        {/* It opens Linkto's home page, not a creator's link (EXAMPLE_QR_TARGET), so it says example. */}
        <p className="mt-1.5 text-xs text-slate-500">Example QR code</p>
      </div>
    </div>
  );
}

export function FeatureGrid() {
  return (
    <section id="features" aria-labelledby="features-title" className="py-16 sm:py-20">
      <div className={marketingContainer}>
        <SectionHeader id="features-title" title="The numbers a creator campaign is judged on">
          Revenue per creator, clicks without bots, purchases the brand can verify, and a live report to share.
        </SectionHeader>

        {/*
          The two numbers everything rests on, framed. Both rows share three columns and one gutter, so the
          traffic card starts where the third column below it does.
        */}
        <div className="mt-10 grid gap-4 sm:mt-14 lg:grid-cols-3 lg:gap-x-8 xl:gap-x-10">
          <Card
            className="lg:col-span-2"
            title="Revenue per creator"
            body="Every visit, signup and purchase lands next to the creator whose link was clicked, with the order value. Rank a campaign's creators by what they sold, not by clicks."
            visual={<CreatorFunnel />}
          />
          <Card
            title="Genuine clicks only"
            body="WhatsApp and Meta link previews, crawlers, headless browsers and cloud traffic are hidden, each with the reason. One switch shows them."
            visual={<TrafficSplit />}
          />
        </div>

        {/* What surrounds them, set on the page under hairlines. */}
        <div className="mt-12 grid gap-y-10 lg:grid-cols-3 lg:grid-rows-[auto_auto] lg:gap-x-8 xl:gap-x-10">
          <Feature
            title="A live report for the client"
            body="Each campaign has a live report link that updates as sales come in. Add a password, export it, or send it on WhatsApp."
            visual={<ReportShare />}
          />
          <Feature
            title="Verified purchases"
            body="Paying creators on sales? The brand's server reports each order with a secret key, and only those are counted."
            visual={<ServerPurchase />}
          />
          <Feature
            title="Every creator's link at once"
            body="Paste a list of handles and get a link and a QR code for each. YouTube, Instagram and Spotify links open in the app on phones."
            visual={<BulkLinks />}
          />
        </div>
      </div>
    </section>
  );
}
