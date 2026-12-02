import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, Minus, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { marketingContainer } from "@/components/marketing/layout";
import { buttonClasses } from "@/components/ui/button-classes";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { BrandedUrlDemo } from "./BrandedUrlDemo";
import { HowItWorksPlayer } from "./HowItWorksPlayer";
import { ProductPreview } from "./ProductPreview";
import {
  ClientReportVisual,
  CreatorFunnelVisual,
  GenuineClicksVisual,
  SetupVisual,
} from "./FeatureVisuals";
import {
  COMPARISON_COLUMNS,
  COMPARISON_ROWS,
  LANDING_FAQ,
  type ComparisonValue,
} from "./landing-data";

function Overline({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("text-11 font-medium uppercase tracking-wider text-primary-700", className)}>{children}</p>
  );
}

function SectionHeading({
  id,
  overline,
  title,
  children,
  center = false,
}: {
  id: string;
  overline: string;
  title: ReactNode;
  children?: ReactNode;
  center?: boolean;
}) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      <Overline>{overline}</Overline>
      <h2 id={id} className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
        {title}
      </h2>
      {children && <p className="mt-4 text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">{children}</p>}
    </div>
  );
}

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-6 space-y-3 text-[15px] leading-6 text-slate-700">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Text on one side, a finished visual on the other; `flip` swaps sides on wide screens. */
function Feature({
  id,
  overline,
  title,
  body,
  points,
  visual,
  flip = false,
  tint = false,
  footer,
}: {
  id: string;
  overline: string;
  title: string;
  body: ReactNode;
  points: ReactNode[];
  visual: ReactNode;
  flip?: boolean;
  tint?: boolean;
  footer?: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn("py-16 sm:py-24", tint ? "border-y border-slate-200 bg-slate-50" : "bg-white")}
    >
      <div
        className={cn(
          marketingContainer,
          "grid items-center gap-10 lg:grid-cols-2 lg:gap-16"
        )}
      >
        <div className={cn(flip && "lg:order-2")}>
          <SectionHeading id={id} overline={overline} title={title}>
            {body}
          </SectionHeading>
          <Points items={points} />
          {footer}
        </div>
        <div className={cn("min-w-0", flip && "lg:order-1")}>{visual}</div>
      </div>
    </section>
  );
}

const LEVEL = {
  yes: { icon: Check, className: "text-primary-700", label: "Yes" },
  partly: { icon: Minus, className: "text-slate-500", label: "Partly" },
  no: { icon: X, className: "text-slate-400", label: "No" },
} as const;

function ComparisonCell({ value, strong = false }: { value: ComparisonValue; strong?: boolean }) {
  const level = LEVEL[value.level];
  const Icon = level.icon;
  return (
    <span className="flex items-start gap-2">
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", level.className)} aria-hidden />
      <span className={cn(strong ? "font-medium text-slate-900" : "text-slate-600")}>
        <span className="sr-only">{level.label}: </span>
        {value.level === "no" && value.text === "No" ? "No" : value.text}
      </span>
    </span>
  );
}

