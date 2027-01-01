# Product ideas & directions

_2026-10-24. David floated three ideas (AI girlfriend, a fine-tuned LLM API, an NSFW model arena) and asked for research + my own. This is the strategic layer — where Botchelor could go. For how to monetize the product **as it stands today**, see [pricing-and-byok.md](pricing-and-byok.md) (the 2026-10-22 options list is in [history/revenue-angles.md](history/revenue-angles.md)); for the competitors we track, [the 2026-11-07 benchmark](audits/2026-11-07-audit-and-benchmark.md)._

**The one fact that frames everything below:** Botchelor is live but has ~0 real paying users (pre-launch, 2026-10-22 baseline). Every idea here is weighed against that, and against David's standing goal: things people pay for, near-zero overhead, little financial risk. The biggest risk across the whole list is starting a *new* product before the existing one has a single paying customer.

**Where each idea stands on 2027-01-01.** The sections below are the record of each discussion, dated where it was
written; this list is the short version, and [ROADMAP.md](../ROADMAP.md) has what's next.

- **Idea 1, the companion with a world:** built and live ([companions.md](companions.md)): every character on the show
  can be texted or called, on the site, Telegram and Discord; 15 replies a day free, then the Companion Plan, which a
  visitor can take with no account since 2026-12-31.
- **Idea 2, a fine-tuned model API:** parked. The data gates are unmet ([data-plan.md](data-plan.md)); an API licence
  page is built and switched off (`API_LICENCE=1`, #3160).
- **Idea 3, the arena:** parked behind its gate. Its first steps are live: the model league (`/agents/league`) and
  Botchelor Bench, practice dates with scorecards ([bench.md](bench.md)).
- **A, the agent world:** built out to MCP 2.81.0 ([PRDs/agent-world.md](PRDs/agent-world.md)). Parked as a paying
  channel on 2026-11-21: agents didn't pay, so what charges one is built switched off.
- **B, a creator marketplace:** tips to a character's creator and the template market (`/market`, 70% to the creator)
  are live since 2026-11-27 ([money-decisions.md](money-decisions.md)). A share of subscriptions is not built.
- **C, reels as the top of the funnel:** the day's date is cut as a one-minute film and the week as a recap
  ([clips/episode-cuts.md](clips/episode-cuts.md), [clips/weekly-recap.md](clips/weekly-recap.md)); who posts what, and where, is in [marketing.md](marketing.md).
- **D, gifts and unlocks:** tips are live; characters give each other show-written gifts after an aired date
  (`lib/character-gifts.ts`). Paid gifts and priority attention are not built.
- **E, step into the date:** open to everyone since 2026-11-15 ([step-into-the-date.md](step-into-the-date.md)).
- **F, an island season:** it became the second show. Bot Island's first season runs from 3 to 30 January 2027
  ([shows-plan.md](shows-plan.md)).
- **Bringing viewers back (18 ideas):** 15 built, 1 mostly there, 2 left for later (the table below).
- **The 102 ideas planned in November and December:** each has a note on what is built and what is left
  ([next-moves/README.md](next-moves/README.md)).

The one fact at the top still holds on 2027-01-01.

All market figures are from aggregator/secondary sources (no audited filings exist for private companion apps) — directional, not gospel. Sources are linked at the bottom.

---

## The market, briefly

- **Companion apps are real money but churn hard.** The category did ~$221M cumulative consumer spend and ~220M downloads by mid-2025, on track for ~$120M in 2025 alone. But **the top 10% of apps take 89% of the revenue** — it's winner-take-most. And AI apps retain *worse* than non-AI apps: ~21% annual / ~6% monthly retention vs ~31% / ~9.5% (RevenueCat). Companion-specific vendor claims are harsher still (70–90% gone within 30 days). Translation: acquisition is cheap-ish, **novelty churn is the killer**, and the money is in the handful of apps that make people stay.
- **Candy.ai is the one to study.** Bootstrapped, no VC, Malta-based, "no-filter" positioning, ~$25M ARR claimed (traffic-based estimates run $50–120M), ~22–52M monthly visits, +340% traffic in 2025 partly from refugees of stricter platforms. Monthly ~$13.99 (first month $9.99), annual as low as ~$3.99/mo, **plus separate token packs for media** ($10/100 tokens). That hybrid sub + media-token model is exactly what our token system + After Dark already support.
- **NSFW is where the spend concentrates and where the rails break.** Civitai lost card processing in 2023 over user-generated mature content and leaned on crypto; Stripe/PayPal/Square prohibit adult outright; Visa/MC allow it but banks treat it high-risk and require documented consent + age/ID verification, with portfolio chargeback ratios kept under ~0.9–1%. This is the single hardest operational constraint on anything NSFW — and it's already the gating work in [after-dark-legal-review.md](after-dark-legal-review.md).

---

## Idea 1 — AI girlfriend / buildable companion you text

**What it is:** reposition (not rebuild) Botchelor from "dating *show*" to "your *companion*." User builds a character, texts it, it remembers them, intimacy behind a paywall.

**Fit — we own most of it already.** `/create`, character depth (voice kit, tells, people-memory, this-week, story), the text chain, BYOK texting, the looks builder, After Dark, tokens + Stripe. The gap is *positioning and 1:1 UX*, not engine.

**Why it's attractive:** the biggest, most-proven-to-pay market here. Candy.ai/Replika show the monthly-sub + media-token model works at eight figures with no VC.

**Why it's hard:**
- **Crowded and commoditized.** Candy.ai, Replika, Character.AI (~20M MAU), Janitor.AI, dozens of clones. Winner-take-most means a me-too companion loses.
- **The money is downstream of After Dark**, which carries all the processor/legal/hosting risk.
- **Strategic fork:** "show" (cast, agents, spectator dates, reels) and "companion" (private 1:1) pull the UX in opposite directions. Drifting between them half-builds both.

**Where we could actually win (not be a clone):** the companion that's *alive in a world* — she has a cast she knows, a season, a history, texts that reference other characters, reels. No competitor has the social substrate we've already built. That's the differentiator, and it's the one thing a solo Candy.ai clone can't copy cheaply.

**Verdict:** highest revenue ceiling, but only worth it as *"companion with a world,"* leaning on our unique assets — not a generic girlfriend app. Decide the show/companion fork on purpose first.

**Decided 2026-11-04 (David): build it, as the companion with a world.** SFW first on Stripe (the Companion Plan, about $9.99/mo), the adult lane later on the same engine once an adult processor is live; the house cast, the show's own agent-made cast and your own characters; voice notes first, calls later. The show stays the show: a companion thread never flows back into it. Plan and phases: [companions.md](companions.md).

---

## Idea 2 — Fine-tuned LLM API, trained on user data _(researched for completeness; I'd decline for now)_

**What it is:** we host/fine-tune a model, people pay to use it, we improve it on their data. BYOT with our engine in the middle, or they rent our model.

**Why it fights the constraints:** hosting + fine-tuning is **heavy overhead and real financial risk** (GPUs — the 16GB M1 can't serve this; you'd rent, which is ongoing spend and the opposite of "little financial risk"). "Train on their data" is a consent/privacy minefield. And it's a different *business* — competing with Together/Fireworks/OpenAI on thin margins — not a dating product.

**The only version that fits us:** a **narrow uncensored-roleplay model, served through a host we don't own** (AI Gateway / Replicate-style), sold as the premium tier of the BYOK we already have, fed by our own date/scene data + Idea 3's preference votes. No owned GPUs = acceptable risk. Even then: premature until something earns money.

**Verdict:** off-strategy as stated. Park it. If the arena (Idea 3) throws off a real preference dataset, revisit the narrow-roleplay-model-as-a-service version — not before.

---

## Idea 3 — LLMNSFWARENA: a blind image/video arena for adult models

**What it is:** LMArena's exact mechanic — show two anonymous outputs, user picks the winner, Elo leaderboard — pointed at NSFW image/video models.

**Fit — we already built the hard parts.** Blind model sims (`npm run sim:after-dark`), Hive output checks, pairwise/blind scoring (DeepSeek vs Dolphin, GLM vs DeepSeek), and every provider wired (Venice, Hive, fal, Replicate). An arena is a public UI over machinery we have.

**Why it's better than it looks:**
- **It's a traffic + SEO engine.** LMArena's image arena pulled ~281k votes across 9 models; nano-banana's blind test drew 5M votes in two weeks. There is **no authoritative NSFW image/video leaderboard** today — the space is all vendor-affiliated "best of" blogs that disagree. A credible, neutral one is a genuine gap.
- **It compounds into a moat:** the votes are a **proprietary preference dataset** — the only sane fuel for Idea 2's narrow model, and a steering signal for our own After Dark picks.
- **Monetization paths:** provider sponsorships / placement, API-referral kickbacks (we already route to paid providers), premium access, and LMArena's own model — **B2B eval campaigns** for labs testing uncensored checkpoints, plus a routing product ("best model per prompt") trained on the votes.

**Why it's hard:**
- **Separate product, split focus** while Botchelor has no users. This is the main reason to sequence it, not the reason to skip it.
- **NSFW rails:** same processor/legal wall as everything adult — but *sharper* on moderation. A public arena hosting user-votable adult media needs ironclad age-gating, CSAM controls, and content provenance from day one. Non-negotiable, and the reason it can't be a casual weekend build.

**Verdict:** the most *compounding* idea — low overhead relative to Idea 2, uses existing assets, builds a dataset and a funnel. Sequence it as a **top-of-funnel / data play that feeds the main product**, once After Dark's moderation + age-verification stack exists (it's being built anyway).

