// Groups referrer hosts into the sources people recognise. One app reaches a
// link from several hosts (Instagram: l.instagram.com, instagram.com and the
// Android app com.instagram.android); shown apart, no single row looks like
// the leader even when the source as a whole is.

import type { CountRow } from "@/lib/click-report";

/** [source name, hosts and Android package names it uses]. A host matches itself and its subdomains. */
const SOURCES: [string, string[]][] = [
  ["Instagram", ["instagram.com", "com.instagram.android", "instagr.am"]],
  ["YouTube", ["youtube.com", "youtu.be", "com.google.android.youtube"]],
  ["Facebook", ["facebook.com", "fb.com", "fb.me", "com.facebook.katana", "com.facebook.lite", "com.facebook.orca"]],
  ["X (Twitter)", ["t.co", "twitter.com", "x.com", "com.twitter.android"]],
  ["Threads", ["threads.net", "threads.com", "com.instagram.barcelona"]],
  ["WhatsApp", ["whatsapp.com", "wa.me", "com.whatsapp", "com.whatsapp.w4b"]],
  ["Telegram", ["t.me", "telegram.org", "telegram.me", "org.telegram.messenger"]],
  ["LinkedIn", ["linkedin.com", "lnkd.in", "com.linkedin.android"]],
  ["Snapchat", ["snapchat.com", "com.snapchat.android"]],
  ["Pinterest", ["pinterest.com", "pin.it", "com.pinterest"]],
  ["Reddit", ["reddit.com", "com.reddit.frontpage"]],
  ["Spotify", ["spotify.com", "com.spotify.music"]],
  ["Apple Podcasts", ["podcasts.apple.com"]],
  ["Gmail", ["mail.google.com", "com.google.android.gm"]],
  ["Outlook", ["outlook.live.com", "outlook.office.com", "outlook.office365.com", "com.microsoft.office.outlook"]],
  ["Google Search", ["google.com", "google.co.in", "com.google.android.googlequicksearchbox"]],
  ["Bing", ["bing.com"]],
  ["Linktree", ["linktr.ee"]],
];

const BY_HOST = new Map<string, string>();
for (const [name, hosts] of SOURCES) for (const host of hosts) BY_HOST.set(host, name);

/** Looks like an Android package name (com.example.app) rather than a web host. */
function isPackageName(host: string): boolean {
  return /^(com|org|net|in|io|co)\.[a-z0-9_]+\.[a-z0-9_.]+$/.test(host) && !/\.(com|in|org|net|io|co|me|app)$/.test(host);
}

/**
 * The source a referrer host belongs to: "l.instagram.com" → "Instagram".
 * Unknown websites keep their host; unknown Android apps become "Other app".
 * "" (no referrer) stays "".
 */
export function referrerSource(host: string): string {
  const value = host.trim().toLowerCase().replace(/^www\./, "");
  if (!value) return "";
  const exact = BY_HOST.get(value);
  if (exact) return exact;
  // Subdomains: l.instagram.com, m.youtube.com, lm.facebook.com, in.linkedin.com.
  const labels = value.split(".");
  for (let i = 1; i < labels.length - 1; i++) {
    const parent = BY_HOST.get(labels.slice(i).join("."));
    if (parent) return parent;
  }
  // google.co.uk, google.de …
  if (/^google\.[a-z.]+$/.test(value)) return "Google Search";
  if (isPackageName(value)) return "Other app";
  return value;
}

/** Referrer rows merged by source, largest first; "" (direct or app) is kept as its own row. */
export function groupReferrers(rows: CountRow[]): CountRow[] {
  const merged = new Map<string, number>();
  for (const row of rows) {
    const source = referrerSource(row.label);
    merged.set(source, (merged.get(source) ?? 0) + row.clicks);
  }
  return [...merged]
    .map(([label, clicks]) => ({ label, clicks }))
    .sort((a, b) => b.clicks - a.clicks || a.label.localeCompare(b.label));
}
