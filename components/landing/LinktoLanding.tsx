import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LogoMark } from "@/components/BrandLogo";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/components/ui/cn";
import { buttonClasses } from "@/components/ui/button-classes";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { marketingContainer } from "@/components/marketing/layout";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { formatNumber } from "@/lib/format";
import { Comparison } from "./Comparison";
import { Faq } from "./Faq";
import { FeatureGrid } from "./FeatureGrid";
import { HeroDashboard } from "./HeroDashboard";
import { HowItWorks } from "./HowItWorks";
import { EXAMPLE_CREATORS, EXAMPLE_TOTALS, PLATFORMS } from "./landing-data";

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="pb-8 pt-14 sm:pb-12 sm:pt-24 lg:pt-28">
      <div className={marketingContainer}>
        <div className="mx-auto max-w-5xl text-center">
          <h1
            id="hero-title"
            className="text-balance text-[2.25rem] font-semibold leading-[1.05] tracking-[-0.035em] text-slate-900 min-[380px]:text-[2.5rem] sm:text-6xl lg:text-[4rem] xl:text-[4.5rem]"
          >
            See which creators drive sales
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-[17px] leading-7 text-slate-600 sm:mt-6 sm:text-lg">
            Give each creator a branded link and see the signups, purchases and revenue it brings to the
            brand&apos;s site.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 min-[420px]:flex-row sm:mt-10">
            <Link href="/signup" className={buttonClasses({ size: "lg" })}>
              Start free
            </Link>
            <a href="#how-it-works" className={buttonClasses({ variant: "secondary", size: "lg" })}>
              How it works
            </a>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-14 w-full max-w-[76rem] px-4 sm:mt-20 sm:px-6 lg:px-8">
        <HeroDashboard />
      </div>

      <div className={cn(marketingContainer, "mt-12 sm:mt-16")}>
        <div className="flex flex-col items-center gap-x-10 gap-y-4 lg:flex-row lg:justify-center">
          <p className="text-13 font-medium text-slate-500">Works with</p>
          <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-[15px] font-medium tracking-tight text-slate-700 sm:gap-x-10">
            {PLATFORMS.map((platform) => (
              <li key={platform}>{platform}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/**
 * What the closing call to action promises: the client's live report, drawn
 * like the shared report page and cropped by the panel's bottom edge.
 */
function ReportPreview() {
  const kpis = [
    ["Genuine clicks", formatNumber(EXAMPLE_TOTALS.clicks)],
    ["Purchases", formatNumber(EXAMPLE_TOTALS.purchases)],
    ["Revenue", `₹${formatNumber(EXAMPLE_TOTALS.revenue)}`],
  ];
  return (
    <div className="select-none rounded-t-xl border-x border-t border-slate-200 bg-white shadow-raised">
      <div className="flex items-center gap-2 border-b border-slate-200/80 px-5 py-3">
        <LogoMark size={20} />
        <span className="text-13 font-semibold text-slate-900">Linkto</span>
        <span className="border-l border-slate-200 pl-2 text-13 text-slate-500">Shared report</span>
      </div>
      <div className="px-5 pb-8 pt-5">
        <p className="text-lg font-semibold tracking-tight text-slate-900">Diwali sale</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Live report for Acme · example data
        </p>
        <div className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200">
          {kpis.map(([label, value]) => (
            <div key={label} className="px-3.5 py-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">{value}</p>
            </div>
          ))}
        </div>
        <ul className="mt-2 text-13">
          {EXAMPLE_CREATORS.slice(0, 3).map((c) => (
            <li key={c.handle} className="flex items-center gap-2 border-b border-slate-100 py-2.5">
              <Avatar name={c.handle} size="xs" />
              <span className="font-medium text-slate-900">{c.handle}</span>
              <span className="ml-auto tabular-nums text-slate-500">{formatNumber(c.purchases)} purchases</span>
              <span className="w-[4.75rem] text-right font-medium tabular-nums text-slate-900">
                ₹{formatNumber(c.revenue)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ClosingCta() {
  return (
    <section aria-labelledby="cta-title" className="pb-16 pt-6 sm:pb-24 sm:pt-10">
      <div className={marketingContainer}>
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="px-6 py-10 sm:px-12 sm:py-14">
            <h2
              id="cta-title"
              className="max-w-md text-balance text-[1.875rem] font-semibold leading-[1.15] tracking-[-0.025em] text-slate-900 sm:text-[2.5rem] sm:leading-[1.1]"
            >
              Show brands what their creators delivered
            </h2>
            <p className="mt-4 max-w-md text-base leading-7 text-slate-600">
              Make your first creator links in a few minutes. The brand can add the snippet when it is ready.
            </p>
            <div className="mt-8 flex flex-col gap-3 min-[420px]:flex-row">
              <Link href="/signup" className={buttonClasses({ size: "lg" })}>
                Start free
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a href={`mailto:${CONTACT_EMAIL}`} className={buttonClasses({ variant: "secondary", size: "lg" })}>
                Talk to us
              </a>
            </div>
          </div>
          <div aria-hidden className="relative hidden border-l border-slate-100 bg-slate-50/70 lg:block">
            <div className="absolute inset-x-10 top-12 xl:inset-x-12">
              <ReportPreview />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The public home page. Server-rendered; the only client island is the phone menu. */
export function LinktoLanding() {
  return (
    <div className="bg-slate-50 text-slate-900">
      <MarketingHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero />
        <HowItWorks />
        <FeatureGrid />
        <Comparison />
        <Faq />
        <ClosingCta />
      </main>
      <MarketingFooter />
    </div>
  );
}
