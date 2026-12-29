# Growth and SEO

> Load when: page metadata, sitemaps, robots, redirects, `/llms.txt`, IndexNow, RSS, landing pages (`/tools`,
> `/alternatives`, `/guides`, `/ship`, `/meet`, `/quiz`), analytics and consent, the engagement log, funnel beacons,
> `data-track`/`data-share`, the Sunday newsletter, Discord posts or the Discord app, clips and marketing.
> Skip for: share-image drawing rules (frontend-and-design.md), MCP tool design (mcp-and-agents.md), the edge cache
> itself (hosting-and-ops.md).

## What it is

How Botchelor gets found and measured. Search and AI crawlers get canonical metadata, JSON-LD, sitemaps, robots rules,
IndexNow pings and an honest agent front door (`/llms.txt`). Visits are measured by our own engagement log
(`web_events`), GA4 behind Consent Mode v2, RepoHQ's three-event funnel, and cookieless landing counts. Outreach is a
PG weekly email, Discord posts from the hourly job, a Discord companion app, and daily clips posted by an off-repo
marketing loop on the owner's Mac. Note: `lib/social/` is the characters' relationship graph, not social posting.

## Where the code is

| Path | What |
|---|---|
| `lib/seo.ts` | `pageMetadata()` (title, description, canonical, OG/Twitter, card), `fitDescription`/`DESCRIPTION_MAX` (155), `staticSitemap`, `contentSitemap`/`cachedContentSitemap`, `indexableCharacterSql`, JSON-LD builders (`siteJsonLd`, `characterJsonLd`, `breadcrumbJsonLd`, `itemListJsonLd`, `episodeVideosJsonLd`) |
| `app/sitemap.ts`, `app/robots.ts`, `lib/bots.ts` | Sitemap (request time, never fails), robots (named AI crawlers welcome, `RSC_PREFETCH` disallowed), bot detection |
| `app/layout.tsx`, `app/JsonLd.tsx`, `app/opengraph-image.tsx` | Root metadata, site JSON-LD, default card |
| `lib/indexnow.ts`, `lib/landing-changes.ts`, `app/indexnow-key.txt` | IndexNow from the daily job's growth part; `LANDING_CHANGES` lists rewritten static pages by date |
| `lib/site-redirects.ts`, `next.config.ts` | Show-word redirects (307), folded index pages, season moves (308) |
| `proxy.ts`, `app/api/auth/carry` | One canonical host (www → botchelor.com with identity carried), landing logging, gate exemptions for `/tools`, `/ship`, `/alternatives`, `/guides` |
| `app/llms.txt`, `app/llms-full.txt`, `app/.well-known/mcp.json`, `lib/agents.ts`, `lib/agents-live.ts` | Agent front door |
| `app/feed.xml/route.ts`, `lib/rss.ts` | RSS of the newest aired dates (teasers, never endings) |
| `app/tools/*`, `lib/tools.ts`, `lib/relationship-chart/*` ([relationship-chart.md](../relationship-chart.md)), `app/alternatives/*`, `lib/alternative-apps.ts`, `app/guides/save-character-ai`, `lib/cai-guide.ts`, `app/ship/*`, `app/ai-dating-show`, `app/quiz` | Search landings and free tools |
| `app/meet/*`, `lib/meet-door.ts`, `app/text/[who]` | Short addresses printed on clips, tagged redirects |
| `lib/consent.ts`, `app/ConsentBanner.tsx`, `app/GoogleTagsOnConsent.tsx`, `lib/tracking.ts`, `lib/ga-guard.ts` | Consent Mode v2 and which tags render (`NEXT_PUBLIC_GA_ID`, `NEXT_PUBLIC_GTM_ID`, verification tokens) |
| `app/engagement.ts`, `app/EngagementBeacon.tsx`, `app/api/e/route.ts`, `lib/engagement.ts`, `lib/event-name.ts` | Engagement beacon → `web_events`; sources list `SOURCES` |
| `app/conversion.ts` | GA4/GTM conversion events (small enums only) |
| `app/funnel.ts`, `app/FunnelBeacon.tsx` | RepoHQ funnel: `visit`, `activate`, `checkout` |
| `lib/landing.ts`, `lib/landing-counts.ts`, `app/EdgeLanding.tsx`, `app/api/landing/route.ts` | Pre-consent landing lines and `landing_counts` |
| `lib/analytics.ts` `track()` | Server `{"log":"analytics"}` lines (agent funnel events, costs) |
| `lib/insights.ts`, `app/admin/analytics/*`, `lib/metrics-digest.ts` | Admin dashboard and the daily morning numbers |
| `lib/newsletter.ts`, `lib/newsletter-issue.ts`, `app/api/newsletter/*`, `app/newsletter/*`, `lib/email.ts` | Sunday letter (Resend), double opt-in, sends from the lobby job |
| `lib/discord.ts`, `lib/discord-posts.ts` | Posts to the show's Discord webhooks from the lobby job |
| `lib/discord-app.ts`, `lib/discord-gateway.ts`, `lib/discord-api.ts`, `lib/companion-relay.ts`, `app/api/companion/discord/*` | Companions in Discord DMs |
| `app/marketing/page.tsx`, `app/api/admin/marketing/route.ts`, `lib/public-marketing.ts` | Public marketing page fed by the loop's log (`cleanFeed`) |
| `scripts/clips/*` | Daily clip, weekly recap, post kits (run by launchd on the Mac) |

