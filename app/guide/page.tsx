import type { Metadata } from "next";
import { ChevronDown } from "lucide-react";
import { GuideSteps } from "@/components/guide/GuideSteps";
import {
  Callout,
  DocsHero,
  MarketingShell,
  TableOfContents,
  proseClasses,
} from "@/components/marketing/MarketingShell";
import { marketingContainer } from "@/components/marketing/buttons";
import { CONTACT_EMAIL } from "@/components/marketing/nav";
import { cn } from "@/components/ui/cn";
import { siteConfig } from "@/lib/site-config";
import { ATTRIBUTION_WINDOW_DAYS } from "@/lib/conversion-events";

export const metadata: Metadata = {
  title: "Integration guide: track signups and purchases",
  description:
    "Add Linkto conversion tracking to any website, Shopify or WooCommerce store, or app in about 10 minutes. Copy, paste, test.",
  alternates: { canonical: "/guide" },
};

const FAQ = [
  {
    q: "Do I need my own referral or coupon system?",
    a: "No. Linkto tags each click, and the snippet reports what that visitor did. You do not create codes, links or accounts for creators on your side.",
  },
  {
    q: "Will it slow my website down?",
    a: "No. The script is under 3 KB, loads in the background (async), and only contacts Linkto when a visitor arrived through a Linkto link.",
  },
  {
    q: "What information does it collect?",
    a: "The click ID, the event name (visit, signup or purchase) and, for purchases, the amount, currency and your order number. It does not collect names, emails, phone numbers or card details.",
  },
  {
    q: "Does it use cookies?",
    a: `Yes, one first-party cookie on your own domain called lt_id, kept for ${ATTRIBUTION_WINDOW_DAYS} days. It holds the click ID and nothing else. If your site has a cookie banner, list it under analytics or marketing.`,
  },
  {
    q: "How long after a click does a purchase still count?",
    a: `${ATTRIBUTION_WINDOW_DAYS} days. If the same person clicks two creators' links, the most recent click gets the credit.`,
  },
  {
    q: "What if a visitor uses an ad blocker?",
    a: "Some ad blockers stop tracking scripts. If you need every sale counted, use the “Server (verified)” option: your server reports the sale directly, which a browser cannot block.",
  },
  {
    q: "Can someone fake a signup or a purchase?",
    a: "Anything sent from a browser can be faked by the person using it, as with every tracking script. Someone who clicked a creator's link could send made-up purchases for that creator. If money depends on the numbers, report purchases from your server (the “Server (verified)” tab) and switch on “Only count purchases sent from the server” in Linkto. Purchases are then accepted only with your secret key.",
  },
  {
    q: "Can the same order be counted twice?",
    a: "Not if you pass your order number. Linkto counts each order number once, even if the confirmation page is refreshed or both the page and your server report it.",
  },
];

const TOC = [
  { id: "overview", label: "At a glance" },
  { id: "install", label: "Install" },
  { id: "verified", label: "Verify purchases" },
  { id: "test", label: "Test it" },
  { id: "questions", label: "Common questions" },
];

const OVERVIEW = [
  ["Paste one snippet", "On every page of your site. Visits are then counted automatically."],
  ["Mark signup and payment", "One line on your “welcome” page and one on your “order confirmed” page."],
  ["Test it", "Open your site in test mode and watch each step arrive."],
];

