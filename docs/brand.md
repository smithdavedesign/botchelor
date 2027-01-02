# Botchelor brand system & UI toolkit

One source of truth for how the product looks, reads and behaves. Everything here is already implemented
in [`app/globals.css`](../app/globals.css) and the sheets in [`app/ux/`](../app/ux/) as CSS custom properties and
component classes; this doc names the standards so new work stays consistent. No design dependency, no component
library: hand-written CSS (about 22,000 lines by November 2026, 13,800 of them in globals.css) and a handful of
presentational React components. At that size the tokens only hold if a test holds them: see Extending.

## Personality

Botchelor is a **comedic reality-TV dating show**, not a utility. The brand is playful, warm and a little
dramatic — pink-and-purple, a serif that feels like a title card, confident headlines. It never reads as a
chatbot or a form. The tone in copy is the show's voice: cheeky, concrete, kind. Safety and the money rules
are stated plainly, never buried.

## Color

Defined as tokens on `:root`, redefined under `@media (prefers-color-scheme: dark)`. Always use the token,
never a raw hex, so dark mode and future theming keep working. Pick by job, not by look:

| Token | Light | Dark | Use |
|------|-------|------|-----|
| `--ink` | `#241022` | `#f5e9f0` | Body text, headings |
| `--muted` | `#6a5a6f` | `#b49fbd` | Secondary text, meta, captions |
| `--paper` / `--paper-2` | `#fdf6f4` / `#fbe9ee` | `#130a16` / `#1d1024` | Page background, hero wash |
| `--card` | `#ffffff` | `#1e1324` | Card surfaces |
| `--accent` | `#e5356b` | `#ff5e8c` | Brand pink for **decoration**: outlines, active indicators |
| `--accent-text` | `#b52c59` | `#ff5e8c` | Brand pink for **text and links** (4.5:1 on every surface) |
| `--accent-btn` | `#c82f60` | `#ff5e8c` | Gradient start for filled buttons |
| `--accent-2` | `#7a36c9` | `#a98bff` | Secondary purple: gradient end, format badge |
| `--accent-ink` | `#ffffff` | `#130a16` | Label on any `--grad` or `--accent-btn` fill |
| `--line` | `#f0dde4` | `#342140` | Decorative borders and dividers (not control edges) |
| `--field` | `#9a7d91` | `#7a5f93` | Control edges: inputs, toggles, chips, reaction buttons (3:1) |
| `--focus` | `#e5356b` | `#ff5e8c` | Keyboard focus ring (3:1 on paper and card) |
| `--soft` | `#fde4ec` | `#2a1730` | Badge and hover fills |
| `--ok` / `--ok-text` | `#16a34a` / `#166534` | `#3ddc84` / `#3ddc84` | Success icon or delta / success text |
| `--warn` | `#92400e` | `#fbbf24` | Low-token warning |
| `--bad` / `--bad-text` | `#dc2626` / `#b91c1c` | `#ff6b6b` | Error icon or border / error text |
| `--grad` | `linear-gradient(120deg, --accent-btn, --accent-2)` | same | Wordmark, hero, primary buttons |
| `--photo-bg` | `#1d1030` | same | Behind a photo while it loads (a venue's, a reel's) |
| `--on-photo` | `#fff` | same | Words and rings laid on a photo, under its dark grade, or on a surface that's dark in both themes (the stage, the tonight band, a `--card-dark`) |
| `--media-bg` | `#000` | same | Behind a video, or a picture that letterboxes (the players, the reels, Studio's frames) |
| `--bubble` / `--bubble-ink` | `#fff` / `#241022` | same | A speech bubble laid on a photo (the theater's scene, the real date on home); the second speaker's mixes `--accent` into `--bubble` |
| `--card-dark` / `--grad-dark` | `#140a1e` / `linear-gradient(160deg, #241131, --card-dark 70%)` | same | The show's dark cards, like its title cards: the tonight band, an episode's "previously" strip, a finale's cold open |

These are the one exception to "redefine it for dark": a photo or a video looks the same in either theme, so what
sits on it does too, and the show's title-card surfaces are dark on purpose. A component with a colour of its own
keeps it as a token on its root, not a literal in its rules: the reels' screen (`--reels-bg`, `--reels-pill-ink` on
`.reels`), a provider mark's letters (`--mark-ink` on `.provider-mark`).

Shading and masks aren't palette colours: a mask's opaque stop and a `color-mix()` toward black say `black`, not
`#000` (a mask only reads the alpha; "mix 6% black into the card" is a shade of the card, in either theme).

### After Dark's night palette

After Dark is always night, in both themes (David, 2026-10-18: never unsure which mode you're in). Its colours are
`--night-*` tokens on `:root`, the same in light and dark. `.after-dark-mode` is made of them: its `--ad-*` tokens
point at them, and it remaps the site's own tokens (`--ink`, `--card`, `--accent`…) to them, so a shared component
inside it is night without knowing. A night piece that can show outside `.after-dark-mode` (the show's teaser, the
theater's overlays, Studio, the admin pages) uses `--night-*` directly; a rule shared with the show's pages keeps
`var(--ad-x, var(--site-x))`.

| Token | Value | Use |
|------|-------|-----|
| `--night-bg` | `#120c1c` | The night page and stage (`--ad-bg`) |
| `--night-card` | `#1d1430` | Night cards, the teaser (`--ad-card`) |
| `--night-ink` | `#f1e9ff` | Words (`--ad-ink`) |
| `--night-muted` | `#b7a8d3` | Secondary words (`--ad-muted`) |
| `--night-line` | `#33264d` | Borders and dividers (`--ad-line`) |
| `--night-accent` | `#c792ff` | Links, focus, a picked item's edge (`--ad-accent`) |
| `--night-accent-text` | `#e2c8ff` | Accent words: the action line, the marker, a roleplay's roles (`--accent-text` at night) |
| `--night-ink-on` | `#fff` | Words on what's picked: a chosen chip, tab or step |
| `--night-faint` | `#6a5a7f` | A field's placeholder, a shot with no picture yet |
| `--night-control` | `#c9a2ff` | A native control's `accent-color` (checkbox, radio, range) and the line it ticks |
| `--night-hot` | `#ff9f80` | Studio's coral: the chip, tile or tab that's on, the spicy heat |

**Contrast is checked, not assumed.** Every text token clears 4.5:1 on every surface it sits on, and every
control edge and focus ring clears 3:1, in light and dark, and again under `prefers-contrast: more`. When you
add a colour, check it on each surface it will sit on (a WCAG ratio script is enough) before you use it. Text
on a gradient fill uses `--accent-ink`, which flips to dark in dark mode: white on the bright dark-mode
gradient is only 2.9:1.

Other accessibility modes: `prefers-contrast: more` darkens `--muted` and `--field`. `forced-colors` (Windows
High Contrast) keeps a real border on buttons and badges, since gradients and shadows are dropped there.
`color-scheme` is set on `:root` so native controls (selects, scrollbars) follow the theme.

## Typography

- **Display:** Fraunces (serif), weights 600–800 — the "title card" look. Used for the wordmark, `h1`, and
  section-flavour headings (`.venue`). Headings carry a little of its SOFT axis; the show's title cards (set heroes,
  the contestant card, an episode, the home stage) are fully soft with WONK on; quoted titles use its real italic.
- **Body/UI:** Inter, weights 400–700, with a system-font fallback stack.
- Self-hosted by next/font (`app/fonts.ts`, 2026-11-27), reached in CSS as `var(--font-display)` and
  `var(--font-body)`. Never a literal family name in a stylesheet.

### The finish (`app/ux/finish.css`, 2026-11-27)

The small surfaces every page shares: a faint paper grain, the rose for text selection, form controls and scrollbars
in the theme's colours, balanced headings and orphan-free paragraphs, tabular figures in meters, chips and prices.
The **rose seal** (`app/RoseSeal.tsx`) is the show's one repeated mark: the 404s, the paid pack, a ship's top pick,
the footer. A card that is a ticket to something (an episode row, the paid pack) gets `.ticket`'s stub notches.

**Show nights** (`app/ux/show-nights.css`, 2026-11-27) dress the season's live surfaces as television: the rose
ceremony plays on a letterboxed, spot-lit stage (each rose a wax medallion, the last rose a face-off, petals when it
lands, the limo's tail lights), the tea is clippings taped to a cork board, "Previously on" is the recap with scan
lines, the bombshell is a "Breaking" band with a ticker, and a fantasy pick is sealed with the rose. Each keeps its
look under reduced motion; only nothing moves.

**Share cards** are the show at night (`lib/og-type.tsx`): the night gradient, letterbox bars, the seal, Fraunces
headlines and Inter text, loaded as TTF from `assets/fonts` because next/og can't read WOFF2. A new card uses
`OG_NIGHT`, `OgLetterbox`, `OgKicker` and `ogFontOptions()`, and never a literal font name.

**On the air** (`app/ux/broadcast.css`, 2026-11-28): the in-between moments are a broadcast. A broken page is a
test card ("Technical difficulties", `app/TestCard.tsx`), an empty list has a "Stay tuned" slate, a loading page a
"Coming up" plate. A vote drops a ballot in a box and stamps the seal (`app/motion/VoteCast.tsx`). On Sundays an
"on air" bar hangs under the header (live, tonight's countdown, a chip the rest of the week; `app/motion/OnAirBar.tsx`).
Sound is off until a viewer turns it on (`app/motion/cues.ts`: synthesized, no files). A held ceremony has a result
card (`/api/og/ceremony/<day>`), and a character's page has the confessional booth (`Booth.tsx`).

**The staged theater** (`app/ux/theater-stage.css`, 2026-11-28): a date's replay stands both of them in the place as
figures (`lib/cutout.ts` stageFigure), the line as a caption, the speaker lit and the other dimmed, their face for the
line as a close-up, the camera drifting and pushing in on big lines (`lib/theater-beats.ts`), the light changing by act
with a letterboxed title between. The live room and the companion keep the plain stage.

**The theater as a show** (`app/ux/theater-show.css`, 2026-11-28): on the replay a chemistry heart between the two
fills and drains with their interest and cracks on a walk-out; they walk in with name cards; the ending is acted out
(petals, a wave, one of them walking off) before the end card; a confessional cuts in between acts in the booth's
frame; viewers tap 😍 😬 💀 and their taps come back on the same lines for the next viewer ("12 viewers cringed
here", real counts only, `lib/line-reactions.ts`); the peanut gallery, the show's own bots, heckle from templates
(`lib/peanut-gallery.ts`), every one with a **Bot** tag and never counted as viewers; 📸 shares a line as a moment
card (`/api/og/moment/<id>/<line>`); and with sound on the place has a quiet bed (`app/motion/beds.ts`). The 🍿
button turns the crowd off.

Every type size is a fluid token: `clamp(min, preferred, max)` grows from the phone size to the desktop size,
so small text never drops below 12px on a phone, and a control's label shrinks a little in a narrow card rather
than wrapping badly. Use a token, never a fixed rem or px, for text. A size that's off the scale takes the nearest
step (2026-11-09: 100 literal sizes moved onto the scales, none by more than 1.6px at a phone's or a desktop's width).

```
--text-2xs      clamp(.75rem … .8rem)     pills, eyebrow labels
--text-xs       clamp(.8rem … .86rem)     meta, captions, chips
--text-sm       clamp(.84rem … .92rem)    secondary text, compact buttons, .small
--text-btn      clamp(.92rem … 1rem)      button labels
--text-base     1rem                      body text, exactly (a message, a caption that reads as body)
--text-md       clamp(1rem … 1.08rem)
--text-lg       clamp(1.08rem … 1.2rem)
--text-xl       clamp(1.3rem … 1.6rem)
--text-2xl      clamp(1.5rem … 2rem)
--text-display  clamp(2rem, 6vw, 3.1rem)  a page's h1
```

`h1` is `--text-display`, so the headline scales with the viewport. Inside a card that needs to shrink with its own
width, use container units (`cqi`) inside a clamp, as `.owner-actions` does.

**Icons** that stand alone in a button or a tile (a close ×, a back ‹, a ★, a ▾, an empty state's emoji) take the
icon scale. It's fixed, not fluid: an icon is drawn for the size of its target, so a 44px close button keeps its
1.6rem × on a phone. An `<Icon>` beside words takes their size (1em) instead.

```
--icon-xs  1rem     a glyph at body size: a pip, the × in a chip, ↑ in a send button
--icon-sm  1.25rem  header and toolbar glyphs: ⓘ, ⛶, a ★ rating, a reel's rail
--icon-md  1.6rem   a close × or a swipe button in a 44px+ target, review stars, a card's emoji
--icon-lg  2rem     a phone's back ‹, an empty state's emoji
--icon-xl  2.6rem   a stamp, or a figure standing in for a tile's missing picture
```

**One heading scale** (2026-11-08 audit): every `h2` is `--text-xl` and every `h3` `--text-lg`, on every page
(app/ux/catalog.css). Don't resize a section heading for one page; if a heading should read smaller, it's an
eyebrow. **Eyebrows** (`.kicker` and the labels styled like it: "Tonight", "Latest", "Previously") are one look:
`--text-2xs`, Inter 700, uppercase, 0.1em tracking. Fraunces is for `h1`, the wordmark and title-card names, not
for small labels.

## Spacing & shape

A spacing scale keeps vertical rhythm consistent. Prefer these over ad-hoc rems in new/updated components.

```
--space-1 .25  --space-2 .5  --space-3 .75  --space-4 1  --space-5 1.5  --space-6 2  --space-8 3  (rem)
--gutter clamp(1rem, 4vw, 1.25rem)   /* page side margin: 16px minimum on phones */
--shadow / --shadow-sm                /* card elevation, lifts on hover */
```

**Corners** are a scale too (2026-11-08: there were about fifteen different literal radii). Pick by what the thing
is, not by eye:

```
--radius-xs   4px    hairline bars, progress tracks, a bubble's tail corner
--radius-sm   8px    small chips, thumbnails, tags
--radius-md   12px   controls (--control-radius), inner panels, message bubbles
--radius      16px   cards
--radius-lg   22px   heroes, sheets, the big feature cards
--radius-pill 999px  pills and round buttons (50% for a circle)
```

**Layout: two widths, and the whole screen** (2026-11-08 audit; there had been four). `main` is the reading column,
`--page-read` (46rem): forms, settings, an account page, legal text, a conversation. The pages you browse, home, Watch,
Characters, Companions, Reunion, Reviews and the graph, opt into `--page-wide` (72rem) by putting `.page-wide` on their
root element (`main:has(> .page-wide)` in app/ux/catalog.css); an episode is wide by its own rule. The Gallery pages,
the showcase, a creator's page and After Dark's Gallery (Yours and Showcase), take the whole screen with `.page-full`
(2026-11-18, David: "full width for an immersive experience"): their grids add columns of big tiles as the screen
grows, and their own paragraphs keep a 40rem measure. Both are centred with `--gutter` sides, so phones never scroll sideways. A wide page still keeps
running text to a readable measure: a paragraph in a wide page should sit in a card, a column or a `max-width`
of about 40rem, never across the whole 72rem. The layout's `<main id="main">` is the only `main`: a page's root is
an `article` or a `div`, never another `main`. Two exceptions size themselves to their own layout and say why in a
comment: Swipe on a wide screen (62rem, the deck beside its intro, so the deck stays near the words) and admin's
tables (84rem).

**Short grids balance** (`.grid-balanced` with `--cols` from `balancedColumns(n)` in lib/grid-balance.ts): a row
of a few cards, such as the season's cast, never ends on one lonely card. Four is four in a row, five is three and
two, ten is four, four and two. Two a row on a phone.

## Components (the toolkit)

All in `globals.css`; reuse the class, don't restyle.

- **`.card`** — the primary surface: white, `--radius`, `--line` border, `--shadow-sm`, lifts to `--shadow`
  on hover. The unit most sections are built from.
- **`.badge`** — a pill (`--soft`/`--accent`). `.badge-format` takes `--accent-2` so a show-format reads as
  billing, distinct from the status badge beside it.
- **Buttons** — the default is a gradient pill (`--accent-ink` on `--grad`). `.secondary` is an outline, `.small`
  is compact, `.button-ghost` is a quiet outline. **`.link-button`** is an action that reads as a link inside a
  sentence ("Sign in", "Delete", "Watch again"): no fill, no shadow, no lift, underlined, 24px tap target. Use it
  instead of restyling a button inline. `.danger` makes it red. Every button shows a 3px `--focus` ring on
  `:focus-visible`.
- **Forms** — one control system for every field; never restyle a control, set its tokens. Labels wrap their
  control and stack above it.
  - **Tokens:** `--control-h` (44px, every single-line field *and* default button), `--control-h-sm` (36px,
    `button.small`), `--control-px`, `--control-radius` (12px), `--control-border` (1.5px `--field`, 3:1),
    `--control-ring` / `--control-ring-bad` (the focus halo). A component that needs a shorter control sets
    `--control-h` on it; the button's padding is derived from it, so text stays centred.
  - **Text fields:** every input that takes text, *whatever its type or none* (text, password, email, url,
    search, number, untyped), plus `textarea` (6rem, vertical resize) and `select` (same box, a token-coloured
    chevron, `width: auto` unless a layout widens it). Hover tints the edge, focus adds the ring,
    `:user-invalid` / `aria-invalid="true"` turns the edge `--bad` (only after the person has interacted),
    disabled sits on `--paper-2`, autofill keeps the card fill. On phones (≤640px) field text is at least 16px
    so iOS doesn't zoom on focus.
  - **Toggles:** checkboxes and radios are the native control at 18px in `--accent-btn` (`accent-color`); put
    one in `<label class="check">` with its words beside it. Sliders get `accent-color` and a 24px hit area.
    File pickers render their button as a secondary pill.
  - `fieldset` has `min-width: 0` so a group never pushes its card wider than a phone. Settings live in a
    `<details class="card settings">` so the builder stays uncluttered.
  - Live, desktop and phone: [`account-form-desktop.png`](screenshots/account-form-desktop.png) ·
    [`account-form-mobile.png`](screenshots/account-form-mobile.png).
- **`.avatar`** (`app/Avatar.tsx`): the character's reviewed portrait when they have one, otherwise a gradient
  tile with initials, seeded by character id so it never changes; house characters get a ring.
- **Pictures** (`app/VenuePhoto.tsx`, 2026-11-08 audit): anything that's an episode, such as Watch's cards, home's
  shelf or the real-date excerpt, shows its venue's photo with the couple's faces on it, never a blank tile.
  `VenuePhoto` lays the venue's reviewed backdrop (lazy) over the venue's own gradient, which is the picture
  until a venue has a photo, with a grade that darkens toward the bottom so faces and words read on any photo. A
  label on a picture is a `.photo-chip`. A mixer night is one card (its faces in a row), never one per table.
- **`.transcript` / `.afterglow` timelines** — chat-style turns: avatar + bubble, alternating left (side a)
  / right (side b), act headers in accent small-caps. Afterglow uses a warmer tint to read as texts.
- **`.boxscore`**, **`.venue`** (gradient backdrop + location), **`.ending`** (the verdict line).

## Header

Five kinds of thing and no more (the design system, 2026-11-11): the wordmark, the After Dark door, the meter, one
call to action, the links (the bell is a link). The language menu (David, 2026-11-26, docs/i18n.md) sits at the links' end: a globe
and the code in the bar, a row in the phone's menu. The tagline belongs in the hero; the theme setting in Account. The
call to action's place is a newcomer's; someone with a character has their character's face there instead (below).

- **The door** (`.nav-ad-link`) is a link to After Dark's own host, never a toggle, night-coloured in every theme so
  it reads as the adult side; its ↗ says it leaves the site. On that host it turns into "Back to the show", and the
  wordmark wears the `.moon-badge` on every page, so nobody is unsure which side they're on.
- **Two meters, two units.** The show's dates are a clapper on an outline pill (`.token-pill--dates`); After Dark's
  tokens are ◈ on a night pill (`.token-pill--tokens`). Never the same pill with a different word, so no page has
  to explain that "the show's dates aren't spent here".
- **One call to action** (`.nav-cta`), for a newcomer only: in words above 1180px, an icon-only plus from 900 to
  1180px, and in the menu under 900px. In the bar it's the outline button, never filled: a page's own next step is
  the one filled button on screen (2026-11-22 audit: home, /shop and /pricing each showed two).
- **The links** are the header doors (`app/Nav.tsx`; `lib/nav-chat.ts`, on unless `NAV_CHAT=0`): Watch · Companions ·
  Characters · Create · Town · Account (the four doors since 2026-12-08; Town since 2026-12-13, while the town is on).
  Create opens an owner's own Studio (`/studio`). A newcomer has no Create door: the call to action above is their way
  to the builder, and a link beside it went to the same page (2027-01-01). Companions' count (`.nav-count`) is unread
  texts of both kinds. A phone has five of them as the tab bar at the foot (`.tabbar`, `app/PhoneTabBar.tsx`): Watch ·
  Companions · Town · Create · You while the town is on, with a dot on Companions instead of a number. Town has had
  Characters' place there since 2027-01-01 (the town's door was only in the phone's menu, and the Characters tab wasn't
  pressed once on a phone in 60 days); Characters is in the menu, and is the tab again with the town off.
- **Your character** (`.char-picker`, `app/CharacterPicker.tsx`; David, 2026-11-18): for someone with a character,
  the face and short name of the one they're working with (`lib/current-character.ts`), last in the bar, with a dot
  when another of theirs has news. It opens a panel of every one of theirs (what's new on each, a taken one dimmed and
  tagged 💍), their page and "Make another character". A pick switches every page that's about one character (My
  studio, Matches, the deck, the cards' "Send {mine}"), which no longer carry a switcher of their own; a page's
  heading names its character, and that name (`.heading-switch`) opens the same panel. Not on After Dark's host.
- **Breakpoints.** Under 1180px the bar tightens (the meter's word goes out of sight but stays in its name for a
  screen reader, the door keeps its words, your character is its face). Under 900px the links fold behind the menu
  button and the tools stay, your character's face just before the button; a newcomer, with no face there, sees the
  meter's word again ("3 free dates"). Under 560px the door and the badge are marks.

## Themes

Light is the default and dark follows the device, as before. A viewer may also pick Light or Dark on /account
(`app/ThemeSetting.tsx`): the pick is a cookie (`lib/theme.ts`) that the root layout writes into
`<html data-theme>`, so the first paint is right. The stylesheet's dark tokens live in two identical blocks,
`@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and `:root[data-theme="dark"]`
(`tests/theme.test.ts` keeps them the same); a new dark rule goes in both. After Dark is night in every theme and
ignores the pick. Nothing else about theming is in the header.

## The app icon

The show's icon (David's pick, 2026-11-23) is **a pink heart in a purple satin blindfold, smiling**, on the night
stage's dark ground: a blind date in one shape. The smile is what makes it a blindfold. With no face under it, a band
with a knot and tails reads as a headband; a mouth makes the heart a face, and a band across a face's eyes can only be
a blindfold. It replaced the white heart on a pink-to-purple tile, which said "dating app" and nothing about the show.

**One source.** The art is code, [`scripts/icon-art.mjs`](../scripts/icon-art.mjs), on a 512 grid;
`node scripts/make-icons.mjs` (with `CHROMIUM_PATH` set) writes every file below. Change the art there and re-run it,
never a PNG by hand.

| File | Where it goes |
|---|---|
| `public/brand/botchelor-icon.svg` | The icon, full bleed: the press kit's logo and the master |
| `public/brand/botchelor-icon-1024.png` | The same as a PNG: listings, Product Hunt, anywhere that won't take SVG |
| `public/brand/botchelor-avatar-1024.png` | Social avatars: the figure at 90%, so a round crop keeps the knot's tails |
| `public/icon.svg` | The browser tab: a tighter crop, no tails, a bolder smile, so heart, band and face read at 16px |
| `public/icons/icon-192.png`, `icon-512.png` | The installed app ("any" in the manifest): the tile with rounded corners |
| `public/icons/icon-maskable-512.png` | Android's adaptive icon: full bleed, the figure inside the middle 80% |
| `public/icons/apple-touch-icon.png` | The iPhone Home Screen: 180×180, square and opaque |
| `public/icons/badge-96.png` | Android's notification badge: white on transparent, the band cut from the heart by thin gaps |

**Colours.** The heart is the pink as a gradient (`#ff86a8` → `#f2417b` → `#c32f78`) with a soft glow; the blindfold
is the purple (`#9a62e8` → `#7a36c9` → `#55238f`) with a lilac hem (`#d2b6ff`); the smile is night ink (`#1c0f24`);
the ground is the night stage (`#3b1641` → `#110a17`).

**Rules.** Don't recolour it, outline it or set the figure on a pink or purple ground: the dark tile is part of the
mark. No second face feature (eyes, cheeks): the band is the eyes. Keep it PG: no smirk or wink, which with a
blindfold tip toward suggestive. Below 32px use the tab icon's crop, not the full icon scaled down. Give it clear space
of a quarter of its width.

## Icons

The interface's own markers are drawn icons, not emoji: `<Icon name="…" />` from [`app/Icon.tsx`](../app/Icon.tsx),
line icons on a 24px grid (2px stroke, round caps and joins) in `currentColor` at `1em`, so an icon takes its
text's colour and size and sits on its baseline. Emoji drew differently on every platform and read as unfinished
next to the type (2026-11-08 audit). Use an icon for the nav and its bell, badges and chips, a fact's marker (a
job, a hometown), locks, the feedback bubble and a button's play mark. The design system's additions (2026-11-11):
`clapper` (the dates meter), `arrowUpRight` (a link that leaves the site), `chevronLeft` (the way back) and `plus`
(the compact call to action). Emoji may still label a tool when the tool is part of the show itself (📸 Picture
this, 🔈 Listen, 🎬 the video of the night), always beside its words, never alone.

Emoji stay where they're **the show's voice, not the interface**: an award's or a format's own emoji, a
roleplay's icon, a reaction, anything a character writes. A new icon is a new name in `IconName` with its paths
in `PATHS`, drawn to the same grid. An icon is decorative (`aria-hidden`) because the words beside it carry the
meaning; pass `label` when it stands alone, and it becomes `role="img"` with that name.

## Accessibility standards

- **Landmarks:** `<header>`, `<nav aria-label="Primary">`, `<main id="main">`, `<footer>`. A **skip link**
  (`.skip-link`) jumps keyboard users past the header.
- **Focus:** every interactive element shows a `:focus-visible` ring; never remove focus styling without a
  replacement.
- **Motion:** `@media (prefers-reduced-motion: reduce)` neutralizes animation/transition for anyone who asks.
- **Contrast:** WCAG 2.2 AA: 4.5:1 for text, 3:1 for control edges and focus rings. The token table in Color is
  the palette; any new pairing must be checked before it ships.
- **Tap targets:** every button and link is at least 24px tall (WCAG 2.5.8). `.link-button` and the removable-chip × get that minimum from their own rules.
- **Live feedback:** status and error text inside a card sits in a `role="status"` region (`aria-live="polite"`), so a result is announced without a focus change. Errors add `.error`.
- **Images:** `Avatar` carries `role="img"` + an `aria-label` (or is `decorative` beside the name); a venue's
  photo has `alt=""` because the card's words say where it is; decorative gradients are CSS. An `Icon` is hidden
  unless it's given a `label`.
- **Hidden-but-spoken:** `.sr-only` for text assistive tech needs but the design doesn't show.

## Extending

1. Reach for a token (color, space, text, radius) before a literal; add a token rather than a one-off.
   `tests/css-tokens.test.ts` holds you to it: every literal hex colour, font size and corner in `app/**/*.css`
   is counted in `tests/css-tokens-baseline.json`, and a new one fails with its file and line. When you remove
   literals, lower the baseline (`UPDATE_CSS_BASELINE=1 npx vitest run tests/css-tokens.test.ts`) so they can't
   come back; never run it to let a new one in. On 2026-11-08: 267 hex, 136 font sizes, 16 radii; on 2026-11-09: 74,
   36 and 12 (the radii left are shaped on purpose: a bubble's tail, a sheet's top corners, the phone mockup).
2. New color? Define it on `:root` **and** under both dark-mode selectors.
3. New component? Give it a class here, make it work at phone width with the `--gutter`, and give it a
   `:focus-visible` state if it's interactive.
4. Keep `body` background explicit and the page free of horizontal scroll on a phone.
5. Run `npm run e2e:visual` (needs `CHROMIUM_PATH`). It opens every page at desktop and phone size in light and
   dark, as a spectator, an owner and a signed-in member, and fails on unstyled or short fields, a label and
   field sharing a line, tap targets under 24px, field text under 16px on a phone, light fields on the dark
   theme, sideways scroll, controls off the edge, broken images and console errors. Screenshots and a contact
   sheet land in `.data/visual/index.html`.
