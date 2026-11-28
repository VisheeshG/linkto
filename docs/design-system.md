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
   selection and data marks only.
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
| Surface | white, `border-slate-200`, `shadow-card`, `rounded-xl` | Every card (`Card` / `cardClasses`) |
| Text | `slate-900` titles and values, `slate-700` body, `slate-600` secondary on tints, `slate-500` meta on white or `slate-50` | Never lighter than `slate-500` for text (4.5:1) |
| Brand gradient | `.brand-gradient`, `.brand-gradient-text` | Logo and one marketing highlight per page. Never in the app UI |
| Font | Geist Sans, Geist Mono (`font-mono`) for URLs, codes and keys | |
| Elevation | `shadow-xs` controls, `shadow-card` cards, `shadow-pop` menus and popovers, `shadow-dialog` dialogs | No other shadows |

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
interactive element. Motion is 150–250ms with `ease-out-quint`; menus and
popovers use `animate-pop-in`. `prefers-reduced-motion` disables animation.
Print styles hide `.print-hidden` and keep `.print-avoid-break` blocks together.

## Components (`components/ui`)

| Component | Notes |
| --- | --- |
| `Button` | Variants `primary` (ink) · `secondary` · `ghost` · `subtle` · `danger`; sizes `sm` (32px) · `md` (36px) · `lg` (44px). `loading` shows a spinner and disables. Icon-only buttons **must** pass `label`, which becomes `aria-label` and a tooltip. `buttonClasses()` styles a `<Link>` the same way. |
| `Card`, `CardHeader`, `cardClasses` | Standard surface. `CardHeader` takes `title`, `description`, `icon` (a quiet 16px glyph, not a colored tile) and `actions`. |
| `PageHeader` | `eyebrow` (parent brand / project), `title`, `meta`, `description`, `icon`, right-aligned `actions` (stack under the title on phones). |
| `Stat`, `StatGroup`, `Delta` | KPI row on one surface split by hairlines. `Stat` takes `label`, `value`, `delta`, `hint`, `trend`. `Delta` compares two counts and never relies on color alone. |
| `Badge` | Tones `neutral` · `primary` · `success` · `warning` · `danger` · `info` · `violet`; `dot` for live status. Platforms are neutral; "Expired" danger; "Expires …" warning. |
| `Field` + `Input` / `Select` / `Textarea` | `Field` renders the label, hint and error and wires `id`/`aria-describedby` into its single child. `CheckboxField` for checkboxes with a description. |
| `Dialog` | Native `<dialog>` + `showModal()`: focus trap, Escape and focus return are built in. Centered on ≥640px, bottom sheet on phones. `footer` for actions (primary rightmost on desktop, on top on phones); `dismissible={false}` while saving; `flush` for edge-to-edge lists. |
| `ConfirmDialog` | For every destructive action. Name the thing being deleted and its consequences in `description`. |
| `DropdownMenu` | "…" and split-button menus. Items take `icon`, `description`, `tone: "danger"`, `checked` (single-choice menus such as sort), `shortcut`; `{ separator: true }` divides groups; `header` for a non-interactive block. Flips upward near the bottom of the screen. |
| `Tabs` / `TabPanel` | Page-level sections (underline, ARIA tablist, arrow keys). Use a unique `idPrefix` per page. |
| `SegmentedControl` | Switch between views of the same content inside a card (Countries / States / Cities). A radio group. |
| `Tooltip` | Visual label for an element that already has an accessible name. Portal-based, works inside dialogs. |
| `Skeleton`, `LoadingBlock` | Loading placeholders shaped like the content; `LoadingBlock` announces to screen readers. |
| `EmptyState` | Icon, title, one sentence, and the next action as a button. `compact` inside cards. |
| `ErrorState` | Inline load error with Retry; use instead of a toast for anything that leaves a page empty. |
| `CopyButton`, `copyText` | Shows "Copied" in place for 2s; no toast. |
| `Switch` | Labelled on/off toggle (e.g. "Hide bots"). |
| `Avatar` | Initial on a tint that is stable per name (creators, brands, the account). Decorative; always next to the name. |
| `Sparkline` | Trend line for a stat or a list row. Decorative unless given a `label`. |
| `Kbd` | Keyboard hint. |

### App-level building blocks

- `components/app/AppHeader`: sticky bar on signed-in pages: logo (→ dashboard),
  breadcrumbs (collapse to "‹ Parent" on phones), section links, search and the
  account menu. `CommandPalette` (⌘K / Ctrl+K) jumps to any brand, project or link.
- `components/app/AppPage`: page frame with `AppHeader`; also exports
  `PageSkeleton`, `PageNotFound` and `pageContainer`.
- `components/public/PublicShell`: shared-report frame (no account controls,
  optional Print / Save PDF, "Powered by" footer).
- `components/BrandLogo`: `LogoMark` (vector, `tile` or `plain`) and `Logo`.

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
errors use `ErrorState`. Copy confirms on the button. Destructive actions go
through `ConfirmDialog`.

**Loading and refreshing.** First load: skeletons with the final layout's
shape. Changing a filter or date range: keep the old content and add
`ui-refreshing` until the new data arrives. Data is cached per key (SWR) so
going back to a page is instant.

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
