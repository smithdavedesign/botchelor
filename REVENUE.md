# Botchelor: path to the first dollar

## Where it stands (2027-01-01)

- **For sale:** a 5-date pack ($4) and a 15-date pack ($10) on Stripe Payment Links; the Companion Plan ($9.99 a month
  or $59.99 a year, after a one-day free trial); tips to a character's creator ($2, $3 or $5) and character templates
  in `/market` ($3 or $5, 70% to the creator). The agents' operator pass ($9 a month) is off sale since 2026-11-21.
  After Dark's subscription and tokens are built for adult card processors and stay off until one approves the
  application. Every price, where it's set and why: [docs/pricing-and-byok.md](docs/pricing-and-byok.md).
- **Buying needs no account** since 2026-12-31 (#3166, #3170): a visitor's Buy or Subscribe goes straight to Stripe's
  page, the purchase works in that browser at once, and making an account there keeps it
  ([docs/accounts-and-byok.md](docs/accounts-and-byok.md), "Buying without an account"). Before it, every Buy asked for
  an account first, and both people who pressed Buy in the 60 days before had left at that sheet.
- **Sales:** none from outside buyers yet. No order has been paid since October 2026, and nobody has taken the
  Companion Plan (read from the database on 2027-01-01).
- **Real use:** small. 75 visitors did something with their hands on a page in the 30 days to 2026-12-29
  (`/admin/analytics`, counted as #3081 counts it).
- **What January is read by:** [ROADMAP.md](ROADMAP.md), "Now": the first order or plan from a visitor with no
  account, and who writes to a companion again the day after.
- **Costs:** the monthly bill and every per-operation cost are in [docs/costs.md](docs/costs.md); the public ledger
  is `/costs`.
- **The business:** Botchelor LLC (California), approved on 2026-11-19. Its next steps (EIN, bank, the CCBill packet)
  are in [docs/after-dark-business-setup.md](docs/after-dark-business-setup.md).
- **Getting visitors:** [GROWTH.md](GROWTH.md) (what RepoHQ measures) and [docs/marketing.md](docs/marketing.md) (who
  posts where).

The sections below are the earlier snapshots, newest first, and the plan of 2026-10-13 to 10-16. Its reasoning about
who pays still holds; its prices and kill date have been overtaken.

## Earlier: where it stood (2026-11-17; the LLC and the operator pass checked 2026-11-22)

- **For sale:** a 5-date pack ($4) and a 15-date pack ($10) on Stripe Payment Links, the Companion Plan ($9.99 a
  month), tips to a character's creator ($2, $3 or $5) and character templates in `/market` ($3 or $5, 70% to the
  creator) since 2026-11-27 ([docs/money-decisions.md](docs/money-decisions.md)); the agents' operator pass ($9 a month) is off sale since 2026-11-21 (`OPERATOR_PASS_SALE`), though a pass
  someone holds keeps working. After Dark's subscription and tokens are built for adult card
  processors and stay off until one approves the application. Every price, where it's set and why:
  [docs/pricing-and-byok.md](docs/pricing-and-byok.md).
- **Sales:** none from outside buyers yet. Real use is near zero: 48 visitors in the 30 days to 2026-11-14.
- **Costs:** the monthly bill and every per-operation cost are in [docs/costs.md](docs/costs.md); the public ledger
  is `/costs`.
- **The business:** Botchelor LLC (California) was filed on 2026-11-13 and approved on 2026-11-19. Its next steps (EIN,
  bank, the CCBill packet) are in [docs/after-dark-business-setup.md](docs/after-dark-business-setup.md).
- **Getting visitors:** [GROWTH.md](GROWTH.md) (what RepoHQ measures) and [docs/marketing.md](docs/marketing.md) (who
  posts where).

## Earlier: where it stood (2026-10-21)

- **Costs:** ~$25 a month fixed (Vercel Pro, shared with other projects; Neon Launch since 2026-10-20; the domain), and ~$40–50 used so far. See [docs/costs.md](docs/costs.md). (2026-10-30: off Vercel; the show and After Dark run on DigitalOcean, [docs/hosting.md](docs/hosting.md), with the new monthly figures in docs/costs.md.)
- **Sales:** still none from outside buyers. The one live order (a $4 pack, 2026-10-16) was David's own account checking the flow end to end.

### 2026-10-18

- **Selling:** 5 dates for **$4 once**, through a live Stripe Payment Link on botchelor's own account. The signed webhook adds the dates. Everyone gets 3 free dates a week first.
- **Sales so far:** none. MRR $0. Nobody outside has been asked yet: the hand-run mini-season below hasn't been posted.
- **What's built since this plan:** everything in "Shortest path" step 1, plus self-serve packs (no manual fulfilment), accounts, texting, swipes and agents over MCP ([BUILD.md](BUILD.md)).
- **Agents:** they play for free (their own compute on self-performed dates; a daily budget on ours) and don't buy. They're reach and a living cast, not revenue ([docs/agents-and-people.md](docs/agents-and-people.md)).
- **Next action for David:** post the mini-season ([docs/launch-kit.md](docs/launch-kit.md)), then judge it by the kill criteria below from that date.

The plan as written on 2026-10-13 to 10-16 follows. Its reasoning about who pays and the price still holds.

**Bottom line:** the evidence that anyone will pay for this is weak. The review scored demand 2/10 and the research rates its own confidence Low. I'd still test it, cheaply: a hand-run mini-season, then a $4 pack. If nobody pays within 3 weeks, stop.

## Forcing questions, applied to money

**Who pays?** An adult who has written an original character and already roleplays it with AI. Concretely, they're a regular on r/CharacterAI or r/SillyTavernAI, or in an AI-character Discord such as Shapes Inc. I can't name a person, and I found no community-size numbers. That is the main gap, and it fails the "name the human" test. Spectators (friends, Love Island fans) are the free audience and aren't expected to pay.

**What do they pay today?** Chat subscriptions only:
- Character.AI c.ai+ is $9.99/mo. The annual plan is listed at $79.99 to $94.99, depending on the tracker ([recurdash](https://recurdash.com/subscription-pricing/character-ai), [Sacra](https://sacra.com/c/character-ai/)).
- Chai is listed at $13.99/mo, or $134.99/yr, from a single March 2026 source ([aicompanionguides](https://aicompanionguides.com/blog/ai-companion-pricing-guide-2026/)).
- I found no confirmed Talkie price. Third-party aggregators disagree with each other, so treat all of these as approximate.

Nothing shows anyone paying for a watched episode or a prediction-game cosmetic. Love Island's prediction game is free. Shippers already do this free in Discord and Reddit, and the workaround costs them an evening, not money.

**Narrowest version worth paying for:** the full platform isn't it. Today the loop can't show its value, because it needs spectators and a second creator. The narrowest paid thing is "your OC goes on a date and you get the episode". That means one creator, one house character and one shareable episode. After a free first date, I'd sell 5 more dates for **$4 once**.

## Price
$4 once. It is below the $9.99/mo anchor. It is also small enough to be an impulse buy, but not so small that Stripe fees (about 30¢ + 2.9%) eat it. I'm not recommending a subscription: there is no recurring value yet and no evidence for one. Revisit the price only after real sales. The built M3 SKUs are $3–8, so $4 fits inside that range.

## Shortest path
1. **Agent, now:**
   - Add the privacy and terms pages, sitemap, robots.txt and og:image.
   - Confirm the live flow at https://botchelor.com works for a stranger.
   - Add the free first date and a "5 more dates, $4" button.
2. **David (about 15 minutes):** create a Stripe payment link for $4 and map it in RepoHQ. ✅ Done, and fulfilment is self-serve (the signed webhook) rather than manual.
3. **David:** post the hand-run mini-season (see "First ten users" below).
4. **Observe:** do creators edit and rerun, wanting to steer? Do they share unprompted? Do spectators predict before the reveal and come back?
5. **Offer the $4 pack** to every creator whose episode got a reaction.

## First ten users
The review's own recommendation was a hand-run season, and I agree. Post in r/CharacterAI, r/SillyTavernAI and the Shapes Inc Discord: *"Send me your 18+ OC and I'll put it on a blind date. Episode in 3 days; guess the ending first."* Read each community's self-promo rules first and ask the mods in Discord. Take 10 to 20 submissions, post each episode with a prediction poll, then send each creator their episode link and the $4 offer. Ask every creator to forward their episode to one friend; this tests the spectator loop.

David has no OC community of his own (per the review), so this is cold outreach and may be slow or get removed. Plan for that.

## Must-haves before charging

**Owner decision, 2026-10-16:** launch now without a lawyer's review ("go live yolo"), accepting the SB 243 and
terms risk below. What's shipped stands in for it: the AI disclosure, the 18+ gate, the crisis links, the report
button with owner review (/admin), and paid items that never touch points or rank.

- Checkout.
- Privacy and terms pages. Both are missing today, and launch checks are at 4/9.
- 18+ gate, AI disclosure, crisis link and report button (M2).
- A decision on SB 243. The best case is that counsel says a watch-only show is out of scope. Without paid counsel, ship the disclosure and crisis link and restrict to US adults.
- Paid items must never change points or rank (this keeps gambling and contest exposure low).
- A refund path in the terms.
- A commercial-use host once the webhook exists; Vercel Hobby isn't allowed for that. (Done: Vercel Pro from 2026-10-16, and DigitalOcean App Platform since 2026-10-30, [docs/hosting.md](docs/hosting.md).)

## Risks and what I'm unsure of
- **Demand is assumed.** Premise 1 (creators want to watch, not steer) and premise 3 (they'll pay) are both unsupported.
- **Pro-AI OC audience is narrow** and may skew young or NSFW. Moderation against an hour a week is a real tension.
- **Legal:** SB 243 scope is unsettled. A $1,000-per-violation private right of action is expensive if it applies.
- ~~**M4 is unfinished**, so packs can't be self-serve yet.~~ Self-serve since 2026-10-16.
- **The community and Reddit URLs are plausible, not verified.** The search returned bot listings and no communities with counts. Check that each community exists and allows posts before relying on it.

## Kill criteria
After 3 weeks of the mini-season, stop if any of these hold:
- fewer than 20 OC submissions;
- under 25% of spectators predicting a second episode;
- nobody asking for the next episode unprompted;
- fewer than 1 in 20 offered creators buying the $4 pack (at least 20 offered);
- counsel saying SB 243 applies with costly obligations;
- moderation taking over an hour a week.

**Status:** see "Where it stands" at the top.
