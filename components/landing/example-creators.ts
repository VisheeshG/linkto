/**
 * The example campaign's creators, ranked by revenue. On its own so the
 * /how-it-works explainer (a client component) can show the same people
 * without shipping the rest of the landing data to the browser.
 */
export const EXAMPLE_CREATORS = [
  { handle: "emma", clicks: 2410, visits: 2196, signups: 318, purchases: 96, revenue: 143904 },
  { handle: "vish", clicks: 1872, visits: 1690, signups: 204, purchases: 51, revenue: 76449 },
  { handle: "meera", clicks: 1318, visits: 1187, signups: 141, purchases: 38, revenue: 54962 },
  { handle: "rohan", clicks: 1105, visits: 986, signups: 87, purchases: 19, revenue: 28481 },
  { handle: "kabir", clicks: 734, visits: 655, signups: 52, purchases: 11, revenue: 15389 },
] as const;
