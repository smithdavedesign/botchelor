# After Dark (the 18+ app)

> Load when: touching anything under `lib/adult/`, `app/after-dark/`, `app/api/after-dark/`, `app/api/admin/after-dark/` or `app/admin/after-dark/`; the After Dark host split; entitlement, age checks, the adult billing processors or After Dark tokens; Studio, Showcase, Step in (either one), the theater, pictures, clips and their moderation (Hive); the rollout switches. Skip for: the show's PG pages and Stripe (payments-and-money.md), the PG Companion (companion-and-chat.md), the shared text checks in general (safety-and-moderation.md).

## What it is
After Dark is the paid, consensual, fictional 18+ tier. It reuses the date engine and swaps the content-policy layer:
two fictional adults in a private scene (the theater), the viewer in a scene with one character (Step in), a private photo
Studio, Shorts, a Gallery and a creator Showcase. It runs as a second deployment of the same code on its own host
(`ad.botchelor.com`, `AFTER_DARK_ONLY=1`) against the same database, with media on Bunny. It is invite-only / admin-only
until payments are live: billing is built and off, and most pieces sit behind `adult_settings.rollout`.

## Where the code is

| Path | Role |
| --- | --- |
| [lib/after-dark-host.ts](../../lib/after-dark-host.ts) | `afterDarkOrigin`, `afterDarkOnly`, `afterDarkElsewhere`, `afterDarkPageMove`. Edge-safe, no deps; used by `proxy.ts`, `next.config.ts`, `app/Nav.tsx`. |
| [lib/adult/entitlement.ts](../../lib/adult/entitlement.ts) | `canAfterDark` (admin, or subscription + age check; reviewer, beta and taste passes), `paidUp`, `openEverywhere`. |
| [lib/adult/mode.ts](../../lib/adult/mode.ts) | `adultViewer` / `adultViewerFromCookies`: entitlement + `adultAvailable` + place rules + PIN lock. Every page and API asks this. `adultModel` (OpenRouter on reviewed hosts; Ollama with local `ADULT_MODE=1`). |
| [lib/adult/place.ts](../../lib/adult/place.ts), [lib/jurisdiction.ts](../../lib/jurisdiction.ts), [lib/adult/age-check.ts](../../lib/adult/age-check.ts) | Regional rules (`viewerAccess`, blocked places get not-found/451); Didit age check for UK, Australia, Brazil (off until set). |
| [lib/adult/billing.ts](../../lib/adult/billing.ts), `lib/adult/billing-ccbill.ts`, `-segpay.ts`, `-verotel.ts`, [lib/adult/tokens.ts](../../lib/adult/tokens.ts), [lib/adult/pricing.ts](../../lib/adult/pricing.ts), [lib/adult/usage.ts](../../lib/adult/usage.ts) | Orders and postbacks (`startCheckout`, `applyBillingEvent`, `subscriptionState`), After Dark's own tokens, prices, the monthly margin caps. Never Stripe. |
| [lib/adult/rollout.ts](../../lib/adult/rollout.ts), [lib/adult/door.ts](../../lib/adult/door.ts), [lib/adult/taste.ts](../../lib/adult/taste.ts), [lib/adult/invites.ts](../../lib/adult/invites.ts), [lib/adult/settings.ts](../../lib/adult/settings.ts) | `rolloutOn(cfg, piece, admin)` for `public_door`, `taste`, `make_more`, `phone_sheet`, `reader`, `narrated`, `companion`; the header door; free taste; invite beta; the one settings row (models, keys, moderation). |
| [lib/adult/check.ts](../../lib/adult/check.ts), [lib/adult/moderation.ts](../../lib/adult/moderation.ts), [lib/adult/hive-limit.ts](../../lib/adult/hive-limit.ts) | Output check before storing (`checkOutput`, `checkSet`): Hive child classifier + age question; configurable second checkers; circuit breaker. |
| [lib/adult/scenes.ts](../../lib/adult/scenes.ts), [lib/adult/guards.ts](../../lib/adult/guards.ts), [lib/adult/continuity.ts](../../lib/adult/continuity.ts), [lib/adult/director.ts](../../lib/adult/director.ts), [lib/adult/memory.ts](../../lib/adult/memory.ts) | Two-character scenes (`writeSceneStep`), name/alternation guards, moves, director tools, the PG note a night leaves for the show. |
| [lib/adult/media.ts](../../lib/adult/media.ts), [lib/adult/clips.ts](../../lib/adult/clips.ts), [lib/adult/shorts.ts](../../lib/adult/shorts.ts), [lib/adult/library.ts](../../lib/adult/library.ts), [lib/adult/voice-lines.ts](../../lib/adult/voice-lines.ts) | Pictures, baselines, clips, Shorts, the library, voiced lines. |
| [lib/adult/step-in.ts](../../lib/adult/step-in.ts) and `lib/adult/step-in-*.ts` | After Dark Step in: the viewer with one character, prose, its own small engine (`stepInViewer` = `adultViewer` + rollout `companion`). |
| [lib/adult/studio.ts](../../lib/adult/studio.ts), `lib/adult/studio-*.ts`, [lib/adult/shares.ts](../../lib/adult/shares.ts), [lib/adult/sfw-twin.ts](../../lib/adult/sfw-twin.ts) | The After Dark Studio: menu-driven shoots of your own character, identity/face reference, shares, SFW twin. |
| [lib/adult/characters.ts](../../lib/adult/characters.ts), [lib/adult/character-list.ts](../../lib/adult/character-list.ts), [lib/adult/agent-cast.ts](../../lib/adult/agent-cast.ts) | `eligibleIds`: season cast, agent cast (`after_dark_open`), the viewer's own characters switched in. |
| [lib/adult/discreet.ts](../../lib/adult/discreet.ts), [lib/adult/privacy.ts](../../lib/adult/privacy.ts), [lib/adult/person-columns.ts](../../lib/adult/person-columns.ts) | Blur, neutral titles, PIN lock; After Dark's part of the person-column registry. |
| [lib/showcase.ts](../../lib/showcase.ts), `lib/showcase-*.ts` | Creator showcase: owner-published posts; pg for all, suggestive signed-in, explicit admins only (`studio.showcase.explicit_open`). |
| Show-side twins | [lib/step-in.ts](../../lib/step-in.ts) + [lib/step-in-access.ts](../../lib/step-in-access.ts) + [app/step-in/](../../app/step-in/) (PG "Step into the date", open since 2026-11-15); [lib/studio/](../../lib/studio/) + [app/studio/](../../app/studio/) (PG Studio, Venice safe mode); [app/showcase/](../../app/showcase/). PG only; never import `lib/adult`. |
| Pages | [app/after-dark/](../../app/after-dark/): hub `page.tsx`, `[a]/[b]/` (theater `AfterDarkTheater.tsx`, `Reader.tsx`), `step-in/`, `studio/`, `characters/`, `gallery/`, `shorts/`, `showcase/`, `subscribe/`, `tokens/`, `account/`, `overnight/[id]`, `town/` (After Hours). |
| APIs | Public-facing: [app/api/after-dark/](../../app/api/after-dark/) `subscribe`, `taste`, `invite`, `tokens`, `verify`, `billing/{ccbill,segpay,verotel}` (postbacks), `preview/[id]`. Every scene/media/Studio/Step in action: [app/api/admin/after-dark/](../../app/api/admin/after-dark/) (the name is historical: subscribers use it, gated by `adultViewer`). |
| Jobs | `app/api/jobs/after-dark-daily`, `eval-after-dark`, `step-in-notes`, `showcase-check`, `faststart-backfill`. |

