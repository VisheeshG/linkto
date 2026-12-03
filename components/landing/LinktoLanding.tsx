import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { LogoMark } from "@/components/BrandLogo";
import { Avatar } from "@/components/ui/Avatar";
import { cn } from "@/components/ui/cn";
import { buttonClasses } from "@/components/ui/button-classes";
import { ArrowLink } from "@/components/marketing/ArrowLink";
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
    <section aria-labelledby="hero-title" className="pt-12 sm:pt-20">
      <div className={marketingContainer}>
        <h1
          id="hero-title"
          className="text-balance text-[2.5rem] font-semibold leading-[1.04] tracking-[-0.04em] text-slate-900 min-[400px]:text-[2.75rem] sm:text-[3.25rem] lg:max-w-[16ch] lg:text-[4.5rem]"
        >
          See which creators drive signups and sales
        </h1>
        <p className="mt-5 max-w-[36rem] text-pretty text-[17px] leading-7 text-slate-600 sm:mt-6 sm:text-lg sm:leading-8">
          Give each creator a branded link. Linkto follows every click to the signup and the purchase, and shows
          the revenue per creator.
        </p>
        <div className="mt-8 flex flex-col gap-x-6 gap-y-2 min-[440px]:flex-row min-[440px]:items-center sm:mt-9">
          <Link href="/signup" className={buttonClasses({ size: "lg" })}>
            Start free
          </Link>
          <ArrowLink href="#how-it-works" className="justify-center min-[440px]:justify-start">
            See how it works
          </ArrowLink>
        </div>
      </div>

      <div className={cn(marketingContainer, "mt-12 sm:mt-16")}>
        <HeroDashboard />
        <div className="mt-12 flex flex-col gap-x-8 gap-y-3 border-t border-slate-200 pt-6 sm:mt-16 lg:flex-row lg:items-baseline">
          <p className="shrink-0 text-13 text-slate-500">Works with</p>
          <ul className="flex flex-wrap gap-x-7 gap-y-2 text-[15px] font-medium tracking-tight text-slate-700">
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
 * like the shared report page and cut off by the footer's top line.
 */
function ReportPreview() {
  const kpis = [
    ["Genuine clicks", formatNumber(EXAMPLE_TOTALS.clicks)],
    ["Purchases", formatNumber(EXAMPLE_TOTALS.purchases)],
    ["Revenue", `₹${formatNumber(EXAMPLE_TOTALS.revenue)}`],
  ];
  return (
    <div className="select-none rounded-t-xl border-x border-t border-slate-200 bg-white shadow-showcase">
      <div className="flex items-center gap-2 border-b border-slate-200/80 px-5 py-3">
        <LogoMark size={20} />
        <span className="text-13 font-semibold text-slate-900">Linkto</span>
        <span className="border-l border-slate-200 pl-2 text-13 text-slate-500">Shared report</span>
      </div>
      <div className="px-5 pb-6 pt-5 sm:px-6">
        <p className="text-xl font-semibold tracking-tight text-slate-900">Diwali sale</p>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Live report · updated just now
          <RefreshCw className="h-3 w-3" />
        </p>
        <div className="mt-5 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200">
          {kpis.map(([label, value]) => (
            <div key={label} className="min-w-0 px-3.5 py-3">
              <p className="truncate text-xs text-slate-500">{label}</p>
              <p className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">{value}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm font-semibold text-slate-900">Creators</p>
        <ul className="mt-1 text-13">
          {EXAMPLE_CREATORS.slice(0, 4).map((c) => (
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
    <section aria-labelledby="cta-title" className="overflow-hidden">
      <div
        className={cn(
          marketingContainer,
          "grid gap-x-16 gap-y-12 pt-16 sm:pt-20 lg:grid-cols-2 lg:items-end xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
        )}
      >
        <div className="pb-16 sm:pb-0 lg:self-center lg:pb-20">
          <h2
            id="cta-title"
            className="max-w-lg text-balance text-[1.875rem] font-semibold leading-[1.15] tracking-[-0.03em] text-slate-900 sm:text-[2.5rem] sm:leading-[1.1]"
          >
            Show brands what their creators delivered
          </h2>
          <p className="mt-5 max-w-md text-pretty text-base leading-7 text-slate-600 sm:text-[17px]">
            Make your first creator links in a few minutes. The brand can add the snippet when it is ready.
          </p>
          <div className="mt-8 flex flex-col gap-x-6 gap-y-2 min-[440px]:flex-row min-[440px]:items-center">
            <Link href="/signup" className={buttonClasses({ size: "lg" })}>
              Start free
            </Link>
            <ArrowLink href={`mailto:${CONTACT_EMAIL}`} className="justify-center min-[440px]:justify-start">
              Talk to us
            </ArrowLink>
          </div>
        </div>
        {/* The report rises from the footer's top line, so the footer itself crops it. */}
        <div aria-hidden className="hidden h-[21.5rem] overflow-hidden sm:block lg:h-[25.25rem]">
          <ReportPreview />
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
