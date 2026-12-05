# Linkto design system

How Linkto's UI is put together, so every screen looks and behaves like one
product. Building blocks live in `components/ui` (import from
`@/components/ui`), charts in `components/charts`, tokens at the top of
`app/globals.css`.

## What we are going for

Linkto reports numbers that agencies bill clients on. The interface should feel
like a precise instrument: calm, dense enough to be useful, and quick. Color is
spent on data and status, not decoration.

1. **Answer first.** Every page opens with the numbers people came for, then
   detail. Setup and configuration sit behind a tab or a dialog.
2. **One filled button per view.** The primary action is ink (near-black). The
   rest are secondary, ghost, or inside a "…" menu.
3. **Quiet chrome, loud data.** White surfaces, hairline borders, gray text for
   everything that is not the number. The brand cyan appears on links, focus,
   selection and data marks only. (The public pages add one flat field of it
   behind their product pictures and on the sign-in panel; see Marketing pages.)
4. **Genuine clicks by default.** Wherever a click count is shown, say whether
   bots are hidden ("Genuine clicks", "of 1,872 incl. bots").
5. **Works at 360px.** No horizontal page scroll at any width; tables become
   lists on phones and dialogs become bottom sheets.
6. **Accessible by construction.** The primitives handle labels, focus and
   keyboard use, so using them is enough for WCAG 2.1 AA.
7. **Never a blank or jumping page.** First load shows a skeleton shaped like
   the content; a refresh keeps the previous content on screen, dimmed.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| Ink | `slate-900` | Primary buttons, selected tab, switch on, headings |
| `primary-50…950` | Linkto cyan from the logo (`#0a8298` at 600, `#0b6677` at 700) | Links (`text-primary-700`), focus ring, selection, subtle chips. 600 carries white text at 4.5:1 |
| `--chart-1` | `#0891b2` | Single-series data marks (lines, bars, sparklines) |
| `--traffic-*` | cyan / orange / violet / yellow | Human / bot / datacenter / suspicious, always with a text label |
| `--funnel-1…4` | one cyan hue, light to dark | Clicks → visits → signups → purchases |
| Success / warning / danger | Tailwind emerald / amber / rose | Status only, through `Badge` tones, `Delta` and states |
| Canvas | `slate-50` | Page background |
| Brand field | `brand-field` `#16b8d4`, the logo's bright cyan (between `primary-400` and `primary-500`); `bg-brand-field`, and `bleed-brand-field` to run it out to both page edges from inside the container | Public pages only, as a flat field behind the product pictures and as the sign-in panel (see Marketing pages). Text on it is dark: `slate-900` 7.5:1, `slate-800` 6.2:1; white is only 2.4:1, never |
| Surface | white, `border-slate-200`, `shadow-card`, `rounded-xl` | Every card (`Card` / `cardClasses`) |
| Text | `slate-900` titles and values, `slate-700` body, `slate-600` secondary on tints, `slate-500` meta on white or `slate-50` | Never lighter than `slate-500` for text (4.5:1) |
| Brand ink | `brand-ink` `#0b1220`, the logo's ink | The logo only (see Logo); text and buttons stay `slate-900` |
| Theme | Light only, public pages included. `slate-950` `#020617` is only the browser `theme-color` in dark mode and the manifest color | |
| Font | Geist Sans, Geist Mono (`font-mono`) for URLs, codes and keys | |
| Elevation | `shadow-xs` controls, `shadow-card` cards, `shadow-pop` menus and popovers, `shadow-dialog` dialogs; marketing only: `shadow-showcase-field` under the home page's product pictures where they sit on the cyan field, drawn in the cyan's own dark (`primary-950`), never over the canvas, which it tints | No other shadows |

The brand has no gradient: the old logo's blue-to-green one is retired, emails included.

Chart colors were checked with the dataviz palette validator (color-blind
separation, lightness band, contrast). Do not add hues; if a chart needs a
fifth category, fold the tail into "Other".