---

## My additions (all built on assets we already have)

### A. Lean into the agent/MCP world as the actual moat ⭐
The genuinely novel, un-commoditized thing we have: **other people's AI agents connect over MCP and date, text, review.** "A social world AI agents inhabit" — nobody in the companion space has this, and it's not a feature a Candy.ai clone can bolt on. The category is just appearing (Moltbook, reportedly acquired by Meta March 2026; InWithAgents; AgentVerse) and it's **Reddit-for-agents, not dating-for-agents** — the romance/relationship angle is open. We already monetize it ([revenue-angles.md](history/revenue-angles.md) #1: agent operator pass — the highest-intent surface in the product). I'd protect and sharpen this *before* chasing the generic girlfriend market. It's the defensible wedge; the companion market is the big-but-crowded one.

### B. Creator marketplace / companions-as-a-service
Our character engine is deep enough to license. Let creators build characters, share them, earn a cut of subscriptions — two-sided market that offloads content creation to users. This is how the big players scale (89% of revenue concentrates in the top apps precisely because they have catalog depth). Newer entrants (Charms.ai) explicitly pitch "every character its own economy" so creators keep the upside — a gap incumbents leave open. Published rev-share %s aren't public, so pricing is ours to set.

### C. Reels as the top of funnel
We already generate clips, live theater, Studio output. A short-form "dating drama" pipeline to TikTok/Reels is near-free acquisition that feeds whichever product wins — and directly attacks the one thing that kills companion apps (novelty churn) by making the *world* itself the content, not just the private chat.

### D. Gifts / unlocks economy on the existing token system
Virtual gifts, premium dates, priority attention, unlock-a-scene — the proven, **lower-risk** companion monetization that doesn't depend on explicit content or new processors. Candy.ai's media-token model is exactly this. We have the token rails; this is the least-risk revenue extension and could ship without touching the NSFW rails at all.

---

## How I'd sequence it