export default function GuidePage() {
  return (
    <MarketingShell current="guide">
      <DocsHero
        eyebrow="Integration guide"
        title="Track signups and purchases from creator links"
        description="About 10 minutes. You copy, paste and test. No referral codes, no coupon system, no changes to how your site works."
      />
      <div className={cn(marketingContainer, "py-10 sm:py-14")}>
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_13rem] lg:gap-16">
          <article className="min-w-0 max-w-[44rem]">
            <section aria-labelledby="overview" className={proseClasses}>
              <h2 id="overview">At a glance</h2>
            </section>
            <ol className="mt-5 grid gap-3 sm:grid-cols-3">
              {OVERVIEW.map(([title, body], i) => (
                <li key={title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                  <p className="text-13 font-medium tabular-nums text-slate-500">Step {i + 1}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{title}</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{body}</p>
                </li>
              ))}
            </ol>

            <section aria-labelledby="install" className="mt-12">
              <div className={proseClasses}>
                <h2 id="install">Install</h2>
                <p>
                  Pick your platform. Every code sample below has your site key filled in once you
                  enter it.
                </p>
              </div>
              <div className="mt-5">
                <GuideSteps origin={siteConfig.url} />
              </div>
            </section>

            <section aria-labelledby="verified" className={cn(proseClasses, "mt-12")}>
              <h2 id="verified">Paying creators on these numbers? Verify purchases</h2>
              <p>
                The website snippet is the quickest setup and is fine for seeing what works. But a
                purchase reported from a web page can be faked by the visitor, and blocked by ad
                blockers. When payouts, commissions or invoices depend on the purchase numbers, make
                them verified:
              </p>
              <ol>
                <li>
                  Keep the snippet from step 1 on your site. It still counts visits and saves the
                  click ID.
                </li>
                <li>
                  Report purchases from your <strong>server</strong> when the payment is confirmed,
                  using your secret key. The steps are in the <strong>“Server (verified)”</strong> tab
                  above.
                </li>
                <li>
                  In Linkto → Conversion tracking → your website, switch on{" "}
                  <strong>“Only count purchases sent from the server”</strong>.
                </li>
              </ol>
              <Callout tone="success" title="What this changes">
                <p>
                  Linkto then counts a purchase only if it carries your secret key, which never
                  leaves your server. Purchase numbers cannot be inflated from a browser, and ad
                  blockers cannot hide real sales.
                </p>
              </Callout>
              <p>
                The Shopify and WooCommerce setups on this page report purchases from the browser,
                so leave the switch off for those unless your server also reports orders.
              </p>
            </section>

            <section aria-labelledby="test" className={cn(proseClasses, "mt-12")}>
              <h2 id="test">Test it</h2>
              <ol>
                <li>
                  Open any page of your site with <code>?lt_id=lt_test_setup</code> added to the
                  address, for example{" "}
                  <code className="break-all whitespace-normal!">https://www.yoursite.com/?lt_id=lt_test_setup</code>.
                </li>
                <li>
                  A green badge appears in the bottom-left corner:{" "}
                  <strong>“Linkto test mode: visit received ✓”</strong>. That means the snippet is
                  installed correctly.
                </li>
                <li>
                  In the same browser tab, sign up and place a test order. The badge shows{" "}
                  <strong>“signup received ✓”</strong> and <strong>“purchase received ✓”</strong>.
                </li>
                <li>
                  Done. Test events are never counted in reports. In Linkto → Conversion tracking,
                  the checklist for your site shows the same three ticks.
                </li>
              </ol>
              <Callout tone="warning" title="No badge?">
                <p>The snippet is not on that page, or the site key in it is wrong. Check step 1 and reload.</p>
              </Callout>
            </section>

            <section aria-labelledby="questions" className="mt-12">
              <div className={proseClasses}>
                <h2 id="questions">Common questions</h2>
              </div>
              <div className="mt-5 divide-y divide-slate-200 border-y border-slate-200">
                {FAQ.map((item) => (
                  <details key={item.q} className="group">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-[15px] font-medium text-slate-900 hover:text-slate-700 [&::-webkit-details-marker]:hidden">
                      <h3>{item.q}</h3>
                      <ChevronDown
                        className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    <p className="pb-4 text-[15px] leading-7 text-slate-600">{item.a}</p>
                  </details>
                ))}
              </div>
              <p className="mt-6 text-sm text-slate-600">
                Stuck? Email{" "}
                <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary-700 hover:underline">
                  {CONTACT_EMAIL}
                </a>{" "}
                with your site address.
              </p>
            </section>
          </article>
          <aside className="hidden lg:block">
            <TableOfContents items={TOC} />
          </aside>
        </div>
      </div>
    </MarketingShell>
  );
}