## How it works

**Metadata.** Every public page calls `pageMetadata()`: a page that sets `openGraph` replaces the root layout's whole
block, card included. Descriptions pass through `fitDescription`. Personal pages (`/account`, `/admin`, edit pages,
`/gate`) are `noindex`. Metadata strings are `msg()`-wrapped for i18n.

**Indexing.** A character is indexable only once public and on this season's cast or in a publicly aired date
(`indexableCharacterSql`, 2026-11-19); otherwise its page is `noindex` and absent from sitemap and IndexNow. Episodes:
public, aired, unhidden. Couples need `SITEMAP_MIN_COUPLE_DATES` (2). The content sitemap is cached an hour per server.

**IndexNow.** The daily job's `growth` part calls `submitIndexNow`: last day's newly public episodes, characters whose
date aired, couples, finished seasons, plus `LANDING_CHANGES` entries in their window. Production only, needs
`INDEXNOW_KEY`.

**Consent.** `placeFromEdge` (Cloudflare country) decides: EEA, UK, CH or unknown start denied with a banner; others
granted. The `bz_consent` cookie lasts a year. Ad storage is always denied. The engagement log and the funnel follow
the same choice. Landing counts need no consent (numbers only, no id).

**Engagement.** The beacon queues page views, scroll, clicks (`data-track` names, hyphens stored as underscores),
conversions and `share_click` (`data-share`), batched to `/api/e`. Our own traffic is excluded in reports
(`lib/our-traffic.ts`). The owner marks a browser with `?repohq-notrack=1`.

**Newsletter.** Sign-up always answers `201 {ok:true}` (no enumeration), confirmation sent in `after()`, button-click
confirm and unsubscribe, `List-Unsubscribe` headers. The lobby job builds one letter per ISO week after Sunday's reveal
and sends in claimed batches (`newsletter_sends`) under `NEWSLETTER_DAILY_CAP` and `EMAIL_DAILY_CAP`. Nothing goes out
without `RESEND_API_KEY` and `NEWSLETTER_POSTAL_ADDRESS`; never on After Dark's host. Bounces are polled, not webhooked.

**Discord.** Posts: `postDueDiscord` from the lobby, each with a once-only claim, only what a signed-out visitor sees.
Companion app: off until `DISCORD_APP_TOKEN` and `DISCORD_APP_SECRET`; a gateway WebSocket opened in
`instrumentation.ts`; every line goes through `lib/companion-relay.ts` (the site's checks in the site's order).

**Marketing loop.** Off-repo (`~/idea-factory/bin/idea-market.js`, every 30 min on the Mac). It posts, then syncs its
log to `POST /api/admin/marketing` every 3 hours; the site stores one cleaned row in `marketing_feed`.

## Rules and invariants

- Agent-facing text is visible and true: no hidden text, cloaking or instructions that pull an agent off its user's task.
- JSON-LD and feeds carry public fields only: never soul, dealbreakers, memory, endings (RSS is teasers).
- Every marketing post says one person built it with AI tools and that the characters are AI fiction; never asks for
  votes, never DMs, never puts After Dark in PG spaces, follows each community's self-promotion rules first.
