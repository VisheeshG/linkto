import { Check, Download, Lock, Printer, ShieldCheck } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/components/ui/cn";
import { formatNumber } from "@/lib/format";
import {
  EXAMPLE_CREATORS,
  EXAMPLE_HIDDEN_REASONS,
  EXAMPLE_TOTALS,
  EXAMPLE_TRAFFIC,
} from "./landing-data";
import { BrowserFrame, ExampleLabel } from "./ProductPreview";

const rupees = (value: number) => `₹${formatNumber(value)}`;
const panel = "rounded-xl border border-slate-200 bg-white shadow-raised";

/** (a) One creator's funnel, clicks through revenue. */
export function CreatorFunnelVisual() {
  const c = EXAMPLE_CREATORS[0];
  const visits = 2196;
  const steps = [
    { label: "Genuine clicks", value: c.clicks, color: "var(--funnel-1)" },
    { label: "Visits", value: visits, color: "var(--funnel-2)" },
    { label: "Signups", value: c.signups, color: "var(--funnel-3)" },
    { label: "Purchases", value: c.purchases, color: "var(--funnel-4)" },
  ];
  return (
    <div className={cn(panel, "p-4 sm:p-6")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={c.handle} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">{c.handle}</p>
            <p className="truncate font-mono text-xs text-slate-500">linkto.in/acme/diwali/k3j9/{c.handle}</p>
          </div>
        </div>
        <ExampleLabel />
      </div>
      <ul className="mt-5 space-y-3.5">
        {steps.map((s, i) => (
          <li key={s.label}>
            <div className="flex items-baseline justify-between gap-3 text-13">
              <span className="font-medium text-slate-700">{s.label}</span>
              <span className="tabular-nums text-slate-900">
                <span className="font-semibold">{formatNumber(s.value)}</span>
                {i > 0 && (
                  <span className="ml-2 text-xs text-slate-500">
                    {Math.round((s.value / steps[i - 1].value) * 100)}% of {steps[i - 1].label.toLowerCase()}
                  </span>
                )}
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-slate-100" aria-hidden>
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(2, (s.value / c.clicks) * 100)}%`, background: s.color }}
              />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex items-baseline justify-between border-t border-slate-100 pt-4">
        <p className="text-13 font-medium text-slate-700">Revenue</p>
        <p className="text-2xl font-semibold tracking-tight text-slate-900">{rupees(c.revenue)}</p>
      </div>
    </div>
  );
}

/** (b) Where the hidden clicks went, with the recorded reasons. */
export function GenuineClicksVisual() {
  const total = EXAMPLE_TRAFFIC.reduce((a, t) => a + t.value, 0);
  return (
    <div className={cn(panel, "p-4 sm:p-6")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">All clicks by type</p>
          <p className="text-xs text-slate-500">{formatNumber(total)} recorded, {formatNumber(EXAMPLE_TOTALS.clicks)} counted</p>
        </div>
        <ExampleLabel />
      </div>
      <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {EXAMPLE_TRAFFIC.map((t) => (
          <span key={t.key} style={{ width: `${(t.value / total) * 100}%`, background: t.color }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-13">
        {EXAMPLE_TRAFFIC.map((t) => (
          <li key={t.key} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: t.color }} aria-hidden />
            <span className="min-w-0 truncate text-slate-700">{t.label}</span>
            <span className="ml-auto tabular-nums font-medium text-slate-900">{formatNumber(t.value)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 overflow-hidden rounded-lg border border-slate-200">
        <table className="w-full text-13">
          <caption className="sr-only">Example data: why clicks were hidden</caption>
          <thead>
            <tr className="bg-slate-50 text-xs text-slate-500">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Hidden because
              </th>
              <th scope="col" className="hidden px-3 py-2 text-left font-medium sm:table-cell">
                Type
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Clicks
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {EXAMPLE_HIDDEN_REASONS.slice(0, 5).map((r) => (
              <tr key={r.reason}>
                <th scope="row" className="px-3 py-2 text-left font-normal text-slate-800">
                  {r.reason}
                </th>
                <td className="hidden px-3 py-2 text-slate-500 sm:table-cell">{r.type}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-700">{formatNumber(r.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** (c) The client's view of a shared report. */
export function ClientReportVisual() {
  return (
    <div className="relative">
      <BrowserFrame url="linkto.in/acme-diwali-sale" className="shadow-raised">
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-slate-500">Report for Acme</p>
              <p className="text-base font-semibold text-slate-900">Diwali sale</p>
            </div>
            <span className="flex items-center gap-2">
              <ExampleLabel />
              <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                Live
              </span>
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200">
            {[
              ["Clicks", formatNumber(EXAMPLE_TOTALS.clicks)],
              ["Purchases", formatNumber(EXAMPLE_TOTALS.purchases)],
              ["Revenue", rupees(EXAMPLE_TOTALS.revenue)],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0 px-3 py-2.5">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">{value}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-3 divide-y divide-slate-100 text-13">
            {EXAMPLE_CREATORS.map((c) => (
              <li key={c.handle} className="flex items-center gap-2 py-2">
                <Avatar name={c.handle} size="xs" />
                <span className="font-medium text-slate-900">{c.handle}</span>
                <span className="ml-auto tabular-nums text-slate-700">{rupees(c.revenue)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-end border-t border-slate-100 pt-3">
            <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-13 font-medium text-slate-700">
              <Printer className="h-3.5 w-3.5" aria-hidden />
              Print / Save PDF
            </span>
          </div>
        </div>
      </BrowserFrame>
      <div className="absolute -bottom-6 left-4 right-4 mx-auto max-w-xs rounded-xl border border-slate-200 bg-white p-3 shadow-pop sm:-left-6 sm:right-auto">
        <p className="flex items-center gap-1.5 text-13 font-medium text-slate-900">
          <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden />
          Password protected
        </p>
        <div className="mt-2 flex gap-2" aria-hidden>
          <span className="h-8 flex-1 rounded-md border border-slate-300 bg-white px-2 font-mono text-sm leading-8 tracking-widest text-slate-400">
            ••••••••
          </span>
          <span className="inline-flex h-8 items-center rounded-md bg-slate-900 px-3 text-13 font-medium text-white">
            View report
          </span>
        </div>
      </div>
    </div>
  );
}

const PLATFORMS = ["Any website", "Shopify", "WooCommerce", "Google Tag Manager", "Server API"] as const;

/** (d) The snippet and where it works. */
export function SetupVisual() {
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl bg-slate-900 shadow-raised ring-1 ring-slate-800">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
          <span className="text-xs font-medium text-slate-300">The snippet, shortened</span>
          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
            <Download className="h-3.5 w-3.5" aria-hidden />
            under 3 KB, loads async
          </span>
        </div>
        <pre
          tabIndex={0}
          role="region"
          aria-label="Example snippet, shortened"
          className="overflow-x-auto p-4 font-mono text-[12.5px] leading-6 text-slate-100"
        >
          <code>
            <span className="text-slate-400">{"<!-- Linkto tracking -->"}</span>
            {"\n<script async src=\"https://linkto.in/t.js\"\n        data-site=\"lt_pub_…\"></script>\n\n"}
            <span className="text-slate-400">{"<!-- On the order confirmed page -->"}</span>
            {"\n<script>linkto(\"purchase\", { amount: 1499,\n  currency: \"INR\", orderId: \"1001\" });</script>"}
          </code>
        </pre>
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label="Works with">
        {PLATFORMS.map((p) => (
          <li
            key={p}
            className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-13 font-medium text-slate-700 ring-1 ring-inset ring-slate-200"
          >
            <Check className="h-3.5 w-3.5 text-primary-600" aria-hidden />
            {p}
          </li>
        ))}
      </ul>
      <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-13 leading-5 text-emerald-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
        <span>
          <span className="font-medium">Verified purchases.</span> Paying creators on sales? The brand&apos;s
          server reports each order with a secret key, and only those are counted.
        </span>
      </p>
    </div>
  );
}