**Type scale.**

| Role | Classes |
| --- | --- |
| Page title | `text-2xl font-semibold tracking-tight` (via `PageHeader`) |
| Section title | `text-base font-semibold tracking-tight text-slate-900` |
| Card title | `text-sm font-semibold` (via `CardHeader`) |
| Body | `text-sm text-slate-700` |
| Dense UI (menus, table cells, hints) | `text-13` |
| Meta / captions | `text-xs text-slate-500` |
| Overline | `text-11 font-medium uppercase tracking-wider text-slate-500` |
| Stat value | `text-2xl font-semibold tracking-tight` (via `Stat`) |

Weights are 400 / 500 / 600 only. Numbers in columns, tables and axes use
`tabular-nums`; large standalone numbers use the default proportional figures.

**Spacing.** Page gutters `px-4 lg:px-8`, max width `max-w-7xl` (app) or
`max-w-5xl` (shared report, docs). Cards `p-4 sm:p-5`. Gap between cards
`gap-3 sm:gap-4`; between page sections `space-y-8`. Controls are 36px tall
(32px small) and grow to 40px on touch screens (`pointer-coarse:`).

**Radius.** Controls `rounded-lg` (small `rounded-md`), cards `rounded-xl`,
dialogs `rounded-2xl`, badges `rounded-md`, avatars round.