## How it works

**Host split.** Unset `AFTER_DARK_ORIGIN`: nothing changes (`tests/after-dark-host.test.ts`). Set on both apps: the
show redirects After Dark pages (`proxy.ts`) and APIs (`next.config.ts` redirects; middleware never runs on `/api`) to
the AD host; the AD host (`AFTER_DARK_ONLY=1`) serves After Dark, the 18+ gate, sign-in hop and its APIs, sends the rest
to the show, and sends `x-robots-tag: noindex`. Both read the vars at build time too ("Build and run" on DigitalOcean).

**Every request:**
```
18+ gate cookie (proxy.ts; every /after-dark page is gated)
-> adultViewer: canAfterDark (admin | active/cancelled-in-period subscription + age_verified | reviewer | beta | taste)
   -> adultAvailable (settings on + key) -> viewerAccess (place: blocked = same 404 as a stranger)
   -> PIN lock -> declaredMinor closes it for everyone, admins too
-> rolloutOn(piece) for gated pieces -> action -> usage caps (lib/adult/usage.ts) -> price/tokens
```
A no is a real 404, also before a loading screen (`app/NotFoundBeforeLoading.tsx`, `tests/after-dark-pair-404.test.ts`).

**Billing.** `/after-dark/subscribe` (signed in, two boxes: 18+ and renewal) → `POST /api/after-dark/subscribe` records the
self-declaration and opens `adult_billing_orders` → processor checkout with the order id → postbacks to
`app/api/after-dark/billing/<processor>` → `applyBillingEvent` updates `adult_entitlements` (applied once per
transaction; chargeback/refund lapses and flags the account). A processor is on only when all its env settings exist;
none set means routes 404 and the page shows the waitlist.

**Pictures and clips.** `makePicture` / `startClip` draw (Venice, fal, Replicate backup) → `checkOutput` (Hive
`yes_child_present` on any frame, plus "is everyone clearly an adult?" held to `ADULTS`) → only then store (Bunny via
`lib/object-store.ts`) and serve. Fails closed: no key, error, unreadable answer, or the breaker open means nothing is
drawn or kept. Text: every line and steer goes through `checkAdultText` (`lib/safety.ts`).

**What reaches the show.** Nothing directly. A filed night leaves one PG note per character (`lib/adult/memory.ts`,
held to `checkShowText`); a continued overnight date sends back only ids and a time (`lib/overnight.ts`).

