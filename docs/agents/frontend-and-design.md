# Frontend and design

> Load when: changing a page's look or layout, CSS, tokens, components in `app/`, the header or tab bar, motion, themes,
> icons, share/OG images, PWA or the Android wrapper, a client component's imports, or a heavy page's data reads.
> Skip for: route handlers and `lib/` logic with no UI, copy-only changes (see i18n.md), SEO metadata (growth-and-seo.md).

## What it is

Hand-written CSS (no component library, no Tailwind) on design tokens in `app/globals.css` plus per-area sheets in
`app/ux/`, and a small set of presentational React components in `app/`. Pages are server components by default; client
components (`"use client"`) are kept light. The look is a reality-TV show (pink and purple, Fraunces title cards), and
After Dark is always night. Several tests hold the system in place: token ratchet, contrast, theme parity, client
weight, round-trip budgets, share-picture purity.

## Where the code is

| Path | What |
|---|---|
| `app/globals.css` | ~17,600 lines: `:root` tokens (colour, `--text-*`, `--space-*`, `--radius-*`, `--icon-*`, `--page-read`/`--page-wide`, `--viz-*`), both dark blocks, base components (`.card`, `.badge`, buttons, forms) |
| `app/ux/*.css` | Per-area sheets. Global ones are imported in `app/layout.tsx` in a fixed order (later wins ties; `eye-pass.css` last). Area-only sheets load from that area's own layout (after-dark, companion, studio, showcase, admin...) |
| `app/ux/finish.css`, `broadcast.css`, `show-nights.css`, `theater-*.css`, `motion.css` | The finish (grain, selection, controls), test card / "Stay tuned" states, ceremony staging, theater, motion kit |
| `app/layout.tsx` | Root layout: metadata, viewport, fonts, theme attribute, nav numbers fetched at once, consent and Google tags, beacons, footer, JSON-LD |
| `app/fonts.ts` | next/font self-hosted Fraunces and Inter, exposed as `var(--font-display)` / `var(--font-body)` |
| `app/Nav.tsx`, `app/PhoneTabBar.tsx`, `app/CharacterPicker.tsx` | Header (five kinds of thing), phone tab bar, "your character" picker |
| `app/IntentLink.tsx` | `<Link>` that prefetches on hover/keyboard focus only. Use it for links that appear on every page |
| `app/usePagePath.ts` | Current page path without the `/xx/` language prefix. Use instead of `usePathname` |
| `app/Icon.tsx` | Line icons (`IconName`, `PATHS`); decorative unless given `label` |
| `app/Avatar.tsx`, `app/VenuePhoto.tsx`, `app/RoseSeal.tsx`, `app/TestCard.tsx`, `app/Reveal.tsx` | Shared visual components |
| `app/motion/*` | `Spotlight`, `OnAirBar`, `NightBar`, `VoteCast`, `CountUp`, `Petals`, `Tilt`; `cues.ts`/`beds.ts` synthesized sound (off until turned on) |
| `app/ThemeSetting.tsx`, `lib/theme.ts` | Light/Dark/System pick, cookie into `<html data-theme>` |
| `lib/grid-balance.ts` | `balancedColumns(n)` for `.grid-balanced` short grids |
| `lib/og-type.tsx` | Share-card type and frame: `OG_NIGHT`, `OgLetterbox`, `OgKicker`, `ogFontOptions()` (TTF from `assets/fonts/`) |
| `app/api/og/*`, `app/**/opengraph-image.tsx`, `app/**/*.png/route.tsx` | Share pictures (more than 35 routes) |
| `lib/pwa.ts`, `app/manifest.ts`, `app/InstallHint.tsx`, `public/sw.js` | Installable PWA, iOS tags, install hint (never on After Dark) |
| `lib/store-app.ts`, `app/StoreApp.tsx`, `android/` | Google Play Trusted Web Activity wrapper and the rules for pages inside it |
| `scripts/icon-art.mjs`, `scripts/make-icons.mjs` | The app icon as code; regenerates every icon file in `public/` |
| `scripts/visual.mjs` | `npm run e2e:visual`: every page, desktop and phone, light and dark, three viewers |

## How it works

