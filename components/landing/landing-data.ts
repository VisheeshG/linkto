/**
 * Example data and copy for the landing page. Every number here is
 * illustrative, and the page says so once, quietly, under the hero picture.
 * The visuals all show the same campaign, so every total adds up
 * (tests/landing-data.test.ts checks it).
 */

/** One campaign's creators, ranked by revenue. */
export const EXAMPLE_CREATORS = [
  { handle: "asha", clicks: 2410, visits: 2196, signups: 318, purchases: 96, revenue: 143904 },
  { handle: "vish", clicks: 1872, visits: 1690, signups: 204, purchases: 51, revenue: 76449 },
  { handle: "meera", clicks: 1318, visits: 1187, signups: 141, purchases: 38, revenue: 54962 },
  { handle: "rohan", clicks: 1105, visits: 986, signups: 87, purchases: 19, revenue: 28481 },
  { handle: "kabir", clicks: 734, visits: 655, signups: 52, purchases: 11, revenue: 15389 },
] as const;

type CreatorKey = "clicks" | "visits" | "signups" | "purchases" | "revenue";
const sum = (key: CreatorKey) => EXAMPLE_CREATORS.reduce((total, c) => total + c[key], 0);

/** Traffic Linkto recorded but left out of the numbers, by type. */
export const EXAMPLE_HIDDEN = { bot: 498, datacenter: 171, suspicious: 46 } as const;

export const EXAMPLE_TOTALS = {
  clicks: sum("clicks"),
  visits: sum("visits"),
  signups: sum("signups"),
  purchases: sum("purchases"),
  revenue: sum("revenue"),
  visitors: 5802,
  hidden: EXAMPLE_HIDDEN.bot + EXAMPLE_HIDDEN.datacenter + EXAMPLE_HIDDEN.suspicious,
  allClicks: sum("clicks") + EXAMPLE_HIDDEN.bot + EXAMPLE_HIDDEN.datacenter + EXAMPLE_HIDDEN.suspicious,
};

/** The 30 days the example covers ("Last 30 days" up to yesterday). */
export const EXAMPLE_FIRST_DAY = "2026-11-03";

/** 30 days of genuine clicks (shape only), scaled so they add up to the total. */
const SHAPE = [
  3, 4, 3, 5, 4, 6, 5, 4, 5, 7, 9, 12, 10, 8, 9, 11, 14, 18, 16, 13, 12, 10, 11, 9, 8, 9, 7, 8, 6, 7,
];
export const EXAMPLE_DAILY_CLICKS: number[] = (() => {
  const total = SHAPE.reduce((a, b) => a + b, 0);
  const scaled = SHAPE.map((v) => Math.floor((v / total) * EXAMPLE_TOTALS.clicks));
  scaled[17] += EXAMPLE_TOTALS.clicks - scaled.reduce((a, b) => a + b, 0);
  return scaled;
})();

/** Traffic types in the order they are stacked; colors are the app's traffic tokens. */
export const EXAMPLE_TRAFFIC = [
  { key: "human", label: "Genuine", value: EXAMPLE_TOTALS.clicks, color: "var(--traffic-human)" },
  { key: "bot", label: "Bots & link previews", value: EXAMPLE_HIDDEN.bot, color: "var(--traffic-bot)" },
  { key: "datacenter", label: "Cloud / datacenter", value: EXAMPLE_HIDDEN.datacenter, color: "var(--traffic-datacenter)" },
  { key: "suspicious", label: "Suspicious", value: EXAMPLE_HIDDEN.suspicious, color: "var(--traffic-suspicious)" },
] as const;

/**
 * Why clicks were hidden, worded exactly as lib/bot-detection.ts records them.
 * They add up to the hidden total, type by type.
 */
export const EXAMPLE_HIDDEN_REASONS = [
  { reason: "WhatsApp link preview", type: "bot", count: 212 },
  { reason: "Meta link preview", type: "bot", count: 141 },
  { reason: "Amazon AWS network (AS16509)", type: "datacenter", count: 104 },
  { reason: "Headless browser", type: "bot", count: 82 },
  { reason: "Google Cloud network (AS396982)", type: "datacenter", count: 67 },
  { reason: "Google crawler", type: "bot", count: 63 },
  { reason: "Missing Accept-Language header", type: "suspicious", count: 46 },
] as const;