**Focus and motion.** `:focus-visible` draws a 2px primary outline on every
interactive element; on the cyan field it turns ink (`slate-900`, 7.5:1), since
`primary-600` is only 1.9:1 there. Selected text there gets a white highlight
under ink text (the see-through cyan one all but vanishes into the field).
Both apply to anything inside `bg-brand-field`, or marked `on-brand-field` when
it is laid over a `bleed-brand-field` from outside it (the hero's caption): a
`bleed-brand-field` is an empty box drawn behind its content, so nothing is
ever inside it.
Motion is 150–250ms with `ease-out-quint`; menus and popovers use
`animate-pop-in`. `prefers-reduced-motion` disables animation. Print styles hide `.print-hidden` (and every dialog, popover and tooltip) and
keep `.print-avoid-break` blocks together. Controls that only make sense on
screen (Chart / Table, "Fit to data", "View all", search) carry `print-hidden`.

## Logo

The logo is "Hinge": one stroke serves two letters. The arm of the k rises,
turns flat and becomes the crossbar of the t, so "link" runs into "to". The
drawings live in `lib/brand-mark.ts`, the one source for the page logo, the
icons, the social card, the redirect pages and `public/brand/` (whose
`README.md` lists every file; `npx tsx scripts/build-brand-assets.ts` rewrites
them). Never redraw it, retype the wordmark in a font, or copy its paths
elsewhere.

- **Mark.** The k on a 64-unit grid: stem and leg in ink, the arm in cyan. The
  grid around the k (10 units each side, 6 above and below) is padding for
  icons and favicons; clear space is the rule below.
- **Wordmark.** Custom lowercase "linkto", the k's arm running into the t's
  crossbar in cyan. Its accessible name is "Linkto"; in running text the name
  stays "Linkto", capital L.
- **Page logo** (`Logo`). The wordmark alone, on every page: the headers
  (`MarketingHeader`, `AuthLayout`, `AppHeader`, `PublicShell`), the footer and
  the landing page. The k is not set beside it (the wordmark already carries
  the k, and the browser tab shows the mark), not even on phones: the wordmark
  is about 70px wide at the default 28px box. Below 64px its baseline sits on
  a whole pixel. The k + wordmark lockup stays in the brand kit
  (`public/brand/linkto-lockup.*`) and the social card only.
- **Loading k** (`LogoLoader`, `PageLoader`). The k draws itself: the stem
  rises, the cyan arm opens out on its hinge, the leg kicks down, then it fades
  and draws again (`logo-loader` in `globals.css`). Only where a whole page or
  panel waits with nothing to show yet and its next state is unknown: opening
  the dashboard from sign in / sign up when already signed in, checking a
  password-reset link. Buttons keep their spinner; content keeps its
  skeleton. With reduced motion the k is drawn, still.
- **App icon** (`LogoMark variant="tile"`). White k, cyan arm, on an ink
  square with 14/64 corners, the k at 64% of the tile. A second icon puts an
  ink k with a white arm on cyan, for dark UIs. iOS and Android round their own
  corners (`app/apple-icon.tsx` is square, and the web manifest's maskable icon
  is the square, full-bleed `public/brand/linkto-app-icon-maskable.png`).
- **Browser tab.** The bare k, its straight edges snapped to the 16px grid
  (`markPaths` moves each by less than a pixel and keeps each stroke's weight),
  so the stem and arm are solid 3px lines. `app/icon1.svg` turns it white in
  dark browser chrome. A raster icon cannot, and the ink k vanishes on a dark
  tab bar, so the raster copies are the ink app icon, its k snapped too:
  `app/icon.tsx` (32px, for browsers without SVG icons, such as Safari) and
  `app/favicon.ico` (16, 32, 48). `LogoMark` and `Logo` snap the same way at
  whatever size they draw. The Linkto Pages pair is `public/brand/pages-favicon.*`.
- **Colour.** Ink `#0B1220` (`brand-ink`) and cyan `#16B8D4` (`brand-field`),
  nothing else. On dark grounds the ink turns white and the cyan stays (in
  React, set `text-white` on `LogoMark variant="plain"` or `Logo`). One-colour
  versions are all ink or all white, arm included. On the cyan field never
  place the colour k, wordmark or lockup directly (the arm vanishes); use an
  app icon (ink or cyan tile) or the all-ink one-colour version.
- **Clear space.** At least half the logo's height on every side.
- **Minimum sizes.** The k 16px; the wordmark 16px tall (`Logo size={20}`, as
  in the comparison table and the closing report); the app icon 32px (below that, the bare k), except the raster
  favicons, which keep the tile down to 16px so they show on dark tab bars.
- **Linkto Pages.** The same cyan stroke leaves the stem and closes into the
  bowl of a p. Lockup: the p, the wordmark, then "Pages" in Geist Medium
  (`#5B6472`, `#B6B8BC` on ink). Its app icon is a white stem and cyan bowl on
  ink. Files in `public/brand/pages-*`; pages.linkto.in uses them.

## Components (`components/ui`)

| Component | Notes |
| --- | --- |
| `Button` | Variants `primary` (ink) · `secondary` · `ghost` · `subtle` · `danger`; sizes `sm` (32px) · `md` (36px) · `lg` (44px). `loading` shows a spinner and disables. Icon-only buttons **must** pass `label`, which becomes `aria-label` and a tooltip. |
| `buttonClasses()` | Styles a `<Link>` or `<a>` like a `Button` (`variant`, `size`, `iconOnly`, `className`). Lives in `button-classes.ts`, a plain module, so server components (marketing pages, `not-found`) call it too. |
| `Card`, `CardHeader`, `cardClasses` | Standard surface. `CardHeader` takes `title`, `description`, `icon` (a quiet 16px glyph, not a colored tile) and `actions`. |
| `PageHeader` | `eyebrow` (parent brand / project), `title`, `meta`, `description`, `icon`, right-aligned `actions` (stack under the title on phones). |
| `Stat`, `StatGroup`, `Delta` | KPI row on one surface split by hairlines. `Stat` takes `label`, `value`, `delta`, `hint`, `trend`, and `href` to make the value a link to what it counts. `Delta` compares two counts and never relies on color alone. |
| `Badge` | Tones `neutral` · `primary` · `success` · `warning` · `danger` · `info` · `violet`; `dot` for live status. Platforms are neutral; "Expired" danger; "Expires …" warning. |
| `Field` + `Input` / `PasswordInput` / `Select` / `Textarea` | `Field` renders the label, hint and error and wires `id`/`aria-describedby` into its single child (a description the child already points at, such as a notice, is kept). `PasswordInput` has the show / hide toggle and puts the id on the `<input>`, so it works inside `Field`. `CheckboxField` for checkboxes with a description. |
| `Dialog` | Native `<dialog>` + `showModal()`: focus trap, Escape and focus return are built in. Centered on ≥640px, bottom sheet on phones. `footer` for actions (primary rightmost on desktop, on top on phones); `dismissible={false}` while saving; `flush` for edge-to-edge lists. `initialFocus` (a ref) or a `data-autofocus` element inside picks where focus starts (default: the Close button). A dialog opened inside another closes alone on Escape. Hidden in print. |
| `ConfirmDialog` | For every destructive action. Name the thing being deleted and its consequences in `description`. Focus starts on Cancel. `onConfirm` may resolve with an error message (or throw): the dialog stays open, shows it and offers "Try again". `error` shows one set from outside. |
| `DropdownMenu` | "…" and split-button menus. Items take `icon`, `description`, `tone: "danger"`, `checked` (single-choice menus such as sort), `shortcut`; `{ separator: true }` divides groups; `header` for a non-interactive block. Flips upward near the bottom of the screen. Enter, Space, ArrowDown or ArrowUp open it with focus on the first (last) item. |
| `Popover` | A panel anchored to a button, for controls that need more than a menu (the date range picker, the filter form). Flips and shifts to stay on screen, follows scroll, focus moves in (to `data-autofocus`), Escape returns it. A bottom sheet (`Dialog`) below 640px. Hidden in print. |
| `Tabs` / `TabPanel` | Page-level sections (underline, ARIA tablist, arrow keys). Use a unique `idPrefix` per page. On narrow screens the row scrolls sideways: an end with more tabs past it fades out, and the selected tab is scrolled into view. |
| `SegmentedControl` | Switch between views of the same content inside a card (Countries / States / Cities). A radio group. `wrap` lets options flow onto a second line instead of truncating. |
| `Tooltip` | Visual label for an element that already has an accessible name. Portal-based, works inside dialogs. |
| `Skeleton`, `LoadingBlock` | Loading placeholders shaped like the content; `LoadingBlock` announces to screen readers. |
| `EmptyState` | Icon, title, one sentence, and the next action as a button. `compact` inside cards. |
| `ErrorState` | Inline load error with Retry; use instead of a toast for anything that leaves a page empty. |
| `CopyButton`, `copyText` | Shows "Copied" in place for 2s; no toast. When the browser refuses, it says "Couldn't copy" (with an X) for 3s instead of failing silently. |
| `Switch` | Labelled on/off toggle (e.g. "Hide bots"). |
| `Avatar` | Initial on a tint that is stable per name (creators, brands, the account). Decorative; always next to the name. |
| `Sparkline` | Trend line for a stat or a list row. Decorative unless given a `label`. |
| `Kbd` | Keyboard hint. |

### Charts and filters (`components/charts`, `components/analytics`)

Every chart has a text or table view, values on hover and focus, and
`loading` (skeleton) / `refreshing` (old data kept, `ui-refreshing`) states.

| Component | Notes |
| --- | --- |
| `TimeSeriesChart`, `ClicksOverTimeCard` | Daily line (or bars for short ranges) with a Chart / Table switch (`ChartViewToggle`). `fillDailySeries` fills missing days with 0. The card adds the total, a comparison hint and a subtitle that says which clicks ("Genuine clicks, bots hidden"). |
| `BarList`, `BreakdownCard` | Ranked rows: label, value, share and a bar scaled to the largest. Modes: `onSelect` filters the page (rows are toggle buttons), `onOpen` opens a detail (rows with `href` stay real links; a plain click calls `onOpen`), `href` alone navigates. `sublabel` gives way before the label; `stackSublabel` moves it under the label in a narrow column. "View all" opens a searchable dialog. `BreakdownCard` puts tabs (Sources / Devices …) on one card. |
| `SegmentedBar` | One stacked bar with a legend in text (the traffic mix: human / bot / datacenter / suspicious). |
| `FunnelChart` | Clicks → visits → signups → purchases with step rates. |
| `WorldMap`, `GeoBreakdown` | A choropleth in one hue (five steps of primary) with "Fit to data", and the card that pairs it with a Countries / States / Cities list. Choosing a country, state or city filters the page; choosing it again steps back one level. Clicks without a location are counted in a note, not hidden. |
| `DateRangePicker` | Presets (Today, Yesterday, Last 7 / 30 / 90 days, This month, Last month, Year to date, All time) and a custom range, in a `Popover`. |
| `FilterRow` | The one sticky filter row of an analytics view: range, filters as removable chips, Hide bots, "Updated 2m ago" with a refresh button. |
| `CreatorLeaderboard` | Sortable, searchable creators table (a list on phones), 50 rows at a time. `compact` drops the inline bars and tightens columns for `max-w-5xl` pages; print always uses that layout and hides search, sort icons and per-row actions. |

### Links kit (`components/links`)

| Component | Notes |
| --- | --- |
| `CreatorLinksDialog` | Turns a list of creator handles into ready URLs for one link: paste or type handles, copy one, copy all (tab-separated), CSV, a QR code per creator. Remembered per link on this device. `knownCreators` (handles with clicks in the project) are offered as one-click additions. Draws 100 rows at a time. |
| `TrackingUrl` | Compact URL display with the creator part highlighted; `copyable` adds a Copy button. One line with the middle cut in rows of many URLs; `wrap` shows the whole URL, breaking after its slashes, where the URL is the point of the panel (previews, "Share this link", onboarding). |
| `QrCodeImage`, `QrDownloadLink`, `useQrDataUrl` | QR code for a URL, and its PNG download. |

### App-level building blocks

- `components/app/AppHeader`: sticky bar on signed-in pages: logo (→ dashboard),
  breadcrumbs (collapse to "‹ Parent" on phones), section links, search and the
  account menu. `CommandPalette` (⌘K / Ctrl+K) jumps to any brand, project or link.
- `components/app/AppPage`: page frame with `AppHeader`; also exports
  `PageSkeleton` (the real header plus a `variant` in the page's shape:
  `dashboard`, `project`, `analytics`, `list`, `form`), `PageNotFound` and
  `pageContainer`.
- `components/public/PublicShell`: shared-report frame (no account controls,
  optional Print / Save PDF, "Powered by" footer).
- `components/public/ReportPasswordGate`: the password screen in front of a
  protected shared report (`Field` + `PasswordInput`, inline errors).
- `components/marketing/*`: the public pages' frame. `MarketingHeader` (with
  `SkipLink` and the full-screen `MobileMenu`; while the menu is open, `#main`
  and the footer are `inert`, so focus stays on the sheet and the header),
  `MarketingFooter`, `MarketingShell` (docs pages: `DocsHero`,
  `TableOfContents`, `Callout`, `proseClasses`), `ArrowLink` (the secondary
  action), `MarketingLink` (paths go through `Link`; links to a section such as
  `/#faq`, and `mailto:`, stay plain links so the browser moves the Tab start
  to the section) and `AuthLayout` for sign in / sign up (the form on white,
  the cyan panel beside it on wide screens and under it, shorter, on
  phones and tablets; wide screens only on the password pages). `marketingContainer` (in
  `layout.ts`) is the shared width and gutters (`max-w-6xl`). Public pages pad
  scrolling by the sticky header (`scroll-padding-top` on
  `html:has([data-marketing-header])`), so sections need no `scroll-mt`.
- `components/BrandLogo`: `Logo` (the page logo: the wordmark, accessible
  name "Linkto") and `LogoMark` (`tile`, the app icon, or `plain`, the k in the
  current text colour). `components/LogoLoader`: the loading k. See Logo.

## Marketing pages

The home page (`components/landing`) sells the product by showing it. It shares
the app's tokens and components, so the page and the product look like one thing.

- **A light canvas, and one cyan field under the product.** `slate-50` from
  header to footer, white surfaces with `slate-200` hairlines, and one flat
  brand colour for energy: the logo's bright cyan, `brand-field`. It sits
  behind the product pictures, never behind the main words, in three places:
  1. Under the hero's dashboard picture (drawn in `HeroDashboard`). The
     headline, lead, link and actions stay on the canvas. The field starts
     just below the picture's app bar, runs out to both page edges, behind
     the rest of the picture and on under its caption, so only the app bar
     rests on the canvas and the field shows in the first screen of a laptop
     window (174px of it at 1440x790) or a phone. The figure is a grid (the
     app bar, the rest of the picture, the caption) and the picture spans
     the first two rows as a subgrid, so the field's edge meets the app
     bar's bottom hairline at every width. The caption sits on the field in
     `slate-900`; it falls in the picture's shadow, where ink is 5.7:1 at its
     darkest, so keep it `slate-900` (`slate-800` would drop to about 4.7:1).
  2. Behind the shared report in the closing call to action, from under the
     report's app bar down to the footer line, the same way (a subgrid in
     its frame). Under the words (tablets) the report is narrower
     (`max-w-md`) and centred, the one picture off the left axis, so the
     field shows as a block on both sides out to the page edges; beside them
     on wide screens it fills the right half only, from the column gap (half
     of it below 1280px), so the words stay on the canvas. Phones have no
     room for both and end on the words, as the light page did: their cyan
     is the hero's.
  3. The sign-in and sign-up panel (`AuthLayout`), the one place words sit
     on it: the right half on wide screens; under the form, shorter (titles
     only), on phones and tablets. The password pages share the frame, so
     they carry the panel on wide screens too, but not on phones
     (`panelOnPhones={false}`): someone recovering an account there needs
     the form, not the pitch.

  The social card (`app/opengraph-image.tsx`) is the hero in small: the words
  on the canvas and the KPI row on a white card resting on a cyan band.
  Nowhere else: the header stays solid white on every page (a see-through
  header would tint cyan over the field), the footer stays light, and the
  docs pages have none. The cyan is only ever one flat fill: no gradients,
  gradient text, glows, grid lines, noise or other textures, blurred shapes
  or neon, no tints or second colour beside it, and it is never a headline
  word. Everything on it is dark: titles, icons, the link's handle and its
  2px rule `slate-900` (7.5:1 on the flat field, less in a picture's
  shadow), body and the link's muted part `slate-800` (6.2:1); `slate-700`
  (4.4:1) and anything lighter fail, and white is 2.4:1.
  Pictures on it get a `slate-900/10` hairline (light grey on the canvas, a
  crisp darker line on the cyan) and `shadow-showcase-field`, drawn by a box
  the size of the part on the field and clipped at its top edge, so no
  shadow falls on the canvas; there they keep only the hairline.
