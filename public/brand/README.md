# Linkto brand files

The Linkto logo ("Hinge"): one stroke serves two letters. The arm of the k
rises, turns flat and becomes the crossbar of the t, so "link" runs into "to"
without a break. The mark is that k. Linkto Pages uses the same cyan stroke,
closing into the bowl of a p.

Served from https://www.linkto.in/brand/ (pages.linkto.in, a separate
repository, uses these too). Every file is an SVG with a PNG beside it; PNGs
are 512 px wide (512 × 512 for the square ones) with transparent backgrounds,
except the app icons, which carry their tile. The favicons are an SVG and an
.ico instead.

| File | What it is | Use it for |
| --- | --- | --- |
| `linkto-lockup` | k mark + "linkto" wordmark, ink and cyan | Documents, slides and the social card on white or light grounds (site headers show the wordmark alone) |
| `linkto-lockup-reversed` | White k and letters, cyan arm | The same on ink or dark grounds |
| `linkto-wordmark` | "linkto" alone, cyan ligature | The site headers and footer; where the k already appears nearby, or space is wide and short |
| `linkto-wordmark-reversed` | White letters, cyan ligature | Wordmark on dark grounds |
| `linkto-wordmark-mono` | All ink | One-colour printing, embossing, single-colour contexts |
| `linkto-wordmark-mono-white` | All white | One-colour work on dark grounds |
| `linkto-lockup-mono` | All ink, arm included | One-colour printing; on the cyan field |
| `linkto-lockup-mono-white` | All white, arm included | One-colour work on dark grounds |
| `linkto-mark` | The k: ink stem and leg, cyan arm | Avatars and large square spaces on light grounds (for favicons use `linkto-favicon.*`) |
| `linkto-mark-reversed` | White k, cyan arm | The k on dark grounds |
| `linkto-mark-mono` | All ink | One-colour use |
| `linkto-mark-mono-white` | All white (the founder's sheet calls this "reversed") | One-colour use on dark grounds |
| `linkto-favicon.svg` / `.ico` | The k snapped to whole pixels at 16 px; the SVG turns white in dark browser chrome; the .ico is the ink app icon at 16, 32 and 48 px (a raster icon cannot turn white, and the ink k vanishes on dark tab bars) | Browser tab icons |
| `linkto-app-icon` | White k with cyan arm on an ink rounded square | App and profile icons, integrations, Slack/Supabase/Stripe logos; the Linkto and Linkto Pages auth emails show it (Pages loads its own copy from pages.linkto.in) |
| `linkto-app-icon-cyan` | Ink k with white arm on a cyan rounded square | Second app icon where ink would disappear (dark UIs) |
| `linkto-app-icon-maskable` | The ink tile, square and full-bleed | Web manifest "maskable" icon (Android crops it to its own shape) |
| `pages-lockup` | p mark + "linkto" + "Pages" (Geist Medium, outlined) | Linkto Pages documents and slides on light grounds |
| `pages-lockup-reversed` | White p stem and letters, cyan bowl, light grey "Pages" | The same on dark grounds |
| `pages-wordmark` | "linkto" + "Pages" without the p | The pages.linkto.in header (a copy lives in the Pagedesk repo) |
| `pages-wordmark-reversed` | White letters, cyan ligature, light grey "Pages" | The same on dark grounds |
| `pages-lockup-mono` | All ink, "Pages" included | One-colour printing; on the cyan field |
| `pages-lockup-mono-white` | All white | One-colour work on dark grounds |
| `pages-mark` | The p: ink stem, cyan bowl | Avatars and large square spaces on light grounds (for favicons use `pages-favicon.*`) |
| `pages-mark-reversed` | White stem, cyan bowl | The p on dark grounds |
| `pages-mark-mono` | All ink | One-colour use |
| `pages-mark-mono-white` | All white | One-colour use on dark grounds |
| `pages-favicon.svg` / `.ico` | The p snapped to whole pixels at 16 px, as `linkto-favicon` | Linkto Pages browser tab icons |
| `pages-app-icon` | White stem, cyan bowl on an ink rounded square | Linkto Pages app icon (not in use: Linkto Pages shows the Linkto k) |

`*-reversed` is white with the cyan arm (or bowl), for dark grounds;
`*-mono-white` is all white. The marks keep their 64-unit grid, which is
padding for icons, not the clear space: keep the clear space below around
them. Lockups and wordmarks are cropped to the drawing, so their left edge is
the k's (or p's) stem and they align with text.

## Rules

- **Colours.** Ink `#0B1220` and cyan `#16B8D4` only. On dark grounds the ink
  turns white and the cyan stays. One-colour versions are all ink (or all
  white). Never a gradient, an outline, a shadow, another colour, or the arm in
  any colour but cyan (or the one colour).
- **On cyan**, never place the colour k, wordmark or lockup directly (the arm
  vanishes into cyan); use an app icon (ink or cyan tile) or the all-ink
  one-colour version.
- **Clear space.** Keep at least half the logo's height free on every side.
- **Minimum sizes.** The k: 16 px (the favicon is snapped to that grid). The
  lockup: k 16 px tall. The wordmark: 16 px tall. App icons: 32 px; below
  that use the bare k (the favicon .ico files are the exception: snapped tiles
  down to 16 px).
- **Do not** redraw, stretch, rotate or re-space anything, set "linkto" in a
  font instead of the wordmark, or move the cyan stroke. "Linkto" in running
  text stays plain text with a capital L.

## Changing them

The drawings live in `lib/brand-mark.ts` (the site draws its logo from the same
module). Change them there, then run `npx tsx scripts/build-brand-assets.ts`,
which rewrites this folder, `public/favicon.svg`, `public/logo.svg`,
`public/logo.png`, `public/apple-touch-icon.png`, `app/icon1.svg` and
`app/favicon.ico`.
