import Link from "next/link";
import { ArrowRight, Eye, MousePointerClick, ShoppingBag, UserPlus } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/components/ui/cn";
import { marketingContainer } from "@/components/marketing/layout";
import { SectionHeader } from "./SectionHeader";
import { URL_SEGMENTS } from "./landing-data";

/**
 * The anatomy of a creator's link, drawn as an annotated diagram: a bracket
 * under each part and its name below, on two staggered rows so the names
 * never collide. The creator part is the one that matters, so it is inked.
 */
function LinkAnatomy() {
  return (
    <div translate="no" className="flex justify-center pb-6 font-mono text-[13px] leading-5 min-[400px]:text-sm">
      <span className="text-slate-500">linkto.in/</span>
      {URL_SEGMENTS.map((seg, i) => {
        const creator = seg.key === "creator";
        const low = i % 2 === 1;
        return (
          <span key={seg.key} className="flex">
            <span className="relative flex flex-col items-center">
              <span className={creator ? "font-medium text-slate-900" : "text-slate-600"}>{seg.value}</span>
              <span
                aria-hidden
                className={cn(
                  "mt-1.5 h-1.5 w-full rounded-b-[3px] border-x border-b",
                  creator ? "border-primary-600" : "border-slate-300"
                )}
              />
              <span
                aria-hidden
                className={cn("w-px", low ? "h-7" : "h-2.5", creator ? "bg-primary-600" : "bg-slate-300")}
              />
              <span
                className={cn(
                  "absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-sans text-xs",
                  low ? "top-[4.25rem]" : "top-[2.75rem]",
                  creator ? "font-medium text-primary-700" : "text-slate-500"
                )}
              >
                {seg.label}
              </span>
            </span>
            {i < URL_SEGMENTS.length - 1 && <span className="text-slate-400">/</span>}
          </span>
        );
      })}
    </div>
  );
}

/** The two lines a brand pastes, shortened, in the app's light code style. */
function SnippetVisual() {
  return (
    <pre
      translate="no"
      className="w-full max-w-[20rem] overflow-hidden rounded-lg bg-slate-50 px-4 py-3.5 font-mono text-[11.5px] leading-[1.15rem] text-slate-700"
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
        {", {\n  amount: 1499 });</script>"}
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

/** One visitor's path, each step credited to the creator whose link they clicked. */
function TrailVisual() {
  return (
    <div className="w-full max-w-[20rem]">
      <ol className="text-13">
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
      <p className="mt-4 flex items-center gap-2 border-t border-slate-200 pt-3.5 text-13 text-slate-600">
        <Avatar name="asha" size="xs" />
        All four credited to <span className="font-medium text-slate-900">asha</span>
      </p>
    </div>
  );
}

const STEPS = [
  {
    title: "Give each creator their own link",
    body: "Paste a list of handles and get every creator's link at once. Each click is credited to the name at the end.",
    visual: <LinkAnatomy />,
  },
  {
    title: "The brand adds one snippet",
    body: "On any website, or through Shopify, WooCommerce, Google Tag Manager or a server call. Test mode shows each event arrive.",
    visual: <SnippetVisual />,
  },
  {
    title: "Each click is followed to the sale",
    body: "The visit, the signup and the purchase land next to the creator, with the order value. Each order counts once.",
    visual: <TrailVisual />,
  },
] as const;

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-16 py-14 sm:py-20">
      <div className={marketingContainer}>
        <SectionHeader id="how-title" title="From a creator's post to a paid order">
          One link per creator and one snippet on the brand&apos;s site. No referral codes, coupons or affiliate
          software.
        </SectionHeader>

        <ol className="mt-10 grid overflow-hidden rounded-2xl border border-slate-200 bg-white sm:mt-14 lg:grid-cols-3">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className={cn(
                "flex flex-col border-slate-200 p-6 sm:p-8 md:grid md:grid-cols-2 md:items-center md:gap-10 lg:flex lg:gap-0",
                i > 0 && "border-t lg:border-l lg:border-t-0"
              )}
            >
              <div aria-hidden className="flex h-44 items-center justify-center sm:h-52 md:order-2 lg:order-none">
                {step.visual}
              </div>
              <div className="mt-6 sm:mt-8 md:mt-0 lg:mt-8 lg:w-full">
                <p className="font-mono text-13 text-slate-500">{String(i + 1).padStart(2, "0")}</p>
                <h3 className="mt-2 text-balance text-lg font-semibold tracking-tight text-slate-900">{step.title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-slate-600">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className="mt-6 flex flex-col gap-x-6 gap-y-1 text-sm sm:flex-row">
          <Link
            href="/how-it-works"
            className="inline-flex min-h-10 items-center gap-1.5 font-medium text-slate-900 hover:text-primary-700"
          >
            Watch the 30-second walkthrough
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          <Link
            href="/guide"
            className="inline-flex min-h-10 items-center gap-1.5 font-medium text-slate-900 hover:text-primary-700"
          >
            Read the integration guide
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </p>
      </div>
    </section>
  );
}