- The public marketing page shows no visitor counts, removed posts or Reddit community names; private calendar notes
  never leave the loop (`cleanFeed`, `tests/public-marketing.test.ts`).
- `/alternatives` facts come only from each app's own site, linked and dated; no logos, ratings, rankings or "best";
  alphabetical; `until` dates hide stale facts (`lib/alternative-apps.ts`; `ALTERNATIVES_LIST=0` reverts).
- Conversion props are small enums, never names, ids or typed text (`app/conversion.ts`).
- No revenue on `/admin/analytics`; Stripe is the record.
- `data-track` names must survive `eventName` without collisions (`tests/event-names.test.ts`); every share control
  carries `data-share` (`tests/landing-and-shares.test.ts`).
- Newsletter and Discord content is PG and public only (`tests/newsletter.test.ts`, `tests/discord.test.ts`,
  `tests/discord-app.test.ts`).
- Don't add a GA4 tag in GTM (double counting); GA4 loads from gtag directly.
- A sitemap must never fail: static pages go out if the DB is down (`app/sitemap.ts`).
- Spend nothing: paid directory slots and ads are the owner's call.

## Tests and checks

```
npx vitest run --maxWorkers=1 tests/seo-plumbing.test.ts tests/seo-crawl.test.ts tests/seo-titles.test.ts \
  tests/seo-locale.test.ts tests/seo-tracking.test.ts tests/sitemap-quality.test.ts tests/sitemap-lastmod.test.ts \
  tests/search-landings.test.ts tests/bots.test.ts tests/consent.test.ts tests/engagement.test.ts \
  tests/engagement-keys.test.ts tests/event-names.test.ts tests/landing-counts.test.ts tests/landing-and-shares.test.ts \
  tests/funnel.test.ts tests/agent-funnel.test.ts tests/newsletter.test.ts tests/discord.test.ts \
  tests/discord-app.test.ts tests/discord-gateway.test.ts tests/public-marketing.test.ts tests/insights.test.ts
npm run check:launch     # rendered HTML: titles, descriptions, OG tags (scripts/check-launch.mjs)
```

## Gotchas

- Until 2026-11-16, 123 of 129 hyphenated `data-track` names were silently dropped; no history before that day.
- Googlebot spent half its crawl on `?_rsc=` prefetches until robots disallowed `RSC_PREFETCH` (2026-11-19).
- Thousands of thin character pages read as scaled content; that is why characters wait to air before indexing.
- The engagement log waits for consent, so EEA visitors who never click Allow appear only in landing counts.
- Edge-cached hits never reach `proxy.ts`; those pages count landings from the browser (`EdgeLanding`), so do not
  also count them in the proxy.
- Character.AI dated facts and the save guide hide themselves (`until` 2027-02-19, `CAI_CLOSING_UNTIL` 2027-01-08).
  Re-check sources before `ALTERNATIVES_FRESH_DAYS` (45) runs out and move `ALTERNATIVE_APPS_CHECKED`.
- TikTok uploads paused since 2026-11-23 (they stopped reaching anyone); clips go up by hand.
- The newsletter caps limit one letter to about 180 confirmed addresses on Resend's free plan.
- `lib/telegram.ts` has its own copy of the relay checks; `lib/companion-relay.ts` is the shared one.
- `/tools`, `/ship`, `/alternatives` and `/guides` skip the 18+ gate; pages they link to still meet it.
- In the Google Play app nothing may sell (see frontend-and-design.md); a new promo link to a paid page needs
  `<NotInStoreApp>`.

## Related docs

- Agent docs: frontend-and-design.md (OG drawing, share-picture purity, store app), hosting-and-ops.md (daily growth
  part, edge cache, Cloudflare), i18n.md (language URLs, `msg()` for metadata), mcp-and-agents.md (agent funnel,
  registry), companion-and-chat.md (Discord/Telegram companions), show-and-seasons.md (what the letter and posts report),
  accounts-and-auth.md (email preferences), payments-and-money.md.
- Human docs: [seo-and-tracking.md](../seo-and-tracking.md), [analytics.md](../analytics.md),
  [marketing.md](../marketing.md), [newsletter.md](../newsletter.md), [discord.md](../discord.md),
  [discord-app.md](../discord-app.md), [launch-kit.md](../launch-kit.md), [clips/](../clips/),
  [../../GROWTH.md](../../GROWTH.md).
