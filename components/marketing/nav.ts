/** Top navigation of the public pages. */
export const MARKETING_NAV = [
  { href: "/#features", label: "Product", id: "product" },
  { href: "/how-it-works", label: "How it works", id: "how-it-works" },
  { href: "/guide", label: "Integration guide", id: "guide" },
  { href: "/#faq", label: "FAQ", id: "faq" },
] as const;

export type MarketingNavId = (typeof MARKETING_NAV)[number]["id"];

export const CONTACT_EMAIL = "hello@linkto.in";
