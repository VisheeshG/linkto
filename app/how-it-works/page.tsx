import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Download } from "lucide-react";
import { HowItWorksPlayer } from "@/components/landing/HowItWorksPlayer";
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
        <div className={cn(marketingContainer, "py-10 sm:py-14")}>
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-11 font-medium uppercase tracking-wider text-primary-700">How it works</p>
            <h1 id="page-title" className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              How Linkto follows a creator&apos;s link from click to purchase
            </h1>
            <p className="mt-4 text-base leading-7 text-slate-600 sm:text-lg">
              No referral codes, coupons or affiliate software on the brand&apos;s side. One pasted
              snippet is enough.
            </p>
          </div>
          <div className="mx-auto mt-10 max-w-5xl">
            <HowItWorksPlayer />
          </div>
          <div className="mt-6 flex flex-col items-center justify-center gap-2 text-sm sm:flex-row sm:gap-6">
            <Link href="/guide" className="inline-flex min-h-10 items-center gap-1 font-medium text-primary-700 hover:underline">
              Follow the integration guide
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <a
              href="/videos/linkto-how-it-works.mp4"
              download
              className="inline-flex min-h-10 items-center gap-1.5 font-medium text-slate-700 hover:text-slate-900 hover:underline"
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              Download as a video (MP4)
            </a>
          </div>
        </div>
      </section>

      <section aria-labelledby="facts-title" className="bg-white py-14 sm:py-20">
        <div className={marketingContainer}>
          <h2 id="facts-title" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            What happens behind each step
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {FACTS.map((fact, i) => (
              <li key={fact.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
                <p className="text-13 font-medium tabular-nums text-slate-500">{i + 1}</p>
                <h3 className="mt-1 text-base font-semibold text-slate-900">{fact.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-700">{fact.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-col items-start gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <p className="text-base font-semibold text-slate-900">Ready to try it on a campaign?</p>
              <p className="mt-1 text-sm text-slate-600">Make your creator links now. The brand can add the snippet later.</p>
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