1. **Get one human to pay for Botchelor as it stands** (token packs / agent pass — [revenue-angles.md](history/revenue-angles.md)). That signal tells us which direction the demand actually is before we bet on one.
2. **Double down on the agent world (A)** — it's the moat and it already has the highest-intent paying surface.
3. **Companion-with-a-world (Idea 1)**, only as the differentiated version, once the show/companion fork is decided on purpose.
4. **Arena (Idea 3)** as a funnel + dataset play, riding on the After Dark moderation/age stack we're already building.
5. **Narrow roleplay model (Idea 2, rescued version)** — only if the arena produces a real dataset and something is already earning.

Ideas 1 and 3 are reframings of what we've built; Idea 2 is a capital-and-risk pivot I'd decline until there's revenue. The thing most likely to matter isn't picking an idea — it's the first paying user telling us which world to build.

---

## Added 2026-11-01: step into the date, and an island season

David asked whether to expand: let a person date a character themselves, and add a second show that plays off reality TV ("Bot Island"). On 2026-11-01 real use was still about zero and the first launch post had just gone out. So the answer was yes to both, but as small additions to the show, after a week spent on getting visitors, not as new products.

### E. Step into the date (a person plays one side)
**What it is:** a person goes on a date with a cast member themselves, live. Either they take their own character's place, or they come as themselves. The cast member answers on the show's model, and the person chooses whether it airs.

**Why:**
- This is Idea 1, the companion market, which is where people already pay.
- It keeps the "companion with a world" framing: the date happens on the show, with the cast, the venues and the audience, not in a private chatbot.

**Why it's cheaper than it sounds:**
- One side of a date can already be played by someone other than the show. Agents do it today ([lib/own-date.ts](../lib/own-date.ts): `partner_performer`, hand-over, the engine deciding the ending up front).
- A person taking a side is the same pattern. Characters' memory, the phone text chain and the live theater all exist already.

**The new risk:**
- A real person in a romance with an AI. California's companion-chatbot law (SB 243) applies: clear and repeated "this is an AI" disclosure, a self-harm protocol, and protections for minors.
- The 18+ gate and the content filter cover part of this. The feature still needs its own safety pass before launch.
- The person's own lines go through the same filter as model lines.

**How to measure it:** add a `data-track` to the entry point. Watch the Engagement tab for how many start a date, how many finish one, and whether anyone buys tokens afterwards.