- **One left axis, one split.** The hero, every section title, the tables and
  the lists start at the container's left edge; nothing is centred but the
  closing report on tablets, on its cyan field, and the hero picture lines
  up with the headline above it. A section title sits left
  with its one-sentence lead in the right half (`SectionHeader`), starting on
  the title's first baseline. Every two-column block (section leads, the FAQ,
  the closing call to action, the footer) splits at the same line:
  `lg:grid-cols-2 gap-x-16`. Three-column rows in one section share their
  columns and gutter.
- **The product is the picture.** Visuals are drawn with the app's own pieces
  (`Logo`, `Avatar`, `Sparkline`, `FunnelChart`, the KPI row, the chart's
  hover state and tooltip, toggles), never a fake browser window. The hero's
  campaign page lays itself out with container queries, so phones see the app's
  phone layout. Visuals are `aria-hidden`; a caption or the text beside them
  says what they show. Draw controls only as the app draws them, and none of
  them work: a live control among pictures of controls invites dead clicks.
- **The link is the signature.** The readable creator link in mono, with a
  2px rule under the handle that gets the credit
  (`linkto.in/acme/christmas/k3j9/emma`), appears under the hero's subhead, in
  step 01, on the social card and on the sign-in panel. On the canvas the rule
  is `primary-600` under an ink handle; on the cyan panel it is `slate-900`
  under an ink handle, the rest of the link `slate-800`.