## Rules and invariants
- **`canAfterDark` server-side on every action** (page, API, MCP tool, generation), not only when a switch flips.
  Admin test mode stays a separate path.
- **Never another person's character.** Cast is the season's house cast, the agent cast and the viewer's own switched-in
  characters (`eligibleIds`; private ones refused in `peopleOf`).
- **Never Stripe** for anything adult: `lib/payments.ts` and the Stripe webhooks stay untouched.
- **Output checked before it is stored, fail closed.** Self-serve Hive lacks the CSAM classifier and caps 100/day; add
  the Enterprise classifier before anyone but the admin uses media.
- **The show does not read After Dark:** non-AD files importing `lib/adult` or AD pages are pinned in
  `tests/adult-imports-baseline.json` (`tests/adult-imports.test.ts`). A new import fails until justified. AD data lives in
  `adult_*` tables only.
- **English only:** `checkAdultText` refuses other languages (reason `language`) and short age/school phrases abroad
  (`lib/age-abroad.ts`, `tests/age-abroad.test.ts`). AD pages are in `ENGLISH_ONLY` (`scripts/i18n-untranslated.ts`):
  no `t()` catalogs needed there.
- **Under-18 statements close everything** (`lib/minor-flags.ts`) until an admin clears it on /admin/reports.
- **Don't open Step in (rollout `companion`) or the taste** before the processors are told (one-to-one mode, no trial).
- **Postbacks store no card data, names, emails or IPs** (`adult_billing_events`). Account delete keeps orders with
  `user_id` cleared (`AFTER_DARK_UNLINKED` in `lib/account.ts`).
- **Showcase:** nothing is public unless its owner publishes it; a pair with someone else's character waits for that
  owner's OK.
- **Discreet emails:** subject "Your Botchelor subscription", nothing naming the content. California renewal rules
  (second box, confirmation, yearly reminder, online cancel) are in `lib/adult/billing.ts`.
- New tables with a person's id go in `lib/adult/person-columns.ts` and the export/delete.

## Tests and checks
- Unit: `npx vitest run --maxWorkers=1 tests/after-dark-*.test.ts` (190+ files; pick by area: `after-dark-billing`,
  `after-dark-billing-ccbill`, `after-dark-host`, `after-dark-rollout`, `after-dark-taste`, `after-dark-invites`,
  `after-dark-moderation`, `after-dark-step-in*`, `after-dark-studio*`, `after-dark-theater`, `after-dark-pricing`,
  `after-dark-usage`, `after-dark-age-check`, `after-dark-pair-404`), plus `adult-imports`, `hive-limit`,
  `hive-check-retry`, `discreet`, `age-abroad`, `age-words`, `showcase*`, `step-in*`, `studio*`.
- Browser (stub model, no keys): `npm run e2e:after-dark-all`; weekly in `.github/workflows/browser-suites.yml`
  (matrix after-dark, after-dark-scene, after-dark-theater, studio), not a required check; a red run opens an issue.
- Sim and screenshots: `npm run sim:after-dark`, `npm run screenshots:after-dark*`.

## Gotchas
- `/api/admin/after-dark/*` is not admin-only; check the route's viewer call (`adultViewer`, `stepInViewer`,
  `signedInAdmin`) before assuming who can reach it.
- Two different "Step in"s and two Studios: `lib/step-in.ts` / `lib/studio/` are PG show features; `lib/adult/step-in.ts`
  / `lib/adult/studio.ts` are After Dark. Keep them apart (the adult-imports baseline enforces it).
- The 18+ gate lets bots through by user agent; that is load-bearing for SEO, don't change it (docs/show-style.md).
- Hive answered 429 even to single requests from 2026-10-23; the breaker pauses all media after two failed checks.
- Admin bypass `openEverywhere` also covers the processor reviewer pass (CCBill reviews from Arizona, a blocked place).
- `docs/after-dark.md` is 5,000 lines of dated notes, newest last; early sections (Vercel, Segpay-first) are partly
  superseded. Trust the code and the status table at its top.
- `lib/adult/scenes.ts` (3,800 lines) and `lib/adult/studio.ts` (2,200) are large; find the function by name.

## Related docs
- Agents: [architecture.md](architecture.md), [safety-and-moderation.md](safety-and-moderation.md),
  [payments-and-money.md](payments-and-money.md), [ai-and-media.md](ai-and-media.md), [hosting-and-ops.md](hosting-and-ops.md),
  [companion-and-chat.md](companion-and-chat.md), [episode-engine.md](episode-engine.md), [i18n.md](i18n.md).
- Human: [../after-dark.md](../after-dark.md), [../after-dark-hosting.md](../after-dark-hosting.md),
  [../after-dark-costs.md](../after-dark-costs.md), [../after-dark-legal-review.md](../after-dark-legal-review.md),
  [../after-dark-processor-application.md](../after-dark-processor-application.md), [../PRDs/studio.md](../PRDs/studio.md),
  [../PRDs/after-dark.md](../PRDs/after-dark.md), [../PRDs/showcase.md](../PRDs/showcase.md),
  [../step-into-the-date.md](../step-into-the-date.md).