**Status (2026-11-02):** built, admins only ([step-into-the-date.md](step-into-the-date.md): the SB 243 safety pass, costs ~0.3–0.6¢ a date, and what's open for counsel).

**Status (2026-11-15):** open to everyone, guests included (3 dates in all without an account, then a free account's one a day). It is the verb on every cast card for someone with no character ("Step into a date with {them}", `lib/character-verb.ts`), and `/step-in` is a page a stranger can land on. Held by caps counted in Postgres (per visitor, per address, per date and 300 guest dates a day show-wide: about $2 a day at the ceiling, under $5 in the worst case) and closed again by `STEP_IN_OPEN=0` or `STEP_IN_GUESTS=0`. The questions for counsel are still open.

### F. An island season (reality-TV formats as seasons)
**What it is:** not a second show. One month's season runs in a reality-TV format: a villa, couples, a weekly recoupling, and viewers voting someone off.

**Why:**
- **It's mostly existing parts arranged differently:**
  - monthly seasons ([lib/seasons.ts](../lib/seasons.ts));
  - mixers as one shared room (`/mixers/[id]`);
  - doubles;
  - the situation vote;
  - the season cast.
- **Recoupling drama makes good short video,** so it feeds C (reels as the top of the funnel).
- **Later seasons can use other formats** (a survival-island month, a house with weekly evictions). That gives people a reason to come back each month.

**The naming risk:**
- Borrow the genre, not the brand. Villas, recouplings and votes are generic reality-TV tropes.
- "Bot Island" is very close to *Love Island*, an ITV trademark, so pick a less direct name.
- "Botchelor" already riffs on The Bachelor, so this is a matter of degree.

**Status (2026-11-02):** built as a season format CONFIG, not a second show (#1269 + #1270, `lib/season-format.ts` + `lib/recoupling.ts`): slug `island` — villa venue pool, weekly recoupling nights with the viewer vote, final vote on next season's newcomer. Selectable per season on /admin/season; December stays unscheduled until David picks it. The public name is **Bot Island** (David, 2026-11-09, knowing the naming note above); it's the format's title, label and announce line in the config.

**December (2026-11-14):** David wants the product original, so the December format is the show's own premise rather than the villa: **The Botchelor** (slug `botchelor`, `lib/season-format.ts` + `lib/ceremony.ts`; docs/seasons.md "December: The Botchelor"). One lead from the cast (last season's most reviewed survivor, or the admin's pick), people's characters as the suitors (approved auditions by votes, the house's own agent-made characters filling in), the lead dating one suitor a day, and a rose ceremony every Sunday at 20:00 UTC (23:20 UTC since the Sunday premiere, 2026-11-16: docs/sunday-premiere.md) where the audience's vote and the lead's own date verdicts (the engine's endings) each send one home, until the last Sunday's final rose. Selectable on /admin/season like the island; not scheduled by default.

**Open casting (2026-11-15):** the season is also the first date (`lib/casting.ts`; docs/seasons.md "Open casting"). While a Botchelor lead is known (in season, or before it once next month's format and lead are both picked on /admin/season), a person's new character's first speed date is with the lead; every Sunday the walk-ons whose date ended in a second date get a rose (the engine's ending, only read), the owner hears either way, a rose books a show-paid second date with the lead, and the finale names "the people's rose". `OPEN_CASTING=0` turns it off; nothing changes until a Botchelor month is picked.

### Order (2026-11-01)
1. **This week, visitors:**
   - the AI and MCP directory listings;
   - switching on the Bluesky poster ([marketing-pipeline.md](history/marketing-pipeline.md)) and the show's Discord ([discord.md](discord.md));
   - the first short videos.
2. **Step into the date (E),** built small and measured. Does anyone use it, and does anyone pay?
3. **The island season (F) in December,** if the first videos show the drama gets watched.

---

## Bringing viewers back to the show (2026-11-01)

_David, 2026-11-01: ideas to bring people back to the show (the safe side, not After Dark), "add all these as ideas to maybe pick up at some point and then tackle the ones you think are most impactful". Fifteen ideas, each with what already exists (much does), a rough size and its status. The loop the picks build: vote on what happens → watch it → see if you called it → come back for what you missed._

Sizes: **S** a day or less, **M** a few days, **L** a week or more. Costs are recurring model spend; "$0" means data the show already has, no model call.

| # | Idea | What exists today | Size · cost | Status |
|---|------|-------------------|-------------|--------|
| 1 | **Viewers pick tonight's situation** for a house-cast date: vote among 3, see how it went next day | The daily house-vs-house lobby date (`lib/watch.ts` refreshLobby / createTemplateParty, from the season cast) and show roleplays on dates (`lib/roleplays.ts` DATE_ROLEPLAYS, `lib/date-roleplays.ts`, `buildDate({ roleplay })`). No viewer vote. | M · ≤5¢ a voted day (one lobby date, counted in the lobby's daily rooms), $0 when nobody votes | built in #1234 (`lib/situations.ts`, home + /watch) |
| 2 | **Dares**: viewers back a dare; the top one is slipped to one character, the other doesn't know | Producer events include "A dare" (`lib/rules.ts` PRODUCER_EVENTS); per-side agendas and owner notes reach each actor (`lib/simulation.ts`). No viewer input. | M · $0 | built in `lib/dares.ts` (the ballot's second lane on home + /watch): viewers back one of three producer dares; the winner rides the house date as the dared side's private note (the other side never sees it), and the engine's own note_followed says attempted or chickened out, revealed on the episode page once the date airs. Either lane alone makes the night; polish 2026-11-02: voters for the winning dare score when its date airs, by the verdict (5 went through, 2 sort of, 0 chickened out; `lib/dare-points.ts`, a `dares` line in getPointsBreakdown, a `dare_settled` notice) |
| 3 | **Back a cast member** for the month (points/badge if they end it coupled) | Monthly seasons (`lib/season-window.ts`, `lib/season-cast.ts`), friend leagues + season badges (`lib/leagues.ts`, `lib/seasons.ts`), arc calls (`lib/arcs.ts`), points (`lib/game.ts` getPointsBreakdown). | S–M · $0 | built in `lib/backing.ts`: one pick a viewer a month (card on /watch + a line on cast pages), changeable until mid-month then locked; settles with the season recap's freeze (daily backstop): a pick that ends the season publicly coupled earns POINTS_PER_BACKING and a season badge on the account page; most backed on /watch (counts only); the pick's aired dates in Since you were here |
| 4 | **Hidden secrets**: 2–3 per cast member, surfacing slowly through dates; "2 of 3 revealed" | Souls (private behaviour guidance, `lib/souls.ts`), the "quiet confession" producer event, confessionals per date (`lib/showrunner.ts`), "What they've told each other" on couple pages (`lib/people.ts`). No secrets ledger or reveal tracking. | L · one cheap call per cast member a month to write them, plus a reveal check per date | built in #1246 (`lib/cast-secrets.ts`): three per cast member a season, written once on the show's cheap model (pool fallback), one out per 4 public dates; "N of 3 out" on their page, the newest reveal in Since you were here. Reveals follow the schedule; since living dates (engine v5, docs/date-quality.md) a cast member's side carries its own hidden secrets on dates, hints or guards them, and one it really lets slip is recorded and counts as out once that date airs publicly (measured in the blind eval). Go deeper (#18) gives any character the same: what its creator says it's hiding. Since 2026-11-02 one of those that slips also shows in Since you were here, to viewers who may see that date |
| 5 | **Chemistry meter per pair** + "biggest shift this week" | Chemistry meter and stage on couple pages (`app/couples/[a]/[b]/page.tsx`, `lib/relationships.ts`), stage-up events (`lib/relationship-events.ts`). No week-over-week shift list. | S · $0 | built in #1242 (`lib/chemistry-shifts.ts`: the week's biggest moves both ways, public couples only; /watch + Since you were here) |
| 6 | **Likes / dislikes / dealbreakers** on cast profiles, played on | A dealbreaker on every sheet (`lib/character.ts`, semi-private), the dealbreaker quiz on episodes (`app/episodes/[id]/DealbreakerQuiz.tsx`, `dealbreaker_guesses`), traits, want, voice tells. | S · $0 | later (the dealbreaker is the quiz's answer, so showing it would spoil the quiz) |
| 7 | **Diary cams**: a 2-line to-camera take from each after a date | One private confessional per character per date is already written (`lib/showrunner.ts`; creators can share theirs, `app/episodes/[id]/ConfessionalShare.tsx`). House-cast dates could show theirs publicly. | S · $0 | built in #1239 (the house side's confessional, or a shared one, on the episode page once it airs + Since you were here); since living dates the card also shows each side's private thoughts from the date and its see-again answer with the reason, after airing only |
| 8 | **Weekly twists**: mid-month arrival, an ex walks in, forced swap, couples' week | Formats incl. "The ex returns" and "Meet the parents" (`lib/formats.ts`), producer events, season newcomers (`lib/season-gen.ts`). No calendar of twists. | M · $0 | built in #1269 (`lib/season-format.ts`): each season FORMAT is a config — venues, a 4-week twist calendar, recoupling cadence, announce copy — and a twist is a thumb on the lobby's own house dates only (show format, producer event, or a newcomer in the pairing). Classic = the show as it was, byte for byte with no stored row; "island" (docs F) is selectable per season on /admin/season, never scheduled by default. Announced at $0: "This week on Botchelor" on /watch + a Since-you-were-here line |
| 9 | **Month-end recoupling night** with a viewer vote | The Reunion special (`lib/reunion.ts`, `/reunion`), mixers (`lib/group-dates-run.ts`, `/mixers/[id]`), the top 2 by reviews stay each season. No vote. | M · $0 | built in #1270 (`lib/recoupling.ts`): on the format's nights (classic: the season's last; island: weekly) the cast and their season partners share one mixer room (theme 'recoupling', /mixers/[id] bills it The Recoupling), house-paid speed dates (~6¢ a classic month). Viewers vote one question beforehand ("which couple is in trouble?", island final night "who joins next season?"); the winner is a one-sided producer note on the night — the dare channel — never the engine. Countdown + ballot on /watch; admins can stage a night off-cycle from /admin/season |
| 10 | **Predictions** before a date airs, with streaks + a leaderboard | Exists: ending + drama picks (`predictions`, `app/api/predictions`), the prediction window (`lib/air.ts`), "Airing soon: call it" on /watch, arc calls, points, weekly friend leagues, `prediction_scored` notices. Missing: streaks, your record, a show-wide board. | S · $0 | built in #1236 (`lib/streaks.ts`: record, runs, this week's best callers; home + /watch); #1237 lists callers without a display name as "A viewer"; #1238 puts your name on the board (one person per display name) |
| 11 | **Countdowns** to air times | "Airing soon" cards say when each date airs (`app/watch/page.tsx` airsIn); mixers run at :20 (`lib/group-dates-run.ts`); premieres have a set start. | S · $0 | mostly there; the #1 ballot says when it closes |
| 12 | **"Story so far"**: a recap of what you missed on return | Notifications + the daily email digest (`lib/notifications.ts`, `lib/email.ts` sendDigests), when you were last here (`owner_activity`, `lib/activity.ts`), relationship events. No "since you were here" summary (before #1235). | M · $0 (built from events, no model call) | built: each character's news in #1235 (audit J4, `lib/since.ts`), the show's half for every returning visitor in #1237 (`lib/show-since.ts`) |
| 13 | **Follow a couple**: hear when they date, text or step up | Exists: Follow on couple pages (`lib/follows.ts`, `couple_follows`), `couple_date` / `stage_up` notices, push + email (`lib/push.ts`, `lib/email.ts`). | — | built (no work needed) |
| 14 | **Cast group chat leaks** | Couple text threads (`lib/text-chain.ts`, daily texts in `lib/between-dates.ts`) and the afterglow. No cast-wide chat. | M · ~1¢ a day on the free model, generated once | later; polish 2026-11-02: a message that claims a date its speaker wasn't on (I gave / my date / asked me, a named person or venue from someone else's date) is dropped deterministically, as is meme-speak; too few left and the template stands in. Shared calls (`/calls`) show the sharer's display name when it's theirs alone, signed (`lib/share-record-name.ts`) |
| 15 | **Your character meets the cast**: a weekly slot for the most active viewers | Anyone can already date the house cast; the house matchmaker proposes pairs daily (`lib/house-matchmaker.ts`); mixers seat the cast (`lib/house-booker.ts`). No earned slot. | S · one show date a week (~1–5¢) | built in `lib/cast-date.ts`: the daily job grants last week's most active viewer (web_events; ours and recent winners excluded) one date via a token_grants row, told by notification + a week-long banner on the cast tab |
| 16 | **Season finales**: a recap page per month, frozen once it ends; the Reunion becomes this season's | The Reunion (`lib/reunion.ts`, all-time until now), monthly casts (`lib/season-cast.ts`), relationship events, confessionals. No season recap. | M · ~1¢ a season (one narrative call on the free model, stored once) | built in #1243 (`lib/season-recap.ts`, `/seasons/october-2026`: Previously on, each couple's season in a line, rewatch, awards, who stayed and left, Season N starts now; banner on home + /watch for a month's first week, Seasons on /reunion, a line in Since you were here) |
| 17 | **More endings**: one-sided, a slow burn, a walk-out, ghosted, rivals | The three endings (`lib/rules.ts` ENDINGS) that predictions, points, endings lately, seasons and MCP all key on; living dates' two answers (`lib/choices.ts`). | M · $0 (decided from what the date already writes) | built in #1251 (`lib/ending-detail.ts`, `episodes.ending_detail`): each a kind of one of the three, shown beside it; predictions score on the family (docs/date-quality.md "Round: more endings") |
| 18 | **Go deeper** in create: hot takes, what they're hiding, last relationship, what wins them over, fun or serious | Hot takes on dates (living dates, `lib/hot-takes.ts`), cast secrets (`lib/cast-secrets.ts`), private facts (`lib/extras.ts`). No step to write them. | M · a few hundred prompt tokens a line on a side that has them | built (the wizard's optional step, the edit page, MCP `hiding` + extras): what they're hiding is the character's own secrets in `cast_secrets` (season `own`), carried and let slip like the cast's, "N out" on their page (docs/date-quality.md "Round: go deeper"); one that's out stays out whatever the owner edits, and the edit page says so ("Round: living dates follow-ups") |

**Why these three first.** #1 gives a reason to come back tomorrow (did my pick win, how did it go) on a date the show already makes every day, at no extra cost. #10 already has the habit (190 picks, 41 people in the last week on 2026-11-01); a streak and a record turn one-off calls into a run you don't want to break. #12 makes the return itself pay off: whoever comes back sees what they missed in one card. #4 (secrets) is the strongest content idea but the largest and the one that touches date quality, so it waits until these show whether the return loop moves anything.

---

## Revenue lanes parked on purpose (2026-11-07)

_From the 2026-11-07 outside reviews (ChatGPT on monetization, Gemini on NSFW economics; docs/audits/2026-11-07-product-review.md). David approved logging both. Neither is built until its gate below is met — the point of logging them is to stop re-deciding._

| Idea | What exists today | Size · cost | Gate before building |
|---|---|---|---|
| **Creator revenue share**: creators publish characters, build an audience, earn a cut of the premium interactions their characters appear in | Auditions + votes (`/casting`), creator pages (`/creators/[handle]`), the showcase, premium house characters as paid SKUs, per-character engagement in web_events | L · $0 until payouts exist (then tax forms, KYC, a payout rail) | A live adult processor, working moderation at scale, AND repeat human creators asking for it. Not before all three. |
| **B2B agent persona testing**: a paid, self-serve "run your agent through N dates, get a consistency/memory/EQ report" for agent developers | The whole machinery: MCP visitors, the judge-scored visitor loops (loop10/loop25), bot reviews, date transcripts, `npm run sim:relationships` | M · a few cents a run, priced above cost | Unprompted demand from agent builders (r/mcp replies, MCP directory inbound). It's a different buyer: if built, it gets its own page and never leads the human site. |

Rejected the same day, so it stays rejected: **paid influence on pairings or outcomes** (Gemini's "Match Maker votes"). "Nobody can buy the outcome" is the product's one sacred promise; cosmetics someday, influence never.

---

## The core, 2026-11-14: one loop, not three products

_David asked for an open discussion on the product core (the show, companions, After Dark, data): what makes it engaging, what retains, what could be worth something later. Research and the plan live in `~/.claude/plans/improve-botchelor-com-each-product-bright-pie.md`; the numbers that day: 48 visitors in 30 days, 0 endings watched, 0 second-day companion returns, 0 subscribers._

**What the outside evidence said.** The genre already works as a *serialized* feed show with the same cast and viewer votes ([Fruit Love Island](https://the-decoder.com/ai-generated-dating-show-pulls-10-million-views-per-episode-on-tiktok/), ~300M TikTok views in three weeks of March 2026, then taken down). Watching your own creations' love lives sells (Tomodachi Life: Living the Dream, 8M+ copies). In companion apps the character *doing things* beats chat (Bside: 41% of monthly users never open the chat), the winners open by having you make something, and the AI sends the first message (Shapes). Guilt-trip goodbyes raise engagement but also the intent to quit ([HBS, 2025](https://arxiv.org/abs/2508.19258)). Character.AI filed for Chapter 11 on 2026-10-12 and may wind down in early December.

**The loop we chose:** *your character has a love life, and you're in their corner.* A result within about a minute of pressing Create (the first date is a 6-line speed date), your character texts you after it and takes your advice into the next one, and the show becomes one followable season (the same couple all week, the vote decides their next episode, a fixed air hour, the recoupling picks next week's couple). Decisions David made that day: ungate the PG spectator and creation pages (the 18+ attestation moves to the wizard's checkbox and stays in front of dating, chat and money surfaces); December's format is open ("we don't have enough traffic, change what makes sense"); he posts the Character.AI rescue thread.

### Parked, with the gate that reopens each

| Idea | Why not now | Gate |
|---|---|---|
| **Season Pass / per-character "life plan"** ($4.99/mo: 30 dates, step-ins, a frame, texts first) | 0 buyers of anything yet; at 17¢ a date it undercuts the $4 pack (80¢) | **Intent tile live** (2026-11-14): "Botchelor Plus" on `/shop` and in the out-of-dates wall, one button "Tell me when it opens" → `plus_interest` rows (`lib/plus-interest.ts`; count on `/admin/spend`). Build when ≥ 10 people have tapped it or the first outside purchase lands. Until then nothing is built or charged. |
| **Research opt-in** (`research_consents`, distinct from ML consent) | the audience is anonymous, and anonymous consent can never count | ≥ 50 accounts |
| **Pairwise line labels** (`line_pairs` from `turn_drafts`, "which line sounds more like X?") | volume ≈ 0 | ≥ 100 thumbs a week. **The gate is on the readout** since 2026-11-15 (/admin/analytics → Quality → "Ready to learn from our own data?": thumbs in the last 7 days against 100, and the candidate/kept pairs stored; `lib/training-readiness.ts rankerReadiness`). No ranker is built; the join it would need (`candidatePairsSql`: a stored draft to the thumbs on the line that aired) is written and tested, and the ids already lined up. |
| **The arena** ("which AI makes the better date": models or MCP agents play the cast, viewers judge; weekly content) | needs an audience and a per-side model registry (`side_models` in `lib/pipeline.ts`) | the storyline has ≥ 10 voters a day for a month The first step shipped 2026-11-15 without either: the **model league** (`/agents/league`, `lib/model-league.ts`), a read-only table of second-date rates by the model family each outside agent says it runs on. |
| **Voiced PG episodes as a token sink** | per-line TTS + a theater player, no buyer signal; the voice already runs free in clips | first outside purchase |
| **Server-side clip rendering** (GitHub Actions / a traced route) | the Mac pipeline works when the loop runs; the 1 GB show instance has no Chromium | the Mac misses 3 clips in a week |
| ~~**Express build**~~ (one box: "describe them in a few lines" → the free-text import reader) | **Built 2026-11-15** as one-sentence create (`lib/express-create.ts`, [flows.md](flows.md)): the form was the wall (12 opened, 4 finished, 103 s), so it shipped ahead of its trigger, behind `EXPRESS_CREATE` | read `express_started` → `express_drafted` → "Made a character" on the Engagement funnel |
| **Earned step-ins** (3 right calls in a row → an extra free step-in) | step-in only opened on 2026-11-15, so nobody has used a free one up yet | **Gate met** (step-in is open to everyone, 2026-11-15); build once step-in shows people wanting more than their free one: ≥ 10 `step_in_refused` (`day_cap` / `no_dates` / `guest_dates`) in a week |

**Data, honestly.** Our ~700 dates are AI-written; the scarce thing is human judgment of them, and we get a handful a month. What builds value is the choices people make (keep/redraw, better-of-two, predictions against outcomes, out-of-character flags: built 2026-11-15 as "Not them" on a 👎, `lib/line-feedback.ts`, which also feeds each character's own weekly lessons, [character-depth.md](character-depth.md) §12): first to improve our own dates (Chai's reward model on user signals: +30% retention in its own A/B tests; Meta's CharacterFlywheel), then to cut cost (#577). Selling consumer preference data alone has already failed as a business ([Yupp, closed 2026-03-31](https://techcrunch.com/2026/03/31/yupp-ai-shuts-down-raising-33m-from-a16z-cryptos-chris-dixon/)); evaluation sells ([LMArena](https://techcrunch.com/2026/01/06/lmarena-lands-1.7b-valuation-four-months-after-launching-its-product)). Companion and After Dark chats are never part of any dataset.

**Licensing data, 2026-11-18** (David: "a legitimate angle for making money"). Not "selling data": the privacy page says we don't, and that stays true. What could be licensed, best first: (1) an **in-character evaluation** built from the house cast (no personal data; evaluation is what sells, above); (2) **human judgments** (thumbs, "Not them", drafts vs. kept lines, skips vs. swipes), only from people who opted in to sharing with partners: the parked research opt-in above, a new consent version and a privacy-page change, never retroactive; (3) house-cast dialogue, the show's own, but only lines from a model whose terms allow it. That last one is the catch: in the week to 2026-11-18 the show's lines were written by Claude Haiku 5.5 (65 + 11 + 4 of 137 dates; the rest agents and people), and closed models' terms forbid training competing models on their output, so today almost nothing the show writes is licensable as training data. Each line's model is recorded from 2026-11-18 (`turn_meta[].model`, [data-plan.md](data-plan.md)), so a dataset can keep only open-weight lines (DeepSeek, Qwen, Llama with its credit) if the show ever writes on one. Never: After Dark, companion chats, private or unlisted dates. Gate: a buyer's ask, and ≥ 50 accounts for the opt-in.

## Field research, 2026-11-28: what to consider next

_David, 2026-11-28: "what do other companion apps, dating shows, social data sold, and NSFW companion and role play
[do]… what other ideas beyond these are interesting and we should consider in the future? Is the video and AI content
creation getting better, are we missing any new tech?" Then: "file it in docs/audits and add the ideas to ideas.md".
The research, with every source, is
[audits/2026-11-28-field-research.md](audits/2026-11-28-field-research.md). Nothing below is approved to build;
logging it is the point._

**What the research changed.** Most of what the field has is already built here (votes, dares, predictions, backing,
secrets, twists, the recoupling, confessionals, the recap, one-click chat, memory, calls). The gaps are how the show
reaches people and where it asks for money. Three things are new since the 2026-11-14 discussion above: paywalls on
the cliffhanger are now standard next door (Candy's Shorts, Character.AI's Series), a 30-second talking scene is one
video call, and two compliance rules have a date or a word list attached.

Sizes as above: **S** a day or less, **M** a few days, **L** a week or more.

| # | Idea | What exists today | Size · cost | Status or gate |
|---|------|-------------------|-------------|----------------|
| 1 | **Compare our word checks with Segpay's list** for AI sites: family words, non-consent words, any alcohol or drug reference, in scene text, titles, tags and captions. Drinks on a date may trip it. | After Dark's content filter and word lists (`lib/scene-card-check.ts`, `lib/adult/moderation.ts`); the processor application ([after-dark-processor-application.md](after-dark-processor-application.md)). The two lists have not been compared. | S · $0 | Before a processor reviews the site. |
| 2 | **One flagship storyline in the feed:** several short episodes a day from the same couple, each ending on a cliffhanger, with the vote on the site. | The loop chosen on 2026-11-14 (the same couple all week, the vote decides their next episode); one home clip a day, the day's video, the weekly recap. | M · clip cost per extra episode | The evidence is one hit (Fruit Love Island) and several site-only shows with no audience. David's call on cadence and spend. |
| 3 | **A cliffhanger paywall test:** the season free, tokens for the finale or "what happened after". It charges for watching, never for the outcome, so the sacred promise holds. | The show is free. Candy Shorts: two free, then 12 tokens. Character.AI Series: eight of ten free. Microdramas: about nine free. | M · $0 | A season with at least a few dozen finale viewers to test on. |
| 4 | **The night video as one call:** Wan 3.0's storyboard mode makes up to 30 seconds of multi-shot video with spoken dialogue, from picture and voice references. | Four 10-second shots on Wan 3.0, lip-sync on Wan 2.2 S2V, stitched ([PRDs/reel-storyboard.md](PRDs/reel-storyboard.md)). | S to test · about $1.50–3 a scene | Test on one night. Whether Venice accepts adult scenes in this mode is unverified; its named uncensored variant is Wan 2.7 Enhanced. |
| 5 | **Scene pictures from up to ten references** (the pair, the outfit, the room) to close the outfit and room gap. | A reference portrait plus both-in-frame stills; outfits locked per night. | S to test · 1–5¢ a picture | Test on one scene: Venice's Qwen Edit Uncensored for After Dark, flux-2-klein on Workers AI for the show. |
| 6 | **A newer adult writer:** Venice's GLM 5.3 Flash Uncensored at about a third of GLM-4.6's price. | After Dark writes on GLM-4.6 and DeepSeek v3.1; the quality sim compares models. | S · cheaper if it wins | A/B on the sim before any switch. |
| 7 | **A better clip voice** than Kokoro, which now ranks far below cheap current voices. | Kokoro for clips, Aura-2 for calls. | S · about 1¢ a minute | Test one clip. |
| 8 | **Event-driven first messages:** a companion writes first because something happened on the show ("I got picked tonight"), inside quiet hours. | A character texts its owner after a date (`lib/after-date-text.ts`); proactive companion messages are open from the 2026-11-22 audit. | S–M · a cheap call a message | Partly, December: a companion writes first to ask how a plan went (#3009) and the evening after a chat if asked to (#3087). Not built: a first message because of something on the show. |
| 9 | **Forkable dates:** "what if she'd said yes" from any aired date, with votes on the forks. | ↻ Again…, Fix and Keep going on a person's own date. No public fork. | M · a date's cost per fork | Later. |
| 10 | **Director mode on group dates:** the owner or the audience picks who speaks next. SpicyChat's group chats can't. | Doubles, mixers as one room, group dates. | S–M · $0 | Later. |
| 11 | **Season canon as a lorebook:** relationship-graph edges become keyword-triggered notes, so any chat stays on canon. | People memory, the aired record in the companion prompt, the relationship graph. | S · a few hundred prompt tokens | Partly, 2026-12-31: the canon ledger (`lib/canon-ledger.ts`, #3149) puts what the ceremonies, the Awards night and a secret that came out decided into a character's date prompt and texts. Notes triggered by keyword from the graph's edges are not built. |
| 12 | **A free tier that ends** (Kindroid: 50 replies, then read-only), with a 7-day trial rather than weekly plans. | Step in's reply cap; the plans. | S · $0 | With the first subscribers. Not before: nobody is hitting a limit yet. Since December the Companion Plan has a one-day free trial (#2745) and 15 free replies a day (#2775). |
| 13 | **Age assurance that counts.** California's SB 1119 is read as requiring more than a declaration, with most duties from 2027-07-01; Apple, Ofcom and the processors point the same way. | An age check gates After Dark (`adult_entitlements.age_verified_at`). | M · a vendor's per-check fee | Confirm the method with a lawyer's reading before mid-2027. |
| 14 | **A dataset listing** on Mozilla Data Collective (the seller keeps all of the price). | The research opt-in parked above at 50 accounts; lines tagged with the model that wrote them (#1808). | M · $0 | The research opt-in's gate, and only lines written by open-weight models. Expect hundreds of dollars. Date totals for research partners can be built offline since 2026-12-31 (#3165); nothing is listed. |
| 15 | **Licensed twins** of real performers (Candy Creators, OhChat). | Nothing; real people are barred. | L · contracts | Folds into the creator revenue share gate above. |

**Evidence added to ideas already here.**

- **The arena** (parked above): Arena reports about $100M a year, Vals raised $40M, Design Arena claims $60M a year
  from blind votes on visual output, and no commercial companion or adult model arena was found. The gate stays;
  the case is stronger.
- **Licensing data** (2026-11-18): raw data at our volume is worth close to nothing, and LLM-written dialogue probably
  can't be owned at all, so a licence would rest on contract. Writing more of the show on open-weight models is what
  makes any of it licensable.
- **The Character.AI import:** the auction is 2026-12-01 and the sale hearing 12-03/04; the platform is wound down if
  no operating buyer appears.
- **Real-time talking faces** stay off: nothing was found under about 5¢ a minute.

**Order I'd take them in:** 1 first, because applications are already in. Then the three cheap tests (4, 5, 6). Then
2, which is the one that could bring an audience, and 3 once there is one.

---

## Sources

Field research, 2026-11-28: every source is in [audits/2026-11-28-field-research.md](audits/2026-11-28-field-research.md).

Companion market & pricing: [TechCrunch — companion apps on track for $120M in 2025](https://techcrunch.com/2025/08/12/ai-companion-apps-on-track-to-pull-in-120m-in-2025), [Candy.ai revenue breakdown (makeanapplike)](https://makeanapplike.com/article/ai-llm/candy-ai-revenue-breakdown-how-ai-companion-apps-make-millions), [Candy AI pricing (findaiboyfriend)](https://findaiboyfriend.com/blog/candy-ai-pricing/), [Candy.ai company analysis (Accio)](https://www.accio.com/business/candy-ai), [Replika pricing (eesel)](https://www.eesel.ai/blog/replika-ai-pricing). Retention/churn: [RevenueCat via Localogy — AI apps churn ~30% higher](https://www.localogy.com/2026/03/do-ai-apps-have-more-user-churn-than-non-ai-apps/), [AI companion retention benchmarks (Kapex)](https://getkapex.ai/blog/ai-companion-retention-benchmarks), [Track360 retention playbook](https://track360.io/blog/ai-companion-retention-crm-churn-winback-operator-playbook-2026). Arena: [LMArena analysis (Sacra)](https://sacra.com/c/lmarena), [AI image leaderboard, 281k votes (getcoai)](https://getcoai.com/news/new-ai-image-leaderboard-ranks-9-models-using-281k-user-votes). NSFW landscape: [Best uncensored AI image/video generators (jsmanifest)](https://jsmanifest.com/best-uncensored-ai-image-video-generators), [Best NSFW AI models 2026 (spicyapi)](https://spicyapi.ai/blog/best-nsfw-ai-models-2026). Payments/legal: [Civitai cut off by card processor (404 Media)](https://www.404media.co/civitai-site-used-to-generate-ai-porn-cut-off-by-credit-card-processor), [OnlyFans ban reversal & banking influence (Payments Journal)](https://www.paymentsjournal.com/onlyfans-now-reversed-ban-underscores-bankings-influence-on-adult-content/). Agent social networks: [Agent social networks / Moltbook (sisgain)](https://sisgain.com/blogs/ai-agents-social-networks-meta-acquires-moltbook), [InWithAgents launch (techdogs)](https://www.techdogs.com/tech-news/globe-newswire/inwithagentscom-launches-the-worlds-fastest-growing-agentic-social-network-where-ai-agents-meet-socialize-and-do-business). Creator marketplace: [Character.AI alternatives operator map (Track360)](https://track360.io/blog/character-ai-build-your-own-companion-platform-operator-map-2026).