- **Example data, said once.** Every illustrative number lives in
  `landing-data.ts`, and all the pictures show the same campaign, so the totals
  agree wherever they appear (`tests/landing-data.test.ts` checks the sums, the
  bot reasons against the classifier, and the links). One quiet caption under
  the hero picture says the numbers are illustrative, for the whole page; no
  pills, no repeats.
- **Honest claims.** No customer logos, testimonials, counts, ratings or prices.
  Platforms are plain text ("Works with Any website, Shopify, …"). Code samples
  must be ones the product accepts (the server example carries a `click_id`).
  The example QR code opens the home page, not the example link, which anyone
  could claim, so its caption says "Example QR code". Claims about other tools
  hold for all of them: the comparison is against a "Basic link shortener" and
  says "usually" or "rarely" where some tools do more.
- **Type.** H1 `text-[2.5rem]` → `lg:text-[4.5rem]`, semibold,
  `tracking-[-0.04em]`, two lines on desktop. Section titles `text-[1.875rem]` →
  `sm:text-[2.5rem]`, all at `tracking-[-0.025em]`. Card and step titles 18px.
  Text is never double-spaced: the hero lead 18/28, section leads 16/26, body
  and answers 15/24; measure under about 70 characters. No overlines or
  uppercase eyebrows (a docs page's `DocsHero` may name its kind in quiet
  sentence case, `text-sm text-slate-500`); step numbers are quiet mono
  (`01`). URLs, code and what Linkto records (`click → emma`) are Geist Mono.
  Marks that carry meaning (arrows, Partly / No icons) are at least
  `slate-500`.
