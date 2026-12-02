/**
 * Example data and copy for the landing page. Every number here is
 * illustrative and is shown with an "Example data" label.
 */

export const EXAMPLE_CREATORS = [
  { handle: "asha", clicks: 2410, signups: 318, purchases: 96, revenue: 143904 },
  { handle: "vish", clicks: 1872, signups: 204, purchases: 51, revenue: 76449 },
  { handle: "rohan", clicks: 1105, signups: 87, purchases: 19, revenue: 28481 },
] as const;

const sum = (key: "clicks" | "signups" | "purchases" | "revenue") =>
  EXAMPLE_CREATORS.reduce((total, c) => total + c[key], 0);

export const EXAMPLE_TOTALS = {
  clicks: sum("clicks"),
  signups: sum("signups"),
  purchases: sum("purchases"),
  revenue: sum("revenue"),
  visitors: 4219,
  allClicks: 6102,
};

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

/** Hidden traffic, with reasons worded exactly as lib/bot-detection.ts records them. */
export const EXAMPLE_TRAFFIC = [
  { key: "human", label: "Genuine", value: EXAMPLE_TOTALS.clicks, color: "var(--traffic-human)" },
  { key: "bot", label: "Bots & link previews", value: 498, color: "var(--traffic-bot)" },
  { key: "datacenter", label: "Cloud / datacenter", value: 171, color: "var(--traffic-datacenter)" },
  { key: "suspicious", label: "Suspicious", value: 46, color: "var(--traffic-suspicious)" },
] as const;

export const EXAMPLE_HIDDEN_REASONS = [
  { reason: "WhatsApp link preview", type: "Bot", count: 212 },
  { reason: "Meta link preview", type: "Bot", count: 141 },
  { reason: "Amazon AWS network (AS16509)", type: "Datacenter", count: 104 },
  { reason: "Headless browser", type: "Bot", count: 82 },
  { reason: "Google Cloud network (AS396982)", type: "Datacenter", count: 67 },
  { reason: "Google crawler", type: "Bot", count: 63 },
  { reason: "Missing Accept-Language header", type: "Suspicious", count: 46 },
] as const;

export const URL_SEGMENTS = [
  {
    key: "brand",
    label: "Brand",
    value: "acme",
    hint: "The brand the campaign is for. Agencies keep each client under its own brand.",
  },
  {
    key: "campaign",
    label: "Campaign",
    value: "diwali",
    hint: "The campaign or launch. Every creator in it is reported side by side.",
  },
  {
    key: "code",
    label: "Link code",
    value: "k3j9",
    hint: "The link's own short code. One link serves every creator in the campaign.",
  },
  {
    key: "creator",
    label: "Creator",
    value: "asha",
    hint: "The creator's handle. Every click, signup and purchase is credited to it.",
  },
] as const;

export const COMPARISON_COLUMNS = ["Linkto", "Link shortener", "UTM spreadsheet"] as const;

export type ComparisonValue = { level: "yes" | "partly" | "no"; text: string };

export const COMPARISON_ROWS: { feature: string; values: [ComparisonValue, ComparisonValue, ComparisonValue] }[] = [
  {
    feature: "A link for each creator",
    values: [
      { level: "yes", text: "Made for the whole list at once" },
      { level: "partly", text: "One by one, by hand" },
      { level: "partly", text: "Tagged by hand" },
    ],
  },
  {
    feature: "Bots and link previews filtered",
    values: [
      { level: "yes", text: "Hidden, with the reason" },
      { level: "partly", text: "Varies by tool" },
      { level: "partly", text: "Depends on your analytics" },
    ],
  },
  {
    feature: "Signups and purchases per creator",
    values: [
      { level: "yes", text: "One snippet" },
      { level: "no", text: "Stops at the click" },
      { level: "partly", text: "With goals set up in analytics" },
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