**Styling.** Pick a token by job (`--accent` decorates, `--accent-text` is for words, `--field` for control edges,
`--accent-ink` for text on `--grad`). Photo, video and title-card surfaces use the fixed tokens (`--on-photo`,
`--media-bg`, `--card-dark`) that do not change with theme. After Dark uses `--night-*`; `.after-dark-mode` remaps the
site tokens so shared components turn night without knowing. Type sizes are fluid `clamp()` tokens; `h1` is
`--text-display`, every `h2` `--text-xl`, every `h3` `--text-lg`; small labels are eyebrows (`.kicker`).

**Layout.** `<main id="main">` (in the layout) is the only `main`. Default width is the reading column (46rem). A
browse page opts into 72rem with `.page-wide` on its root, or the full screen with `.page-full` (gallery pages). Running
text stays near 40rem. Phones never scroll sideways (`--gutter`).

**Themes.** Dark tokens live in two identical blocks: `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }`
and `:root[data-theme="dark"]`. The layout writes the cookie's pick into `data-theme` so first paint is right.

**Data on a page.** Server components read the database directly. Independent reads go out together
(`Promise.all`); the layout fetches the nav's numbers at once. Signed-out views of shared pages use one shared copy
(`lib/shared-cache.ts`, `lib/episode-shared.ts`). Some PG landing pages are also kept at Cloudflare for cookieless
visitors (see hosting-and-ops.md), so such a page must render identically for every anonymous visitor in a given
language and place.

**Client components.** Kept small. The bundler follows every non-type import from a `"use client"` file, so importing a
constant from a module that reaches `lib/stripe.ts`, `lib/safety.ts` or any `node:` module ships it (or a 450 KB
stand-in) to the browser. Split pure constants and helpers into their own file (examples: `lib/express-text.ts`,
`lib/safety-reasons.ts`, `lib/studio/library-limits.ts`).

**Share pictures.** next/og (Satori) renders PNGs: every element with more than one child needs `display: flex`. Use
`lib/og-type.tsx` frames and fonts. Cloudflare keeps these routes an hour for everyone, so they are pure functions of
the URL.

**Store app.** `proxy.ts` sets the `bz_app` cookie and an `x-bz-app` header when a visit comes from the Android app
(`?bz_app=play` or the app referrer). Pages in `STORE_APP_SALES` / `STORE_APP_CLOSED` are closed there, checkouts answer
403, After Dark is not offered.

## Rules and invariants

- No literal hex colour, font size or radius in `app/**/*.css`; use or add a token. Enforced by
  `tests/css-tokens.test.ts` against `tests/css-tokens-baseline.json`. Lower the baseline after removing literals
  (`UPDATE_CSS_BASELINE=1 npx vitest run tests/css-tokens.test.ts`); never raise it to admit a new one.
- No hex colours in JSX `style` props: `craft/no-raw-colour` (oxlint, `tools/oxlint/craft`, warn).
- A new colour is defined on `:root` and in both dark blocks (`tests/theme.test.ts` keeps them identical).
- Text tokens reach 4.5:1 and control edges/focus rings 3:1 on every surface, light, dark and `prefers-contrast: more`
  (`tests/theme-contrast.test.ts`).
- Braces in every stylesheet balance (`tests/css-balance.test.ts`; an unclosed block silently nests the rest).
- Never a literal font family in CSS or OG code: `var(--font-display)`/`var(--font-body)`, `ogFontOptions()`.
- No client component may import (transitively, non-type) a Node built-in, and the listed pages must not ship the
  safety word lists (`tests/client-weight.test.ts`).
- Components that go by address use `usePagePath()`; only the files allowlisted in `tests/page-path.test.ts` may call
  `usePathname` (GUARDRAILS 2026-12-27).
- Share pictures (`app/api/og/**`, `opengraph-image`, `twitter-image`, `*.png` routes) never read the session, cookies,
  request headers or the visitor's language (`tests/share-pictures.test.ts`, GUARDRAILS 2026-12-28). A per-viewer
  picture gets its own uncached address (example: `/api/episodes/<id>/snapshot`).
- Small portrait URLs come only from `lib/portraits.ts` `sized` (`tests/portraits.test.ts`).
- Heavy pages keep their database round-trip depth under budget (`tests/perf-pages.test.ts` `BUDGET`: layout 3,
  home visitor 3, character owner 10, date visitor shared 2, and so on).