- **Layout.** `marketingContainer` widths; sections `py-16 sm:py-20`. Frame
  only what matters most: the two features everything rests on are cards
  (`rounded-2xl border-slate-200 bg-white`, 32px padding, no shadow, no boxes
  inside them); the others sit straight on the canvas as ruled columns under a
  `slate-200` hairline, not as a bento of identical boxes. Rows sit on
  hairlines, and code sits behind a 2px `slate-200` rule instead of in a grey
  box. Columns side by side share rows (`grid-rows-subgrid`) so their pictures
  start on one line. Cards and framed pictures have 16px corners (the hero
  picture 12px on phones). The
  comparison is a ruled table on the canvas with Linkto's column on white. The
  closing call to action's report rises from the footer's top line, which
  crops it just under a row's divider, in the next row's empty padding, so
  the list reads as continuing below and no letters are cut. The hero
  picture and that report alone sit on the cyan field and get its shadow.
- **Actions.** One ink `Start free` button per view; the second action is an
  `ArrowLink` (ink text and an arrow, 44px tall), not a second button. Both
  always sit on the canvas, never on the cyan. The header's `Sign in` is a
  text link like the nav links, and the phone menu adds only `Sign in`, since the header's `Start free` stays in view above it.
- **Motion.** None on the home page beyond hover states. The animated explainer
  (`HowItWorksPlayer`) lives on `/how-it-works`: text on white beside a
  `slate-50` stage, no window chrome or dotted panels, events shown in the
  record style (`purchase recorded ₹1,499 → emma`). With reduced motion it does
  not play, and each scene appears complete.

