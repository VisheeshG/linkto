import { Fragment, type ReactNode } from "react";
import { Eye, MousePointerClick, ShoppingBag, UserPlus } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { ArrowLink } from "@/components/marketing/ArrowLink";
import { marketingContainer } from "@/components/marketing/layout";
import { SectionHeader } from "./SectionHeader";
import { URL_SEGMENTS } from "./landing-data";

/**
 * A creator's link set as large as the column allows, each part underlined
 * and named under its underline. The domain takes its own line so the parts
 * can be big; the creator's handle, the part that gets the credit, is inked
 * in the brand color.
 */
function LinkSpecimen() {
  return (
    <div translate="no" className="@container w-full">
      <div className="font-mono text-[min(1.5rem,7.6cqi)] leading-none tracking-[-0.02em]">
        <p className="text-slate-500">linkto.in/</p>
        <p className="mt-2.5 flex">
          {URL_SEGMENTS.map((seg, i) => {
            const creator = seg.key === "creator";
            return (
              <Fragment key={seg.key}>
                <span className="flex flex-col">
                  <span
                    className={cn(
                      "border-b-2 pb-2",
                      creator ? "border-primary-600 text-primary-700" : "border-slate-300 text-slate-900"
                    )}
                  >
                    {seg.value}
                  </span>
                  {/* Labels may run past a short part, into the slash after it. */}
                  <span
                    className={cn(
                      "mt-2.5 w-0 whitespace-nowrap font-sans text-xs tracking-normal",
                      creator ? "font-medium text-primary-700" : "text-slate-500"
                    )}
                  >
                    {seg.label}
                  </span>
                </span>
                {i < URL_SEGMENTS.length - 1 && <span className="text-slate-500">/</span>}
              </Fragment>
            );
          })}
        </p>
      </div>
    </div>
  );
}

/** The lines a brand pastes, shortened, set straight on the panel (no box inside the box). */
function SnippetVisual() {
  return (
    <pre
      translate="no"
      className="w-full overflow-hidden border-l-2 border-slate-200 pl-4 font-mono text-[12px] leading-5 text-slate-700"
    >
      <code>
        <span className="text-slate-500">{"<!-- Every page -->"}</span>
        {"\n<script async\n  src="}
        <span className="text-primary-700">{'"https://linkto.in/t.js"'}</span>
        {"\n  data-site="}
        <span className="text-primary-700">{'"lt_pub_…"'}</span>
        {"></script>\n\n"}
        <span className="text-slate-500">{"<!-- Order confirmed -->"}</span>
        {"\n<script>linkto("}
        <span className="text-primary-700">{'"purchase"'}</span>
        {", {\n  amount: 1499, orderId: "}
        <span className="text-primary-700">{'"1001"'}</span>
        {"\n});</script>"}
      </code>
    </pre>
  );
}

const TRAIL = [
  { icon: MousePointerClick, label: "Click", detail: "asha's link", time: "7:02 pm" },
  { icon: Eye, label: "Visit", detail: "acme.com/sale", time: "7:02 pm" },
  { icon: UserPlus, label: "Signup", detail: "New account", time: "7:05 pm" },
  { icon: ShoppingBag, label: "Purchase", detail: "₹1,499", time: "7:09 pm" },
] as const;

/** One visitor's path from the click to the purchase, minute by minute. */
function TrailVisual() {
  return (
    <ol className="w-full text-13">
      {TRAIL.map((step, i) => (
        <li key={step.label} className="relative flex items-center gap-3 pb-3.5 last:pb-0">
          {i < TRAIL.length - 1 && (
            <span aria-hidden className="absolute bottom-0 left-3 top-6 w-px -translate-x-1/2 bg-slate-200" />
          )}
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-slate-200">
            <step.icon className="h-3.5 w-3.5 text-slate-600" aria-hidden />
          </span>
          <span className="w-16 shrink-0 font-medium text-slate-900">{step.label}</span>
          <span className="min-w-0 flex-1 truncate text-slate-600">{step.detail}</span>
          <span className="shrink-0 text-xs tabular-nums text-slate-500 lg:max-xl:hidden">{step.time}</span>
        </li>
      ))}
    </ol>
  );
}

/** What Linkto writes down at a step: the event, an arrow, the creator credited. */
function Record({ event, children }: { event: string; children?: ReactNode }) {
  return (
    <p translate="no" className="font-mono text-[12.5px] leading-5 text-slate-500">
      {event}
      {children}
      <span aria-hidden className="mx-1.5 text-slate-400">
        →
      </span>
      <span className="sr-only"> credited to </span>
      <span className="font-medium text-slate-900">asha</span>
    </p>
  );
}

const STEPS = [
  {
    title: "Give each creator their own link",
    body: "Paste a list of handles and get every creator's link at once. The name at the end is who gets the credit.",
    visual: <LinkSpecimen />,
    record: <Record event="click" />,
  },
  {
    title: "The brand adds one snippet",
    body: "On any website, or through Shopify, WooCommerce, Google Tag Manager or a server call. Test mode shows each event arrive.",
    visual: <SnippetVisual />,
    record: <Record event="visit" />,
  },
  {
    title: "Each click is followed to the sale",
    body: "The visit, the signup and the purchase land next to the creator, with the order value. Each order counts once.",
    visual: <TrailVisual />,
    record: (
      <Record event="purchase">
        <span className="text-slate-900"> ₹1,499</span>
      </Record>
    ),
  },
] as const;

/**
 * Three steps on one panel. On wide screens the steps share rows (text,
 * picture, record), so the pictures start on one line and the records end on
 * another; on phones each step reads top to bottom, number first.
 */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-16 py-16 sm:py-20">
      <div className={marketingContainer}>
        <SectionHeader id="how-title" title="From a creator's post to a paid order">
          One link per creator and one snippet on the brand&apos;s site. No referral codes, coupons or affiliate
          software.
        </SectionHeader>

        <ol className="mt-10 grid overflow-hidden rounded-2xl border border-slate-200 bg-white sm:mt-14 lg:grid-cols-3 lg:grid-rows-[auto_1fr_auto]">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className={cn(
                "grid gap-y-7 border-slate-200 p-6 sm:p-8 md:grid-cols-2 md:gap-x-10 lg:row-span-3 lg:grid-cols-1 lg:grid-rows-subgrid lg:gap-y-8",
                i > 0 && "border-t lg:border-l lg:border-t-0"
              )}
            >
              <div>
                <p className="font-mono text-13 text-slate-500">{String(i + 1).padStart(2, "0")}</p>
                <h3 className="mt-3 text-balance text-lg font-semibold tracking-tight text-slate-900">{step.title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-slate-600">{step.body}</p>
              </div>
              <div aria-hidden className="flex min-w-0 items-start md:row-span-2 lg:row-span-1">
                {step.visual}
              </div>
              <div className="border-t border-slate-100 pt-4 md:col-start-1 md:row-start-2 md:self-end lg:col-start-auto lg:row-start-auto">
                {step.record}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-6 flex flex-col gap-x-8 sm:flex-row">
          <ArrowLink href="/how-it-works" className="text-sm">
            Watch the 30-second walkthrough
          </ArrowLink>
          <ArrowLink href="/guide" className="text-sm">
            Read the integration guide
          </ArrowLink>
        </div>
      </div>
    </section>
  );
}
