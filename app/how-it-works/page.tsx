import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { HowItWorksPlayer } from "@/components/landing/HowItWorksPlayer";
import { ArrowLink } from "@/components/marketing/ArrowLink";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { marketingContainer } from "@/components/marketing/layout";
import { buttonClasses } from "@/components/ui/button-classes";
import { cn } from "@/components/ui/cn";
import { ATTRIBUTION_WINDOW_DAYS } from "@/lib/conversion-events";

export const metadata: Metadata = {
  title: "How it works: from a creator's link to a paid order",
  description:
    "A 30-second walkthrough of how Linkto credits visits, signups and purchases to the creator who drove them, without a referral system.",
  alternates: { canonical: "/how-it-works" },
};

const FACTS = [
  {
    title: "The click",
    body: "Linkto records the click for the creator in the link, leaves out bots and link previews, and sends the visitor on with a one-time click ID.",
  },
  {
    title: "The brand's site",
    body: `The snippet keeps that click ID in a first-party cookie for ${ATTRIBUTION_WINDOW_DAYS} days and reports the visit, the signup and the purchase.`,
  },
  {
    title: "The report",
    body: "Each event is credited to the creator whose link was clicked. If someone clicks two creators' links, the most recent click gets the credit.",
  },
];

export default function HowItWorksPage() {
  return (
    <MarketingShell current="how-it-works">
      <section aria-labelledby="page-title" className="border-b border-slate-200 bg-slate-50">
        <div className={cn(marketingContainer, "pb-12 pt-12 sm:pb-16 sm:pt-16")}>
          <h1
            id="page-title"
            className="max-w-3xl text-balance text-[2rem] font-semibold leading-[1.1] tracking-[-0.03em] text-slate-900 sm:text-[2.75rem] sm:leading-[1.05]"
          >
            How Linkto follows a creator&apos;s link from click to purchase
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-[17px] leading-7 text-slate-600 sm:text-lg sm:leading-8">
            No referral codes, coupons or affiliate software on the brand&apos;s side. One pasted snippet is enough.
          </p>
          <div className="mt-10 sm:mt-12">
            <HowItWorksPlayer />
          </div>
          <div className="mt-4 flex flex-col gap-x-8 sm:flex-row sm:items-center">
            <ArrowLink href="/guide" className="text-sm">
              Follow the integration guide
            </ArrowLink>
            <a
              href="/videos/linkto-how-it-works.mp4"
              download
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              <Download className="h-4 w-4" aria-hidden />
              Download as a video (MP4)
            </a>
          </div>
        </div>
      </section>

      <section aria-labelledby="facts-title" className="bg-white py-16 sm:py-20">
        <div className={marketingContainer}>
          <h2
            id="facts-title"
            className="text-balance text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.025em] text-slate-900 sm:text-[2rem]"
          >
            What happens behind each step
          </h2>
          <ol className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-3">
            {FACTS.map((fact, i) => (
              <li key={fact.title} className="border-t border-slate-200 pt-5">
                <p className="font-mono text-13 text-slate-500">{String(i + 1).padStart(2, "0")}</p>
                <h3 className="mt-3 text-base font-semibold tracking-tight text-slate-900">{fact.title}</h3>
                <p className="mt-2 text-[15px] leading-6 text-slate-600">{fact.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-16 flex flex-col items-start gap-6 border-t border-slate-200 pt-8 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-lg font-semibold tracking-tight text-slate-900">Ready to try it on a campaign?</p>
              <p className="mt-1 text-[15px] leading-6 text-slate-600">
                Make your creator links now. The brand can add the snippet later.
              </p>
            </div>
            <Link href="/signup" className={buttonClasses({ size: "lg" })}>
              Start free
            </Link>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