## Patterns

**Page anatomy.** `PageHeader` → (analytics only) one sticky filter row →
`StatGroup` → sections. A section is an `h2` section title with an optional
count and right-aligned controls, then its content. Do not nest cards.

**Lists of things (links, projects, creators).** One card containing rows
separated by hairlines (`divide-y divide-slate-100`), not one card per item.
Each row: a leading mark (Avatar or 16px icon), name in `font-medium
text-slate-900`, secondary line in `text-13 text-slate-500`, right-aligned
numbers, then actions. The name is a real `<button>` or link stretched over the
row with `after:absolute after:inset-0`; secondary controls sit in a `relative
z-10` container above it. Rows highlight on hover (`hover:bg-slate-50`).
Use cards in a grid only for a handful of rich objects (brands).

**Tables.** Header row `bg-slate-50 text-xs font-medium text-slate-500`,
cells `text-13`, numbers right-aligned with `tabular-nums`, first column is the
row header (`<th scope="row">`). Sortable headers are buttons with
`aria-sort`. Below `sm` a table becomes a list. Wide scroll regions need
`tabIndex={0}`, `role="region"` and an `aria-label`.

**Numbers.** `formatNumber` (en-IN grouping) for exact counts, `formatCompact`
(K / L / Cr) where space is tight, `formatRelative` for "2h ago" with the
absolute time in `title`, `formatPercent` for shares, `formatRevenue` for money
(all in `lib/format.ts` / `lib/conversions.ts`). Never show a bare "0%" or
"NaN"; use "—" when there is nothing to divide by.