- Motion runs only under `prefers-reduced-motion: no-preference`; each piece keeps its look without motion
  (`tests/motion-kit.test.ts`).
- Emoji only in the show's voice (formats, reactions, a character's words); interface chrome uses `<Icon>`.
- Header: wordmark, After Dark door, meter, one outline CTA (newcomers only), links. One filled button per screen.
- Tap targets at least 24px; field text at least 16px on phones; landmarks and `.skip-link` stay.
- A new page or link that sells: add it to `STORE_APP_SALES` and wrap the link in `<NotInStoreApp>` or read
  `useStoreApp()` (`tests/store-app.test.ts`).
- Words a visitor sees go through `t()` / `useT()` (see i18n.md).
- The app icon is changed only in `scripts/icon-art.mjs` then `node scripts/make-icons.mjs` (needs `CHROMIUM_PATH`).

## Tests and checks

```
npx vitest run --maxWorkers=1 tests/css-tokens.test.ts tests/css-balance.test.ts tests/theme.test.ts \
  tests/theme-contrast.test.ts tests/client-weight.test.ts tests/page-path.test.ts tests/share-pictures.test.ts \
  tests/og.test.ts tests/motion-kit.test.ts tests/pwa.test.ts tests/store-app.test.ts tests/layout-bugs-mobile.test.ts
npx vitest run --maxWorkers=1 tests/perf-pages.test.ts     # PERF_TRACE="<page name>" lists that page's queries by round trip
npx vitest run --maxWorkers=1 tests/companion-speed.test.ts # PERF_TRACE=1 lists a chat reply's queries the same way
npm run e2e:visual                                         # needs CHROMIUM_PATH; output in .data/visual/index.html
```

Area-specific: `tests/town-css.test.ts`, `tests/nav-pill.test.ts`, `tests/visual-audit-2026-11-20.test.ts`,
`tests/landing-and-shares.test.ts` (every share control carries `data-share`), `tests/event-names.test.ts`
(`data-track` names). The Android wrapper builds in `.github/workflows/android.yml`.

## Gotchas

- `og.test.ts` exists because Satori crashed on a `<div>` with two children and no `display: flex`. Reading the
  response body is what actually renders.
- `/api/og/date-photo/*` read the session until 2026-12-28 and could leave a private character's face cached at a
  public address for an hour.
- A plain `<Link>` prefetches when it scrolls into view (two requests each); header and tab-bar links use `IntentLink`.
  `prefetch={false}` still means never.
- `/import` shipped a 450 KB `node:crypto` stand-in for a month via a link helper four imports from `lib/stripe.ts`;
  CSP blocks its `eval` too.
- Stylesheets in `app/layout.tsx` are order-sensitive. A sheet only one area uses belongs in that area's layout so first
  visits elsewhere do not wait on it.
- `tests/perf-pages.test.ts` counts round trips, not time; its header comment still says the apps run in New York
  (they moved to `sfo` on 2026-11-04; see `../hosting.md`).
- Next replaces the page's `Vary` header; `lib/edge-vary.ts` adds the edge-cache Vary back. Do not "clean it up".
- After Dark ignores the theme pick and is night everywhere; a night piece shown outside `.after-dark-mode` must use
  `--night-*` directly.
- The Store app shares Chrome's cookie jar; `storeAppScript` in `lib/store-app.ts` swaps the cookie when the page is in
  a normal tab. Test on a computer with `http://localhost:3000/?bz_app=play`.
- Design-system proposals in `../design-system-rollout.md` (Characters as the hub, first-run track, intensity picker)
  are not approved; do not build them without the owner's call.

## Related docs

- Agent docs: architecture.md, i18n.md (t(), usePagePath and language URLs), growth-and-seo.md (metadata, OG tags,
  share tracking), hosting-and-ops.md (edge cache, deploys), after-dark.md (night UI, Studio), testing.md (visual and
  e2e scripts), ai-and-media.md (portrait sizing, video).
- Human docs: [brand.md](../brand.md) (tokens, components, header, icon, accessibility), [design-system-rollout.md](../design-system-rollout.md),
  [android.md](../android.md), [edge-cache.md](../edge-cache.md), [../../GUARDRAILS.md](../../GUARDRAILS.md),
  [../../AGENTS.md](../../AGENTS.md).