function Comparison() {
  return (
    <section id="compare" aria-labelledby="compare-title" className="scroll-mt-20 border-t border-slate-200 bg-white py-16 sm:py-24">
      <div className={marketingContainer}>
        <SectionHeading id="compare-title" overline="Compare" title="Why not a link shortener and a spreadsheet?" center>
          A shortener counts clicks. A spreadsheet holds what you typed into it. Linkto follows the
          click to the sale.
        </SectionHeading>

        {/* Wide screens: a table. */}
        <div className="mx-auto mt-12 hidden max-w-5xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card md:block">
          <table className="w-full table-fixed text-sm">
            <caption className="sr-only">Linkto compared with a link shortener and a UTM spreadsheet</caption>
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th scope="col" className="w-[28%] px-5 py-3 font-medium">
                  <span className="sr-only">Feature</span>
                </th>
                {COMPARISON_COLUMNS.map((col, i) => (
                  <th
                    key={col}
                    scope="col"
                    className={cn("px-5 py-3 font-medium", i === 0 && "bg-primary-50 text-primary-800")}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature}>
                  <th scope="row" className="px-5 py-3.5 text-left font-medium text-slate-900">
                    {row.feature}
                  </th>
                  {row.values.map((v, i) => (
                    <td key={i} className={cn("px-5 py-3.5 align-top", i === 0 && "bg-primary-50/50")}>
                      <ComparisonCell value={v} strong={i === 0} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Phones and tablets: one block per feature. */}
        <ul className="mt-10 space-y-3 md:hidden">
          {COMPARISON_ROWS.map((row) => (
            <li key={row.feature} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
              <h3 className="text-[15px] font-semibold text-slate-900">{row.feature}</h3>
              <dl className="mt-3 space-y-2 text-sm">
                {row.values.map((v, i) => (
                  <div key={i} className="grid grid-cols-[8.5rem_1fr] gap-3">
                    <dt className={cn(i === 0 ? "font-medium text-primary-800" : "text-slate-500")}>
                      {COMPARISON_COLUMNS[i]}
                    </dt>
                    <dd>
                      <ComparisonCell value={v} strong={i === 0} />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-20 border-t border-slate-200 bg-slate-50 py-16 sm:py-24"
    >
      <div className={cn(marketingContainer, "grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16")}>
        <div>
          <SectionHeading id="faq-title" overline="Questions" title="What brands and agencies ask first" />
          <p className="mt-4 text-[15px] leading-6 text-slate-600">
            Something else?{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary-700 underline-offset-2 hover:underline">
              {CONTACT_EMAIL}
            </a>
          </p>
        </div>
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white shadow-card">
          {LANDING_FAQ.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[15px] font-medium text-slate-900 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                <h3>{item.q}</h3>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="-mt-1 px-5 pb-5 text-[15px] leading-7 text-slate-600">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The public home page. Server-rendered; the interactive parts are small islands. */
export function LinktoLanding() {
  return (
    <div className="bg-white text-slate-900">
      <MarketingHeader tone="dark" />
      <main id="main" tabIndex={-1} className="outline-none">
        {/* Hero */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden bg-slate-950 text-white">
          <div className="landing-grid pointer-events-none absolute inset-0" aria-hidden />
          <div className="landing-glow pointer-events-none absolute inset-x-0 top-0 h-[520px]" aria-hidden />
          <div className={cn(marketingContainer, "relative pb-10 pt-14 sm:pt-20 lg:pt-24")}>
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-13 font-medium text-slate-300">Creator link tracking for agencies and brands</p>
              <h1
                id="hero-title"
                className="mt-4 text-[2.5rem] font-semibold leading-[1.08] tracking-tight sm:text-6xl"
              >
                See which creators drive{" "}
                <span className="brand-gradient-text">signups and sales</span>
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
                Give every creator their own branded link. Linkto follows each click to the visit,
                the signup and the purchase on the brand&apos;s site, and reports the revenue per
                creator.
              </p>
              <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <Link href="/signup" className={buttonClasses({ tone: "dark", size: "lg" })}>
                  Start free
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <a href="#how-it-works" className={buttonClasses({ tone: "dark", variant: "secondary", size: "lg" })}>
                  See how it works
                </a>
              </div>
              <p className="mt-4 text-13 text-slate-400">
                No referral codes or coupons. The brand pastes one snippet.
              </p>
            </div>
            <div className="mt-12 sm:mt-14">
              <BrandedUrlDemo />
            </div>
          </div>
          {/* The preview straddles the dark hero and the white page below. */}
          <div className="relative pt-4">
            <div className="absolute inset-x-0 bottom-0 top-[45%] bg-white" aria-hidden />
            <div className={cn(marketingContainer, "relative")}>
              <div className="mx-auto max-w-5xl">
                <ProductPreview />
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-title"
          className="scroll-mt-16 bg-white pb-16 pt-16 sm:pb-24 sm:pt-24"
        >
          <div className={marketingContainer}>
            <SectionHeading
              id="how-title"
              overline="How it works"
              title="From a creator's post to a paid order"
              center
            >
              The brand pastes one snippet on its website. It does not need its own referral,
              affiliate or coupon system.
            </SectionHeading>
            <div className="mx-auto mt-10 max-w-5xl sm:mt-12">
              <HowItWorksPlayer />
            </div>
            <p className="mt-6 text-center text-sm text-slate-600">
              <Link href="/guide" className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline">
                Read the integration guide
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </p>
          </div>
        </section>

        <div id="features" className="scroll-mt-16">
          <Feature
            id="results-title"
            overline="Results per creator"
            title="See what each creator sold, not just what they clicked"
            body="Every visit, signup and purchase lands next to the creator whose link was clicked, with the order value. Rank a campaign's creators by revenue and know who to book again."
            points={[
              "Genuine clicks, unique visitors, visits, signups, purchases and revenue for every creator.",
              "Paste a list of handles and get every creator's link at once, each with a QR code.",
              "Links to YouTube, Instagram or Spotify open in the app on phones. Links can carry UTM tags and expire on a date.",
            ]}
            visual={<CreatorFunnelVisual />}
            tint
          />
          <Feature
            id="genuine-title"
            overline="Genuine clicks only"
            title="Count people, not link previews"
            body="When a link is pasted into WhatsApp or Instagram, their servers open it to draw a preview. Linkto recognises these, along with crawlers, headless browsers and traffic from cloud servers, and leaves them out of the numbers."
            points={[
              "Reports show genuine clicks by default, with the total including bots beside them.",
              "Hidden clicks are kept with the reason, and one switch shows them again.",
              "Rapid repeat clicks from one visitor are marked as suspicious.",
            ]}
            visual={<GenuineClicksVisual />}
            flip
          />
          <Feature
            id="report-title"
            overline="Client reports"
            title="Send the client a live report, not a screenshot"
            body="Every campaign has its own report link that updates as clicks and sales come in. Add a password when the numbers are private. For the monthly review, export to PDF or Excel."
            points={[
              "Campaigns sit under brands, so each client sees only their own.",
              "The report shows results per creator, never your account or other clients.",
              "Change or remove the password at any time.",
            ]}
            visual={
              <div className="pb-8">
                <ClientReportVisual />
              </div>
            }
            tint
          />
          <Feature
            id="setup-title"
            overline="Set up in minutes"
            title="One snippet on the brand's site"
            body="The brand pastes one snippet on its website, or reports events from its server. A test mode shows each step arriving before the campaign goes live."
            points={[
              "Works with any website, Shopify, WooCommerce, Google Tag Manager or a server call.",
              "Each order number counts once, even if the confirmation page is refreshed.",
              "No names, emails or card details are collected.",
            ]}
            visual={<SetupVisual />}
            flip
            footer={
              <p className="mt-6">
                <Link
                  href="/guide"
                  className={buttonClasses({ variant: "secondary" })}
                >
                  Open the integration guide
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </p>
            }
          />
        </div>

        <Comparison />
        <Faq />

        {/* Final call to action */}
        <section aria-labelledby="cta-title" className="relative overflow-hidden bg-slate-950 text-white">
          <div className="landing-grid pointer-events-none absolute inset-0" aria-hidden />
          <div className={cn(marketingContainer, "relative py-20 text-center sm:py-28")}>
            <h2 id="cta-title" className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">
              Show brands what their creators delivered
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
              Create an account, make your first creator links in a few minutes, and share the
              report when the sales come in.
            </p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link href="/signup" className={buttonClasses({ tone: "dark", size: "lg" })}>
                Start free
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className={buttonClasses({ tone: "dark", variant: "secondary", size: "lg" })}
              >
                Talk to us
              </a>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