**Charts** (`components/charts`). One series → one color (`--chart-1`), no
legend; the card title says what is plotted. Thin marks (bars ≤ 24px with 4px
rounded tops, 2px lines), solid hairline grid, values on hover and focus, and a
table view for every chart. Ranked lists (`BarList`) instead of pies. Text
never wears the data color. Filters live in one row above the charts and scope
everything below. Clicking a row in a breakdown filters the page by it.

**Feedback.** Toasts only confirm completed actions ("Link created") and
appear bottom-center. Validation errors appear inline under the field; load
errors use `ErrorState`. Copy confirms (or says it failed) on the button.
Destructive actions go through `ConfirmDialog`, which keeps a failure inside
the dialog.

**Loading and refreshing.** First load: skeletons with the final layout's
shape. Changing a filter or date range: keep the old content and add
`ui-refreshing` until the new data arrives. It keeps text at full contrast
(no opacity: dimmed text failed 4.5:1), turns data marks gray and sweeps a
thin primary line along the top; pair it with `aria-busy`. Data is cached per
key (SWR) so going back to a page is instant.

**Copy.** Sentence case everywhere ("New link", "Copy tracking URL"). Say what
a thing does in the user's words ("Who can see this report"), never internal
names (`sub1`, slug, short code) without an explanation next to them. Buttons
are verbs. Empty states say what the thing is for and offer the next step.
No exclamation marks, no "successfully".

**Responsive.** Check every change at 375, 768 and 1440px.

## Do not

- Add colors, gradients, shadows or font weights that are not listed above.
- Put an icon in a colored tile to decorate a card or a stat.
- Use color alone to carry meaning (always pair with text or an icon).
- Show a spinner in the middle of a page, or "Loading…" text, instead of a skeleton.
- Use `title` attributes as the only label for an icon button.
- Introduce a new dependency for something 30 lines of code can do.

## Checking a change

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

Then load the changed pages at 375 / 768 / 1440px and run axe
(`@axe-core/playwright`, a dev dependency) with the `wcag2a`, `wcag2aa`,
`wcag21a` and `wcag21aa` tags: zero violations and no horizontal overflow.
