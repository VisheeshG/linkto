# Linkto

Creator link tracking from click to purchase. Each creator gets a branded link; Linkto
records the click, then follows it through to the visit, signup and purchase on the
brand's site and reports revenue per creator. Built with Next.js and Supabase.


## 📦 Installation

1. **Clone the repository**

   ```bash
   git clone https://github.com/VisheeshG/linkto.git
   cd linkto
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Set up environment variables**
   Copy `.env.example` to `.env.local` and fill it in:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
   IP_API_KEY=                     # recommended in production (ip-api.com Pro)
   PROJECT_ACCESS_SECRET=          # recommended: random secret
   VISITOR_HASH_SALT=              # recommended: random secret
   NEXT_PUBLIC_ANALYTICS_TIME_ZONE=    # optional: leave empty to use each viewer's time zone
   ```

   `SUPABASE_SERVICE_ROLE_KEY` is **required**: tracking redirects record
   clicks with it, and shared project pages, password checks and project
   deletion use it. Find it in Supabase Dashboard → Project Settings → API.
   It is only used server-side.

4. **Run database migrations**
   Apply every file in `supabase/migrations/` in filename order (for example
   with `supabase db push`). A fresh database can be built from them.

   After applying `20261025000000_bot_filtering_and_security.sql` to an
   existing database, classify historical clicks (adds datacenter detection
   and unique-visitor hashes):

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
   VISITOR_HASH_SALT=<same as production> npm run backfill:bots -- --dry-run
   # then run again without --dry-run
   ```

5. **Run the dev server**

   ```bash
   npm run dev
   ```

6. **Open your browser**
   Navigate to [http://localhost:3000](http://localhost:3000)

## Conversion tracking (visits, signups, purchases)

Linkto follows each click through to what the visitor did on the brand's site, so
reports show clicks → visits → signups → purchases and revenue per creator. The brand
pastes one snippet (or calls one API from its server); it needs no referral codes,
coupons or affiliate software.

- **Set up:** apply `supabase/migrations/20261112000000_conversion_tracking.sql`, then
  Dashboard → **Conversion tracking** → **Add website**.
- **Verified purchases:** `20261118000000_server_purchases_only.sql` adds the per-website
  switch that only counts purchases sent from the brand's server (browser-sent purchases
  can be faked); `20261119000000_conversion_summary_verified.sql` shows verified counts
  in reports and exports.
- **Guide for brands (copy-paste):** [docs/brand-integration-guide.md](docs/brand-integration-guide.md),
  also served at `/guide`.
- **How it works, testing, API reference:** [docs/conversion-tracking.md](docs/conversion-tracking.md).
- **Explainer:** `/how-it-works` (also `public/videos/linkto-how-it-works.mp4`).

## Scaling

How a click is recorded and a report computed at 1,000 clicks a minute on one link, what
was measured, the limits, the load test and the safe rollout of the click migrations:
[docs/scaling.md](docs/scaling.md).

## Bot & datacenter filtering

Every click is classified when it is recorded (`link_clicks.traffic_type`):

| Type | Meaning |
| --- | --- |
| `human` | A real browser on a home / mobile network |
| `bot` | Link-preview fetchers (WhatsApp, Facebook/Meta, X, LinkedIn, Slack, Telegram, …), search / AI crawlers, scanners, HTTP libraries, headless browsers, `HEAD` requests |
| `datacenter` | Requests from cloud / hosting networks (Google, AWS, Azure, Meta, DigitalOcean, …) based on the IP's ASN and the geolocation provider's hosting flag |
| `suspicious` | Browser-like requests missing headers every browser sends, or bursts of repeated clicks from the same visitor |

Analytics pages have a **Hide bot clicks** switch (on by default, remembered
per browser) that shows only `human` clicks everywhere: link and brand
analytics, shared project pages and dashboard totals. The **Details** panel
shows how many clicks were hidden and why. Rules live in
`lib/bot-detection.ts`.

## Client IP addresses and rate limits

Clicks store the visitor's IP (for location, unique visitors and the click burst rule),
shared reports (`/api/public/projects/...`) allow 240 requests a minute per visitor and
report, and report passwords allow 10 wrong guesses per visitor and report in 15 minutes.
Request headers can be forged, so the app only *believes* a header that the platform in
front of it overwrites:

| Deployment | Setting | Address used |
| --- | --- | --- |
| Vercel | none | `x-vercel-forwarded-for` (Vercel overwrites it) |
| Cloudflare in front, origin not reachable directly | `TRUST_CLOUDFLARE_HEADERS=1` | `cf-connecting-ip` |
| Self-hosted behind N reverse proxies that append to `X-Forwarded-For` | `TRUSTED_PROXY_HOPS=N` | the `X-Forwarded-For` entry N places from the right |
| Anything else | none | none is believed (see below) |

In the last case clicks are stored without an IP (no IP geolocation, unique-visitor hash
or burst rule), because a client could choose it. Rate limits still key on the
`X-Real-IP` header, else the right-most `X-Forwarded-For` entry, as received: behind an
nginx that sets them (`proxy_set_header X-Real-IP $remote_addr;`) that is one bucket per
real visitor. A client that forges those headers can spread over many buckets, so two
ceilings ignore the address entirely:

- **Shared reports:** 2,400 requests a minute per report from all such visitors together
  (visitors with a trusted address are not counted against it).
- **Report passwords:** 100 wrong guesses per report in 15 minutes from everyone together,
  on every deployment. Only failures count, so other visitors' mistakes never lock out a
  correct password until that ceiling is reached; once it is, every attempt (correct ones
  too) is refused until the window passes, which keeps online guessing bounded. Visitors
  who already unlocked the report keep their 24-hour token.

Setting `TRUSTED_PROXY_HOPS` (or one of the other trusted sources) makes every limit
per real visitor and unforgeable, and stores the IP with clicks; the app logs a one-time
warning in production while none is set. The request limits are kept in memory per server
instance. See `.env.example` and `getClientIpFromRequest` /
`getRateLimitClientFromRequest` in `lib/analytics.ts`.

## Development

```bash
npm run lint
npm run typecheck
npm test          # vitest unit tests in tests/
npm run build
```

CI runs all four on every pull request.

## Public tracking URLs

**Branded projects** (recommended):

```text
linkto.in/{brandSlug}/{projectSlug}/{shortCode}/{creator}
linkto.in/{brandSlug}/{projectSlug}/{shortCode}/{creator}/sub1   ← if “Include submission in URL” is enabled on the link
```

**Legacy / unbranded projects:**

```text
linkto.in/{projectSlug}/{shortCode}/{creator}
linkto.in/{projectSlug}/{shortCode}/{creator}/sub1
```

Example: `linkto.in/fws/podcast-1/ytrst/vish`