/** The parts of a creator's link, left to right. */
export const URL_SEGMENTS = [
  { key: "brand", label: "Brand", value: "acme" },
  { key: "campaign", label: "Campaign", value: "diwali" },
  { key: "code", label: "Code", value: "k3j9" },
  { key: "creator", label: "Creator", value: "asha" },
] as const;

export const EXAMPLE_LINK = `linkto.in/${URL_SEGMENTS.map((s) => s.value).join("/")}`;

/** The campaign's live report lives at the project's slug (the campaign part of the link). */
export const EXAMPLE_REPORT_LINK = "linkto.in/diwali";

/**
 * What the example QR code opens. Not the example link itself: anyone could
 * create that brand and campaign, so a scan goes to Linkto's own home page.
 */
export const EXAMPLE_QR_TARGET = "https://linkto.in/";

/** Where the brand can install tracking (plain names, no logos). */
export const PLATFORMS = ["Any website", "Shopify", "WooCommerce", "Google Tag Manager", "Server API"] as const;

export const COMPARISON_COLUMNS = ["Linkto", "Link shortener", "UTM spreadsheet"] as const;

export type ComparisonValue = { level: "yes" | "partly" | "no"; text: string };

export const COMPARISON_ROWS: { feature: string; values: [ComparisonValue, ComparisonValue, ComparisonValue] }[] = [
  {
    feature: "A link for each creator",
    values: [
      { level: "yes", text: "The whole list at once" },
      { level: "partly", text: "One by one, by hand" },
      { level: "partly", text: "Tagged by hand" },
    ],
  },
  {
    feature: "Bots and link previews filtered",
    values: [
      { level: "yes", text: "Hidden, with the reason" },
      { level: "partly", text: "Varies by tool" },
      { level: "partly", text: "Depends on analytics" },
    ],
  },
  {
    feature: "Signups and purchases per creator",
    values: [
      { level: "yes", text: "One snippet" },
      { level: "no", text: "Stops at the click" },
      { level: "partly", text: "With analytics goals" },
    ],
  },
  {
    feature: "Revenue per creator",
    values: [
      { level: "yes", text: "In rupees, per order" },
      { level: "no", text: "No" },
      { level: "partly", text: "With e-commerce tracking" },
    ],
  },
  {
    feature: "Purchases verified by the brand's server",
    values: [
      { level: "yes", text: "Optional, per website" },
      { level: "no", text: "No" },
      { level: "no", text: "No" },
    ],
  },
  {
    feature: "Live report for the client",
    values: [
      { level: "yes", text: "Password optional" },
      { level: "no", text: "No" },
      { level: "partly", text: "Copied into slides" },
    ],
  },
];

export const LANDING_FAQ = [
  {
    q: "Does the brand need its own referral or affiliate system?",
    a: "No. Linkto tags every click and the brand pastes one snippet on its website. There are no referral codes, coupons or creator accounts to manage on the brand's side.",
  },
  {
    q: "What exactly can I track?",
    a: "Clicks, unique visitors, visits to the brand's site, signups, purchases and revenue, each credited to the creator whose link was clicked. You can also record custom events such as add to cart.",
  },
  {
    q: "Which clicks are counted?",
    a: "Reports show genuine clicks by default. Link previews (WhatsApp, Instagram, Slack and others), crawlers, headless browsers and traffic from cloud servers are recorded but hidden, each with the reason, and you can show them at any time.",
  },
  {
    q: "Which websites and apps does it work with?",
    a: "Any website where code can be added, Shopify, WordPress with WooCommerce, Google Tag Manager, and mobile apps or backends through a server API.",
  },
  {
    q: "Can the numbers be faked?",
    a: "Events sent from a browser can be faked by a visitor, as with any tracking script. For payouts, the brand reports purchases from its own server with a secret key, and you switch on verified purchases so only those are counted.",
  },
  {
    q: "What does the script collect?",
    a: "A click ID, the event name and, for purchases, the amount, currency and order number. No names, emails, phone numbers or card details.",
  },
  {
    q: "Can I share results with a client?",
    a: "Yes. Every campaign has a live report link, optionally password-protected, showing clicks through to revenue per creator. Reports also export to PDF and Excel.",
  },
] as const;
