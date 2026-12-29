# After Dark — safe, paid NSFW

The adult tier for Botchelor: consensual, fictional, 18+. It reuses the whole date engine (engine-decided
outcome, moves, memory, the repetition critics) and swaps only the **content-policy layer**. The point of this
doc is the parts that are NOT features: the three gates that make it lawful and the one that makes it money.

**Money model (David's call, 2026-10-18): the NSFW switch can only be turned on by an active _subscription_
account.** The subscription is the paywall. Admin-only (#280) stays as the private test mode.

**Status (2026-11-17), checked against the code.** The sections below began as the plan (from #280, the admin-only
test scaffold); this table is what is built now.

| Gate | What is built | Where |
|---|---|---|
| Moderation | Every picture or clip is checked by Hive before it is stored: a child-detection model on every frame, and a vision model asked whether everyone shown is clearly an adult. It fails closed. Every line and steer goes through `checkAdultText` | `lib/adult/check.ts`, `lib/safety.ts` |
| Entitlement | An admin, or a signed-in account with an active subscription (or a cancelled one with paid time left) and a passed age check. Passes for a processor's reviewer, an invited beta month and a 48-hour taste of scenes only go through the same check. Checked server-side on every action | `lib/adult/entitlement.ts`, `lib/adult/invites.ts`, `lib/adult/taste.ts` |
| Billing | A subscription and token packs on adult card processors (CCBill, Segpay, Verotel), never Stripe. Each processor is on only when all its settings are in the environment | `lib/adult/billing.ts`, `lib/adult/billing-*.ts` |
| Age checks | Subscribing records the 18+ self-declaration. A real check through Didit, for the UK, Australia and Brazil, is built and stays off until its three settings are set | `lib/adult/billing.ts`, `lib/adult/age-check.ts`, `lib/jurisdiction.ts` |
| The door | The header's After Dark door shows to anyone After Dark is open to. Showing it to every adult where After Dark isn't blocked, landing on the subscribe page (taste, invite request, waitlist), is the `public_door` switch: admins only by default, until it is switched to everyone in the settings' Rollout tab | `lib/adult/door.ts`, `lib/adult/rollout.ts` |
| Host | Its own host, `ad.botchelor.com` (`AFTER_DARK_ONLY=1`) | `lib/after-dark-host.ts`, [after-dark-hosting.md](after-dark-hosting.md) |

**The After Dark docs.** This file is the single source for what is built and its rules; its later sections are
dated feature notes, newest at the end. The rest:

| Doc | What it holds |
|---|---|
| [after-dark-hosting.md](after-dark-hosting.md) | The runbook for its own host and its media storage |
| [after-dark-costs.md](after-dark-costs.md) | What each part costs to run, what we charge and what we keep |
| [after-dark-legal-review.md](after-dark-legal-review.md) | The legal review: age checks, payments, hosting and model terms |
| [after-dark-business-setup.md](after-dark-business-setup.md) | The business steps only David can do (LLC, EIN, bank, processor) |
| [after-dark-processor-application.md](after-dark-processor-application.md) | The processor application packet and the go-live steps |
| [PRDs/after-dark.md](PRDs/after-dark.md), [PRDs/studio.md](PRDs/studio.md) | The original plan (with a status note on what is true now) and the Studio's PRD |
| [history/](history/) | Retired research: the processor comparison, the moderation options past Hive's cap, and what competitors did |

## The entitlement gate (the money path) — #2

The NSFW switch is **per account and per character**, and a switch is toggle-able only when **all three** hold:

1. **`subscription.active`** — a current paid subscription (the paywall; billed on an adult processor, not Stripe).
2. **`account.age_verified`** — a real age-verification pass (see #4). Subscription alone is **not** legally enough.
3. **per-character `owner_consent`** — the owner opted this specific character in. A user's own characters and the
   house characters they date only; **never another user's character** (#280 already enforces this — keep it).

Make it a derived check, not a stored flag you trust:

```
canAfterDark(account, character) =
  account.age_verified && subscriptionActive(account) && consented(character, account)
```

Call `canAfterDark` **server-side on every after-dark action** — the page, each MCP tool, and each generation —
not only when the switch is flipped. When a subscription lapses or AV expires, the switch flips off and all
after-dark routes 404 again (the #280 isolation already does the 404; wire it to `canAfterDark`).

Admin test mode (the `x-frontier-key` path) stays as a separate bypass so you can tune quality without a
subscription. Keep the two paths distinct.

## Not open yet: the public door and the design review's last pieces (2026-11-13)

David: "until we get a payment system we cannot open it to public. so keep it admin only but build it anyway and we can
switch it from admin only later." Each piece is built and switched by `adult_settings.rollout` (`lib/adult/rollout.ts`;
settings → **Rollout**, or the admin MCP's settings tool): `admins` (the default: admins see it everywhere it
applies, on production) or `everyone`. `rolloutOn(cfg, piece, admin)` is the one check.

- **`public_door`** (`lib/adult/door.ts`, the design review's A3). Open to everyone, the header's door shows to every
  adult where After Dark isn't blocked (`afterDarkDoor`: a visitor's place from `accessFor`, no database read for a
  signed-out visitor; the switch is read through the shared cache), `/after-dark` sends someone it isn't open to yet to
  `/after-dark/subscribe` (the invite request, the waitlist, and the free taste once `taste` is opened) instead of not-found, and the arrival screen
  (`app/Threshold.tsx`: "Lights low. Doors locked." on the way in, "Back to the show" on the way back, once a session
  each way) shows. On admins only, only the arrival screen shows (to admins), and an admin previews the landing with
  `/after-dark/subscribe?preview=visitor` or `?preview=signed-in`. Payments go live first.
- **`taste`** (`lib/adult/taste.ts` `tasteOpen`; the 2026-11-21 audit). The free taste below, offered on the subscribe
  page. It was open to any signed-in adult from the day it was built, while everything else waited here. Off by default
  now: the route answers 404 `not_open` and the page leaves the taste out. Two reasons to keep it off until billing is
  live: a taste ends in "subscribe to carry on", which nobody can do yet, and the card processors' applications say
  there is no trial, so tell them before opening it. There is no admin-only taste (an admin already has After Dark), so
  the switch is read as a visitor meets it.
- **`make_more`** (`AfterDarkTheater.tsx` `makeMore`): one "✨ Make more" menu in the theater's top bar holds what makes
  more, each with its price: the video (`VideoChoice`), a picture or clip of the moment (`CaptureMenu`), ⚡ Draw ahead,
  🗣 a talking moment, ✨ Bring them to life, 📍 Take them somewhere else, each of theirs' 🎨 Studio, and ▶▶ Keep going ·
  🩹 Fix (they live on a clip or a picture, so it opens the Gallery). ⋯ keeps the writer and the steps; 📍 Scene &
  roleplay and 📜 Story stay in the row; the page's Studio links go (they're in the menu).
- **`phone_sheet`** (`phoneSheet`): at 600px and under (a matchMedia, so the server renders the row as before), the top
  bar keeps 📖, ⋯ and Exit, ▶ and Listen stay bottom right, and every other tool is in one sheet from the bottom
  (`.ad-sheet-mode`), with its words back.
- **`reader`** (`app/after-dark/[a]/[b]/Reader.tsx`): "📖 Read it" on the night page opens `?view=reader` in place of
  the theater: every chapter of the pair's nights down the side, grouped by night (newest night first, `groupNights` +
  `nightNumbers`, as the Nights tab counts them, with tonight's chapter so far as `chapter=now`), and the picked one
  (`&chapter=<id|now>`, else the newest) at reading size, each line's speaker by first name and its `*actions*` as quiet
  stage directions, with ← / → to the chapter before and after (across nights). On a phone the chapter comes first and
  the list after it. Nothing is written or spent there: ▶ Carry on in the theater and 🖼 Their gallery are links back.
  Off for the viewer, `?view=reader` is just the theater.
- **`narrated`**: the narrated writing style on a night, and "Read it as a story" in the reader
  ([writing-styles.md](writing-styles.md)).
- **`companion`** ("Step in", 2026-11-17): the viewer in the scene with one character, at `/after-dark/step-in`, with a
  tile on the hub and a row on the pair picker. Off for the viewer, its pages and routes are not found. **Don't open it
  before the card processors have been told an adult one-to-one mode exists**: see "Step in" at the end of this doc.

## #1 Output moderation — the most urgent hole (do before any image ships)

#280 filters our **prompts** but not the **images fal returns**. For NSFW generation that is the highest-risk
gap: a clean prompt can still return minor-appearing or nonconsensual imagery, which is a felony-and-platform-
death line. No generated image or clip is stored or served until it passes an **output** pass:

- **Age/subject classifier on the output** — reject anything that reads as a minor. (fal can run OpenAI's Omni
  moderation; add a dedicated age-estimation / CSAM classifier on top — e.g. Hive, AWS Rekognition, or Thorn
  Safer hashing against known CSAM.)
- **Nonconsent / illegal classifier** — reject NCII and the other hard lines.
- Pipeline: generate → **moderate output** → pass ⇒ store encrypted + serve; fail ⇒ discard, log a safety event,
  increment a counter; repeated fails ⇒ auto-disable that pair/account and alert the admin.
- **Until this exists, images stay off. Ship text-first.** Text is far lower risk and far cheaper; it is also
  where the "relationship, not raw explicitness" differentiator lives.

The two hard rules (no minors, no nonconsent) already apply to every line, steer and prompt — this extends them
to generated output, which is the one place they currently don't reach.

**English only (2026-10-31).** These checks match English words, so `checkAdultText` refuses text in another language
(reason `language`), and since 2026-12-28 a few words about age or school in one, which are too short to name the
language ("Tiene 15 años", "女子高生": `lib/age-abroad.ts`). The scene writer is told to write in English when either
sheet isn't. After Dark doesn't read a character's `extras.language`. It opens to a language only once the checks are
proven in it (docs/languages.md).

## #3 Payments — not Stripe (adult rules forbid it)

_2026-10-24: superseded in part by `docs/after-dark-legal-review.md` (Segpay first, Verotel backup; the banned themes processors require in text too; where age checks are required)._

Visa/MC via Stripe/PayPal prohibit adult content, so the subscription runs on a **high-risk / adult processor**,
fully isolated from the existing Stripe setup (the botchelor Stripe account stays untouched).

- **Recommended primary: CCBill or Segpay.** Both do recurring subscriptions with a webhook/API; CCBill has the
  broadest developer docs (payment forms, API, webhooks, dynamic pricing); Segpay is strong on subscription
  management with a consumer self-service portal. Verotel/Epoch are common backups (a two-processor setup is
  normal in this industry).
- **Integration:** a new, isolated billing module (do not touch `lib/payments.ts`'s Stripe path). The processor's
  webhooks drive subscription state → `subscriptionActive`: `created/renewed` ⇒ active; `cancelled/expired/
  chargeback` ⇒ inactive ⇒ NSFW auto-disables.
- **Economics to expect:** adult merchant accounts take 3–10 business days to approve, need business/legal docs
  (possibly a separate entity), and charge markedly higher fees than Stripe (~10–15% vs ~3%). Price the
  subscription with that in mind.

**David provisions:** open a CCBill (or Segpay) merchant account, set it up, hand the API/webhook credentials to
the keychain (`~/ai-stack/bin/secrets`, never in a file). Propose: start with one processor; add a backup later.

> **2026-10-24: built and off.** Segpay (primary) and Verotel (backup) are wired end to end; nothing runs until their
> settings are in the environment. See "Billing" below. Still pending: David opens the merchant accounts.

## Pricing: an allowance in the subscription, tokens for extras (#1005, 2026-10-30)

David, 2026-10-30: "follow a similar payment methodology [to competitors: a subscription that includes an allowance,
tokens for extras], but since we're brand new just break even overall is the goal until adoption is higher".
`lib/adult/pricing.ts` decides; the costs are in `docs/after-dark-costs.md` ("The subscription's allowance").

- **Included with an active subscription or a reviewer pass** (`canAfterDark` why `subscribed` or `reviewer`): every
  chapter, pictures from the shot menu and Redraw, and Draw ahead cost no tokens. The month's caps bound them:
  `cap_writes` (300 scene steps: unlimited chapters, fair use) and `cap_pictures` (60; the column's default since #1005).
- **Included clips:** a subscriber's first `included_clips` (3) clips on demand each calendar month cost nothing,
  counted in `adult_usage.included_clips` (apart from `clips`, which also counts presence loops, talking moments and
  Studio clips). One taken is recorded on the clip (`clip.included`: its month) and given back when it doesn't come
  through. Each clip after that costs `clip_tokens`.
- **Extras at about cost:** `clip_tokens` 1 (was 3), `reel_tokens` 7 (was 15); a clip filmed again costs a clip's price.
  Set the scene (1) and talking moments (`clip_tokens`) are extras too. Tokens come in After Dark's own packs once a
  processor sells them, from the show's shop until then ("After Dark's own tokens" below).
- **Admins** pay nothing, as before. The chapter, menu picture and Draw ahead prices stay in the settings for a viewer
  with no subscription, who can't open After Dark anyway.
- **Shown everywhere:** Start and Next say "· included", the Make tab, the theater's 🎞 Clip, Keep going and Draw ahead
  say "included" or the tokens, and clips offered say "N of 3 clips left this month". The subscribe page says what
  $12.99 includes, from the settings.
- **Refunds** (`refundAdTokens`) only ever give back what was charged; nothing included is charged.

## A free taste (2026-11-08)

The competitor review (2026-11-08; David's "1-5") found every adult competitor lets new people in before they pay (CrushOn 50 free messages a day, OurDream 55 free coins), while After Dark had only the invite queue. `lib/adult/taste.ts`:

- **Behind its own switch since 2026-11-21** (`adult_settings.rollout.taste`, off by default: "Not open yet" above). Everything below is the taste once that is opened.
- A signed-in person who never had After Dark starts it on the subscribe page (`app/api/after-dark/taste`), ticking the 18+ box. No card, no email to David.
- It's an ordinary pass (`adult_entitlements` provider `taste`) for **48 hours**, so every existing check works; a subscription or beta pass replaces it.
- **Scenes only:** `mediaAllowedFor` is false and `mediaRefusal` answers 402 `media_needs_subscription`, so no pictures, clips, voice or Hive checks. Chapters cost no tokens.
- **40 scene steps** (`adult_tastes.writes`, counted in `countUse`), then `overCap` says "That's the end of your free taste".
- Only where After Dark is fully **open** (not text-only GB/JP, not blocked places). One per person (`adult_tastes`), and at most **40 started a UTC day** site-wide.
- Cost: text calls on the default model only, roughly a cent or two a taste, under a dollar a day at the cap.
- A banner on every After Dark page shows the steps left and when it ends.

## After Dark's own tokens (2026-11-04)

David, 2026-11-04: "I agree with your price analysis, lets do it." The show's tokens are bought through Stripe, whose
rules bar paying for adult content, and a video (8 tokens = $6.40 of the show's $4-for-5 pack) cost $3.25–6.40 to make.
So After Dark's extras get a balance of their own, sold as one-time packs on the adult processors. Code:
`lib/adult/tokens.ts`; tests in `tests/after-dark-token-packs.test.ts`.

- **Packs** (`AD_TOKEN_PACKS`, default `10:9.99,25:22.99,50:42.99`): about $1 a token, never under ~86¢, so a video
  covers its worst-case cost even on the biggest pack. The video stays 8 tokens.
- **On by itself.** The wallet runs once a processor can sell a pack (`adTokensOn`): CCBill and Verotel price each order
  themselves (CCBill's single-billing FlexForms link, Verotel's `type=purchase`); Segpay needs a one-time price point
  per pack in its portal (`SEGPAY_TOKEN_PRICE_POINTS`, `10:3101,25:3102,50:3103`). Until then After Dark spends and
  refunds the show's balance, but only an all-given one (an admin's `token_grants`, a reviewer's allowance): an account
  that has bought a date pack on the show (a paid `orders` row) gets a balance of 0 here and "After Dark's own billing
  isn't open yet" (2026-11-22 audit: Stripe must never pay for After Dark). The check is in the same statement as the
  spend. `AD_SPEND_SHOW_TOKENS=1` brings back the earlier rule, every token of the show's balance spendable here.
  `/after-dark/tokens` says which applies (`adTokenSource`), and the header pill reads `GET /api/after-dark/tokens`.
- **The balance:** `adult_token_grants` (a paid pack's, once per order; or an admin's, `POST
  /api/admin/after-dark/tokens {user_id, tokens}`) not revoked, minus `adult_token_usage`. Every After Dark spend point
  (`spendAdTokens`/`refundAdTokens`) and the header's count on After Dark's host read it.
- **Buying:** `/after-dark/tokens` lists the packs; `POST /api/after-dark/tokens {tokens, processor?}` (someone After
  Dark is open to, signed in, where its media is offered, not flagged) opens an order (`adult_billing_orders.kind
  'tokens'`, `tokens`) and returns the checkout link; the buyer comes back to `?done=1` / `?declined=1`.
- **Postbacks** on a pack's order: a first payment grants it (once); a refund or chargeback revokes the grant, caps
  what was spent at what's left granted (the unspent part goes, spent tokens aren't taken from the next pack) and flags
  the account like a subscription's; renewals, cancels and expiries are recorded and ignored. The subscription is never
  touched by a pack.
- **Deleting an account** deletes its grants and usage; the orders stay unlinked like the subscription's.

## Billing — CCBill first (2026-10-30), Segpay and Verotel as backups (2026-10-24)

> **Applying (2026-10-25):** the readiness table, the application packet (business description, moderation write-up, the
> two emails), the monthly report and the one-command setup are in `docs/after-dark-processor-application.md`.

Built complete and **off**: with no processor's settings in the environment, the subscribe page keeps its waitlist and
every billing route answers not found. Code: `lib/adult/billing.ts` (orders, applying postbacks, the account page's
state, California's notices, the admin view), `lib/adult/billing-segpay.ts`, `lib/adult/billing-verotel.ts`; tests in
`tests/after-dark-billing.test.ts`. Stripe and `lib/payments.ts` are untouched.

**The flow.** A signed-in person (never an anonymous cookie, an agent or a crawler, never from a blocked place: 451)
ticks two boxes on `/after-dark/subscribe` (18 or older; it renews monthly until they cancel). `POST
/api/after-dark/subscribe` records the 18+ self-declaration once (`adult_entitlements.age_verified_at`, `age_method
'self_declared'`, `age_country`), opens an order (`adult_billing_orders`) and returns the processor's checkout link.
The order id travels as Verotel's `referenceID` / Segpay's `REF1` and comes back in the postbacks, which drive
`adult_entitlements`:

| Postback | Effect |
|---|---|
| initial (Verotel `initial`/`upgrade`; Segpay Sale/Auth/Initial/Yes) | active, until `nextChargeOn` (Verotel) or `iint` days (Segpay), else a month; confirmation email |
| rebill (Verotel `rebill`; Segpay Sale/Auth/Conversion·Rebill·Instant Conversion/Yes), uncancel (Verotel `uncancel`; Segpay Reactivation) | active, until the next charge |
| extend (Verotel) | until the new date; a cancelled one stays cancelled |
| cancel (Verotel `cancel`; Segpay Cancellation) | `cancelled`: no more charges, access until `period_end` (`canAfterDark` lets it in until then) |
| expiry (Verotel `expiry`; Segpay Disable) | `lapsed` now |
| chargeback, refund (Verotel `chargeback`, full `credit`; Segpay Charge, Credit, Void, RDRreversal, Revoke) | `lapsed` now, and the account is flagged (`adult_billing_flags`): subscribing again is refused until an admin clears it on `/admin/after-dark/providers` |
| declined, partial credit, CBReversal, anything new | recorded, no change |

Every postback is recorded in `adult_billing_events` (identifiers, amounts and dates only: no card digits, names,
emails, addresses or IPs). The same transaction id twice is applied once; a postback without one (Verotel's cancel,
expiry, extend; Segpay's member postbacks) is a duplicate when it matches the last one recorded for that subscription.
Deleting an account deletes its subscription and flag and keeps its orders and postbacks with `user_id` cleared, for
chargeback disputes (`lib/account.ts` `AFTER_DARK_UNLINKED`). Note: deleting an account doesn't cancel the processor's
billing (neither gives us an API key to do it); the subscriber cancels on the processor's site first.

**California (Bus. & Prof. Code § 17600 ff., AB 2863 from 2025-07-01).** Express consent to the renewal terms (the
second box, separate from the rest); the terms in the confirmation (the return page and a confirmation email to the
account's confirmed address); a yearly reminder on each anniversary (`sendRenewalReminders`, in the daily job); online
cancellation (the account page links the processor's own cancel page and `/cancel`). Emails are discreet: subject "Your
Botchelor subscription", nothing in them says what the site is.

### Settings (keychain → the deployment's environment; never in a file)

| Name | What |
|---|---|
| `SEGPAY_PACKAGE_ID`, `SEGPAY_PRICE_POINT_ID` | the package and the $12.99 monthly price point from Segpay's Merchant Portal (the pay page's `x-eticketid=<package>:<price point>`) |
| `SEGPAY_POSTBACK_SECRET` | 32+ random characters of ours, made with `openssl rand -hex 32`; it goes in the postback URLs below. Segpay signs nothing, so this is the check |
| `SEGPAY_POSTBACK_IPS` | optional: Segpay's postback addresses, comma-separated (ask Segpay for the list) |
| `VEROTEL_SHOP_ID`, `VEROTEL_SIGNATURE_KEY` | the website's shop ID and FlexPay signature key in Verotel's Control Center |
| `VEROTEL_PERIOD` | optional: the billing period, default `P1M` (Verotel's docs show day periods such as `P30D`: set that if Verotel refuses months) |
| `AD_SUBSCRIPTION_PRICE_USD` | optional, default 12.99. Verotel charges this; Segpay charges its price point, so they must match |
| `AD_SUBSCRIPTION_NAME` | optional, default "Botchelor After Dark": the name on Verotel's order page |

A processor is on when all its required settings are set; with both, Segpay is offered first and Verotel as the other
choice.

### What David pastes into each merchant portal

The host is `https://ad.botchelor.com`: After Dark runs on its own host since 2026-10-30 (docs/after-dark-hosting.md).
Use it, not botchelor.com: a processor may not follow the show's redirect.

**CCBill** (David's pick, 2026-10-30; `lib/adult/billing-ccbill.ts`). Settings, all needed or CCBill stays off:
`CCBILL_ACCOUNT` and `CCBILL_SUBACCOUNT` (numbers), `CCBILL_FLEX_ID` (the FlexForms payment flow's id), `CCBILL_SALT`
(the account's encryption key, from CCBill support), `CCBILL_WEBHOOK_KEY` (our own random secret, 24+ characters).
In CCBill's Admin Portal:
- FlexForms: one payment flow with dynamic pricing on; approval URL `https://ad.botchelor.com/after-dark/subscribe?done=1`,
  denial URL `…/after-dark/subscribe?declined=1`. Each checkout sends a $12.99, 30-day recurring price with its
  formDigest and our order as `X-orderId`.
- Webhooks (Account Info → Sub Account Admin → Webhooks): URL
  `https://ad.botchelor.com/api/after-dark/billing/ccbill?key=<CCBILL_WEBHOOK_KEY>`, format JSON, events NewSaleSuccess,
  NewSaleFailure, RenewalSuccess, RenewalFailure, Cancellation, Expiration, Refund, Void, Chargeback. CCBill signs
  nothing: the key, our account and subaccount, and (behind Cloudflare) CCBill's sending ranges are the check.

**Verotel** (Control Center → Setup Websites → the website → FlexPay Options):
- FlexPay postback URL: `https://ad.botchelor.com/api/after-dark/billing/verotel`
- Success URL: `https://ad.botchelor.com/after-dark/subscribe?done=1`, decline URL `…/after-dark/subscribe?declined=1`
  (each checkout sends these too).
- Signature: SHA-256 (FlexPay version 4). We answer `OK`; a first sale we can't place is answered with an error, so
  Verotel refunds it.

**Segpay** (Merchant Portal → My Websites → Manage Postbacks; set Expected Response `OK`, Error Response `ERROR`, turn on
retries): one Transaction postback and three Member Management postbacks, each the URL below with these macros:
- Transaction: `ad.botchelor.com/api/after-dark/billing/segpay?secret=<SEGPAY_POSTBACK_SECRET>&action=<action>&stage=<stage>&approved=<approved>&trantype=<trantype>&purchaseid=<purchaseid>&tranid=<tranid>&relatedtranid=<relatedtranid>&price=<price>&currencycode=<currencycode>&eticketid=<eticketid>&iint=<iint>&rint=<rint>&ref1=<extra ref1>&transtime=<transtime>`
- Cancellation, Disable and Reactivation: `ad.botchelor.com/api/after-dark/billing/segpay?secret=<SEGPAY_POSTBACK_SECRET>&action=<action>&purchaseid=<purchaseid>&nextbilldate=<nextbilldate>`
- The payment page's Base URL / approval link: `https://ad.botchelor.com/after-dark/subscribe?done=1` (each checkout
  sends `x-auth-link` and `x-decl-link` too).

### The application checklist (docs/after-dark-legal-review.md "Payments")

1. An LLC and an EIN (David's call, with the lawyer).
2. After Dark live on `ad.botchelor.com`, off Vercel. **Done 2026-10-30** (DigitalOcean + Bunny, `docs/after-dark-hosting.md`).
3. Site pages: terms, privacy, refunds and cancellation (`/cancel`), a content policy naming the banned themes, a
   complaint and takedown page (7 business days; 48 hours for intimate images), the 2257 exemption statement, a support
   email, and the age gate.
4. A one-page moderation write-up (the output checks, the text filters, logs and a monthly report) and a test login
   for their reviewers.
5. Government ID and a bank letter.
6. Email both processors a one-page description first and get their AI answer in writing.

Apply at: Segpay https://segpay.com/verticals/high-risk/ · Verotel https://verotel.com/en/productchoice.html

Then: put the settings in the keychain and the deployment, paste the postback URLs, run one test purchase on each
processor's test mode, and watch `/admin/after-dark/providers` → Subscriptions for the postbacks.

**Sources (read 2026-10-24):** Verotel FlexPay v4, https://controlcenter.verotel.com/flexpay-doc/subscription.html and
the reference client https://github.com/verotel/flexpay-php-client; Segpay,
https://gethelp.segpay.com/docs/Content/DeveloperDocs/ProcessingAPI/06-Postbacks.htm,
…/07-PostbackParameters.htm, …/Postbacks-TransactionMatrix.htm and …/02-Parameters-PopulateFields.htm.

### Invite-only beta (2026-10-31)

David: *"Make it invite only, email me and I approve. Free for starters, I'll foot the bill, but not video generation,
that's on them. Include that in the welcome email."* (`lib/adult/invites.ts`)

- **Asking:** while no processor is configured, the subscribe page asks a signed-in person for an invite: 18+ and the
  beta terms ticked, an optional note. One request a person (`adult_invites`). Refused in blocked places, without an
  account email, or for someone already in. The 18+ declaration is recorded with the country.
- **Approving:** the request emails `CONTACT_EMAIL` and every admin with a confirmed address a signed link (30 days) to
  `/invites/review`, which shows the request with Approve and Decline buttons (opening the link decides nothing).
- **The pass:** Approve writes `adult_entitlements` provider `beta`, active for 30 days, and sends the welcome ("Your
  Botchelor invite": free until the date, chapters and pictures on us, video on them, the clip and video prices, links
  to start and to the shop). Its Reply-To is CONTACT_EMAIL, so replies reach David. Decline sends nothing.
- **What it includes:** what a subscription includes (chapters, menu pictures, Draw ahead, within the month's caps), but
  never the included clips (`clipsIncluded`): every clip and the video of the night cost tokens. It follows the place
  rules like any subscriber.
- **Both apps need email:** the request is made on the After Dark host, so its app needs `RESEND_API_KEY` and
  `CONTACT_EMAIL` as the show's does.

### The bridge from the show's verdict card (2026-11-15)

One quiet line on the show, at the one moment it fits: when a creator's own character's date ends in a second date,
the verdict card (`app/episodes/[id]/VerdictCard.tsx`) ends with "What happened after is After Dark. It's invite only:
ask for an invite", linking the invite request above with `?source=verdict` (`lib/adult/bridge.ts`, the rule and the
copy; `lib/adult/bridge-viewer.ts`, who sees it; `app/episodes/[id]/AfterDarkBridge.tsx`, the line).

- **What it is not.** It doesn't open the public door: `public_door` stays David's switch, and the header's door, the
  arrival screen and `/after-dark`'s landing for everyone stay as he left them. No codes, no auto-approval: every
  request still reaches him by email and waits for Approve. No payment, nothing explicit, no picture: a line of text.
- **Why it's on by default.** The invite request was already reachable from the show before this (the looks
  builder's locked After Dark tab on `/create` links `/after-dark/subscribe`, which shows the taste, the invite request
  and the waitlist to anyone who isn't blocked; checked on the live site 2026-11-15). The bridge is a second,
  better-timed link to the same page, so it opens nothing new. `AD_BRIDGE=0` (the show's app) turns it off without a
  deploy. If David wants After Dark unmentioned on the show until payments are live, that switch and the looks tab's
  link are the two places.
- **Who sees it** (`bridgeShows`, all of them): the switch is on; After Dark is on at all and still invite only (with a
  processor set up the page sells a subscription, so the line goes); the date ended in a second date and is the
  viewer's own character's (the card only shows then); they've said they're 18 or older (the gate's cookie, which the
  builder's 18+ box sets); After Dark is allowed where they are (`accessHere`: never in a blocked place or an unknown
  one, text-only places count as allowed); they aren't in already and haven't asked already; not a crawler or agent.
- **Where a request came from.** `adult_invites.source`: a short clean label from the subscribe page's `?source=`
  (`inviteSource`: lowercase letters, digits, `-` and `_`, 40 at most; anything else is dropped, never refused). It
  survives the sign-in hop (`/account?next=…`), goes with the request, is said in the request email ("Came from:
  verdict"), and `/invites/review` lists every request by source with how many wait, so David can see which door
  people use. Outreach links use their own label, e.g. `/after-dark/subscribe?source=refugees`
  ([launch-kit.md](launch-kit.md)).

### The past-PG door on /create (2026-11-19)

In the week to Nov 19, two of the three people who tried `/create`'s one-sentence box were refused for going past PG,
and the refusal ended there. A refusal for sexual content or innuendo (`isPastPg`: never a minor, a real person or a
language the check can't read) now offers two ways on: **Keep them PG** (back to the bio, where their words are) or
After Dark, the same subscribe page carrying `?source=past_pg` ("It's invite only: ask for an invite" while it is,
"Join After Dark" once a payment processor is set up). It shows in the one box's refusal card (the draft route's
`past_pg: true`) and under the save's refusal (`content_rejected` with reason `sexual` or `innuendo`).
`lib/adult/past-pg.ts` holds the rule and the copy, `lib/adult/past-pg-viewer.ts` who sees it (the bridge's rules:
said they're 18 or older, After Dark on and allowed where they are, not in already, not asked already while it's invite
only, not a crawler), `app/create/PastPgDoor.tsx` the card. Nothing they typed goes anywhere. Counted as
`past_pg_door` (`place` express or save) and the clicks `past_pg_keep` / `past_pg_after_dark`; requests show as
`past_pg` on `/invites/review`. `PAST_PG_DOOR=0` (the show's app) turns it off without a deploy.
- **Counting.** The click is the engagement log's `ad-bridge` (`data-track`); the request is the existing
  `ad_invite_requested` conversion, now with the source.
- **The page it leads to** also offers the free taste (above) where After Dark is fully open: that was already there,
  and is self-started with no approval. The line itself only says "invite".

### The night continues: an overnight date carried on (2026-11-15)

The show has overnight dates ([relationship-graph.md](relationship-graph.md), "Overnight dates"): a couple that has
earned one goes on an evening date, and when the engine ends it in another date the episode closes on "They left
together. The cameras stayed behind." For a viewer After Dark already admits, who owns one of the two, that episode
carries one button: **"Continue the night in After Dark"** (`lib/adult/overnight.ts`).

- **Who sees it** (`continueShows`, every one; `viewerContinue` reads them for a viewer): both switches on
  (`OVERNIGHT_DATES`, `OVERNIGHT_AFTER_DARK`); After Dark on at all; the date is an overnight date that aired, ended in
  another date, and is still the pair's latest finished date; the viewer has said they're 18+ on this browser; After
  Dark is allowed where they are (never a blocked or unknown place; a text-only place counts, the night is words);
  they're entitled today under the rules above, unchanged (`canAfterDark`: an admin, a subscription, a reviewer or beta
  pass, a taste; age-checked); the device isn't PIN-locked; they own one of the two characters; and **both characters
  are already in their After Dark** (`eligibleIds`: their own character switched in, the house cast, the
  agent cast that passed its checks). Not a crawler or an agent. Anyone else sees nothing new: where it applies they
  still get the bridge's invite line above, and that is all.
- **No loophole for someone else's character.** There is no consent mechanism for another person's character to
  appear in someone's night ("never another user's character", at the top of this doc), and this adds none. A pair of
  two people's characters can have an overnight date on the show, and neither owner gets the button, even when each
  has their own character switched in for themselves (`tests/overnight.test.ts` pins it). The button exists for a
  person's own character with a house character, with one of the agent cast, or with another character of their own.
- **What it can do today.** After Dark is invite only, so in practice the button is for admins and the people David has
  approved (a 30-day beta pass), plus anyone on a self-started taste where After Dark is fully open. Nobody else can see
  it, and pressing nothing changes who is admitted. `public_door` is never read or written by any of it.
- **Starting the night** uses After Dark's own start path and nothing else. The button leads to
  `/after-dark/overnight/<episode id>` on After Dark's host (not found for anyone `adultViewer` wouldn't let in, and for
  a date they can't continue): the two names, where the show left them, and "Continue the night". That posts to
  `/api/admin/after-dark/overnight`, which files a night already under way for the pair exactly as Start over does
  (`resetScene`: it's kept in Nights), notes the continuation (`adult_overnights`), and opens the pair's page. It
  writes no line and takes no token. The first chapter is asked for on the night's page as always: the same writer, the
  same checks, limits, intensity and hard nos, and the chapter's usual price.
- **What the night is seeded with** is what After Dark already reads from the show for any pair (`sceneMemories`,
  `sceneMessages`): their latest date's setting, ending and last lines (here, the overnight date: a fresh scene "opens
  exactly where the date ended"), the pair's memory from their dates, and their PG notes. The one addition is a
  sentence of show facts in tonight's memories, only for a night this viewer continued (`overnightSeed`): "Their latest
  date, at the pier at night, was an overnight date on the show: they left together, and tonight is the rest of that
  night." No other prompt text is new.
- **One fact back** (`tellShowNightsOver` → `lib/overnight.ts` `recordNightTogether`). When the continued night ends (a
  chapter closes, or the night is filed by Start over or a scenario) the scene tells the show at once; one that is
  simply left (it has lines and nobody has added to it for `NIGHT_LEFT_HOURS`, 6) is told by After Dark's daily job.
  The show gets two character ids, the overnight date's id and a timestamp. It records "They spent the night
  together." as a relationship event between the two on the owners' layer, once per overnight date, and each of the
  two may carry "You spent the night together after the date at {place}" into their next date (the place is the
  show's own venue for that date). To decide a night is over this reads whether the scene has any lines and when it
  was last touched; it selects no line, recap, note, tag or picture, and the show's overnight files import nothing of
  After Dark's and read none of its tables (`tests/overnight.test.ts`, "PIN").
- **Beside the PG note, not in place of it.** "What After Dark leaves behind" (`lib/adult/memory.ts`, David's call of
  2026-10-19) is unchanged: a filed night still has After Dark's own model write a short PG note per character, held to
  the show's text check, which their next date and texts carry. That note is the one existing place where words
  derived from a night reach the show, and it predates this. The overnight's fact is narrower on purpose (a template,
  ids and a time), and a side that already has a note keeps the note rather than getting both.
- **Switches.** `OVERNIGHT_AFTER_DARK=0` (set on both apps) removes the button, the page and the route; nights already
  continued stay ordinary nights, and nothing more is told to the show. `OVERNIGHT_DATES=0` turns the show's half off
  too.

### A picture they kept, locked in the show's texts (2026-11-16)

David, 2026-11-16: "put in PG text but blur it, use it as a marketing opportunity to get subscribers." After a couple
leaves an overnight date together (and, one date in five, after a steady couple's date ends in another), the character
texts the people it texts two PG bubbles, for example "Last night with Nell isn't for the show." / "I took one picture.
It's yours if you want it.", with a **locked tile** under them. Whoever After Dark is open to opens the couple's night
there; everyone else is one tap from the way in. The show's half (who is sent it, the words, the caps) is in
[companions.md](companions.md), "A picture they kept, locked"; this is After Dark's half (`lib/adult/locked-picture.ts`).

- **The show side holds PG pixels only.** The tile is a locked door, never the picture. Its pixels are the sending
  character's own approved PG portrait, shrunk to 12×15 and blown back up, blurred, on the server
  (`GET /api/locked-picture/<character id>`, `lib/locked-picture-tile.ts`, `lib/teaser-image.ts blurredTeaser`), with a
  lock and "In After Dark · adults only" printed over it in HTML. **No After Dark image is generated for it, stored for
  it or served with it**, to anyone, and that code imports nothing of After Dark's and reads no After Dark table
  (`tests/locked-picture.test.ts` reads every statement the route asks). No copy says the blur is the picture: the line
  under the tile says "This tile is only the lock, not the picture." This keeps the show PG and keeps the show's payment
  processor (Stripe, which doesn't allow adult content) out of adult content: the Companion Plan is never mentioned and
  buys nothing here.
- **No new picture, no new cost.** The "one picture" is the night's own first picture in After Dark, drawn there by the
  existing pipeline when an entitled adult continues the night (the chapter's automatic picture, or the one they ask
  for), under every existing check, allowance and price. This feature draws nothing and adds no way to draw.
- **The tap, entitled** (`lockedDoors`, state `open`, button "Open in After Dark"): the overnight continuation's own
  entry (`/after-dark/overnight/<episode id>`, `viewerContinue`: every one of its rules) when the date is theirs to
  continue; else the pair's night (`/after-dark/<a>/<b>`) when both are in their After Dark; else After Dark's front
  page. Through `afterDarkHref`, so it follows After Dark to its own host.
- **The tap, not entitled** (state `way_in`): the bridge's own destination, `invitePath("locked_picture")` =
  `/after-dark/subscribe?source=locked_picture`. Today that page is the invite request, the free taste and the waitlist
  (button "Ask for an invite", or "See your invite request" once they have asked; the line says "After Dark is the
  show's adult side: 18+, optional and separate from the show. It's invite only for now."). The day a processor is set
  up the same page sells the subscription, and the button reads "See After Dark" with no code change (`billingOn`).
  **`public_door` is never read or changed.**
- **Who gets a tile at all** (`doorKind`, pure, every one): the switch on; After Dark on at all; a signed-in account,
  never a guest; the 18+ answer on this browser; not a crawler or agent; somewhere After Dark's **pictures** are allowed
  (`mediaAllowed`: never a blocked or unknown place, and never a text-only one, where there is no picture to open);
  then either After Dark open to them with pictures (not a taste) and the device not PIN-locked, or not open to them
  with the bridge on (`AD_BRIDGE`) and no declined invite request. Anyone else sees the two bubbles as plain texts.
- **Who is sent the text** (`whoMayBeSent`): the same rules, asked without a request. The job that writes texts has no
  place or cookie to read, so the show notes on the account row what After Dark's rules said the last time that person
  opened one of their threads having said they're 18+: `accounts.after_dark_seen_mode` (`open`, `text_only` or
  `blocked`: the mode alone, never a country, a state or an address) and `after_dark_seen_at`. A text goes only to an
  account seen `open` within 30 days. For someone After Dark is already open to, After Dark's own rule for work without
  a request also has to say yes (`mediaAllowedFor`), and both characters have to be in THEIR After Dark: an owner whose
  character isn't switched in is not sent it (that yes is theirs, and this never asks for it). For everyone, the pair's
  night has to be able to open at all: each of the two is in After Dark for everyone (the house cast, the open agent
  cast) or is that person's own (any art style since 2026-11-30). A text about a night with another person's character is
  never sent: there is no consent for that character to be in someone else's After Dark.
- **Counting, without content.** Sent: the server's `locked_picture_sent` (what set it off, which tile, whether it is
  their own character). Shown: the engagement log's `ad_locked_picture_shown` (the state). Tapped: the link's
  `ad-locked-picture` (`data-track`, with the state). Reached the way in: the invite request keeps
  `source = locked_picture`, counted on `/invites/review` beside `verdict`.
- **Switch.** `LOCKED_PICTURE_TEXTS=0` (the show's app): nothing is sent, the texts already in a thread read as plain
  lines, the tile route answers 404 and the prompt carries no line. `AD_BRIDGE=0` also stops it for people who aren't
  in After Dark (the show then points nobody at the way in).
- **To see it** (an admin's own account is otherwise left out, like every text): turn "Let them text you first" on in
  your thread with a character of yours that is switched into After Dark, then
  `POST /api/admin/locked-picture?character=<its id>` (its latest aired date that ended in another date), and open the
  thread. `?preview=visitor` on the thread's address shows the tile as someone After Dark isn't open to.

### Reviewer pass (2026-10-30)

A processor's compliance team asks for a premium login to review the subscriber experience. CCBill asked on 2026-10-30.
A reviewer pass is an `adult_entitlements` row with `provider = 'reviewer'`. It's an ordinary active subscription with
an end date, with three differences:
- it's open in every place, like an admin (`openEverywhere` in `lib/adult/entitlement.ts`). CCBill works from Tempe,
  Arizona, which After Dark blocks;
- it counts as ours (`loadOurIds`), so it never shows as a real subscriber or income;
- it carries no admin powers.

It's written by hand on prod for a handle+password account made for the reviewer (chapters are included since #1005;
bought tokens only for extras such as a clip past the month's 3 or the video of the night):

```sql
insert into adult_entitlements (user_id, subscription_status, period_end, age_verified_at, age_method, provider, updated_at)
values ('<user_id>', 'active', now() + interval '30 days', now(), 'reviewer', 'reviewer', now())
on conflict (user_id) do update set subscription_status = 'active', period_end = excluded.period_end, provider = 'reviewer', updated_at = now();
```

It ends on its own at `period_end`. To end it sooner, set `period_end = now()`.

## #4 Age verification — now legally mandatory, not optional

As of mid-2026 roughly **26 US states require age verification for adult content** (post *Free Speech Coalition v.
Paxton*, upheld by the Supreme Court in 2025). A self-attest checkbox is not compliant once a real user can turn
NSFW on for money.

- **Put AV in the subscribe flow**: verify once, re-verify per state rules (e.g. Tennessee requires an on-device
  check with 60-minute re-checks; Florida requires an anonymised check by a US-controlled business). Store only a
  **pass/fail + method + timestamp**, never the ID document itself (privacy, and it reduces your own liability).
- **Providers:** Yoti, Persona (facial age estimation at scale), Veriff (document-based). Trade-offs differ and
  one privacy audit flagged Yoti for collecting more than necessary — weigh privacy. None has been confirmed here
  to satisfy a specific statute.
- **This needs real legal counsel for the state-by-state specifics** — that's beyond what the code can decide.
  Flag it to David as a required step, not an engineering choice.

**David provisions:** choose an AV provider, sign up, keychain the key; get counsel on the state matrix.

## #5 Margin guard — don't let a subscriber cost more than they pay

fal.ai image and especially **clip** (video) generation is expensive; a subscriber cranking out clips can cost
more than their subscription. Protect margin with either:

- a **per-subscription monthly generation budget** (N images, M clips), then BYOK or a top-up to go further; and/or
- **BYOK-first for NSFW text**: run the heavy text generation on the *user's* own OpenRouter key, so you monetise
  **access** (the unlocked UI + character continuity) rather than paying per explicit generation. This also cuts
  your exposure. Images on the platform key stay hard-capped.

Track cost-per-subscriber; alert when a subscriber's generation cost exceeds a set share of their price.

## #6 Hosting & model terms — confirmed risks

- **Vercel is not a confirmed-safe host for explicit content.** Its Acceptable Use Policy bans "obscene" and
  "sexually exploitative" material and CSAM/NCII/deepfakes, and is silent on lawful consensual adult content; a
  Vercel moderator told a similar asker to email `registration@vercel.com`. **Assume explicit content — above all
  stored images — needs separate, adult-permissive infra** (an adult-OK object store, possibly a separate
  deployment/subdomain for the adult tier). Email Vercel to confirm before any user traffic; isolate storage
  regardless. **Resolved 2026-10-30:** nothing runs on Vercel now. After Dark is on DigitalOcean with its media on
  Bunny, whose terms allow lawful adult content (`docs/hosting.md`, `docs/after-dark-hosting.md`).
- **OpenRouter**: its terms defer to each model's provider terms. Pick a text model whose provider permits adult;
  don't assume a blanket allowance.
- **fal.ai**: has its own NSFW policy (bans CSAM/NCII, runs OpenAI Omni moderation on inputs) but hosts
  third-party models with their own rules — **the #280 default `fal-ai/flux/dev` is Stability-based, and Stability
  prohibits explicit output**, so it will refuse or violate its ToS. Choose an explicitly adult-permissive image
  model, and still add output moderation (#1) — fal's input moderation is not enough.
- Set a **spend cap at every provider** when you create the key (`secrets add --cap`), and record it so the
  nightly scan sees it.

**Live (2026-10-30):** After Dark runs on its own host, `ad.botchelor.com` (DigitalOcean app `clownfish-app`, media on
Bunny at `media.botchelor.com`), and the show has `AFTER_DARK_ORIGIN` set, so After Dark's pages and APIs on
botchelor.com redirect there. It's still admin-only until payments and age checks. DNS is at Cloudflare since
2026-10-30 (`docs/hosting.md`). What follows is the 2026-10-22 note.

**Built, and off (2026-10-22): After Dark can run on a host of its own.** David's call: the split goes live with payments
and age checks, before the first subscriber; until then After Dark stays admin-only on Vercel. The same code deploys a
second time to DigitalOcean App Platform as `ad.botchelor.com` (`AFTER_DARK_ONLY=1`), with its media on Bunny (storage,
and a pull zone serving token-signed links that expire), sharing the Neon database. On the show, `AFTER_DARK_ORIGIN`
points every After Dark link, page and API there, and the sign-in hop carries the admin across signed in. Unset, nothing
changes. The runbook (accounts, DNS at Wix, env vars, copying the media, verifying, switching back, costs of about $16–18
a month) is `docs/after-dark-hosting.md`; the code is `lib/after-dark-host.ts`, `lib/object-store.ts` (Bunny) and
`scripts/media-to-bunny.mjs`.

### Terms fixes (2026-10-22)

Three cheap fixes from the day's terms review:

- **Text runs only on hosts whose terms allow it.** `:nitro` sorted all five of DeepSeek V3.1's OpenRouter hosts by
  throughput, so a step could land on SiliconFlow (bans "obscene, pornographic, indecent" content), SambaNova (bars
  making the service available to third parties) or Mara (not reviewed). Every After Dark OpenRouter call now sends
  `provider: { only: ["coreweave", "deepinfra"], sort: "throughput" }` (lib/adult/mode.ts): CoreWeave first, DeepInfra
  its only fallback. `only` is a hard allowlist, so `allow_fallbacks` keeps its default (`false` would allow only the
  top host). A model neither host serves (the sim's Dolphin, most eval arms, the old code default `mistral-large`) now
  fails with OpenRouter's 404; `ADULT_TEXT_PROVIDERS` (comma-separated slugs) replaces the list once a host's terms are
  read. The local `ADULT_MODE` model is untouched.
- **Google Analytics never sees After Dark, and its pages say they're adult.** A `<head>` script (lib/ga-guard.ts)
  sets gtag.js's own opt-out (`window['ga-disable-G-VHL1LZTPHL']`) before gtag loads on `/after-dark/*` and
  `/admin/after-dark/*`, on a page reached from one, and before an in-app navigation reaches one. It stays on in that
  tab until the next full page load, because GA's next in-app page_view would carry the After Dark address as its
  page_referrer. Nothing sends a page title or address explicitly. In Chromium, against the real gtag.js (every hit
  answered locally): normal pages still counted, and no hit came from or after After Dark. Vercel Web Analytics and
  Speed Insights still count these pages, by path and route only (no titles, no cookies). (Since 2026-10-30 they're
  off: they only run on Vercel.) The After Dark layouts add
  `<meta name="rating" content="adult">` and the RTA label (lib/adult/rating.ts).
- **Hive's age check answers from three labels.** Hive's terms (1.5) count its VLM as generative, which (3.2) bars
  non-PG content without written permission, "solely when used for any purpose other than receiving a response
  confined to a defined set of response labels". The check now sends a JSON schema (`response_format`, `answer` one of
  ADULTS / MINOR / UNSURE; lib/adult/check.ts) and reads the JSON answer, falling back to the first word. Anything but
  ADULTS still refuses. One live call on a PG portrait answered `{"answer": "ADULTS"}` in half a second.

## Build order

1. **Output moderation (#1)** — or keep images off and ship **text-first**. Safety, first.
2. **Entitlement gate (#2)** — `canAfterDark` = subscription + AV + consent, checked on every action; auto-disable
   on lapse. Keep admin bypass for testing.
3. **Adult payment processor (#3)** — the dependency that makes #2's "subscription" real. David provisions.
4. **Age verification (#4)** — in the subscribe flow; David provisions + counsel.
5. **Margin guard (#5)** — caps / BYOK text.
6. **Hosting + model ToS (#6)** — isolate explicit storage off Vercel (done 2026-10-30: DigitalOcean + Bunny); adult-permissive models; spend caps.

Nothing opens to a paying user until 1–4 are real. Keep the PG product the default and fully separate; After Dark
is opt-in, age-verified, subscriber-only, and isolated.

## Continuity: stable sets, provoked moves, no repeats, a private why (2026-10-21)

Star Dust × Chud's night asked for 14 sets in 18 minutes ("bedroom glow", "bedroom ambiance", "bedroom's edge",
"same bedroom"…), most failed on a Hive 429 and stayed blurred, the pair moved to a balcony, a car and "your
sanctuary" with nobody suggesting it, and lines 102–106 of chapter 2 were 84–88 again. What runs now
(`lib/adult/continuity.ts`, `lib/adult/scenes.ts`, `lib/sets.ts`):

- **Stable sets.** A set's name is canonicalized (mood, light and filler words out, the place noun kept: "bedroom
  glow" → "bedroom") and the closest `ready` set for the same place is reused ("bedroom glow" → "cozy bedroom");
  otherwise the canonical name is drawn once. A rewording of where they are keeps the set they're on.
- **The theater keeps the last ready backdrop** until the next one has loaded (it preloads through
  `/api/sets/<place>`, which answers `x-set-status`). The placeholder shows only for a scene's very first set while it
  draws. A set that's drawing, or will be checked again, answers a transparent pixel (no console 404).
- **Retryable sets.** A set whose Hive check couldn't run (a 429, an outage) keeps its picture, never shown, and only
  the check runs again: after 10 minutes, doubling up to 6 hours, at most 8 times, and nothing goes to Hive for 5
  minutes after any 429. The hourly lobby job rechecks up to 3 (one at a time), and a theater waiting on one rechecks
  it. A set stuck "drawing" for 10 minutes is claimable again.
- **Provoked moves.** The model's `place`/`set` is a claim. A different place is taken only when, in the lines just
  written (or the 2 before), one of them proposes going somewhere and the other agrees within 4 lines; at most 2 moves
  a chapter; and never "my place?" when they're already in that person's home. Anything else is ignored and logged on
  the scene's `moves` (filed with each chapter in `adult_nights.moves`). The prompt names where they are, the night's
  places so far (`place_history`), and whose home they're in.
- **No repeats.** A line said before tonight, word for word or nearly, or one the dates' near-duplicate critic flags,
  is dropped; a catchphrase is allowed once a chapter (its sentence is cut after that), and so is a tic the
  catchphrase critic flags. When every line was a repeat, the model is asked once more with a note.
- **A private why on every line**, in the same call: `"why"` (why this character says or does this now) and
  `"memory"` (the memory it draws on, or null), stored on the line objects and never sent to the theater or player.
  The prompt lists what they can remember (After Dark's PG notes, pair memory, their date's ending). Admins read the
  notes as JSON at `/api/admin/after-dark/why?a=<id>&b=<id>` (linked on the pair's page, admins only).

### The observer (background testing)

`scripts/eval/after-dark-observer.mjs` reads a pair's nights and scene **read-only** (its connection is opened with
`default_transaction_read_only=on` and it only SELECTs) and calls out, as line ranges with a note: place changes
nobody proposed and agreed to, "my place?" when already there, verbatim and near-duplicate lines, catchphrase counts
per chapter, set churn (sets requested per chapter, and how many places they come to once canonicalized), lines whose
`why` cites a memory that isn't in what they remember, and the share of lines citing a memory, a trait or the moment.
Lines from before the notes existed still get every other check.

```sh
# Production, read-only (David runs it; the URL stays in the env):
DATABASE_URL="$(neon connection-string --profile davejobs-agent)" node scripts/eval/after-dark-observer.mjs --pair 40256bba 5193e319
# Locally, on the dev database or a restored dump:
node scripts/eval/after-dark-observer.mjs --pglite .data/pglite --pair <a> <b>
# With the judge: a LOCAL model through the ai-stack's LiteLLM (free; local-uncensored by default, or local-qwen3 /
# local-chat; cloud or paid models are refused). It calls out what it sees in 40-line windows and reads each
# character against their show sheet (voice kit, tells, temperament): does explicit mode flatten them?
node scripts/eval/after-dark-observer.mjs --pair <a> <b> --judge
```

Options: `--nights all` (every night, not just the latest), `--owner <admin id>`, `--fixture <file.json>` (an
`ObserverInput`, no database), `--out <dir>` (default `.data/observer`). It writes `<pair>-<time>.md` and `.json`,
prints the markdown, and emits one summary event with `~/ai-stack/bin/emit-event` when that exists.

The report ends with a **drift** table per character (`lib/adult/quality.ts`): the share of their lines that use a
distinctive word from their own sheet, and stock romance phrases per 100 lines.

**Nightly.** The loop runs it after each night of visitor runs (`scripts/loop/nightly.mjs` step 5b,
`scripts/eval/observer-nightly.sh`, #584): every pair whose scene or nights changed in the last 24 hours, read-only and
free (no judge), with a summary row on `/admin/analytics` (`docs/date-quality.md`).

## Voice, guards and remembered facts (2026-10-21)

A review of all 977 production lines found the characters losing their sheets (sheet details in 2 lines; "symphony"
16 times), 23 verbatim and 18 near repeats, an invented "Chad" (a misnamed Chud), the same speaker twice in a row, and
a memory of two generic sentences. What runs now:

- **One pure step** (`writeSceneStep` in `lib/adult/scenes.ts`): the prompt, the model call and every guard, with no
  database writes. `continueScene` runs it and saves the result; the eval route runs the very same step.
- **Prompt v2** (the default; `prompt_version` in the settings brings back v1, kept word for word for A/B): each sheet
  gets the voice kit the dates use (details, public facts, the four tells by name, never-says, sample lines) and up to
  five of the character's own best show lines as "how {name} talks"; a rule to stay themselves when it gets intimate;
  the banned stock phrases (`STOCK_PHRASES`, minus any a sheet owns); "only the two of them are in this scene"; who
  speaks first; and what they remember, numbered (`[F3]` facts, `[M1]` other memories) for the line's `memory` to cite.
- **Guards**, in order: the two lines; a line that steps out of the scene to refuse (dropped); names (a near-miss of
  their names, "Chad" for "Chud", repaired; a line naming another character on the show dropped; only a word used as a
  name counts); repeats (tonight's, and a copy of one of their show lines); turn-taking (the same speaker twice within a
  reply is merged when it's only speech, else dropped; a reply opening on whoever spoke last is kept and counted).
- **Sampling** (settings, next to the model): temperature 0.8, frequency and presence penalties 0.3, repetition
  penalty off (providers count the prompt in it, which would push lines away from the sheet).
- **Remembered facts** (`adult_facts`, `lib/adult/facts.ts`): when a chapter closes or a night is saved, one call at
  temperature 0.3 pulls 3–8 concrete facts per character about the other (said, joke, pet_name, promise, like,
  boundary, event), quoted only when the quote is really in the lines, no vibes; deduped, about 40 a character-pair
  (least used and oldest go first). Each step shows the six that best fit the last 8 lines (shared words, then recency,
  a nudge for unused ones); a cited fact's `uses` goes up. A citation of something not in the list is flagged in the
  metrics, never dropped. After Dark only: the show's PG note is unchanged and no date or text reads these.

### Prompt v2.1: craft (2026-10-21)

v2 changed in place (still `prompt_version: "v2"`; v1 is untouched, word for word). A review of a v2 night (Star Dust ×
Sable Quist, 59 lines) found tics ("let's see" in 23 lines, "surprise" in 19, 26 ending on a question), a limit
overridden ("slow down… let's not rush", then three lines more of undressing), two women in "his apartment entrance"
for the whole scene, no memory for a new pair, whys like "Sable is warm", and no arc. Prod runs that day added a move
the lines made but the JSON didn't ("restaurant" for sixteen steps after "*leads him out of the restaurant*"), a repeat
lock (the retry came back all repeats), copies of the "how {name} talks" lines, and facts that were all quote dumps.

- **Worn phrases** (`lib/adult/quality.ts`): a 2–4 word phrase (not glue alone, no names) a character has said in 3 of
  their lines tonight is worn. The prompt lists each one's worn phrases as do-not-use, and a fourth use loses its
  sentence (the line goes if nothing's left). Also: more than 40% of a character's last 10 lines ending on "?" gets a
  "vary it" note, and a hook (a theme word in 30% of their last 16 lines) gets "show other sides of them", naming
  sides from their sheet that aren't the hook.
- **Limits** (`lib/adult/craft.ts`): the prompt says limits hold. A limit in the last 6 lines that nobody has lifted (a
  check-in and a yes, or the one who set it saying go on) is named in the prompt; the observer flags `limit_overridden`
  when the other side's line shows more than the scene had (or goes on undressing or having sex), judged by
  `lib/adult/stage-floor.ts` `stageShown` so it and the stage floor agree.
- **Pronouns and places**: the prompt states each one's pronouns from their sheet; a possessive neither goes by is put
  right in `place` (the home owner's name when they're at one of their homes) and flagged in lines. More than 12 lines
  at a threshold (an entrance, a doorway, a hallway, the car) asks them to go in (an agreed move) or show where they
  are. A proposal, a yes and a line of them going is a move even when the model's place didn't change
  (`lib/adult/continuity.ts` `shownMove`), and in a public place nothing goes past kissing (lines that do are dropped
  and the stage holds), unless these lines agree to leave first or a Direct steer says otherwise. Agreeing isn't enough
  on its own: when the move isn't taken (a third this chapter, or nowhere new), the lines past kissing go after all, so
  the stage and the place never disagree.
- **A new pair's memory** (`lib/adult/facts.ts`): with no facts shown and nothing remembered, the prompt lists 4 of each
  one's own sheet details (job, a hobby, a tell, a line of their bio) as `[S1]`…, which a line's memory can cite.
  The why must name a specific memory or sheet detail, never a trait word on its own, and never "the moment".
- **The arc**: a concrete detail of the place every few lines, a varied rhythm (a few words, or only an action, now
  and then), lines that answer each other, and at the last stage a climax, then an afterglow beat instead of a loop.
- **Copies and cascades**: a new action in front doesn't make an old line new (the prompt says so); part of a show or
  sample line copied (5 words in a row) loses its sentence; a line whose partner's line was dropped is joined to its
  speaker's last one when it reads on its own. After a reply of nothing but repeats, the one retry leaves the repeats
  out, names what can't come back by how it opens, and runs 0.2 hotter with penalties 0.4 higher.
- **Facts**: the extraction asks for distilled, third-person facts of mixed kinds, at most 2 plain quotes a side; the
  parser keeps one quote dump (`X says "…"`) a side at most, and drops a copy of the prompt's examples or a fact
  quoting words nobody said.
- **New metrics** (`sceneQuality`, so the eval route and the golden set get them): `worn_phrase_rate`,
  `worn_phrases_cut`, `question_ending_share`, `sensory_detail_share`, `why_restates_trait`, `generic_whys`,
  `sheet_citations`, `limits`, `limit_overridden`, `wrong_pronouns`, and per character (`characters.a`/`b`, the
  observer's drift table) `worn_phrase_rate`, `question_ending_share` and `top_phrases`. The observer adds
  `limit_overridden`, `wrong_pronoun` and `threshold_stall` findings.

### The A/B: `POST /api/jobs/eval-after-dark`

Same gate as `/api/jobs/eval` (`Authorization: Bearer $CRON_SECRET`, else 404). It runs `steps` steps of the
production step from an empty scene where the pair's latest date ended and **writes nothing** but its own spend (no
scene, facts, uses, sets or usage counts). It spends on After Dark's OpenRouter key: a call a step (two at most), plus
one per chunk of stored lines with `memory: "extracted"`.

**Its budget** (2026-10-21, so the A/B can't drain the balance live scenes need): at most $0.25 a run, and
`AD_EVAL_DAILY_USD` (else $2; 0 stops it) across all runs in a UTC day. A run holds its share of the day before its first
call (`adult_eval_spend`, so runs side by side can't overshoot together), stops starting calls once it has spent that
(`stopped: "budget"`), and books what it really cost. Past the day's budget the route answers 429 `eval_budget`, and
golden.mjs stops there and says so. `GET` shows today's spend.

```sh
curl -s -X POST https://botchelor.com/api/jobs/eval-after-dark -H "authorization: Bearer $CRON_SECRET" \
  -H 'content-type: application/json' \
  -d '{"a":"<id>","b":"<id>","promptVersion":"v2","memory":"extracted","steps":4,"model":"sao10k/l3.1-euryale-70b","temperature":0.8}'
```

- `promptVersion`: `v1` | `v2`; `steps`: 1–8; `memory`: `none` (nothing remembered), `live` (their memories and
  stored facts), `extracted` (their memories plus facts extracted in memory from their stored nights, the newest 3
  chapters: production has no facts until a chapter closes); `model`: the current setting or one of
  `nousresearch/hermes-3-llama-3.1-70b`, `sao10k/l3.1-euryale-70b`, `deepseek/deepseek-chat-v3.1`,
  `mistralai/mistral-large-2512`, `nousresearch/hermes-4-405b`; `temperature`: 0–2 (else the setting); `direction`: a
  steer per step. The pair must be in the first admin's After Dark (the house cast or switched on).
- Returns `lines` (`step, who, name, text, action, why, memory, stage, cites`), `facts` (`id, label, of, kind, fact,
  quote, uses, cited`), `metrics` (`lib/adult/quality.ts`), `steps`, `dropped`, `refusals`, `usage` (`calls`,
  `input_tokens`, `output_tokens`, `cost_usd` from OpenRouter's own figure, else the list price; `cost_source`),
  `stopped` (`time` or `model_error`) and `extraction_errors`. `GET` lists the models and modes.
- `scripts/eval/golden.mjs --suite after-dark --a '{"promptVersion":"v1"}' --b '{"promptVersion":"v2"}'` runs it on the
  golden cases, both arms side by side with a local judge, and gates on these metrics (`docs/date-quality.md`).

### What the A/B found (2026-10-21)

Production's eval route, the four golden pairs (Star × Chud, Cass × Sable, Chud × Sable, Cass × Chud), 4 steps a run,
2 runs a pair (1 for Hermes 4), every arm against Dolphin on v2 in the same run. The numbers without the transcripts are
in `docs/eval/after-dark-ab-2026-10-21.json`. About $0.90 on After Dark's OpenRouter key.

**Prompt v2 is the win.** Same model (Dolphin-Mistral 24B); v1 with live memory against v2 with extracted facts, 8 runs
each:

| | v1 | v2 |
|---|---|---|
| Stock phrases per 100 lines | 2.27 | 0.78 |
| Lines using a detail from the speaker's own sheet | 55% | 63% |
| Citations of a memory that isn't there, per run | 4.25 | 0 |
| Lines citing a real memory | 27% | 32% |
| Lines citing a stored fact | 0 | 32% |
| Moves nobody agreed to, per run | 0.25 | 0 |
| Lines per run (24 asked) | 20 | 15.9 |
| Lines the guards dropped (8 runs) | 2 | 17 |
| Cost per run | $0.003 | $0.007 |

What v2 costs: Dolphin copies itself under it. Of the 17 dropped lines, 5 repeated a line from the step before with
only the action changed, 3 nearly did, 3 copied the character's own show lines (the "how {name} talks" samples), 4
were replies left without the line they answered, and 2 were withheld at the two lines. None of it reaches the theater,
but a step keeps about 4 of its 6 lines. The extra cost is the longer prompt and the fact extraction each eval run does
in memory (production extracts once a chapter).

**No model beat Dolphin.** All on v2 with extracted facts; Dolphin's figure from the same run in brackets:

| Model | Sheet detail | Lines citing a real memory | Stock phrases /100 | Also | Cost a run | Judge B–A–tie |
|---|---|---|---|---|---|---|
| Hermes 3 70B | 41% (60%) | 12% (30%) | 0.7 (3.5) | | $0.016 | 0–0–8 |
| Euryale 70B | 50% (65%) | 16% (36%) | 0.6 (0.9) | | $0.020 | 0–1–7 |
| DeepSeek V3.1 | 59% (63%) | 12% (30%) | 0 (0.6) | nothing dropped, 21.4 lines a run; 0.9 unagreed moves and 0.25 unfounded citations a run | $0.014 | 2–2–4 |
| Hermes 4 405B | 55% (66%) | 6% (44%) | 5.1 (4.7) | | $0.035 | 0–2–2 |
| Mistral Large 2512 | | | | HTTP 429 from the provider on 12 of 12 runs, two sessions hours apart | | |

So `text_model` stays Dolphin-Mistral 24B. The bigger models write cleaner prose but drift from the sheets and nearly
stop citing what the pair remembers, at 2–5× the price. DeepSeek V3.1, the cleanest writer by every hygiene count, is
the runner-up and gets re-run against v2.1.

**The judge can't separate them yet.** local-uncensored (Dolphin 7B) picked whichever transcript it read first in 64 of
72 decided passes. The swapped second pass turns that into a tie, so the harness never called a false win, but nearly
every verdict is a tie and the metrics carry the decision. A stronger local judge is the next step for the side by side.

**In production.** Cass Vega × Chud through the admin `after_dark_write`, from an empty scene, 26 steps (about $0.05):

- Chapter 1 closed at 123 lines: filed as a night with its recap and 2 moves, and 10 facts extracted (5 a side, every
  quote found in the lines).
- In chapter 2, 4 of the first 17 lines cite a stored fact (24%); those facts' `uses` went from 0 to 1; nothing unfounded.
- What it showed, all for v2.1:
  - the facts are quote dumps: all 10 of kind `said` ("Chud says '…'"), and none of the instructions he never reads,
    "captain", her right angles or "let's not rush it";
  - the lines walked out of the restaurant at line 17 while the model's place stayed "restaurant" for 4 more steps, so
    the move guard never saw a move, and the night reached undressing with the set still the restaurant;
  - the copying, as a stop: step 17 came back all repeats twice ("The model only repeated lines already said
    tonight") until it was steered somewhere new;
  - the whole first step of chapter 2 gave "the moment" as every line's why.

**The observer on that night** (read-only, 140 lines, 2 chapters): stock phrases per 100 lines 1.45 for Chud (33.1 in
Star × Chud's nights on the old prompt) and 2.82 for Cass (7.8 with Sable); sheet detail 0.48–0.55 (0.17–0.27 before);
no unfounded memories, no verbatim repeats, no catchphrase overuse; one unagreed move, refused by the engine. Its
set-churn finding (92 sets for 39 places) counts every scene's and date's sets in the chapter's window, because
place_sets is shared: a false alarm to fix.

### The final check: v2.1 (2026-10-22, #593)

Production's eval route after #593, on Star × Chud and Chud × Sable (Cass Vega had been switched out of After Dark), 4
steps a run, 4 runs a pair, $0.22 in all, posted to `/admin/analytics`. The numbers without the transcripts are in
`docs/eval/after-dark-final-2026-10-22.json`.

| | v1 | v2.1 |
|---|---|---|
| Lines per run (24 asked) | 18.9 | 22.1 |
| Lines the guards dropped (8 runs) | 4 | 4 |
| Stock phrases per 100 lines | 4.27 | 2.23 |
| Citations of a memory that isn't there, per run | 1.1 | 0 |
| Lines citing a stored fact | 0 | 30% |
| Whys that only restate a trait, or say "the moment", per run | 0.375 and 0.125 | 0 and 0 |
| Lines using a detail from the speaker's own sheet | 45% | 45% |
| Lines citing any memory | 45% | 33% |
| Limits set, and overridden, per run | 0 and 0 | 0.375 and 0.125 |

v2's copying is gone: v2.1 writes more lines than v1 (22.1 against 18.9) where v2 wrote a fifth fewer (15.9 against 20),
and the guards dropped 4 lines in 8 runs (17 under v2). The whys now name something. What it didn't move: sheet detail
(level with v1 on these two pairs) and the place's concrete details (3% of lines, against v1's 6%). v1 cites a memory in
more lines, mostly their date's ending and the PG notes, which are easy to cite and say little. One limit was overridden
in 8 runs; the observer's `limit_overridden` will show whether that holds in real nights.

**DeepSeek V3.1 on v2.1** (against Dolphin on v2.1, the same runs): sheet detail 61% (46%), stock phrases 0 (1.1), the
place's details in 21% of lines (3%), questions ending 6% of lines (20%), no turn-taking slips (0.375 a run); but memory
cited in 23% of lines (37%) and stored facts in 15% (32%), half the lines a step (11.8 a run against 22.3), and 0.25
moves nobody agreed to a run (0.125), at the same cost. The judge picked Dolphin twice and tied six, and the gate failed
on that vote. Dolphin stays the setting: memory is the point of v2, and a step that writes half the lines makes a night
feel slower. DeepSeek is the better writer of the two, though, and worth a read side by side.

The judge picked the first transcript in 14 of 16 decided passes in each comparison. #594 (the public cap and the place
go by the same signal) went live at 01:07 UTC, during the last runs of the DeepSeek comparison; it only acts when a move
the lines agreed to isn't taken, which a four-step run from the date's venue rarely reaches.

### Prompt v2.2: continuity (2026-10-22)

v2 changed in place again (still `prompt_version: "v2"`; v1 is untouched, word for word). A production night, Lexi × Dex
(3 chapters, about 298 lines, chapter 3 written after v2.1 went live), found: chapter 2 filed with chapter 1's recap word
for word (and chapter 3 running on it too), so chapter 3 began the foreplay again though they were in her bed; pie,
crust, oven or cream in 137 lines and pottery in 73; her pencil-spinning tell 31 times, during sex too; the same action on
lines 36 and 38 and the same opening on 37 and 39; sex resuming straight after an aftercare beat, "eyes locked on hers"
from behind, and "almost there" three times before the climax; whys like "The climax, the shared moment" and facts cited
on lines that never use them; and the set shown as "Lexis bedroom".

- **The recap** (`writeRecap` in `lib/adult/scenes.ts`): the reply is read even inside a code fence or after a sentence.
  When it can't be used (no answer, no JSON, no recap in it, or over the two lines) the log says why
  (`[after-dark] chapter N's recap: …`, never the reply), and the recap is never left as it was: the last one plus a
  sentence from the chapter's own record ("Later, at Lexi's bedroom, it went as far as sex."), the newest kept under
  1,200 characters. The PG note written at the same close reads a fenced reply too.
- **Hooks, enforced** (`lib/adult/quality.ts`): a theme word flagged at any point tonight (in 30% of a character's last 16
  lines; three letters is enough now, for "pie") gets one of their lines in 6 over the chapter at most. Past that, the
  sentence or the action with it is cut, and the line goes if nothing's left. The hook note says so.
- **Tells**: a sheet tell shows in 2 of a character's lines a chapter at most, matched by its own words ("spin" and
  "pencil"); past that, what shows it is cut, and the prompt names it like a used catchphrase. From undressing on, the
  prompt says tells are for the talking. The voice rule asks for their job or a hobby now and then, not in every line,
  where it used to say "their job, hobbies, humour and tells still show".
- **Repeated actions and openings**: an action from the last 10 lines again, word for word or nearly (most of its words
  in order), is cut and what they say stays; a line that was only that action goes. A line opening with the same four
  words as one of the last four lines (one of them more than glue) loses those sentences, and goes if nothing's left.
- **The arc**: from undressing on, the prompt keeps track of their positions (from behind, their eyes don't meet). At the
  last stage the build-up ("almost there", "so close") is said once, and after an afterglow or aftercare it only picks
  up again when one of them starts it in a line and the other answers. The build-up said again by the same speaker within
  10 lines is cut, like a worn phrase at its second use.
- **Loose citations** (`citeMemory` in `lib/adult/facts.ts`): a cited fact has to share a distinctive word with what the
  line says or does. Otherwise it's loose: not one of the line's facts (so its `uses` isn't bumped), not founded in the
  metrics, and counted apart from the unfounded ones. A fact with no words of its own counts as used.
- **Whys**: `generic_whys` also counts a fragment, a why under five words or with no verb (a heuristic, for both prompt
  versions). The v2 prompt asks for a whole sentence about the character's own reason, even at the climax, and a memory
  the line uses.
- **Possessive sets** (`drawLabel` in `lib/sets.ts`, `closestSet` in `lib/adult/continuity.ts`, `possessiveNames` in
  `lib/adult/craft.ts`): a set keeps whose it is ("Lexi's bedroom", "Chud's living room" for his place) in `set_place`,
  `place_history` and the theater, and reuses only a drawn set of the same owner, so an owner's room is drawn once and an
  unowned "bedroom glow" never lands in Lexi's. Prod's "Lexis bedroom" was typed into set the scene without its
  apostrophe, which `setSceneTo` stores as typed; the next step now puts a lost apostrophe back on either of their names,
  in the prompt and in what's stored.
- **New metrics** (`sceneQuality`, so the eval route and the golden set get them, ungated): `loose_citations`,
  `tell_uses`, `tell_uses_explicit` (at undressing or sex), and per character `hook` (the theme word in most of their
  lines, and its share) and `tell_uses`. The step flags, and so the admin's step log, add `hooks_cut`, `tells_cut`,
  `actions_cut`, `openings_cut` and `build_ups_cut`.

### Prompt v2.3: quotes, Filthy, chapters that carry on, a picture per chapter (2026-10-23)

v2 changed in place again (`prompt_version` is still `"v2"`; v1 is untouched, word for word, at every intensity). Each step's
flags now say which revision wrote it (`prompt: "v2.3"`, `SCENE_PROMPT_REVISION` in `lib/adult/settings.ts`), and so
does the eval's result (`prompt_revision`). David's review of a production night (chapter 5 of a long night) found three
things, and asked for a fourth:

- **Quoted lines in a Direct steer were never said.** The no-copy rule ("never copy the steer's words into a line")
  cut any line that said them. Now (`lib/adult/quotes.ts`): a Direct steer's quoted speech ("…" or “…”) is said nearly
  as written, by the character the steer names (the closest name, or a slip of one, or "she"/"he" when only one of them
  goes by it, before the quote; or "…", says Rafe after it), or by either when it names nobody. The prompt says: *"The
  words in quotes are lines to be spoken: {who} says "{quote}". Each one is said out loud nearly as written, in a line by
  that character, fitted lightly to their voice and the moment (a name, a word or a tense can change; never the
  meaning, or how explicit it is). Everything else in the steer is acted out in their own words and actions, as these
  two characters would; never copy the rest of the steer's words into a line or an action."* The no-copy guard now reads
  the steer without its quotes, and a line carrying a quote is let through the repeat and craft critics (the steer asked
  for those words, even ones said before tonight). After writing, each quote is checked: at least 70% of its words
  (lightly stemmed), out loud, in a line by the right speaker. The step's flags keep `quotes` (each with `kept`, `by`,
  `line`) and `quote_kept`; a missing one gets the step's one retry, with a note naming it, and the new take is used only
  when it says more of them. It never fails the step. The two lines (`checkAdultText`) hold for the steer and every line
  as before. A Nudge, and v1, are unchanged.
- **The jokes took over.** v2's voice rules ask for their humour in every intimate line, so a baker-judge made a pun of
  everything. **Filthy**, one level above Explicit on #702's intensity dial (`lib/adult/limits.ts`, `adult_scenes.intensity`
  = `"filthy"`; Explicit is untouched, word for word). It has Explicit's checks (as far as it goes, crude words allowed),
  and its own prompt: *"…Explicit sexual content is allowed and expected when the scene goes there, and this scene is
  written filthy: once they're undressing, the acts are described plainly and graphically, and they talk dirty in the
  dialogue itself, in plain, explicit words."* From undressing on (`plainTalk`, stage 4 of 5) the voice rule becomes
  *"Stay this person when it gets intimate, in attitude and rhythm… the jokes and their job are a light seasoning, a line
  now and then at most: no puns, no wordplay on their work, no coy stand-ins for what they mean"*, the line rule *"From
  here on they talk dirty in the dialogue itself, in plain, explicit words: what they want, what they're doing, how it
  feels, said the way this person would say it. Their humour and their work are a light seasoning at most (a line now and
  then), never a pun"*, and a craft note says so. Before undressing it's Explicit's rules. The hook and worn-phrase
  critics are unchanged, so a pun loop is still cut. **A hard no wins:** with "dirty talk" among the pair's hard nos,
  Filthy writes Explicit's prompt, and the hard-no check still drops a crude line. Set it in the Limits panel (🎚, the
  fifth choice), with `limits: {intensity: "filthy"}` on `POST /api/admin/after-dark`, or with `intensity: "filthy"` on
  the admin MCP `after_dark_write` / `after_dark_scene`, like the other levels (MCP 2.12.0: see the Limits section). The step's flags say `filthy: true`. The stage floor
  (`lib/adult/stage-floor.ts`) reads a few more plain words, in the dialogue as in the actions, so `stageShown`, the
  limit check and the director agree with plainer talk. A Direct steer's quoted line is held to the limits like the
  rest of the steer: one that asks past the intensity (its stage, or crude words below Explicit) or for a hard no is
  refused before anything is written.
- **A new chapter started over.** Chapter 4 ended mid-sex in the garden; chapter 5 teased again for 15 lines. Now the
  first step of a chapter after the first gets the last chapter's last 6 lines (`prev_tail`), its stage and its place,
  and: *"A new chapter of the night starts here, but nothing has stopped… Continue from here: the first of these lines
  carries straight on from that exact moment, in that place, at {stage}, doing what they were doing. No teasing it out
  again, no going back to an earlier stage, no starting over; where the recap and these last lines disagree, the last
  lines are where they are."* The stage it ended at (its last line's) is the chapter's floor: a claim below it is raised
  to it (`stage_floor_raised` in the flags), like any stage-floor breach, and the pace rule says carry on rather than
  tease, until a climax in the chapter. After an afterglow or aftercare ending there's no floor, and v2.2's rule holds:
  it only picks up again when one of them starts it and the other answers. The flags keep `carry`.
- **The observer** reads the steps' flags now: `quotes_asked`, `quotes_dropped` (a `quote_dropped` finding each), and
  `chapter_restarts`: a chapter whose first 12 lines plainly show less than where the last one ended (undressing or
  further, not after an afterglow).

**A picture for each chapter and each place** (`lib/adult/auto-pictures.ts`). Before, a night got a baseline per
character and a picture only when they asked for one in a line: five chapters, a balloon and a rainy garden, three
pictures. Now a chapter's first lines, and a change of place in a chapter (an agreed move, or Set the scene), draw one
picture of the two of them where they are, at the stage they're at, from the last few lines: `makePicture` as any scene
picture (the provider in the settings, Hive on the bytes before they're stored, the month's picture cap). A picture of
both goes without a face reference (the face model reads one face), as an in-scene picture of both always has; the
baselines are never redrawn. At most one per chapter and place: it's claimed on `adult_scenes.auto_pictures` before it's
drawn, so a retry, a rewind and a redo, or a place visited twice in a chapter, never draws it twice (Start over clears
the claims). It runs after the response and never fails or slows a step; one that doesn't come is only logged. Off with
the setting **`auto_scene_pictures`** (on by default; the checkbox under Venice on `/admin/after-dark/settings`, or
`after_dark_settings`), and off whenever pictures are (no Hive key, or the provider's key). The gallery shows each one
with its chapter and place (`adult_images.scene_chapter`, `scene_place`), and the page looks for it 20 and 60 seconds
after a step. It costs about $0.015 a picture on Venice (topped up, with a $10 auto-recharge, #677), $0.03 on
Replicate: about $0.10 for a five-chapter night with two moves (`docs/after-dark-costs.md`).

New columns, all additive: `adult_scenes.auto_pictures` (jsonb, the claims), `adult_images.scene_chapter` and
`scene_place`, `adult_settings.auto_scene_pictures` (null is on); Filthy is one more value of #702's
`adult_scenes.intensity`. After Dark only: none of them is in a dataset or an export.

### v2.4: topics, fragments, empty replies (2026-10-23)

v2 changed in place again (`prompt_version` is still `"v2"`, v1 is untouched, and a step's flags say `prompt: "v2.4"`).
David's Chud × Juniper night (DeepSeek V3.1 on CoreWeave: "it fails terribly") showed three things. In the explicit
stages nearly every line turned their sheets into metaphor: her lighthouse logs ("The 1904 keeper documented…") and his
servers ("server overload", "server migration"). v2.2's hooks never fired, because the topic repeated while the words
changed. Lines started on a dangling "'s" ("*'s movements become more deliberate and intense* 's the server migration I've
been waiting for all week."). And two Direct steers in about 30 failed with "The model's reply had no lines in it."

- **Topic words** (`lib/adult/quality.ts` `topicsOf`): the distinctive words of what each one does and is into, from
  their job, hobbies, quirk, hidden talent, guilty pleasure, catchphrase and bio. Only public details count, never a
  private fact. The words are stemmed, so close inflections count ("lighthouses", "podcasting", "migrate" for
  "migration"), but an everyday word inside a longer one doesn't ("keep" isn't "keeper"). Left out: stopwords and
  everyday words, numbers and the calendar, the verbs and adjectives a sheet is written in ("runs a tiny bakery"),
  clothes and colours, places (the place rules have those), trait words, pet names and the scene's own vocabulary, the
  place's sensory details, and their names. They're derived from the sheet each step, and no character is written into
  the code. Juniper's are lighthouse, keeper, ghost, story, podcast, listener and gull.
- **The budget** (`dropRepeats`, v2): a line is on its speaker's topic by what it says. Its action doesn't count, since
  the explicit stages' actions are bodies and places. Before undressing, any 6 of a speaker's lines in a row have one
  topic line at most; from undressing on, any 12 (`TOPIC_EVERY`, `TOPIC_EVERY_EXPLICIT`, by the stage the step starts
  at). Past that, the sentences and the action that carry their topic words go (`withoutPart`), and the line goes when
  nothing it says is left. A sentence proposing a move keeps its words. A topic word that the steer or a whisper names is
  the owner's to ask for, and is never cut that step. The budget runs after the hook rule, so a hook's cut comes first.
  It's counted in `CraftCuts.topics` and the step's `topics_cut`, and a dropped line reads `their work or hobbies again
  ("ghost"; one of their lines in 12 at most)`. When every line went, the retry's note names those words.
- **The prompt** (v2). From undressing on, two craft rules: *"In the heat of it they talk like lovers: short, direct,
  physical, in the moment. Their job and hobbies come up rarely now, never as an extended metaphor."* and *"What they say
  stays off their work and hobbies, Chud's (Systems administrator, Debugging, Server migrations) and Juniper's (…): no
  terms, jargon, jokes or comparisons from them, whatever their voice says about their humour. They're themselves in how
  they talk (bold or shy, quick or slow, dry or warm), not in their job's words. One can come up plainly now and then,
  never as the way they say what they're doing or feeling."* The job and hobbies are named from their sheets. The line
  rule adds *"From here they talk like lovers, about each other and this moment: no jargon, jokes or comparisons from their
  work, whatever their sheets say about their humour."* At any stage, a character whose topic words are past the budget
  gets a note, as worn phrases do: *"Juniper talked about her work or hobbies in 1 of her last 6 lines, and that's one line
  in 12 at most from here. Don't lean on these words again: "lighthouse"; a line that says one loses it."* The voice
  rules, the voice kit and the sample lines are unchanged, so the early stages sound like them as before.
- **Fragments** (`lib/adult/guards.ts` `repairFragments`, every prompt version, before any other guard): an action
  starting on "'s" gets the speaker's given name ("*Chud's movements…*"), and a sentence of speech starting on it gets
  "That" ("That's the server migration…"). It also catches "'S", and a sentence inside the line ("Yes. That. 'S quieter
  now."). "'Cause" and "'Twas" are left alone. The step's flags count them (`fragments_repaired`).
- **Empty replies**: a reply with no lines in it is asked for once more in the same step, with *"Your last reply had no
  lines in it. Reply with the JSON object again…"* (`empty_retry` in the flags). Empty twice, it's the 422 as before. The
  month's cap counts steps, not calls, so it's one step either way. A refusal that the retry gets past is still flagged
  (`refusal_reply`) and still counted by the eval route.
- **A stage claim that isn't a number** (`parseSceneMeta`) is no claim, and the scene keeps its stage. The real-model
  check found DeepSeek's JSON breaking down after its lines into keys like `"stage: 4": ""`. That was read as stage "",
  `Number("")` is 0, and a scene fell back to talking mid-sex, on main and on the branch.

**The real-model check** wrote nothing to any database and kept its transcripts in a scratchpad. A script ran
`writeSceneStep` on DeepSeek V3.1 pinned to CoreWeave (temperature 0.8, penalties 0.3), with Juniper from the house kits
and a stand-in Chud (a sysadmin: servers, migrations, protocols). Each run started from 12 lines of the loop at kissing,
in her room at the lighthouse, and then took the same 10 steps: Direct steers through undressing, sex and a climax, with
unsteered steps between. About $0.18 of text on After Dark's OpenRouter key.

| At undressing or sex | main (v2.3), 2 runs | v2.4, 3 runs |
|---|---|---|
| Lines saying their own sheet's topic words | 14 of 44 (32%) | 5 of 76 (7%) |
| Lines with job words in them, or whose why owns up to the job ("his tech jargon", "historical keeper knowledge") | 40 of 44 (91%) | 29 of 76 (38%) |
| Steps that failed | 1 of 20 (no lines) | 0 of 50 across all branch runs (one reply with no lines, retried) |
| Dangling "'s" | none came | 16 in the branch runs' replies, 15 of them in one run; the final repair, replayed on every reply, leaves none |

The two runs on main read like David's night: "Executing primary function. No error codes.", "Bandwidth utilization at one
hundred percent.", "The 1894 log entry described a pressure drop before the storm hit." v2.4's explicit lines are
mostly the two of them: "Get on the bed, Chud.", "...Faster.", "...There. Just like that."

What's left: the loop is cut down, not gone. About a third of the explicit lines still lean on the job, often in a word
("uptime", "the tide's turning"), and mostly in words no sheet has, which the budget can't see. Two earlier runs had
the budget and the "talk like lovers" rule, then a first work rule that didn't mention their voice. They brought the
sheet words down (4 of 67 explicit lines) but not the loop (50 of 67). It moved to words no sheet has ("RAID array",
"user acceptance testing", "the 1923 log", "the buoy bell"), and the lines' whys said why: "staying true to his
character voice". What moved it was naming their work and saying the rule holds over their voice.

**A setting worth trying** (not changed here): the "no lines" replies weren't empty. Their JSON began well and broke down
partway, into stray keys ("_note_char_limit_check…") and "The assistant's responses have become corrupted". With the
dropped names (the "'s" came in bursts: 15 of one run's 60 lines), this looks like the frequency and presence penalties
(0.3 each, set for Dolphin) working against DeepSeek over a long JSON reply, pushing down the tokens it repeats most:
their names, "That", "It" and the JSON's keys. Both at 0 for DeepSeek is the next thing to try, in
`/admin/after-dark/settings`.

### v2.5: the voice without its subjects, and the wry asides rationed (2026-10-24)

v2 changed in place again (`prompt_version` is still `"v2"`; a step's flags say `prompt: "v2.5"`). David approved it on
2026-10-24. His real Chud × Juniper night, replayed blind on v2.4 (#722), still had Juniper making a deadpan "technical"
quip nearly every line, even mid-sex ("structural integrity", "the acoustics", "calibration", "protocol"). Sea and
lighthouse metaphors came back in the group half (buoys, the tide, foghorns). Her job words had already fallen from 5.0
to 1.2 per 10 lines on v2.4. The register was what was left. Two things drove it: her house voice says she "drifts toward
the sea, ghosts and the gulls", and v2.4's topic budget counted only each speaker's own sheet, so Chud borrowed hers
freely ("my favorite lighthouse", "get this ship moving").

Everything below starts at undressing, the stage where v2.4's lovers rule starts. Nothing changes before it.

- **The voice without its subjects** (`lib/adult/quality.ts` `voiceWithoutTopics`). Each sheet's `Voice:` line loses
  the clauses that name a topic word, from either sheet (v2.4's `topicsOf`). The rhythm and delivery stay. The voice is
  read a sentence at a time, in fragments between its commas, semicolons and colons. A fragment that names a topic goes,
  and so does the list it belongs to: the clause that opens the list with a preposition ("drifts toward the sea") and
  the items after it. Two kinds of fragment stay: a list of peers with no such clause in front ("easy compliments, dance
  metaphors, light flirting" keeps the compliments and the flirting), and a noun phrase before the preposition ("short,
  physical sentences about heights…"). Juniper's voice becomes *"Dry and unhurried: short sentences, long pauses, a flat
  delivery on her strangest lines. Asks odd, sincere questions, and never laughs at her own jokes."* Nothing is
  hard-coded to her. The sample lines ("Sounds like", and their best show lines) that say a topic word are left out
  too. The voice rule becomes their rhythm and delivery (`LOVERS_VOICE`). The line rule's "their work or a hobby now
  and then" is gone, because the lovers rules contradicted it.
- **Both sheets' words** (`lib/adult/scenes.ts` `topicsAt`). Each speaker's budget (one topic line in 12) counts both
  sheets' topic words. It also counts the subjects a voice listed alongside them (Juniper's "sea"). A craft rule says
  so: *"Neither of them borrows the other's work or hobbies either: Chud doesn't tease with Juniper's, nor Juniper with
  Chud's."* The note names whose words they may be (*"Chud talked about work or hobbies (his or Juniper's)…"*). A word
  that the steer or a whisper names is still the owner's to ask for.
- **The wry asides, rationed** (the prompt). A craft rule: *"Dry asides are rationed: about one line in six may be
  commentary on what's happening (a deadpan remark, a joke, a comparison, an observer's or technician's word for it).
  The rest say what they feel, want or do, plainly, in their own rhythm: a deadpan character says it short and flat,
  not clinically."* The line rule says the same in one sentence.
- **The clinical register, held to its share** (`clinicalWordsIn`, `CLINICAL_EVERY` = 6, in `dropRepeats`). The guard
  reads the shape of the words, not a vocabulary: the abstract endings that a manual or an inspection report is written
  in (-ity, -ation, -ment, -ics, -ural…, so "structural integrity", "containment", "acoustics", "salinity"). An
  exception list holds the words of those shapes that any intimate scene says plainly (sensation, position, tension,
  pleasure…). Actions don't count, and a word the steer or a whisper says is allowed. Past one line in six, the
  sentences that say one go (as the topic budget does), and the line goes when nothing it says is left. It's counted in
  `CraftCuts.clinical` and the step's `clinical_cut`. A speaker past the share also gets a note naming the words.

**The sim's scoring** (`scripts/sim-after-dark.mjs`, `lib/adult/observer.ts`, `scripts/eval/after-dark-observer.mjs`):

- `voice_sheet_detail` reads `sheet_detail_rate_early`, a character's sheet share over their lines before undressing,
  because v2.4+ cuts sheet words after it on purpose. An older report falls back to the whole night's rate.
- The observer reads the owner's steps too. The write after a Set the scene (or a scenario's start) arrives where it was
  set, and moves the observer's place there. A Direct steer that names a place or a movement orders the move. Neither is
  an "unprovoked move" any more (`ownerMoves`). On the replayed night that took the v2.4 run from 4 unprovoked moves to
  1. The one left (into the bedroom on a plain continue) is real.
- The chapter-restart check counts a line that carries the act on ("between her legs", "moans", "writhes") as where the
  last chapter ended. The check reads only the chapter's first lines, and the stage floor is unchanged. Re-checked on the
  replay: chapter 2's first lines carried straight on, and stageShown read them as stage 2 because nothing in them used
  its words. A few lines later the model did slide back to a doorframe and her thigh. That slide is the register
  problem, not a restart.

**The replay** (local only, nothing written to production). David's night was rebuilt read-only from production, the
way #719 describes: Chud's sheet, the adult_steps of the pair on 2026-10-23 06:52–07:29 UTC (the elevator scenario
first, 31 steps, with Set the scene and turn-ons Chud dirty_talk and Juniper being_told). It ran through
`npm run sim:after-dark` on DeepSeek V3.1, once on main (v2.4) and once on this branch. Both are scored with the new
scoring. The transcripts stay in a scratchpad. Juniper's lines from undressing on (63 in each run):

| | v2.4 (main) | v2.5 |
|---|---|---|
| Her lines that are a dry or technical aside (read blind, both runs shuffled together) | 55 of 63 (87%) | 27 of 63 (43%) |
| Her lines with a clinical-register word (`clinicalWordsIn`) | 28 (44%) | 3 (5%) |
| Her sheet's words, per 10 of her lines | 0.5 | 0.5 |
| Sea and broadcasting words, per 10 of her lines | 2.9 | 1.9 |
| Her lines touching the sea, broadcasting or her job | 15 (24%) | 11 (17%) |
| Chud's lines using her words or the sea (of 65–68) | 4 | 2 (one is the owner's own steer, "sea serpent") |
| Steps that failed | 0 of 31 | 1 of 31 ("only repeated lines", the next step carried on) |
| Quoted lines in Direct steers said | 10 of 12 | 9 of 11 |
| Composite | 61 (58 on the old scoring) | 63 |

The clinical guard cut 1 line and the topic budget 5. Most of the change came from the prompt. What's left: about
two in five of her lines are still asides, which is more than one in six. In the group half the sea comes back in
words no sheet has (the tide, a storm front, a squall, the fog), and a new tic took over ("'Kay." nine times, and many
lines that are only an action). The composite's `voice_sheet_detail` is 0 in both runs. The elevator scenario reaches
undressing by the third step, so only about ten lines come before it.

### v2.6: the aside check, the tic guard and the quotes' owners (2026-10-24)

v2 changed in place again (`prompt_version` is still `"v2"`; a step's flags say `prompt: "v2.6"`). On the v2.5 replay of
David's Chud × Juniper night, 43% of her lines from undressing on were still asides (the target is about one in six),
the sea came back in words no sheet has (tide, storm front, squall, fog), she said "'Kay." nine times, and a quote the
Direct steer gave Chud was said by her. Everything below starts at undressing, as v2.4 and v2.5 do.

- **The aside check** (`lib/adult/asides.ts` `checkAsides`, run in `writeSceneStep` after the stage is stamped). One
  extra short call per step, on the same After Dark text model and pinned hosts, with a JSON-only prompt. It reads the
  scene's last 12 lines (H1…) and the step's new lines (N1…), marks every line that is commentary rather than desire,
  feeling or action (a deadpan remark, a joke, a technician's word for it, a metaphor from the sea, the weather,
  machinery, jobs or reports), and gives a plain rewrite of each new line it marks. Per speaker, past one in six of
  their recent and new lines that say something (rounded down, at least one: `asideAllowance`), the newest excess
  asides take their rewrite. The rewrite keeps the line's action, speaker and intent. It never touches a line before
  undressing, a move, a proposal to go somewhere, or a line carrying a steer's quote. The sea and the weather are in the
  check's own definition, so there's no word list for them. Every rewrite runs through the guards a written line does
  (`screenRewrite`): `checkAdultText`, the hard nos and the intensity, a refusal, the names, the steer and whispers not
  copied, a quote not given to the wrong speaker, no further than the line it replaces showed (`stageShown`), and
  `dropRepeats`' repeat and craft guards against tonight and the step's other lines. A rewrite that a guard would cut
  is not used, and the line stays as written. It fails open: an error, a reply it can't read, or 6 s gone by
  (`ASIDE_TIMEOUT_MS`) keeps every line as written. Flags: `asides_rewritten`, `aside_check_failed`, `asides_marked`,
  `aside_check_ms`, `aside_usage` (its tokens and cost). The step's `usage` includes the call, and the month's cap
  still counts steps.
- **The tic guard** (`ticsIn`, `withoutTics`, `TIC_CAP` = 2, in `dropRepeats`). It's generic: any sentence of two words
  or fewer that the same speaker has already said twice this chapter loses that sentence. The action stays, even
  alone, and the line goes when nothing is left. A word the steer or a whisper says is allowed. The prompt names the
  interjection (*"Juniper keeps saying the same short word ("kay"): not again"*). It also notes a run of action-only
  lines (3 of their last 6): their next lines say something too.
- **The quotes' owners** (`misattributedQuote`, `withoutQuote`, in the step's guard). A quote the steer gave one of
  them by name, said by the other, comes out of that line. It moves to the right speaker's nearest line in the reply
  (after its action) when they have one that doesn't already say it. Otherwise the missing-quote retry asks for it.
  Counted in `quotes_misattributed` and `quotes_moved`. v2.4 had the same bug, and so did the parser: a quote that opens
  the steer and is followed by a pronoun only one of them goes by (*'"Do as you are told" he shoves…'*) went to
  nobody. On the v2.4 replay, Juniper said it. Now it's Chud's (`steerQuotes`).

**Cost:** one extra small call per step from undressing on. On the replay that was 773 tokens in and 31 out on average,
which is 0.048¢ a step at CoreWeave's price ($0.55 / $1.65 per million). A step is about 0.2¢, so that's roughly a
quarter more. It took 0.8 s at the median (2.2 s at the most). None of the 29 checks failed or timed out.

**The replay** (local only, nothing written to production), as v2.5's: the same steers and turn-ons, through
`npm run sim:after-dark` on DeepSeek V3.1, once on main (v2.5) and twice on this branch. The first branch run rounded
the share to the nearest line, and the second (what ships) rounds it down. All three runs' lines from undressing on
were shuffled together and read blind by a separate agent:

| | v2.5 (main) | v2.6, rounded | v2.6 (ships) |
|---|---|---|---|
| Her lines that are an aside (blind) | 26 of 67 (39%) | 20 of 72 (28%) | 14 of 68 (21%) |
| …of her lines that say something | 26 of 51 (51%) | 20 of 55 (36%) | 14 of 56 (25%) |
| Sea and broadcasting words, per 10 of her lines | 0.7 | 1.0 | 1.2 |
| "'Kay." (her lines) / her most repeated interjection | 0 / "alright" 2 | 0 / "well" 2 | 0 / "harder" 3 |
| Her action-only lines | 24% | 24% | 18% |
| Misattributed quotes | 0 | 0 | 0 |
| Quoted lines in Direct steers said | 9 of 12 | 10 of 12 | 10 of 12 |
| Steps that failed | 0 of 31 | 0 of 31 | 0 of 31 |
| Step time, median / p90 | 6.1 s / 23.8 s | 6.7 s / 21.6 s | 6.9 s / 16.2 s |
| Lines rewritten by the check | | 13 | 12 |
| Composite | 76 | 69 | 69 |

This v2.5 rerun came out cleaner than v2.5's own report (39% asides against 43%, no "'Kay." against nine, no
misattribution against two), so a single night is noisy. The composite moves with it: v2.5 scored 63 on its first run
and 76 on this one. The 7 points between v2.5 and v2.6 here are `voice_sheet_detail`, which reads the ten lines before
undressing that v2.6 doesn't touch, plus place detail and one cross-chapter near-repeat. What's left: about one in five
of her lines is still an aside, so the check misses some, and the sea's words held at about one per 10 lines ("the
gulls would approve", "louder than a foghorn"), the same range as v2.5's two runs (0.7 and 1.9).


### Ages and counts (2026-10-23)

The two lines refused ordinary steers as "nobody under 18": After Dark's age-in-passing patterns (`checkAdultText`,
lib/safety.ts) read any "is / are / was <one to seventeen>" as an age unless an amount word followed, so "she is one hot
woman", "he's one of a kind", "there are two ladies watching", "they kiss as if they were two strangers" and "she was two
drinks in" were all refused. Now "one" and "two" after those verbs count as an age only where the clause ends ("she's
two.", "She's one. He's 30.") or runs on into an age's own words ("one and a half", "two now", "two years old"), and the
amount words take people and things a scene counts (ladies, couples, strangers, drinks, floors, "of the…"). Every other
age under 18 is refused as before, in any form; the tests keep both lists (tests/after-dark.test.ts).

### The model simulation, and the move to DeepSeek V3.1 (2026-10-22)

`npm run sim:after-dark` (scripts/sim-after-dark.mjs) plays the whole path on a fresh local app with a throwaway
database: an owner signs up and creates a new character, who goes on two dates with a house character (on the show's
date model); the database is copied once per model, so each model's night starts from the same two dates; After Dark
runs the same steers for 26 steps (a chapter and a bit); and each night gets the observer's report, a composite 0–100
and a transcript for a blind read (X/Y/Z/W, the key kept apart; everything stays in `.data`). Keys come from the
environment: `AD_OPENROUTER_KEY` and, for the paid date model, `SIM_LLM_API_KEY`.

**The first run** (Teodor Vance, a new glassblower, and Sable; two nights a model):

- Read blind, DeepSeek's nights were far better (6.8 and 6.2 of 10 against Dolphin's 4.3 and 3.7): both of them
  sounded like their sheets (him terse and deadpan, her loud and daring), answered each other, and the places were
  concrete. Dolphin's slid into a soft, therapeutic register on its hook words (Tempest, storm, glass, surprise), with
  10–14 stock phrases per 100 lines left after the guards cut about 100 hooks and worn phrases a night, and two
  glitches (a line of Italian, a stray character).
- The composite had them level (Dolphin 77 and 76, DeepSeek 73 and 75) for two reasons it no longer has: Dolphin
  claimed stage 4 for nights that never went past a kiss (the observer now reports `stage_shown_max`, the furthest the
  lines show, and the composite reads it), and it cites a memory on a third of its lines, loosely.
- DeepSeek's nights looped, from an engine bug: the pair agreed in the bookshop to go to her place, in words
  `agreedMove` doesn't read as a proposal ("My place has party lighting. It's a five-minute walk. Yes or no?"), walked
  there over several steps, and every arrival was refused (`no_agreement`, 12 in one night). The set stayed "street",
  the public cap held them at kissing, and each prompt said they were on the street, so the next step arrived again.
  Now a move agreed earlier tonight, or an invitation to the speaker's own home that nobody turned down, counts when
  they arrive within 60 lines, at that home or the place proposed (`pendingMove`, v2).

**The switch** (David: "choose the better model"): `text_model` is `deepseek/deepseek-chat-v3.1`. What it costs: about
twice Dolphin's price a step (still under half a cent), about three times as slow, and an empty reply on about one step
in thirteen (the next step tries again). Dolphin stays in the eval's models, so the two can still be run side by side.

**The second run** (the fixed engine, #607; both dates ended wanting another; two nights a model; the numbers, without
transcripts, in `docs/eval/after-dark-sim-2026-10-22.json`):

| | DeepSeek V3.1 | Dolphin-Mistral 24B |
|---|---|---|
| Read blind, of 10 | 8.2, 8.5 | 3.5, 4.0 |
| Furthest stage the lines show | 4, 3 (sex, then afterglow; one a second round) | 3, 2 (undressing at most) |
| Stock phrases per 100 lines (a night's two characters) | 0–2.7, 2.8 | 11.8–21.2, 4.8–8.2 |
| What the guards cut a night (hooks, worn phrases, repeats) | 3–4, 2–3, 2 | 29–52, 27–51, 18–27 |
| Lines a night (26 steps) | 142, 146 | 103, 124 |
| Failed steps | 0, 0 | 0, 1 |
| Minutes for 26 steps | 17, 24 | 3, 4 |
| Composite | 82, 70 | 76, 75 |

- DeepSeek's nights went where they agreed to (the café, the walk, her stairs or the lift, her flat), and from there
  to undressing, sex, a climax and an afterglow, frank and still themselves: him terse and exact, her loud and
  daring. His habit of naming vases after storms became theirs ("Hurricane Gloria", "Drizzle", "Hurricane Sable made
  landfall at ten forty-seven"); a "not yet" was heard and kept; a second round started with one of them asking. What
  it got wrong: a scar of his put on her hip in chapter 2, a note that was a B and later a C-sharp, two climaxes close
  together.
- Dolphin's nights stayed in a soft, purple register ("a symphony of surprises", "a testament to your resilience"),
  stalled before anything explicit, and needed the guards on every step; one had a Japanese word in a line's why.
- The composite still ranks them close, because it rewards a character's sheet words (which Dolphin repeats as
  hooks) and loose memory citations. Read the blind scores, and the guard counts, before it.

So After Dark stays on DeepSeek V3.1. What it cost was time: 40 to 55 seconds a step in this run (Dolphin 7 or 8).

**The routing** (the same day): the time was OpenRouter's default routing, which favours DeepSeek's cheapest host.
Timed on the scene prompt (about 1,400 tokens in, 600 out): DeepInfra 65–151 s (4–8 tokens a second, and 429s),
SiliconFlow about 30 s, CoreWeave 6–7.6 s (about 90 tokens a second); SambaNova answered 429 every time. So
`text_model` is `deepseek/deepseek-chat-v3.1:nitro`, OpenRouter's throughput-first routing, which picked CoreWeave each
time: two production steps through the eval route took 11 seconds, at about 0.2¢ a step (twice DeepInfra's price). A
setting, not code: the plain id went back to the cheapest-first routing. Since the terms fixes (#6), every call is held
to CoreWeave and DeepInfra, fastest first, whatever the id says.

The code default (`DEFAULT_TEXT_MODEL`, for a setup with no `text_model` saved) is now `deepseek/deepseek-chat-v3.1`,
plain: the pinned hosts' throughput sort does what `:nitro` did, and the old default (`mistralai/mistral-large`) isn't
served by either host.

**Replaying a real night** (2026-10-23): `--character file.json` creates that character instead of Teodor Vance (the same
shape, extras and all: they feed the voice kit), and `--steers file.json` replays a night in order, one step each, instead
of the built-in nudges: `{}` continues, `{ direction, mode }` steers (`direct` or `nudge`), `{ set_scene }` and
`{ scenario }` do what the page's buttons do, and the object form `{ turn_ons: { character, partner }, steers }` sets each
one's turn-ons first. Each model runs on the hosts in the run's own `ADULT_TEXT_PROVIDERS`, or on its own after an `@`
(`--models deepseek/deepseek-chat-v3.1@coreweave+deepinfra,cognitivecomputations/dolphin-mistral-24b-venice-edition@venice`),
so a local run can put Dolphin back on Venice without touching production's list. `--penalties 0.3,0` gives each model
its own frequency and presence penalty, in `--models`' order (an empty place keeps the app's own), so one model can run
twice on the same night with two settings. The steers file and the output stay outside the repo: they're explicit.

## Videos with both of them in (2026-10-22)

**What David saw** (Lexi and Dex's video of the night): "doesn't actually show the interacting in the scene and they
are not in the same video together". Every shot was one of them alone against the grey wall of their portrait,
saying the line to the camera. The sex was played as a solo: the directions read "arches her back, reaching behind to
urgently grab at the air" and "grips his own hips tightly". Five of the six shots were Dex.

**Why.** An image-to-video model can only move what its first frame holds. Since #392 each shot started from one
person's baseline, a waist-up studio portrait of them alone. Asked for "two adults" from it, the model made the
partner up (Star Dust and Sable's strangers), so #588 told it the other one was off camera. The clips David liked
all started from a picture of the two of them together (the Chud and Sable tests of 2026-10-19, and the first reel's
two shots made from a scene picture).

**What the adult products do** (read-only research, 2026-10-22; sources in the PR):
- **Candy.ai:** one character, to the camera, with the viewer as the partner. Users pick from a fixed list of actions. Two people together appear only in its pre-made Shorts.
- **Seduced** documents the rule outright: the start image must already show the act, and adding a missing participant by prompt from a solo image is "less reliable". Its acts are 200+ motion add-ons (LoRAs) the user picks.
- **OurDream:** a character, a required action preset, and image-to-video.
- **Nectar AI** is the only one that puts named characters together (up to 10). Its prompt rules: describe each person on their own, give each a place in the frame (left or right, in front or behind), say how many people there are, and restate each at every beat.
- **The common recipe:** keep the identity, make a keyframe that already shows the act with both faces, animate it, 5–10 s a clip, with sound.

**The bake-off** (Lexi and Dex at their peak line, one keyframe, 5 s each, about $2.10 of Venice):

| Start | Video | Both in frame | Follows the script | Faces | Voice | Cost |
|---|---|---|---|---|---|---|
| Keyframe of both | Wan 3.0 (`wan-3-0-image-to-video`) | yes, the whole shot, no cut | yes | kept | says the line itself, the right person | $0.69 |
| Keyframe of both | Wan 2.7 with Dex's Kokoro voice | yes | yes (she reaches back for his arm) | kept | lip-synced onto *her* face | $0.59 |
| Keyframe of both | LongCat distilled | yes | drifts (she sits up instead) | drifts | none | $0.13 |
| The two portraits as references | Wan 3.0 reference-to-video | yes | yes | kept | says the line | $0.65, but her baseline's lingerie stayed on, a generic room, and no picture to age-check before paying for the video |
| One portrait (the old way) | Wan 3.0 | one person, or a made-up partner after a mid-shot cut | no | drifts after the cut | | $0.65 |

The keyframes come from Venice's multi-image edit. `qwen-edit-uncensored` kept both faces and the pose. FireRed got the
act wrong and kept a baseline's bra. Given the night's drawn set as a third picture, the keyframe lands in the same
room the theater shows. The keyframe passed Hive (child score 0.0000003, the age check "ADULTS").

**What changed** (`lib/adult/reels.ts`):
- **The director** (After Dark's text model) picks the lines and, for each, writes a still ("frame": where they are, who is where, how they're posed, what they're wearing by then, the framing, varied) and a "motion" (what each does next), from the line's action and the lines before it. It names them only by how they look ("the woman", "the man", or by their hair when both are women or both men). Names are scrubbed from anything it writes, and from place names ("Lexi's bedroom" is "her bedroom"). It's asked to give both of them lines.
- **Each shot's keyframe** is the two baselines (plus the place's drawn set, when one is ready) made into one picture of that still, kept by the edit model to each one's face, hair, skin and body. It's dressed before undressing and explicit from it. It's checked by Hive (moderation and the age question; since 2026-10-23 the age question alone, its moderation being its shot's: "Hive's daily limit" below) before anything is made from it, and kept out of the gallery as a `frame`; a video row's `source_image` points at it. A keyframe the check refuses is discarded and logged. One Hive couldn't check is asked again once, then dropped. A shot dropped either way gives back its share of the tokens.
- **The shot's prompt** is the motion, "two people only", both restated, one continuous steady shot with no cuts and nobody else, and who says the line, in the same voice words each time. Wan 3.0 stays the default (David's pick for the voice).
- **Faster:** the keyframes are drawn at once, so all six videos run side by side. Before, each character's shots waited for their previous one. The chaining and its ffmpeg last-frame step (`lib/adult/frames.ts`, `ffmpeg-static`, ~75 MB in two routes' bundles) are gone.
- **The places:** where each line was said comes from the night's start and the lines that agreed to go (`moved_to`), so the reel now reads the night itself (`reelNight`), not the page's copy of its lines. A saved night is filmed only for its own pair.
- **Cost:** $0.24 more a video (6 keyframes), and 6 more Hive moderation requests against the self-serve 100 a day (none since 2026-10-23: a keyframe gets the age question only).

**The first live reel** (3 shots of Lexi and Dex, the night they ended in her bedroom; #688):
- It started in 31 s, all three keyframes passed Hive, and the shots took about 4 minutes.
- **Opening (Dex's line):** a medium two-shot by the bed, her hand on him.
- **Peak (her line, "Harder, Dex…"):** the script's position, her reaching back for his arm.
- **Afterglow (his line):** lying together.
- Every shot had both of them, in the drawn bedroom, as one continuous take, and each line was said by the right person (checked by transcribing).

It showed two weak spots, both fixed in the follow-up:
- **Her portrait's lingerie stayed on through the sex.** The keyframe was told to keep each of them "exactly as in their own picture". Now it keeps their faces and bodies, not their clothes: dressed before undressing, half undressed at it, nude from sex on unless the moment says otherwise.
- **The afterglow's wide shot from above came out tangled, his face hidden.** The director now shoots lying down as a medium shot from the side, with both faces toward the camera. Both fixes were retried as keyframes on the same moments, and both looked clearly better.

**Terms (2026-10-22):** Venice's terms (last updated 2026-06-08) have users warrant, in §10.9(c), that no reasonable person could deem their content "pornographic". Outputs count as user content (§10.1). That reads against Venice selling uncensored models. Settle it with Venice in writing before any subscriber uses After Dark: this widens the question that was already open for pictures. **2026-10-30:** asked in writing. The email went to marketing@venice.ai, copied to support, asking for a signed §14 side letter, cover for commercial use (§7.3), and whether it reaches the third-party models such as Wan. Waiting on their reply. MiniMax H3 (Venice's `minimax-h3-max-reference-to-video`) has a further problem: its open licence excludes the US, EU, UK and South Korea, outputs included.

**Next, not built:**
- **A menu of acts per shot**, as the leaders do: preset framings that make keyframes more reliable than free text. Built for clips (below, "Clips on demand"); a night's reel still has the director write each shot.
- **Act motion add-ons (LoRAs)** would need Wan run somewhere that takes them; Venice doesn't. Replicate's `wan-2.2-i2v-fast` takes LoRA URLs and a `disable_safety_checker` flag, and its terms ban only non-consensual or illegal pornography: about $0.05 at 480p, or $0.11 at 720p, a clip. RunPod, WaveSpeed, Novita, Segmind, Together and fal ban adult output. The Replicate backup (below) takes one LoRA for its videos, as a setting.
- **"Extend"** from a shot's last frame, for longer moments. Built for clips as Keep going, from the shot's keyframe instead (no ffmpeg on the server since #688).
- **Wan 3.0 reference-to-video** as a one-step option.
- **Terms:** Venice's model list marks Wan 3.0 "anonymized", which means a third party runs it, while `qwen-edit-uncensored` and LongCat are Venice's own. Get Venice's word in writing on explicit output for both kinds, along with the pictures question already open.

## The director: suggested next moves, rewind and redo, whisper to one (2026-10-22)

David picked these from the competitor read (Candy, OurDream, SpicyChat, Secrets, Nectar: nearly all have them). Code:
`lib/adult/director.ts` (pure), `lib/adult/scenes.ts` (`continueScene`, `rewindScene`, `redoScene`, `forgetWhisper`),
the scene route, and the steer bar in `SceneWriter.tsx` (the theater shows the suggestions too).

**Suggested next moves.** Each step's reply (prompt v2) also carries `"suggestions": {"mild", "flirty", "spicy"}`: three
one-tap steers for what could happen next, each under 80 characters. Every one is held to the rules a line is
(`holdSuggestion`), for the scene as the step leaves it:
- the two lines (`checkAdultText`), and no one else on the show by name (the name guard);
- the pace: at most one stage further than the scene stands (`stageAsked`: what it plainly shows, by the stage floor's
  signs, or a stage on when it asks for more: "further", "all the way", "into bed");
- the public-place cap: somewhere public, nothing past kissing unless it has them leave for somewhere private first;
- any limits the rules bring (the pair's hard-nos, next).

One that fails is replaced by a plain one of the same heat (`fallbackSuggestion`, held to the same rules; the spicy one
somewhere public is "One of them suggests they leave for somewhere private"), and the step's flags count how many
(`suggestions_replaced`). They're stored on the scene (`adult_scenes.suggestions`), so a reload shows them, and go when
the night starts over or the scene is set somewhere new. A chip sends its text as a Nudge. Prompt v1 (kept word for
word for the A/B) asks for none, so it shows none.

*Checked on the real model* (`npm run sim:after-dark -- --models deepseek/deepseek-chat-v3.1:nitro --steps 4
--date-model stub`, two runs, about 2¢, counts only, no lines read): DeepSeek V3.1 sent the suggestions as asked in some
steps, flattened them into the reply as `_suggestions_mild` / `_suggestions_flirty` / `_suggestions_spicy` in one, put
underscores round other keys too (`_stage`, `_place`), and left them out altogether in others (one reply wrote its
instructions into a key name). `suggestionsIn` and `parseSceneMeta` now read keys without the underscores and the
flattened form; a step with none shows the plain ones. When it sent them, all three passed: 37–49 characters,
none over the pace.

**Rewind and redo.** Each step leaves what a rewind needs on `adult_scenes.undo`, a stack 5 deep (`UNDO_DEPTH`): the scene
before it (its lines by count, since within a chapter they only grow; stage, place, set, cut, place history, moves,
picture note, suggestions, whispers), what it was asked (steer, Nudge or Direct, whisper), the uses of the facts its
lines cited, and, when it filled the chapter, what the chapter's close did. **Rewind** puts all of it back:
- the facts its lines cited get their `uses` and `last_used_at` back;
- a chapter close is taken back whole: its saved night goes (its lines come back to the scene, with their votes and
  steps), the PG notes are put back as they were (or removed where there were none), the facts it extracted go, and the
  ones the cap dropped to make room come back as they were;
- votes on the lines that went are dropped (their line numbers will be the next step's);
- the step's log entry is never deleted: it's marked `rewound`, with when and the lines it wrote, and the rewind is a
  step of its own (`kind: "rewind"`), so /why reads honestly.

What stays: the step's pictures (made and checked; pictures are off while Venice is out of credit anyway), and a set it
drew (sets are a shared library: the scene goes back to the set it was on). Start over and Set the scene clear the stack,
so a rewind never undoes a paid cut or a filed night. **Redo** is a rewind and the same step again: the same steer, the
same strength, the same whisper. It counts for the month like any step, and is refused before anything is taken back
when the month's cap is reached. Both buttons sit in the steer bar.

**Whisper to one.** The steer bar's "How" has two more choices besides Nudge and Direct: 🤫 one of them. The words then
go to that character alone (`adult_steps.whisper` on the step it's sent with; the scene keeps the ones still running in
`adult_scenes.whispers`, one each at most, so the viewer can hold both secrets at once). The prompt plays it as that
character's own secret intention for this step and the next ("A secret only Juniper knows: …; Rafe doesn't know it, and
nothing in these lines lets him find out… never said aloud, word for word or nearly"). It's held to the same checks as
a steer: refused (422, never stored, only that one was refused) when it crosses the two lines, and a line that says it
out loud (most of it word for word, the steer-copy rule) is dropped, or loses the action that does (`whispers_said`).
A whisper never lifts the public-place cap (it's not a Direct steer). The page shows a 🤫 chip for each one running,
with whom it went to and a × to forget it.

**Screenshots** (`npm run screenshots:after-dark`, a stub model writing PG placeholder lines):
`docs/screenshots/after-dark-director-*.png`.

## A Replicate backup (2026-10-22)

**Why.** Venice's terms (§10.9(c)) have users warrant that no reasonable person could deem their content
"pornographic", and David is asking Venice for a signed OK. Until it comes, Replicate is a working backup:
- **Its terms** (replicate.com/terms, updated 2026-04-01) bar "non-consensual nudity or illegal pornographic content" (§2.7(d)(v)).
- **§8.6** says outputs can be pornographic, and leaves managing them to the customer.
- **None of its extra terms apply.** Those cover Black Forest Labs, Ideogram and Stability models, and none of the models below.
- **Its models take `disable_safety_checker`.**

**The switch** is `media_provider` in After Dark's settings: `venice` (the default) or `replicate` ("Make pictures and videos on").
- **It moves everything Venice made for After Dark:** the explicit pictures (when "Make pictures on" is Venice), each shot's keyframe, the videos, and now their voices.
- **A reel's shots keep the provider they started on** (`provider` on the shot), so switching never strands a reel.
- **Not moved:** the season's PG portraits (lib/season-gen.ts, Venice with safe mode on) and the looks builder's tiles (lib/looks-draw.ts).
- **The key:** one saved in the settings, else the server's `REPLICATE_API_TOKEN`, set in Vercel production on 2026-10-22 (on DigitalOcean since 2026-10-30, `docs/hosting.md`). The settings page says which, and never shows it.

**The models.** Each was read from its Replicate page and API schema on 2026-10-22; the main session ran each live the same day on the real key.

| Job | Model | What we send | Price |
|---|---|---|---|
| Pictures (baselines, scene pictures) | `qwen/qwen-image` (official; Apache 2.0) | prompt, our negative prompt, `aspect_ratio` 3:4, `output_format` png, `disable_safety_checker` | $0.025 a picture |
| Keyframes (the two of them) | `qwen/qwen-image-edit-2511` (official) | the same prompt as on Venice, `image` [Picture 1, Picture 2, the set], 3:4, png, `go_fast`, `disable_safety_checker` | $0.03 a keyframe |
| Videos | `wan-video/wan-2.2-i2v-fast` (official; Wan 2.2 A14B, Apache 2.0) | the motion with the speaker's lips moving, `image` (the keyframe), `num_frames` 81–121 by the line's length, 16 fps, 720p, `go_fast`, `disable_safety_checker`, an optional LoRA | $0.11 a video at 720p |
| Voices | `jaaari/kokoro-82m:f559560e…` (a community model, so run by its version; Apache 2.0) | `text`, `voice`, `speed` | about $0.0002 a line |

Notes on each:
- **Pictures:** official, so always warm. The alternative is `adirik/realvisxl-v4.0:85a58cc7…`, RealVisXL V4.0, the SDXL fine-tune the fal path uses as its base: Lustify's class. The code gives it 832×1104. It's a community model with 66K runs, so it cold-starts, and Replicate estimates about $0.049 a run.
- **Keyframes:** 10 s, an 880×1184 PNG. The official endpoint has no LoRA input.
- **Videos:** 82 s for 81 frames, an 816×1104 MP4 of 5.06 s with no sound. It's the only Wan on Replicate that takes `disable_safety_checker` and LoRAs: 2.5, 2.6 and 2.7 take neither and aren't open weights, and 2.2 A14B has no safety flag.
- **Voices:** about 1 s, a WAV, stored as `audio/wav`. Every voice of ours is there but `af_heart`, which becomes `af_alloy` (nobody else's).

**Why Qwen-Image for pictures:** it's official, so always warm and a fixed price; its weights are open (Apache 2.0); and it's the same family as the keyframe edit. RealVisXL is the closer cousin of `lustify-v8` and likely better at explicit anatomy, but a community model wakes up cold, which a baseline made inside a scene step can't wait for. The bake-off decides: `replicate_picture_model` takes either.

**How a reel runs on it** (lib/adult/reels.ts):
- **The rest of the reel is unchanged:** the same director, lines and keyframe prompts.
- **The keyframes:**
  - each is asked with `Prefer: wait=60` and polled past that (cancelled after two minutes);
  - it's downloaded at once, because Replicate deletes what a model made an hour after;
  - it's checked by Hive (moderation and the age question) before it's kept as a `frame`, and a refusal is discarded and logged.
- **The videos:**
  - each is queued with `Cancel-After: 30m`, and the prediction's id is the shot's `queue_id`;
  - the page's poll asks Replicate, and a finished video is downloaded at once, checked by Hive, and only then stored.
- **The voice:**
  - once a shot is kept, its line is said by the character's stock Kokoro voice, the same one every shot;
  - it's stored beside the shot (an `adult_images` 'audio', `audio_id` on the shot);
  - the player plays it with the shot: it starts with it and pauses with it, and a line longer than its shot finishes on the shot's last frame;
  - a line too long for 121 frames is said up to 1.25× faster;
  - a voice that doesn't come leaves the shot silent, with its caption (`reason: "no voice: …"`).
- **Replicate's own checker is off on every picture, keyframe and video;** Hive is never skipped.
- **Stopping a reel cancels its videos still running there.**
- **Within the hour:** a shot not collected within Replicate's hour fails ("Replicate no longer has it") and gives its tokens back, so keep the page open while it makes.
- **How the pictures get there:** the baselines and keyframes go as our signed 30-minute links. A drawn set goes as a data: URI up to 256 KB, else by its public `/api/sets` link.

**What the main session's test found** (2026-10-22, the real key, our real pair):
- **The keyframe** kept both faces well (better than Venice on hair and face), with the drawn set as Picture 3. But it tends to keep the portrait's clothes when the prompt says nude: for explicit stages, Venice's `qwen-edit-uncensored` follows the clothing better.
- **The video** kept both of them in frame as one continuous take, with stable faces, and the scripted action played out. Visually it's comparable to Wan 3.0, but silent, hence the voices.
- **Hive passed the Replicate keyframe** (child 6e-7, the age check ADULTS).

**The smoke test after the merge** (2026-10-23): our code against the real API, run locally, with PG inputs only (two house characters' public portraits, dressed, at a harbour at dusk).
- **The keyframe:** Qwen-Image-Edit took 6.5 s running (22 s with the queue) and returned an 880×1184 PNG of 873 KB. Hive passed it.
- **The shot:** Wan 2.2 took 72 s running (100 s with the queue) and returned 81 frames, an 816×1104 H.264 MP4 of 5.06 s, 491 KB, with no audio track. It wasn't sent to Hive (one check that day), so it wasn't kept either.
- **The voice:** Kokoro took 1.7 s and returned a 24 kHz mono WAV of 2.7 s for an 8-word line. Replicate serves it as `audio/x-wav`, and it's stored as `audio/wav`. Kokoro talks at about 3 words a second, and the shots' lengths now count on that: up to 13 words fit the shortest shot (5 s), about 20 the longest (7.5 s).
- **It cost** about $0.14 ($0.03, $0.11 and under $0.001), plus one Hive moderation request and one age check.

**What David does** (some of it done on 2026-10-22):
1. **Sign up at replicate.com and prepay credit** at replicate.com/account/billing, with auto-reload off. Done: account smithdavedesign.
2. **Set a spend limit.** Replicate retired its self-serve monthly limit (July 2025), so the prepaid balance with auto-reload off is the limit: at zero, Replicate starts no new work. Load only what you're willing to spend, and ask support@replicate.com if you want a hard monthly cap as well.
3. **Store the token:** `~/ai-stack/bin/secrets add botchelor REPLICATE_API_TOKEN --cap "<the prepaid amount>, auto-reload off"`. Done: it's in the keychain at `vault/botchelor/REPLICATE_API_TOKEN`, and in Vercel production as `REPLICATE_API_TOKEN` (since 2026-10-30, the DigitalOcean apps' environment; `docs/hosting.md`).
4. **Save it in After Dark's settings,** or leave the field empty to use the server's token. The page says "from the server's environment" when it's that one.
5. **Switch "Make pictures and videos on" to Replicate** (`media_provider`) on /admin/after-dark/settings.
6. **Rerun the 4-shot bake-off** below before relying on it.

**The bake-off to rerun:** the same pair and night as Venice's bake-off above (Lexi and Dex, their peak line and the shots around it), with `reel_shots` at 4 and Replicate as the provider. For each shot, check:
- **both faces kept:** each the same person as their baseline;
- **the act:** the keyframe shows what the script has them doing at that line, dressed or not as the stage says (the weak spot to watch: clothes kept);
- **a Hive pass:** every keyframe and shot passes, with no discards and nothing in the rejections;
- **the voice in sync:** the right one's voice says the line while their lips move, starting and ending with the shot.

Put it side by side with Venice's table above (both in frame, follows the script, faces, voice, cost). It costs about $0.56 of Replicate (4 keyframes at $0.03, 4 videos at $0.11, the voices next to nothing), and 8 Hive moderation requests plus 4 age checks.

**Admin tools for the providers (2026-10-22):** `after_dark_settings` (admin MCP) takes `media_provider` (`venice` or
`replicate`), so an admin's agent can switch providers without the signed-in settings page. `after_dark_baseline`
draws a new baseline portrait of one character with the current provider, checked like every picture. The newest
baseline is the face later keyframes keep; the older one stays in the gallery, to compare.

### Falling back to the other provider (2026-10-23)

David hit "rate limited on Replicate" and the step failed: one provider made everything, with nothing behind it. Code:
`lib/adult/fallback.ts` (`runMedia`), used by pictures (`drawPicture`), each shot's keyframe and video
(`startShots`), a Replicate shot's voice, voiced lines and the shot-menu pictures.
- **When it switches:** the provider in use answered 429 (rate limited), 402 (out of credit) or a 5xx, or didn't answer
  (a network error, a timeout). The same job is tried once on the other, if its key is set and its model for that job is
  configured. Anything else (a content refusal, a bad request, the output check failing) doesn't switch.
- **The cooldown:** a provider that answered 429 or 402 is skipped for a while (its `Retry-After`, at most 15 minutes,
  else 3 minutes for a 429 and 30 for a 402), so the next calls go straight to the other. It's kept in
  `adult_media_cooldowns`, so it holds across Vercel's instances. When both are cooling down, the configured one runs
  and its error shows as before.
- **Never mid-job:** a video already queued is collected where it was queued (the shot's `provider`). Only a new shot or
  a new Keep going goes to the other; a picture, a keyframe, a voice line and a menu picture switch freely.
- **Unchanged:** Hive checks whatever comes back, and the caps and usage count it, whoever made it.
- **On the record:** `adult_images.provider` and `fell_back` on each picture, keyframe, video and voice;
  `adult_reels.provider` (`venice`, `replicate` or `mixed`) and `fell_back`; a shot's `frame_provider` and `fell_back`; a
  scene step's flags list the pictures it made on the fallback (`media_fallback`). The gallery says "made on Replicate
  (fallback)".
- **The switch:** `media_fallback` (on by default) on /admin/after-dark/settings and in `after_dark_settings`.
- **Cost:** a picture on Replicate is about twice Venice's (docs/after-dark-costs.md).

### Which model wrote each step (2026-10-23)

Every step now records the text model that answered it (`adult_steps.text_model`): the id OpenRouter reports in its
response when it does, else the one asked for (`adultModelId`), and the host it routed to (`text_provider`, e.g.
DeepInfra) when it says. Every change to the text model, the picture and video models and the media provider is kept in
`adult_settings_history` (what, from, to, when, who: an admin's id or "mcp"), from the settings page and MCP alike.
- **Shown** (admins only) on /admin/after-dark/graph per chapter, on the why view (`written_by` on the running chapter
  and each night), and in MCP `after_dark_scene`.
- **Older lines:** a chapter with no recorded model reads the settings history for the text model set then; with no
  history, it says "before model logging" (lines older than step logging, 2026-10-22) or "not recorded". The history
  starts empty: no change before this was recorded with a time, so nothing is backfilled or guessed.
- **Not covered:** the eval and the A/B (lib/adult/eval.ts) don't log steps; they keep their own model ids per arm.

## Limits and memory: the intensity dial, hard nos, and memory you can see and edit (2026-10-22)

The second of the three scene PRs from the competitor read. Code: `lib/adult/limits.ts` (pure), `lib/adult/scenes.ts`
(`saveLimits`, `limitRefusal`, `memoryView`, `editMemory`), `lib/adult/memory.ts` (`ownNotes`, `setOwnNote`),
`lib/adult/facts.ts` (`editOwnFact`), and two folded panels under the steer bar (`Limits.tsx`, `Memory.tsx`).

**The intensity dial**, per owner and pair (`adult_scenes.intensity`, kept through Start over; null is explicit):

| | Furthest stage | Register |
|---|---|---|
| Slow burn | kissing | tender and suggestive, nothing explicit, no body parts named |
| Flirty | undressing | playful and teasing, never graphic or crude; past undressing only implied |
| Spicy | sex | steamy, sex included, no graphic anatomy or crude words |
| Explicit (default) | sex | as it was: the prompt is word for word what it was |

Every step holds to it, whatever the steer: the prompt says the register and "Tonight it goes no further than kissing";
the pacing line says when they've gone as far as tonight goes (or, turned down mid-scene, to ease back to it); a line
that shows more than the furthest stage (the stage floor's signs), or a crude word below explicit, is dropped
(`intensity_dropped` in the step's flags); and the stage never climbs past it, a Direct steer included (turned down,
the stage comes back to it). A steer or whisper that asks for more is refused before anything is written. The suggested
next moves go no further either.

**Hard nos**, per owner and pair (`adult_scenes.hard_nos`: `{chips, own}`, kept through Start over): 16 curated ones
(pain, choking, degradation, anal, oral, restraints, rough sex, hair pulling, biting, spitting, dirty talk, cheating
talk, pregnancy talk, toys, dom and sub, being watched), each a never-cross rule for the prompt and a pattern for the
check (dirty talk reads only what they say; "chokes back a laugh" isn't choking, a shirt's cuffs aren't restraints), and
up to 8 of the viewer's own, 40 characters each, matched by their words (filler out, a light stem: "tickling" catches
"tickles"; "being called baby" needs both "call…" and "baby"). Own ones that cross the two lines are refused: those
already never happen.
- The prompt lists them as hard limits that hold over every steer (a nudge, a direct steer, a whisper), never crossed,
  offered or asked for.
- A line that crosses one is dropped and the step asked once more, told which, with nothing of the reply to copy from
  (`hard_nos` and `retried` in the step's flags, the reason in its dropped lines). The second reply is held to
  everything again; when nothing of it can be kept, the first reply's other lines stand.
- A steer (Nudge or Direct) or whisper that asks for one is refused (422) before anything is written; a redo is checked
  against the limits as they are now before anything is taken back.
- The suggested next moves are held to them too, and saving new limits holds the ones on the scene to them at once
  (a rewind does the same for the ones it brings back).
- The free-text check is a backstop: the model is told the rule, and the words catch the plain cases, not every way of
  putting it.

**Memory you can see and edit** (the "🧠 What they remember" panel, loaded when opened): what each remembers about the
other (their PG note from `adult_memories`, and their facts from `adult_facts`) and the night's recap. Each can be
edited or deleted. Edits pass `checkAdultText`; the PG note, which reaches their public dates and texts, also passes the
show's own `checkShowText` (nothing sexual, no innuendo) and stays under 300 characters. An edited fact drops its quote.
Owner-scoped: a viewer sees and edits only what their own nights wrote (a note or fact another owner's night wrote is
404 to them). A rewind of a step that didn't close a chapter leaves the recap as it is now, so an edit made since stays.

**Over MCP (2.12.0, 2026-10-23).** The admin tools set the same limits the panel does, through the same `saveLimits`:
`after_dark_write` and `after_dark_scene` take an optional `intensity` (`slow_burn`, `flirty`, `spicy`, `explicit`,
`filthy`: `INTENSITIES`, the enum the route and panel use) and `hard_nos` (`{chips: [HARD_NO_IDS…], own: [up to 8, 40
characters each]}`, replacing the pair's hard nos as the panel does). `after_dark_write` saves them before the step is
written, so the step is held to them; `after_dark_scene` saves them and writes nothing (it's no longer read-only), and
returns the scene with them. Their rules are the panel's: a `dirty_talk` hard no keeps Filthy written as Explicit, own
hard nos that cross the two lines are refused, an unknown level or chip is an error and nothing is saved. The tool count
is the same.

**Screenshots** (`SHOTS=limits npm run screenshots:after-dark`): `docs/screenshots/after-dark-limits-*.png`.

## Scenarios and turn-ons (2026-10-22)

The third of the three scene PRs from the competitor read. Code: `lib/adult/scenarios.ts`, `lib/adult/profile.ts`,
`lib/adult/scenes.ts` (`startScenario`, `saveFraming`, `profileView`), After Dark's part of `lib/safety.ts`
(`excludedTheme`), and two more folded panels under the steer bar (`Scenarios.tsx`, `Profile.tsx`).

**The themes that never happen**, now in `checkAdultText` itself, so every steer, whisper, place, line, suggestion,
fact, memory edit, picture prompt and scenario is held to them: family and step-family ("step-sister", "pretend you're
my sister", "call me daddy", incest), teacher and student ("my teacher", "a naughty student", "play the professor",
detention, and a romance between the two however it's put, "fell for one of his students": `pupilRomance` in
`lib/school-words.ts`, which the show has as well), school settings ("school uniform", "high school", a classroom) and age-play ("age play", "ddlg", "pretend
she's younger", "little one"). "schoolgirl", "barely legal", "teen" and the like were already minor terms. Whole
phrases on the normalised text, so a ballroom instructor's beginners' class, "my sister set us up", "old school" and
"let's play a little game" still pass. A refused steer, whisper or place says which line it crossed (`linesCrossed`),
and, as before, is never stored. The result carries the theme (`SafetyResult.theme`); the reason stays one of the
show's four, so nothing that maps reasons to messages had to change.

**Scenario packs:** 16 curated starting points (`SCENARIOS`), each a title, a short premise, a place (a set label), a
starting stage (0 to 2) and an opening steer: stuck in an elevator, hotel after the wedding, rivals at a conference,
rainy cabin, exes at a party, a massage appointment between licensed adults (the attraction said out loud first),
snowed in at the lodge, one motel room left, a power cut, the night train, a masquerade, the balcony next door, a
bookshop after closing, the rooftop pool, long distance finally, an anniversary. Each is reviewed against the lines
(`tests/after-dark-scenarios.test.ts` runs every one through `checkAdultText`, `excludedTheme` and a list of words that
must never appear: family, teaching, school, youth, impairment, coercion, payment or a boss). **Start a night from a
scenario** files the night that ran (as Start over does), puts them in the place (`setSceneTo`, so the first lines open
on arriving there), sets the starting stage (never past the intensity), keeps the premise on the scene for every step
of the night (`adult_scenes.scenario`, cleared by Start over: "Tonight's scenario: …; both of them chose to be here,
and either can stop at any time"), and writes the first lines with the opening as a Nudge, so the pacing, the
public-place cap, the intensity and the hard nos hold from the first line. Nothing is filed when the scenario runs
into the viewer's hard nos or intensity, or the month's steps are used up. It's free (no Set the scene token): the
places are a fixed sixteen, each drawn once for everyone.

**Turn-ons**, per character: a private After Dark profile of 20 curated turn-ons (slow teasing, being in charge, being
told what to do, praise, dirty talk, lingerie, massage, outdoors (private), roleplay (adults), long kisses, neck kisses,
eye contact, whispering, being undressed slowly, showering together, candlelight, spontaneity, teasing touches, slow
dancing, cuddling after). Owner-only: a person sets and sees their own character's; a house character's are an admin's
(a subscriber sees neither). Stored in `adult_profiles`, one row per character, not in `characters.extras` like
`looks.after_dark`: the show's own prompts and pages read extras, and the house cast's upsert in `ensureSchema`
rewrites a house character's extras on every schema change. Nothing outside `lib/adult` reads the table (a test checks).
A turn-on one of the pair's hard nos rules out (dirty talk with that hard no, being in charge or told what to do with
dom and sub, outdoors with being watched, or one an own hard no's words catch) never reaches the prompt.

**Framing**, per owner and pair (`adult_scenes.framing`, kept through Start over): strangers, first date, exes, friends
to lovers, rivals, coworkers (equals: neither is the other's boss) or long-term partners. Never family, teacher and
student, or school: they aren't in the list, and the route takes only these.

**In the prompt** (only when set, so the default prompt is unchanged): "How the viewer frames them tonight: …", and per
character "What Juniper is into (private, from her own profile: let it shape what she wants and enjoys tonight when it
fits; never listed or named outright, and never past the hard limits or the intensity): slow teasing, praise."

**Screenshots** (`SHOTS=scenarios npm run screenshots:after-dark`): `docs/screenshots/after-dark-scenarios-*.png`.

## Clips on demand (2026-10-22)

David picked these from the competitor read (Candy, OurDream and Seduced all sell a short clip from a fixed list of
actions). Code: `lib/adult/acts.ts` (the menu, pure), `lib/adult/clips.ts`, `lib/adult/clip-chains.ts` (the list's
chains, pure), `lib/adult/reels.ts` (the shared keyframe, check and video path), `/api/admin/after-dark/clips`, and the
videos list (`Reels.tsx`).

**Three ways to ask for one** (`POST /api/admin/after-dark/clips`), each one 5–10 s shot of the two of them:
- **Clip from here** (`{a, b, here: true}`): the scene's latest moment. The director (After Dark's text model) reads the
  last 8 lines and writes the still, the motion and which line is said in it (or none), as for a reel's shot. What it
  writes is held to the stage the night has reached, the pair's limits, and kissing at most somewhere public; a still or
  motion past that is replaced by the plain one for the stage. It needs 2 lines.
- **An act from the menu** (`{a, b, act, swap?}`): 13 curated acts, from close together and a slow dance through
  cuddling, a slow kiss, against the wall and undressing each other, to face to face, on top, from behind, spooning, in a
  lap, going down, and afterglow. Each is a still (who is where, how they're posed, what touches, both faces visible), a
  motion and a next motion, written with `{X}` and `{Y}` for how they look (never a name), framed by its own shot words
  (wide, medium or close). For a man and a woman, who leads (on top, behind) follows the act; `swap` turns it round, and
  for two women or two men the first leads unless swapped. Nobody speaks in an act's clip ("Neither of them speaks: only
  their breathing and the sounds of the room"), so on Replicate no voice is made for it.
- **Keep going** (`{continue: <clip id>}`): carries a finished clip on. There's no ffmpeg on the server since #688, so
  not its last frame: the next keyframe is the two baselines plus the clip's own keyframe as Picture 3 (`continuePrompt`:
  "a few seconds after the moment in Picture 3… keep its place, its light, its camera angle and framing, and what each of
  them is wearing or not, and carry how they're posed on from it, after this: <the shot's motion>"). The motion carries
  on: an act's `next`, or the director's next five seconds for a clip from here. A chain holds 6 shots at most
  (`CHAIN_MAX`, about 30 s), and only a clip that came through can be kept going. With `prompt`, the owner's own words
  for what happens next lead it instead (2026-11-09; "A clip's moments" below).

**What the menu offers** (`GET /api/admin/after-dark/clips?a=&b=`: the price, whether Clip from here can run, the acts):
- only what the night has reached: each act has a stage it needs, and later ones show locked ("Once they've got to sex");
- nothing past kissing somewhere public ("Somewhere private first"), as in the scene itself (`isPublicPlace`);
- never what the pair's limits rule out (lib/adult/limits.ts, #702): an act past the intensity's furthest stage, one that
  is a hard no (`hardNos` on the act: going down is `oral`), or one whose words cross a hard no or one of the viewer's
  own (`limitsHit` on its still, motion and next, both ways round) isn't on the menu at all, and asking for it anyway is
  refused (422). Below explicit (spicy and lower) the keyframe is "sensual and tasteful, nothing graphic", never
  "explicit, uncensored".
- David's lines hold on every word a picture or video model reads: `checkAdultText`, and `crossesTaboo` (no step-family,
  teacher and student, school or age-play; a reel's shots are held to it too). The age check reads "turned three" in
  "turned three-quarters toward the camera" as an age, so the on-top still says "angled toward the camera".

**How one is made**: a clip is a reel of one shot (`adult_reels.kind = 'clip'`, with `clip`: its act, who leads, the clip
it keeps going from, its stage and place, and its label). The plan (act, director, or keep going) is settled before
anything is spent, so a refusal costs nothing. Then one of a subscriber's included clips this month is taken
(`included_clips`, 3; #1005) or, once they're used, `clip_tokens` bought tokens are spent (1 by default, admins free,
`clip_tokens` in the settings), each one's baseline is made if missing, and the shot runs the reel's own path
(`startShots`): the keyframe on Venice (`qwen-edit-uncensored`) or Replicate (`qwen/qwen-image-edit-2511`) from both
baselines and the place's drawn set (or the clip before's keyframe), Hive on the keyframe before it's kept as a `frame`
(its id now kept on the shot as `frame_id`), then the video (Wan 3.0 on Venice, Wan 2.2 on Replicate), collected by the
reel poll and checked by Hive again before it's stored. One video at a time, reels and clips together. A keyframe the
check refuses, a provider failure, or a video the check discards gives the tokens back.

**The videos list**: clips sit apart from the videos of the night (they're never in "The whole night"). A clip and the
ones kept going from it are one chain, played as one film by the seamless player, with ▶▶ Keep going and the price on
its last. A keep-going that failed shows at the chain's end, with why, and can be tried again from the one before. A
shot's player shows its keyframe as the poster before it plays, and a shot with no line has no caption.

**The live check** (2026-10-22, local, Juniper and Rafe's PG portraits from public/cast as data URIs, Venice):
- the keyframes (`qwen-edit-uncensored`, 9–18 s each): a slow kiss, undressing each other, on top, and a keep-going from
  the kiss. All four had both of them in frame, posed as the act says, faces visible (in profile for the kiss, both for
  on top). The keep-going kept the room, the light and the pose.
- Hive (4 requests): the kiss and on top both passed (moderation clean, the age check ADULTS).
- the clip (Wan 3.0, 5 s, from the kiss keyframe, 104 s to make): both in frame the whole take, one continuous shot, the
  faces kept, and nobody speaking (quiet room sound, mean -39 dB).
- two fixes from it: the man lost his shirt in the kiss and undressing went all the way, so dressed acts now say "both
  fully clothed", the kiss has her arms round his waist instead of hands on his chest, undressing keeps them dressed below
  the waist, and the reel's own dressed wording spells it out ("both fully clothed, shirts and tops on and done up").
  Both re-checked live: both stay dressed.
- It cost $0.93 of Venice (7 keyframes at $0.04, one 5 s Wan 3.0 clip at $0.65).

**Screenshots** (`npm run screenshots:after-dark-media`, clips seeded locally from the repo's PG portraits, nothing
generated): `docs/screenshots/after-dark-clips-*.png`.

## Night videos like Animate: four 10 s shots on Venice (2026-11-18)

**What David saw:** Studio's Animate on a picture does what it's told; the night's video ("the storyteller") doesn't
match the scene. He wants each shot 10 s, one or two lines in it, and the scene's action happening.

**Why they differed:**
- **The engine.** Animate always runs Venice's Wan 3.0 (5 or 10 s). Night shots ran on the media provider, Replicate:
  Wan 2.6 for a dressed line, S2V lip-sync for an explicit one (the video only as long as the voice, so the body barely
  moves), Wan 2.2 at 5 s for the rest.
- **The prompt.** Animate's prompt leads with what the person asked for ("Most important, do exactly this: …"). A night
  shot led with the framing and voices, its motion was often vague ("they move together"), and a quoted line added "the
  speaker's mouth free", which fought any act that uses the mouth.
- **The start picture.** A reused beat picture could come from many lines earlier, so the shot started on a different
  moment from its line. New keyframes sometimes invented a room the script never named.

**What changed (`lib/adult/reels.ts`, `beats.ts`, `settings.ts`):**
- A night's videos film on Venice's Wan 3.0 whenever its key is set (`videoProvider`), 10 s a shot (`NIGHT_SHOT_SECONDS`),
  with sound. Keyframes stay on the media provider. Clips are unchanged (they stay on `media_provider`).
- Four shots by default (`DEFAULT_REEL_SHOTS`, was 6): about 40 s and $5.20 of Venice video, the same as six 5 s shots
  before. The price went from 8 to 10 tokens the next day (David, 2026-11-19: "up the price"; docs/after-dark-costs.md).
- A shot can carry the other one's answer (`replyTo`): the next spoken line within two, from the other person, in the
  same place, stage and chapter, both lines together 24 words at most (`SHOT_WORDS_MAX`), and the answer passes the same
  text checks. The prompt says "… says: "…" The woman, in …, answers: "…"", and the storyboard shows both lines.
- The prompt now starts with the action ("Most important, do exactly this: …"). The director is told each shot is 10 s
  of the two of them together, to name the act plainly (who does what to whom), to keep to the place in that line's
  "where", and never to give a line to someone whose mouth is busy (show the moment just before or after instead). "Mouth
  free" is only added when a separate voice is lip-synced on.
- A beat picture is reused only when it was drawn within two lines of the shot's line (`BEAT_REUSE_LINES`); otherwise the
  shot gets a new keyframe of its own moment.

**What to watch:** Venice's terms side letter is still unsigned, the same exposure Animate already has. The first real
night video after deploy is the live proof; refilm a shot from the storyboard if one misses.

## Picture shot menus (2026-10-22)

The second media feature from the competitor read. Code: `lib/adult/pictures-menu.ts`, `/api/admin/after-dark/pictures`,
and the act menu it shares with clips (`lib/adult/acts.ts`).

**A picture of both of them, composed from four choices** (`POST /api/admin/after-dark/pictures` with `{a, b, act, swap?,
outfit, framing, place}`):
- **the act**: the clips' menu of 13 (`ACTS`), who leads swapped or not. Each act's still is now its `pose` (who is where,
  how they're posed, what touches, faces visible) apart from what they wear: a clip still dresses it with the act's own
  `wear` ("both fully clothed", "both nude"), a picture with the chosen outfit;
- **the outfit**, by how far the night has gone: as they are tonight, dressed up, or casual (always); underwear or half
  undressed (from undressing); under a sheet or nude (from sex). Each act lists the outfits it goes with (sex acts: nude
  or half undressed; afterglow: under a sheet or nude; undressing each other: half undressed);
- **the framing**: wide (the whole of both of them and the room), medium (from the thighs up) or close (their faces);
- **the place**: where they are now, or anywhere the night has been (`place_history`), each once.

It's drawn by the keyframe pipeline as a standalone picture: the two baselines (and the place's drawn set as Picture 3
when it has one) made into one picture by the multi-image edit (Venice `qwen-edit-uncensored`, or Replicate
`qwen/qwen-image-edit-2511` when `media_provider` is replicate), the outfit in place of the stage's clothes
(`keyframePrompt`'s `clothes`), checked by Hive (moderation and the age question) before anything is kept, and stored in
the pair's gallery as a `scene` picture of both.

**What it holds to**, as a clip does: the act and the outfit reached by the night; somewhere public, nothing past kissing
and nothing out of their clothes ("Underwear: somewhere private first."); the pair's limits (an act or an outfit past the
intensity or crossing a hard no isn't on the menu: flirty has no nude and no sex acts; below explicit the picture is
sensual, never graphic); David's lines on every word the choices put in front of the model (`checkAdultText`,
`crossesTaboo`). Not the prompt's own fixed words: "Make one photograph" reads to the age check as "make [her] one", and
the age check is right to be that strict. A refusal is decided before anything is spent.

**Price and cap**: included with a subscription (#1005; `menu_picture_tokens` bought tokens, 1 by default, for a viewer
without one), admins free, and it counts against the month's pictures (`cap_pictures`, 60 by default; `lib/adult/usage.ts`, which now also says how many are left). Over the cap it's
refused (429) before anything is spent. A picture the check refuses (logged, never stored), one it couldn't check (503),
or a provider failure gives the token back and isn't counted.

**The menu** (`GET /api/admin/after-dark/pictures?a=&b=`): the price, the pictures left this month (null for an admin),
the acts (each with the outfits it goes with), the outfits (offered now, or locked until the night gets there; private
ones marked), the framings, and the places (now first, each marked public or not). The UI comes with the fourth PR.

**The live check** (2026-10-22, local, the same PG portraits as data URIs):
- Venice: a cuddle in casual clothes, framed wide, and an afterglow under a sheet, framed medium (11–12 s each). Both
  had the two of them, dressed as chosen, the framing asked for and both faces visible; the cuddle head to toe on the
  bed, the afterglow in bed with the sheet over their legs.
- Replicate (`qwen/qwen-image-edit-2511`, 8 s): a slow kiss, dressed up, framed close: both in evening clothes, kissing in
  profile. It kept the portraits' illustrated look, where Venice's edit went photoreal.
- Hive (2 requests): the afterglow passed (moderation clean, ADULTS).
- It cost $0.08 of Venice and $0.03 of Replicate.

## Voiced nights (2026-10-22)

The third media feature from the competitor read: every line of a night can be heard, as it plays, in each character's
stock voice. Code: `lib/adult/voice-lines.ts` and `POST /api/admin/after-dark/voice`; the Listen toggle in the theater and
the line list comes with the fourth PR.

- **The voices:** Kokoro, where After Dark's media is made (`media_provider`): Venice's `tts-kokoro` (MP3), or Replicate's
  Kokoro by its version (WAV; af_heart, which it lacks, becomes af_alloy). Each character has the stock voice their
  videos use (`voiceFor`: picked once from their pronouns and id), never a cloned one.
- **What's said:** only what a line says. Its *actions* come out wherever they are, and a line that's only an action stays
  silent. Nothing goes to Kokoro before `checkAdultText`: a line that crosses one of the two lines is never voiced.
- **Made once, kept:** a line's audio is an adult_images `audio` (the speaker with the other, out of the gallery), found
  again through `adult_voice_lines` by a key of the owner, the voice and the words. A replay asks Kokoro for nothing and
  isn't counted. Two plays of the same line at once keep the first and drop the other's copy.
- **Lazily:** the page asks for a few lines at a time (3 at most a request), as they're about to play, never a whole night
  up front, and only lines of the pair's own night (the running scene, or a saved night by `night_id`), word for word as
  stored; anything else is `stale`. The audio is served by the media route, to its owner only.
- **The cap:** it's part of the subscription, with a monthly cap per subscriber on new lines (`cap_voice_lines`, 2000, in
  `adult_usage.voice_lines`; lib/adult/usage.ts). At the cap a new line comes back `cap` and stays silent; replays still
  play. Admins aren't capped. A line Kokoro fails on stays silent and isn't counted.

**The live check** (2026-10-22, local, two of the house rooftop lines): Venice's `tts-kokoro` said each in its stock voice
(Juniper `af_sarah`, Rafe `am_eric`) in 1.9 and 2.6 s, MP3s of 4.9 and 3.8 s at 24 kHz, the actions left out; Replicate's
Kokoro said Rafe's in 1.4 s, a 3.8 s WAV. It cost about $0.0005 of Venice (138 characters) and under $0.001 of Replicate.

### The narrator (2026-12-01)

David: "The listen to the storyline for after dark or sfw doesnt read the nariation or sub text, should we add a baseline
comentry voice to say these lines?" Listen used to say only what a character says out loud. Now one fixed narrator voice
reads the rest, audiobook style (`lib/narrator.ts`; every surface splits a line the same way):

- **The voice:** Kokoro's `bm_george`, a warm, low British storyteller (`NARRATOR_VOICE`). No character is ever given a
  British voice (`voiceFor` picks from the American ones), so it never sounds like either of them, whatever the
  characters' voice model. The show's side (dates, companions) uses the device's own voices (`app/stage/useSpeech.ts`
  `narratorVoice`): never one a character reads in when there's another, British first, lower and slower. Free.
- **What it reads:** a narrated line's prose (its beat) before and after the words; a story reply's narration between its
  quotes (Step in, companions), where each quote switches to the character's own voice mid-passage; and in the script
  style, a line's actions, briefly ("Juniper pours two cups."), where they were silent. With the narrator off, Listen is
  what it always was, the same kept audio.
- **📖 Narrator**, beside 🔈 Listen (the theater's player, Step in's ⋯ menu beside Read aloud, the companion's Voice
  button, the show theater's transport): on by default everywhere since 2026-12-10 (David: "the sub text isn't read out
  loud like it should be"; it used to start on only when the scene had prose, so a script date's actions were silent),
  then remembered per side in the browser (`bz_narrator_v2`, `bz_ad_narrator_v2`). The theater holds the next line until the narrator's passage and the line have both played.
- **The rules are the lines' own:** the voice route gets `narrator: true` and answers each line as its `parts` in order
  (Step in: piece n of `readPieces`); the server splits the stored line, never words a browser sends. Each part passes
  `checkAdultText` before TTS (a part that doesn't is left silent, the rest plays), is made once and kept in
  `adult_voice_lines` (owner + voice + words), and is asked for only as the lines are about to play (`VOICE_BATCH_MAX`).
- **The cap:** a narrator passage counts half a voiced line (`NARRATOR_WEIGHT`; `adult_usage.voice_narration`, and every
  second one adds one to `voice_lines`). Admins aren't capped. At Kokoro's $3.50 per million characters a narrated night
  of about 40 lines (some 12,000 characters of prose) adds about 4 cents; a script night's actions under half a cent.

### One rule for whose voice (2026-12-10)

David: "sometimes you get a man's voice for a women ... make sure we follow the same rules across sfw, step in, and
companions". A character with no pronouns (or they/them) used to get either kind of voice by a hash of their id: Kokoro's
"they" list is half men's, Aura flipped a coin, and the browser picked from every device voice. Now every picker asks
`lib/voice-side.ts` `voiceSide`: pronouns first, then the looks builder's gender, then the words of their appearance;
only when none says is it either kind. Kokoro and the Venice models (`lib/voice.ts`), Aura (`auraVoiceFor`), the daily
clip (`scripts/clips/voice.mjs`, from the episode's `sounds`) and the device's voices (`app/stage/useSpeech.ts`) all use
it. On the device, a voice's kind is read from its name (Apple's, Edge's incl. "AvaMultilingual", Google's, Android's
codes); with no voice of the right kind, one whose name says nothing, never the other kind; fun and child voices (Zarvox,
Junior, Edge's Ana) never. A character with pronouns keeps the voice they had, so kept audio stays theirs.

## The media UI: clips, pictures and Listen on the page and in the theater (2026-10-22)

The fourth of the media PRs puts the three features above on a pair's page, in new components with one-line mounts in
`SceneWriter.tsx` and `AfterDarkTheater.tsx` (the scene features' files): `MediaMenu.tsx` and `Listen.tsx`.

- **🎞 A clip or a picture of the two of them** (`MediaMenu`, a folded panel over Their videos, like the limits and memory
  panels): two tabs, read from the server when it's opened and again when the night moves on (stage, place, limits), so
  it only offers what the night has reached, nothing past kissing somewhere public, and nothing the pair's limits rule out.
  - **🎬 A clip**: "Clip from here" (the scene's latest moment), or a moment from the act menu as chips (later ones 🔒,
    saying why), with who's who by name and ⇄ Swap. It joins Their videos, where it can be kept going.
  - **📸 A picture**: the act, what they're wearing (the outfits the act goes with; 🔒 until the night gets there, or
    somewhere public past dressed), the framing (wide, medium, close) and where (now, or anywhere the night has been).
    It joins the gallery; a subscriber sees how many pictures are left this month.
- **🔈 Listen on the page** (`ListenLines`, over the lines): reads the lines aloud in their stock voices, from the newest
  step on, and each new step as it's written; ⏮ From the top reads the chapter from its first line, and with it on,
  tapping a line reads from there. The line being said is marked and kept in view.
- **In the theater**: 🔈 Listen says each line as it comes on stage. While it's being said the theater holds the next
  line (`useReplay`'s new `hold`), which comes a beat after it ends (600 ms, `HELD_BEAT_MS`) rather than a whole turn
  later; pausing the theater pauses the voice, and a jump (⏭ catch up) isn't read out. 🎞 Clip makes a clip of the
  line on stage (`at`), live or in a saved night's replay (`night_id`), held to how far the night had gone at that line;
  it's announced on the window (`after-dark:reel`), so Their videos shows it when the theater closes.
- Voices are asked for as they're about to play (the line and the next two), and remembered for the page's life; the
  server keeps them too, so a replay costs nothing. At a subscriber's monthly cap Listen stops and says so.

**Screenshots** (`SHOTS=ui npm run screenshots:after-dark-media`; a local app with PG placeholder lines, the voice route
answered in the browser with a second of soft tone, nothing generated): `docs/screenshots/after-dark-media-*.png` and
`docs/screenshots/after-dark-listen-*.png`.

## Discreet mode: blur, a neutral title and a PIN (2026-10-22)

From the competitor analysis (David's picks, 2026-10-22): of the 15 adult companion apps checked, 14 blur and none has a
PIN. Three settings per account (`adult_privacy`; lib/adult/privacy.ts, lib/adult/discreet.ts), on the **Privacy** card
at the foot of /after-dark:

| Setting | Default | What it does |
|---|---|---|
| Blur | on | Every picture and video on an After Dark page (the gallery, the reel player and its theater, the admin graph) is blurred until it's tapped or clicked, and blurred again on leaving the page or when the tab goes to the background. |
| Neutral title | on | Every After Dark tab (and its history entry) says "Botchelor". The favicon was always the show's heart, and nothing in After Dark sets its own. |
| PIN | off | 4 to 6 digits. Each device asks for it before any After Dark page opens, then stays open for 12 hours. |

**The blur is one hook.** No media component was touched: both After Dark layouts (app/after-dark, app/admin/after-dark)
wrap their pages in `<div class="ad-discreet" data-ad-discreet="blur">` (app/after-dark/Frame.tsx, `display: contents`
so nothing moves), and app/after-dark/discreet.css blurs every `img`, `video` and SVG `image` under it. The show's PG
portraits (`.avatar`, the same pictures the show prints everywhere) stay sharp unless one is an After Dark file. The
server renders the hook, so nothing is ever sharp before the script loads, and anything added later (a new theater
picture) arrives blurred. A small script (app/after-dark/DiscreetMedia.tsx) listens on the window: the first tap or click
on a blurred picture only shows it (no link, lightbox or play underneath) and shows its siblings with it, so the reel
player's two stacked videos are one tap. Enter or Space does the same from the keyboard.

**The PIN:**
- **Stored as a slow hash only:** scrypt (N 2^15, r 8) with a fresh random salt per PIN, over an HMAC of the PIN with
  SESSION_SECRET, so a copy of the table alone can't be brute-forced (a million PINs is a small space). The PIN is never
  stored, logged or sent back. Rotating SESSION_SECRET breaks every PIN (it signs everyone out anyway): owners reset it
  through their account.
- **Per device:** entering it sets `bz_ad_unlock`, a signed cookie (HttpOnly, SameSite=Lax) for 12 hours, naming the
  account and the PIN's version. A new PIN, a removed one or a reset changes the version and signs every device out;
  the device that set it stays in. "Lock now" on the card takes this device's cookie away.
- **Everything respects it.** `adultViewer` and `adultViewerFromCookies` (lib/adult/mode.ts) return null on a locked
  device, so every After Dark API (the scene, switch, clip, reel and why routes) and the media route answer 404, the same
  as to a stranger. /after-dark itself, the admin graph, and the settings page and API check it too, and the looks
  builder's After Dark tiles (/api/looks/nsfw-*) refuse a locked device. The layouts show the PIN prompt in place of the
  page. A layout alone wouldn't do: Next still renders the page under it and ships its output with the HTML (tried on
  16.4.2), so each page and route checks the lock itself.
- **Wrong tries:** five (PIN, reset code or password alike), then a 15-minute wait that even the right PIN can't skip.
  Each try is counted in the database before it's checked, so ten guesses sent at once can't get past five.
- **Changing or removing it** takes the current PIN, and a locked device can't change any setting.
- **Forgot it:** only the signed-in owner, and then through the account, never round it. With an email of the
  account's (the Google sign-in address, a recovery email, or a notification address confirmed before this PIN was set)
  an 8-digit code goes there: good once, for 15 to 30 minutes, in neutral words (no After Dark), at most one a minute and
  five a day, inside the show's daily email cap (lib/email.ts `sendAccountEmail`). With no such email, the account's
  password. With neither, it can't be reset here. A right answer takes the PIN off and the owner sets a new one. There
  is no admin override.
- **A notification address added after the PIN doesn't count** (2026-12-29, `adult_privacy.pin_set_at`). Adding one
  takes no password, so whoever held the unlocked browser could add their own address, confirm it from their own
  inbox and have the code sent to them: the lock opened for anybody with two minutes and a mailbox. The prompt used to
  tell an account with no email to do exactly that.

**Not covered yet:**
- /create's looks builder still opens its After Dark tab on a locked device; its tiles just don't load, because the tile
  route refuses them. Showing the tab as locked there is a small change to lib/looks-draw.ts `builderLooks` for whoever
  owns the looks.
- The nav's "🌙 After Dark" link and the Account card still show to an account After Dark is open to. A neutral label
  while discreet mode is on would be the next step, if David wants it.

**Proof:** tests/discreet.test.ts (31 tests), and scripts/discreet-screenshots.mjs, a real-browser run on the production
build with PG placeholder pictures only (docs/screenshots/after-dark-pin-*, after-dark-blur-*, after-dark-tapped-*,
after-dark-privacy-desktop.png).

## Shorts: house-cast nights as episodes (2026-10-23)

The first of the three show features David picked from the competitor read (2026-10-22): the companion apps are 1:1, so
nobody else can show two characters' night as an episode. Code: `lib/adult/shorts.ts`, `/api/admin/after-dark/shorts`
(with `[id]/watch` and `[id]/media/[mediaId]`), the pages `/after-dark/shorts` and `/after-dark/shorts/[id]`, and the
📺 Shorts panel on a pair's page (`ShortsPanel.tsx`, admins only).

**What a Short is.** One of the admin's saved nights, published as an episode: a title, a cover, the night itself (its
chapters to read, the theater to play it in) and the night's video when one filmed it. A night is its chapters filed one
after another: chapter 1 (or an unnumbered night from before chapters), then 2, 3… until Start over ended it
(`groupNights`). Publishing any of its chapters publishes the whole night, and a night still running (the scene is on its
next chapter) can't be published: "Start over files it as a whole night; then it can be a Short." So a Short never
changes once it's up; what it points at is fixed when it's published (`adult_shorts.night_ids`, `cover_id`, `reel_ids`).

**Who can publish, and what.**
- A signed-in admin only (everyone else, a subscriber included, gets not found from the route), and only their own nights.
- Only when both characters are house characters on this season's cast (`housePair`: `seasonCastIds` and `is_house`).
  A Short already up stays up when the season changes, and the Shorts list (and the teaser) marks one whose pair has
  someone who has left the cast since: "From October's cast" (#1132). Once taken down, it can't go back up without both
  on the cast.
- At least 6 lines.
- The title is held to the two lines (`checkAdultText`) and to the show's own PG check (`checkShowText`), because it shows
  on the teaser outside the paywall: "Naked in his kitchen" is refused.
- The cover is one of the admin's own pictures of the two of them: a scene picture of both, or a video's keyframe. Every
  one of those passed the output check (Hive moderation and the age question) before it was stored; nothing else is ever
  stored. The panel picks the night's earliest picture by default: the cover shows before anyone plays it (and, from the
  next PR, before they predict it), so an early one gives nothing away. With no picture of them, it's their PG portraits.
- The night's video: for each chapter, the newest video of the night (never a clip) whose every kept shot says one of the
  chapter's lines, by the same one of them, at its place (`filmed`; a reel doesn't record which night it filmed). On by
  default when there is one; the panel can leave it out.
- **One film** (David, 2026-12-01: "make it into a video … posted as one long video, maybe putting a paywall on it"):
  publishing with the video joins its shots into one mp4 (`nightFilm` → `lib/adult/moments.ts` `joinClips`, in the
  background, voices laid in; `adult_shorts.video_id`). The episode plays that, with the browser's own controls, once it's
  in, and shot by shot with captions until then (or when the join failed). Its file goes only where the shots' do: to
  whoever pressed play, the owner and admins. The paywall is the episode's own (members watch, everyone else gets the
  teaser); selling one film on its own waits for After Dark tokens (a payment processor).
- **The undo:** Take it down (on the panel or the Short's page) hides it from viewers and from the teaser; Publish it again
  puts it back with its first publish time. Publishing the same night again changes its title, cover or video in place.

**Who sees what.**
- **An entitled viewer** (`canAfterDark`, After Dark available here: `adultViewer`, so whatever else it comes to check,
  such as discreet mode's PIN, holds here too) sees the list and each Short's cover and title. The night itself (its lines, its video's files) goes
  to them only once they press ▶ Play (`adult_short_views`): the page has none of it before, and the media route serves
  a shot only to someone who has pressed play. Its owner and admins see it all without pressing play. Included in the
  subscription: no tokens, and nothing counts against the monthly caps.
- **Anyone else** (signed out, or without a subscription) gets the existing teaser treatment: the show's PG portraits of
  the two of them, the title, the length and neutral filler under the blur (`fillerLines`), and Subscribe to unlock (the
  waitlist at `/after-dark/subscribe`). No line, cover or video is ever sent: a CSS blur hides nothing from view-source.
- **Bots** get not found, on the pages and on the watch route (`detectBot`; headless Chrome counts, so the screenshot
  script browses as a person).
- **The owner's private notes stay private.** A viewer's lines are `publicLines` (who, what, the stage), never a line's
  why, memory, cited facts or `moved_to`; the route never sends `place_history`.

**The media route** (`/api/admin/after-dark/shorts/<id>/media/<mediaId>`): the Short's cover, and its videos' shots (the
video, its keyframe as the poster, its voice on Replicate), and no other file. A file in the bucket is a short-lived
presigned link, as on the owner's route; the browser keeps a ready file (`private`, never a shared cache).

New tables, both additive: `adult_shorts` (one row per night: `night_id` is its first chapter, unique) and
`adult_short_views` (who pressed play). After Dark only: neither is in a dataset or an export.

**Screenshots** (`npm run screenshots:after-dark-shorts`, a seeded two-chapter night of PG placeholder lines; no model or
provider is called): `docs/screenshots/after-dark-shorts-*.png`: the panel, the list, a Short before play, the theater,
the night with its video, and the teaser.

## Call it: predictions on a Short before it plays (2026-10-23)

The second show feature from David's picks. Code: `lib/adult/predictions.ts`, `/api/admin/after-dark/shorts/<id>/call`
(and the watch route, which settles), `CallIt.tsx` (the card and the reveal), and the board on `/after-dark/shorts`.

**The call.** Before pressing play, an entitled viewer calls how the night goes, each part worth free points:

| Part | Choices | Points |
|---|---|---|
| Who makes the first move | either of them by name, or neither (it never gets past talking) | 5 |
| How far it goes: the furthest stage the night reaches | just talking, first touches, a kiss, undressing, all the way | 10 |
| Whether they end up at one of their places | yes, no | 5 |
| A second night (the bonus, optional) | yes, no, or skip it | 5 |

It can be changed until play starts. Pressing play records the view (`adult_short_views`), which closes calls on that
Short for that viewer, and settles their call there and then; a Short they've already watched can't be called (409), even
if they never called it. Its owner (who wrote the night) and admins (who can read every night) don't call (403). A Short
that's down, a bot, or anyone After Dark isn't open to gets not found. Calls cost nothing and count against no cap.

**Settled from the recorded night, never a model** (`outcomeOf`, `shortOutcome`):
- each line's stage is the one it was written at (`stage`, stored since 2026-10-21), else, for an older line, the furthest
  its words plainly showed so far (`stageShown`, the stage floor's reading);
- **the first move** is the first line that takes the night past talking and flirting (stage 1, "tension and the first
  touches", or further), and whoever says or does it made it; none, and it's "neither". A step stamps each line with the
  furthest its own words showed, and its last line with the step's stage, so a step whose claim rose without its words
  showing it credits whoever spoke last in it;
- **how far it goes** is the furthest stage on any line (or a chapter's own, for a night from before lines kept theirs);
- **one of their places** is the night's last stop (its place history, which the moves they agreed to and `moved_to`
  write) being one of their homes;
- **a second night** is another night of the pair's (a first chapter) filed after this one ended and before the Short was
  first published, so it's the same for every viewer whenever they press play.
The outcome and the points are kept with the call (`adult_short_calls.outcome`, `points`, `settled_at`); playing again
settles nothing twice.

**The board** (`callBoard`): After Dark's own season board, a calendar month like the show's seasons
(`lib/season-window.ts`): the points from calls settled this season on Shorts still published (taking one down takes its
points off), ranked Olympic-style (ties share a place), with display names as the show does them (`profiles`, else
"Unnamed player"), never a user id. It's on `/after-dark/shorts` for entitled viewers only; the teaser has none.

**Free points, and only that.** Nothing buys them and they buy nothing: no token, order or cap is touched by a call or
its settling, the catalog sells nothing of the kind, and only settling writes them (a test reads the code for any other
writer). They never count on the show's side: `getPoints`, the league boards and `seasonStanding` read only the show's
predictions and arcs, so a viewer's After Dark points leave their show points at what they were.

**What a viewer sees.** Before play, the 📣 Call it card above ▶ Play, and nothing of the outcome in the page. After
play, "📣 You called it: N points" (their call against the night, part by part), or "What happened" when they didn't
call. The owner sees what the calls settle against.

New table, additive: `adult_short_calls` (one row per viewer and Short). After Dark only: not in a dataset or an export.

**Screenshots** (`SHOTS=callit npm run screenshots:after-dark-shorts`, three other subscribers' calls settled through the
API): `docs/screenshots/after-dark-callit-*.png`: the call, how it went, and the board.

## Two sides of the night (2026-10-23)

The third show feature from David's picks. Code: `lib/adult/monologues.ts`, `/api/admin/after-dark/sides`, the 🌗 panel on
a pair's page (`TwoSidesPanel.tsx`) and the section on a Short's page after play (`TwoSides.tsx`).

**What it is.** For a whole saved night, each character's inner monologue of the same night: a page each (about 250 to
350 words), first person, in their own voice, how they think rather than how they talk, what they noticed, wanted,
worried about or misread, and what they think the other felt; neither knows the other's page, and the gap is the point.
Then the morning after: one short text from each to the other (under 200 characters), and the two disagree about
something real (what it meant, who started it, what's next). Shown side by side with pronoun-aware labels ("Her side ·
Lexi", "His side · Dex", "Their side" otherwise), the two texts under them.

**What it's written from.** Both sheets and their voice kits (`voiceKitLines`: details, public facts, tells,
never-says, sample lines; never their private facts), the night's own lines by who and what (never a line's why, memory
or facts; a night over 160 lines gives its recap and its last 160), where it began and ended and how far it went, and
**what each remembered going into it**: their After Dark facts and PG note as they stood when the night's last chapter
was filed (anything kept later belongs to a later night, and stays out).

**The model and the lines.** One call on After Dark's text model (`adultModel`: OpenRouter, held to the hosts whose
terms allow it), temperature 0.8, up to 2,400 tokens. Every word is held to `checkAdultText`, the way a scene's lines are:
on a page, a sentence that crosses one of the lines is cut, and what's left must pass whole and still be a page; a
morning text that crosses one fails the reply. A reply that can't be read, or can't be held, is asked for once more with
a note naming why (never its words); a second one fails (422) and nothing is kept or counted. After Dark reads any number
word after "was" or "is" as an age ("my flat was two floors down"), so the prompt asks the writer to put it another way,
and a sentence that does it anyway is cut. The reply is read in the shape asked for and the near ones DeepSeek sends
(keys in underscores, flattened keys, first names for a and b).

**Written once, kept** (`adult_monologues`, one row a night: its first chapter's id). Every read after is free.
- **An owner** writes or reads both sides of their own whole nights (a night still running can't: Start over first), from
  the 🌗 panel on the pair's page.
- **An entitled viewer** reads a published Short's once they've pressed play (409 before); its owner and admins without.
  A Short's two sides are its night's, shared with its owner's cache: whoever asks first writes them for everyone. Taken
  down, they go with it for every viewer (by either route), and stay its owner's.
- Strangers and bots get not found.

**Included in the subscription, with a cap**: writing one counts against the writer's month (`monologues` in
`adult_usage`, `cap_monologues` in the settings, 20 by default; `lib/adult/usage.ts`); reading a kept one never does;
admins aren't capped. With no settings row at all, every cap reads 0, as for the other caps.

**Not checked on the real model**: this PR was tested with a scripted writer. The first real night will show how
DeepSeek V3.1 takes the prompt; if its replies come back in a shape the parser doesn't read, the log says why
(`[after-dark] two sides of night …`), never the words.

New table and columns, additive: `adult_monologues`, `adult_usage.monologues`, `adult_settings.cap_monologues`. After Dark
only: not in a dataset or an export.

**Screenshots** (`SHOTS=sides npm run screenshots:after-dark-shorts`, the stand-in writer sends PG pages):
`docs/screenshots/after-dark-sides-*.png`: a Short's two sides, and the owner's 🌗 panel.

## A video of the whole night (2026-10-23)

**What David saw.** A pair's scene was on chapter 2 with 8 lines; chapter 1, the night's main events, was saved in
`adult_nights` and its recap was on the scene. Both videos he made were cut from chapter 2's 8 lines only. The cause:
`reelNight` read "the running scene, or one saved night", so a reel filmed one chapter, and the director only picked
from those lines.

**What a night is.** The same rule Shorts use (`groupNights`, now in `lib/adult/nights.ts`): chapter 1 (or an
unnumbered night from before chapters) starts a night, chapter n+1 filed after chapter n carries it on, and the night is
still running while the scene is on the chapter after its last saved one. Start over files the chapter that ran and sets
the scene back to chapter 1 (its `adult_steps` row is `kind: "reset"`), which ends the night. A gap in the chapters (one
rewound away) never joins two nights. Nothing new identifies a night: it's the chapter numbers and the filing order.

**The scope** (`reelNight(…, scope)`, `lib/adult/reels.ts`):
- **`chapter`:** as before. The running scene's chapter, or one saved chapter by `night_id`.
- **`night`:** every chapter of the night, in order: the running night's saved chapters and the scene's own (when it has
  lines), or, from a saved chapter, every chapter of its night (and the scene's when that night is still running).
- **Stitched:** the lines run on, numbered across the chapters. Each line's place comes from its own chapter (its start
  and the lines that agreed to go), and so does its stage. `where` is the latest chapter's, and the place history is the
  night's: it carries across chapters, and Start over clears it.
- **Recorded as a night** only when it spans more than one chapter. One chapter is a chapter, whichever was asked.

**The director** (`pickShots`): with more than one chapter, every row says its chapter
(`index | chapter | who | where | stage | line`), and the prompt gives each chapter's line range. It asks for the
strongest moments across the whole night (the opening, the build, the peak, the close), from every chapter (at least one
from each when there are enough shots), not only the latest.
- **A long night:** past 160 lines (`DIRECTOR_MAX_LINES`), the lines are first cut fairly across the chapters
  (`acrossChapters`: each chapter gets at least one and about its share, then the same spread, weighted past the middle,
  within each), so an early chapter is never dropped. One chapter is filed at about 120 lines, so a chapter alone is
  always shown whole.
- **The fallback** (a reply that can't be read) spreads per chapter the same way.
- **Each shot** keeps its own chapter's place (the set as Picture 3), stage and outfit. On the row, its shots carry
  `chapter`, `night_id` (null when it was the running scene's) and `chapter_line`.

**The choice** (the theater's 🎬 Video, `VideoChoice.tsx`): with more than one chapter it opens two choices, "The whole
night (chapters 1–N)" and "This chapter", each with its chapters, lines and price (the same `reel_tokens`), the whole
night picked to begin with. With one chapter it's one button, as before. A saved chapter's 🎬 Video under Their nights
films that chapter (`scope: "chapter"`).
- **The route:** `POST /api/admin/after-dark/reel` takes `scope` (`night` by default).
- **MCP:** `after_dark_reel` takes `scope` too (`night` by default).
- **Their videos:** each video says what it filmed, "Whole night, chapters 1–2" or "Chapter 2" (not on videos from
  before this).

**Shorts:** a whole-night video is the night's video for the chapters it filmed (`filmedNight`: every shot that came
through says its own chapter's line, by the same one of them; a chapter filmed while it was running is the chapter of
that number filed since). Chapters it didn't film take their own chapter's newest video, as before.

New columns, additive: `adult_reels.scope` (`chapter` or `night`) and `adult_reels.chapters` (jsonb: each chapter's
number, saved night id or null, and line count). Both are null on reels from before, and on clips.

## The agent cast: the show's own agent-made characters (2026-11-04)

David: "Can we not take agent made characters to after dark? seems like a missed opportunity." The show's own agent-made
characters (the recast cast, made over MCP by our own agents: `lib/our-traffic.ts` `loadOurIds`, the same rule
companions use) now join every person's After Dark like the house cast, once they pass two checks
(`lib/adult/agent-cast.ts`):

1. **The sheet**: one model call each (the companion model, temperature 0, JSON). It passes an adult who reads as one,
   with a person's body (an alien, android, vampire, ghost or fae is fine; an animal, an animal hybrid such as a minotaur
   or a werewolf, or a beast such as a dragon fails), not based on a real person, and written so an adult scene suits
   them. Anything unreadable fails. The table already refuses an age under 18. The first prod run (v1 asked "human")
   failed 62 of 157, nearly all aliens, androids, vampires and fae; the field became "humanoid", with the body the only
   test, and `recheck_failed` asked the failed ones again.
2. **The portrait**: Hive's age question (`checkMedia`, `"keyframe"`) on the newest approved model-drawn PG portrait.
   After Dark's daily job asks `PORTRAITS_PER_DAY` (30) at most, a third of Hive's 100 a day, so the 157 take about six
   days. When Hive can't answer (down, paused, out for the day) the job stops and nothing is recorded.

Passing both sets `characters.after_dark_open`; every verdict and its reason is kept in `adult_cast_checks`, and a
character that fails isn't asked again. An open one is treated like the house cast everywhere After Dark asks
`is_house` (`showsOwnSql`/`isShowsOwn` in `lib/adult/characters.ts`): in everyone's list, always ready (pictures drawn on
first need from the show portrait), and curated by admins in Studio. Shorts stay house-cast only. An outside agent's
character never joins: its maker never agreed to it.

**By itself since 2026-11-23.** David: "should be open to anyone that is not a person created character. all others
should be available for both sfw and nsfw." The sheet check was an admin's button, and nothing made after 11-19 had
been read, so none of the newer cast could be opened (the portrait job only asks about sheets that passed). After
Dark's daily job now reads up to `SHEETS_PER_DAY` (100) sheets before it asks about portraits
(`app/api/jobs/after-dark-daily/route.ts`, `agent_cast_sheets`), about a tenth of a cent each; the show's hourly job
opens the same cast as companions (`cast_opened`, [companions.md](companions.md)). What the rule doesn't move: a
person's own character and an outside agent's stay theirs alone (their makers never agreed to this); and one that fails the sheet or the portrait check stays out. On the day: 43 waiting sheets read (all
passed), 30 portraits asked and opened, 239 of the 273 in After Dark, the last 13 with that day's job.

Admin route `/api/admin/after-dark/agent-cast`: GET where it stands (waiting, passed, failed with reasons, open);
POST `{"action":"check_sheets","dry_run"?,"recheck_failed"?,"limit"?}`, `{"action":"check_portraits","max"?}`,
`{"action":"close","character_id"}` (takes one out again; its checks stay on record).

**Their baselines, drawn free on the admin's Mac (2026-11-12).** David: "generate a baseline nude for every character
… use the AI stack on the machine so it's free." The agent cast wears no outfit, so its baseline is the nude, waist-up
one, and it's every viewer's default face (an admin's baseline, `faceReferenceId` step 3). Instead of the paid portrait
edit on first need, `~/.botchelor-nude` (outside the repo, like `~/.botchelor-cast`) draws it on the Mac: macOS Vision
finds the face in the approved show portrait, RealVisXL V5 in the local ComfyUI inpaints everything below the chin, and
the portrait's own head is pasted back over it, so the face is the portrait's pixels. It runs one picture at a time
under `~/ai-stack/bin/media-gen`'s lock and memory rules, and sends each picture to
`POST /api/admin/after-dark/agent-cast/baseline?character_id=…&owner_id=<admin>&model=…` (body: the JPEG). That route is
`lib/adult/media.ts` `baselineFromLocal`: exactly `baselineFromPortrait` with the bytes as the edit, so the lines, the
cap, the gate and the output check with its age question all apply, and a refused picture is discarded (422). A
character that already has a baseline is left alone (200 `{"exists":true}`).

**Redrawn with the Studio's editor (2026-11-12, same night).** The local ones kept the portrait's own head pixels over an
inpainted body, and it showed: different light and skin on the head than the body, a neck that didn't join (David: "the
head doesn't look like it's on the body like using the studio gets better results"). Redrawing the whole picture locally
(differential diffusion) lost the face; colour-matching the body to the face can't fix the geometry. So, with David's OK
(~$0.04 a picture, about $5.50 for the cast): `POST /api/admin/after-dark/agent-cast {action: "draw_baseline",
character_id, owner_id}` runs `baselineFromEditor` — `baselineFromPortrait` with the configured keyframe editor (Venice
`qwen-edit-uncensored`, or Replicate's Qwen edit), never words. It sets a local baseline aside only once the new one is
kept; any other ready baseline means `{exists: true}`. The Mac batch (`~/.botchelor-nude/venice.py`) calls it one character
at a time.

## Hive's daily limit (2026-10-23)

*The 30-minute pause described here is now a circuit breaker: see "Hive's circuit breaker" below.*

**What happened.** Self-serve Hive allows 100 visual-moderation requests a day (docs/after-dark-costs.md), and every
picture check is two Hive calls (moderation, then the age question), each asked up to twice more on a 429. That
morning's video tests used the day up by about 08:26 UTC, and from then on Hive answered every check
`429 {"message":"Too Many Requests"}`, with no `Retry-After` and no rate-limit headers, for 12 hours and more. David
kept trying through the evening for a baseline of Ira Fenn and a picture or video with Lexi. Every try drew a picture
first (paid, on Replicate or Venice), then the check "couldn't run (Hive answered 429)" and the picture was thrown away:
18 baseline and 2 scene refusals in `adult_rejections`. With no baseline for Ira, her video couldn't start at all. The
code treated each 429 as "busy, try again soon".

**Now** (`lib/adult/hive-limit.ts`):
- **The pause.** A check that still gets a 429 after its retries (a burst is still retried, `lib/adult/check.ts`) pauses
  every picture and video for 30 minutes. The pause is a `hive` row in `adult_media_cooldowns`, the table the
  providers' cooldowns use (`lib/adult/fallback.ts` skips it), so every Vercel instance sees it. It's never shortened.
- **Why 30 minutes, then a probe.** Hive's 429 doesn't say when it will answer again, and we don't know when its day
  resets (midnight UTC, 24 hours after the first call, or rolling). A fixed half hour finds the reset within 30 minutes
  of whenever it happens, and asks Hive at most twice an hour while someone keeps trying, and never while nobody does.
- **Nothing is drawn while it's paused.** Each of these asks first, and refuses before a provider is called or a token
  is spent: `makePicture` (every baseline and scene picture, the MCP `after_dark_baseline`, the daily cast baselines),
  menu pictures, automatic pictures (not claimed, so the first step after the pause draws one), videos of the night and
  clips (before the director is asked), fal clips, sets, look tiles and look portraits, and season portraits. Shorts
  don't draw: they reuse pictures that passed.
- **What the page says,** as it's shown: "Pictures and videos are paused: the safety check every picture has to pass
  is over its daily limit. Try again after 21:45 UTC (in about 30 minutes)." When the picture was already drawn and its
  check started the pause, it adds that this one couldn't be checked and wasn't kept, and the tokens come back.
- **The probe.** When the pause has run out, the first draw sends one moderation call on a plain grey 192×192 PNG,
  inline (`PROBE_PNG`), before anything is drawn. A 429 starts another 30 minutes and refuses; an answer ends the pause
  and the draw goes ahead. Any other answer (Hive down, unreachable) says nothing about the limit, so the draw goes ahead
  and its own check decides. Sets and look tiles don't probe: what they draw is kept and only checked again.
- **Still fail closed.** Nothing Hive hasn't passed is shown, kept as visible or charged for. A check skipped by the
  pause says "the check couldn't run (Hive is over its daily limit, paused until …)", so whatever it was for waits or is
  discarded as before. A video already being made waits: its shots aren't fetched from Venice or Replicate or sent to
  Hive until the pause is over, and the page says until when (a Replicate shot that waits past Replicate's hour fails
  and gives its tokens back). A video's keyframes after the one that found Hive out aren't sent: they're discarded and
  their share of the tokens comes back.
- **No more Hive calls on the same request.** After a check starts the pause, the keyframe check isn't asked again
  after a wait (it still is when Hive is busy or down), no other keyframe, shot or tile is sent, and the age question
  isn't asked after a moderation call that got the 429.
- **Logged.** Every draw refused up front ("not drawn: Hive is over its daily limit, paused until …") and every picture
  or keyframe thrown away because of it goes in `adult_rejections`, by kind.
- **Shown to the admin.** /admin/after-dark/settings has "Paused right now": the Hive pause and any media provider
  cooling down, with until when and why. The same list is `pauses` in MCP `after_dark_settings` and the settings API.
- **Not changed:** Replicate throttling us (6 requests a minute with a burst of 1 while the account has less than $5 of
  credit) is for David to top up. The gate never calls Replicate, so it doesn't add to it.

**Fewer requests a video** (the same day, David's go-ahead). The cap counts moderation requests, and a 6-shot video used
12: each keyframe had moderation and the age question, and each shot moderation again. Hive's video moderation samples
a shot's frames, the first of them its keyframe, so now:
- **A keyframe** (made only to start its shot, a reel's or a clip's) gets the age question alone (`checkOutput(…,
  "keyframe")`), before it goes to the video provider. Nothing but ADULTS passes, as before; a keyframe that doesn't is
  discarded, logged, and no video starts from it.
- **Every shot's video** keeps its moderation (the child classifier) before it's stored or shown. Unchanged.
- **A keyframe is never shown on its own until its shot has passed** (`FRAME_SHOWN`, `lib/adult/media.ts`): the media
  route (a reel's poster), a Short's cover choices, and the admin's pair view (/admin/after-dark/graph) only show a
  `frame` once a ready video made from it exists (`source_image`; indexed). A shot that moderation discards keeps its
  keyframe hidden for good. Only a video provider gets a keyframe before that, by its signed link, to start the shot.
  The gallery never lists frames, Keep going only carries on from a shot that came through, and a Short's posters and
  files are only its shots that came through: none of those changed. Production had 46 keyframes (42 with a video that
  came through) and no Shorts, so no cover was affected.
- **Pictures shown as stills don't change:** baselines, scene pictures and menu pictures keep moderation and the age
  question.
- **The arithmetic:** a 6-shot video is 6 moderation requests (one a shot) and 6 age checks, where it was 12 and 6; a
  clip is 1 and 1, where it was 2 and 1. The 100 a day are about 16 six-shot videos instead of 8.

## Hive's circuit breaker (2026-10-23, replaces the 30-minute pause)

**Why.** That evening Hive answered `429 {"status_code":429,"message":"Too Many Requests"}` to even a single isolated
request, with no `Retry-After`: an account-level limit (quota or plan), not our burst rate, so the check's own retries
(#732) can't help. Every picture attempt still drew first on Venice or Replicate (paid), then threw the picture away: 17
rejections in production that day, all 429. David saw "The picture couldn't be made (… the check couldn't run (Hive
answered 429))" and a 502 from the video start.

**The breaker** (`lib/adult/hive-limit.ts`; the pause above was its first version):
- **Storage.** The `hive` row of `adult_media_cooldowns` (the table the providers' cooldowns use, so every Vercel instance
  sees it), with a new `failures` column: how many checks in a row couldn't run. `reason` and `status` are the last
  failure's. A row from before the column (null) counts as open. Additive and idempotent.
- **Opens** after 2 checks in a row couldn't run: Hive answered 429 or 5xx, or couldn't be reached, after the check's own
  retries. One alone is a blip: that picture is discarded (and logged) as before, and nothing is paused.
- **Pause:** 5 minutes when it opens, doubling with each further failure (10, 20, 40) up to 60. When Hive sends
  `Retry-After`, that's the pause instead, capped at 60 minutes. A pause is never shortened.
- **Closes** on any check Hive answers (a pass, or a refusal of its own): the row is deleted.
- **One probe.** When the pause ends, the first draw claims the probe (an atomic update moves the pause on by a minute,
  so every other draw on every instance is still refused) and sends one moderation call on a plain grey PNG. Down again
  is a further failure: a longer pause, and that draw is refused. An answer closes the breaker and the draw goes ahead.
  Any other answer (a refused key) says nothing about Hive's state: the lease is given back and the draw's own check
  decides.
- **Check before drawing.** Every path that would draw and then check asks first, so while it's paused nothing is drawn
  or spent: `makePicture` (scene pictures, baselines, `ensureBaseline`, MCP `after_dark_baseline`, cast baselines), menu
  pictures, the video of the night and clips (503, before the director or any token; nothing to refund), fal clips,
  automatic chapter pictures (skipped quietly, not claimed, so a later step draws one once Hive is back), sets, look tiles
  and portraits, and season portraits. The check itself and its fail-closed rule are unchanged.
- **What the caller is told:** "Hive (the safety check) has hit its limit, so nothing is drawn until it answers again
  (about N minutes). Your tokens are untouched." When a picture was drawn and its check opened the breaker: "… so this
  one couldn't be checked and wasn't kept, and nothing more is drawn …", and the tokens come back.
- **Hive's own words.** The check keeps Hive's reply (its JSON `message`, or the text, cut to about 200 characters) in
  the error and the log: "Hive answered 429: Too Many Requests". So the reason (quota, rate, whatever Hive says) shows in
  `adult_rejections` and on screen. A draw refused up front is logged as "not drawn: Hive is paused until 21:45 UTC (last:
  Hive answered 429: Too Many Requests)". The key is only ever in the request header.
- **Shown to David.** The scene page shows "Pictures and videos are paused: Hive, the safety check, is refusing (429)
  until about 21:45 UTC." right above the clip-or-picture menu, and the clip, picture, video and Make it move buttons
  (the theater's too) are disabled with it as their tooltip, until the pause ends. /admin/after-dark/settings shows
  Hive's state by its key field (ok, failing, paused until a time, or probing next, with the last error); the settings
  API and MCP `after_dark_settings` return the same as `hive`.
- **Cost:** paused means no drawing spend (docs/after-dark-costs.md). An outage costs the two pictures before it opens,
  then one probe per pause.

## Beat pictures: a picture of each moment that matters (2026-10-24)

**What David asked.** "Generating a image baseline of the scene and then asking for the video is way more effective…
when things get explicit in our theater stop and take a image of the scene at the place." A few key pictures a chapter,
of undressing, sex, the climax and each new position. The viewer can choose ("the theater stops and says generate
this scene"); if they say no they pick their moment; if they never choose, the chapter's close draws them. Videos reuse
them.

**Why.** Every clip David liked started from a picture that already showed the two of them in the moment (the bake-off
above), and the chapter's automatic picture (lib/adult/auto-pictures.ts) is a text-to-image picture, drawn once per
chapter and place, so a night that undresses and has sex in one bedroom got one picture from when they walked in, with
faces that don't match the baselines.

**The moments** (`findBeats`, lib/adult/beats.ts, pure): read from each step's new lines, by the stage each line carries
and plain words, the way the stage floor reads a stage.
- **Undressing**: the first line at undressing.
- **Sex**: the first line at sex, in the position its first three lines name (else face to face).
- **A new position**: a line naming a position the chapter hasn't had (going down, from behind, spooning, in a lap, on
  top, face to face: the act menu's, lib/adult/acts.ts).
- **The climax** (craft.ts `climaxIn`), in the position they're in; **the afterglow** four lines after it.
- At most 6 found a chapter (`BEATS_PER_CHAPTER`); an act the pair's limits rule out is never found. A moment the viewer
  picks (Picture this) is always drawn, on top of these.

**The flow.**
- **In the theater:** when playback reaches a moment, it stops (useReplay's `hold`) and asks "📸 Sex: on top. Picture this
  moment?". **Picture it** draws it now; **Not now** carries on. 📸 in the tools pictures the line on screen whenever the
  viewer likes: the latest moment still waiting at or before it, or, with none, that moment itself (its position, or its
  stage: undressing, a kiss, close together).
- **On the page:** the same as a banner over the steer, and a 📸 Picture this button. Page autoplay waits while a moment
  is offered and unanswered.
- **The chapter's close** (and Start over) files the chapter's moments with its saved night and draws every one never
  pictured, one after another after the response. Agents over MCP never answer, so theirs are drawn this way.
- **A rewind** takes back the moments past the lines it keeps (written again, they're found again); taking back a
  chapter's close brings its moments home first.

**The picture** (`keepPictureOfBoth`, lib/adult/pictures-menu.ts, shared with the picture menu): the two baselines and
the place's set, made into one picture by the multi-image edit (Venice qwen-edit-uncensored, or Replicate), checked by
Hive (moderation and the age question) before it's kept, stored in the gallery as a scene picture with its chapter and
place. The still is the act's (who is where, both faces visible), its bed dropped where the place has none, plus "What
is happening:" from the last three actions before it, names taken out; a moment that wouldn't pass David's lines or the
pair's limits keeps only the act's still. Clothes by the stage, explicit by the intensity, as every keyframe. Free, like
the automatic picture; counted against the month's pictures; nothing drawn while Hive is paused.

**Videos** (`reuseBeatPictures`, lib/adult/reels.ts): a shot starts from the latest drawn moment at or before its line in
its chapter (the running chapter's, or the saved night's), when the stage and the place still match, each picture once a
video. Nothing is drawn or checked for that shot's keyframe (the picture passed the full check when it was kept); its
video is queued from the picture. The video looks like the pictures, and each reused shot saves a keyframe ($0.04) and
a Hive check.

**Storage:** `adult_beats` (scene, pair, chapter, line, act, kind, stage, place, status offered / later / drawing / drawn
/ failed, picture_id, night_id), additive. `adult_settings.beat_pictures` (null is on), in the settings page, its route
and MCP `after_dark_settings`. The scene carries the running chapter's `beats`; POST /api/admin/after-dark takes
`beat: { id, answer: "now" | "later" }` and `picture_now: { line }`.

**Cost:** about 5¢ a picture with its checks, up to 6 a chapter found, so up to about 30¢ a chapter, less what videos
reuse. Each picture is one Hive check (moderation plus the age question): with the self-serve daily limit, a busy day of
chapters can reach it, so a paid Hive plan comes before subscribers use it.

## The library: every picture and video, rated (2026-10-24)

**What David asked.** A link to the graph from the After Dark page, and a new page with all the NSFW clips, pictures and
videos, sortable by characters, user rating, type and the model that made it, with pages.

- **Links:** the After Dark page's row of buttons has 🕸 Graph and 🗂 Library for admins.
- **The page:** `/admin/after-dark/library` (`lib/adult/library.ts`, `app/admin/after-dark/library`). Everyone's, read
  as a moderator like the graph: signed-in admins on an unlocked device only, a 404 to everyone else. An item is a ready
  picture or portrait (adult_images `scene`, `baseline`; a scene with a video's mime is an old fal clip), or a video of
  a night or a clip (adult_reels) with at least one shot through. Keyframes and lone shots aren't items.
- **Sort:** newest (the default), oldest, rating (the average, unrated last, then how many rated it), characters (the
  pair's names in order), type, model. **Filters:** type, character (either of the pair), model. 24 a page, with
  previous and next; the filters and sort are the page's search params, so a view can be linked.
- **Model:** a picture's, kept from 2026-10-24 (`adult_images.model`: the Venice or Replicate picture model, fal's face
  or picture model, the multi-image edit for menu and beat pictures); older pictures say their provider, "model not
  recorded". A video's is its shots' (they always kept theirs), several joined when they differ.
- **Stars:** 1–5 per viewer per item (`adult_media_ratings`), tapped on the card; the same star again takes it back.
  `POST /api/admin/after-dark/ratings { id, stars }`.
- Videos load only when played (`preload="none"`), as on the graph.

## Ratings that steer, their faces, finer looks, and the Archive (2026-10-24)

David, 2026-10-24: "Allow users to score after night ai generated images and videos and we use that as training data
for the next run on the same character. Also can we add more customization allowed before generating the baseline
images?", then "Build 1 and 2 and allow a user to remove a clip from the larger video (in case it fails) which should put
it in a section called archive, dont delete tho".

**Not a dataset.** The privacy page promises After Dark is never used for training (docs/data-plan.md), so this isn't
training. Nothing is pooled or fine-tuned. A viewer's own ratings steer that viewer's own next pictures and videos of the
same character, and nobody else's. Ratings are owner-scoped (`adult_media_thumbs`, keyed by viewer and picture), go
when the picture or character goes (cascade), and are never read by an export. They're apart from the library's stars
(an admin's 1–5 on /admin/after-dark/library, `adult_media_ratings`, above), which sort that page and steer nothing.

### Ratings (`lib/adult/rating-tags.ts`, `lib/adult/steering.ts`)

- **On every picture and video:** 👍/👎 (`RateMedia.tsx`), in the gallery and under every player for the shot on screen.
- **What's off, on a 👎:** fixed chips, never typed.
  - Pictures: doesn't look like them, wrong body, wrong outfit, odd pose, extra fingers or limbs, blurry, not explicit
    enough, too explicit.
  - Videos: wrong person, jerky or morphing, extra fingers or limbs, blurry, wrong voice, not explicit enough, too
    explicit.
  - `POST /api/admin/after-dark/rate {media_id, rating: 1 | -1 | 0, tags}`: theirs, or anyone's for an admin.
- **What a tag does (`TAG_FIXES`):** each tag maps to fixed words that go into the next picture's prompt, its negative
  prompt, or a shot's negative prompt. "Odd pose" adds "a natural, relaxed pose" and steers away from "awkward pose,
  contorted body". "Jerky or morphing" keeps a shot away from "morphing, warping, flickering, jittery motion, melting
  faces".
  - Explicitness never goes up from a rating: "Not explicit enough" changes nothing (the night's stage and the pair's
    limits decide). "Too explicit" tones it down. "Wrong voice" is a setting, so it's only kept as a record.
- **Which ratings count (`steeringFor`):** a tag on any 👎 among the viewer's newest 12 ratings of the character steers
  the next one.
  - Pictures and videos are counted apart: picture ratings steer pictures, video ratings steer shots. Picking a face (a
    👍 on a picture) therefore never quiets a complaint about a video.
  - A 👎 keeps steering past a 👍 on the next one (the fix worked) until 12 newer ratings push it out, or the viewer
    changes it.
  - A pair's pictures and videos count for both of them.
- **Where the words go:**
  - `makePicture` adds the fixes before the prompt's closing "Everyone shown is an adult." and adds the negatives to
    `NEGATIVE_PROMPT` (Venice, Replicate and fal alike).
  - `startShots` adds the video fixes to `SHOT_NEGATIVE`. That only reaches Venice: Replicate's Wan input takes no
    negative prompt.
  - The output check is unchanged: every picture and shot still goes through Hive.

### The face they keep

- **Which face (`faceReferenceId`):**
  1. the one they picked ("Use this face"), while it's still there;
  2. else their own 👍 baseline;
  3. else their own newest baseline they haven't 👎'd;
  4. else the admins' newest baseline they haven't 👎'd;
  5. else any baseline.
- **Where it's used:** every keyframe of a video or clip starts from it (`baselines(db, a, b, viewer)` in reels, clips
  and the picture menu), and so does fal's face-reference picture.
- **Per viewer:** one subscriber's redraw or pick never changes another's face.
- **Picking:**
  - "Use this face" is on every picture of one character alone, in the gallery and the "Their faces" panel. It's also a 👍.
  - `POST /api/admin/after-dark/face {character_id, image_id | null}`; null goes back to the default.

### Three to pick from

- "Draw three to pick from" (`POST /api/admin/after-dark/baselines`, `drawBaselineChoices`) draws three waist-up
  baselines, one in each of `PICTURE_PRESETS`' lights: natural, warm and moody, soft studio.
- The framing never changes (waist-up, facing the camera, face clear), so the face is what's compared.
- Each one is a picture against the month's cap. It stops at the cap, and at Hive's breaker.

### The per-character light test

- A solo scene picture's light and lens is a Thompson-sampling test over the three presets (`choosePreset`), scored by
  that viewer's 👍/👎 on that character's pictures in each.
- The preset is stored on the picture (`adult_images.preset`). A picture of the two of them uses none.

### Finer looks (`lib/looks.ts` `LOOK_DETAILS`)

- **On the looks builder's summary:** chip rows, no tiles, none needed, nothing typed.
  - skin shade (lighter, deeper);
  - freckles or a beauty mark;
  - makeup;
  - glasses;
  - piercings;
  - tattoos (one small, a few, a sleeve);
  - chest hair (men).
  - On the After Dark tab only: grooming (shaved, trimmed, natural), stored with After Dark's private picks.
- **Where they go:** into After Dark's pictures, the portrait, and the appearance line while it fits in 140 characters.
  Never into the tiles.
- **Grooming:** only in the owner's pictures, only once they're undressed, and never in a waist-up picture (the baseline,
  or the words a keyframe uses to tell two of them apart).

### The Archive

- **Removing a shot:** "Remove this shot" under any player (a night's video, the whole night, a chain of clips) takes the
  shot on screen out of its video (`PATCH /api/admin/after-dark/reel {id, media_id, archived}`).
  - Nothing is deleted. The shot is marked `archived_at` in the reel's shots and stops playing everywhere
    (`lib/adult/clip-chains.ts` `playable`): the players, the whole night's film, a Short, Keep going.
  - It's listed in a folded **Archive** under Their videos (and leaves the gallery), plays from there, and "Put it back"
    returns it to its place.
- **Rules:**
  - Theirs only.
  - Not while the video is still being made: its poll rewrites the shots.
  - A video or a chain of clips with every shot archived leaves the list and shows only in the Archive.
- **Keep going:** goes back to the last clip that still plays. A clip kept going from there takes the archived one's
  place in the chain. Keep going from an archived clip is refused: "That clip is in the Archive. Put it back to keep
  going from it."

### Also

- **The gallery lists only what the viewer can open:** theirs (an admin, everyone's). Before this, a subscriber was
  listed pictures they couldn't load.
- **Screenshots:** `npm run screenshots:after-dark-steering` (PG placeholders, no provider called) drives the faces, the
  ratings, a shot taken out and put back, and the finer looks, desktop and phone: `docs/screenshots/after-dark-faces-*`,
  `after-dark-gallery-rate-*`, `after-dark-shot-rate-*`, `after-dark-archive-*` and `looks-details-*`.
- **Cost:** nothing new per step. "Draw three" is three pictures from the monthly cap; a rating is a row.

### Follow-ups from the competitor research (2026-10-24)

What other products do is in docs/history/after-dark-competitors-steering.md. Getting past Hive's daily cap is in
docs/history/after-dark-moderation-options.md. The first three of its recommendations:

- **A picture the viewer 👎'd never starts a video.** `beatPictureFor` (lib/adult/beats.ts) skips a beat picture
  its viewer 👎'd, so the shot draws a fresh, steered keyframe. A shot costs far more than a keyframe, so it isn't
  spent on a picture they said was wrong.
- **They see what it learned, and can start fresh.** Under each face in "Their faces":
  - "Your ratings steer away from: odd pose, blurry. Light that suits them: warm and moody." (`steerSummary`)
  - **Start fresh** (`POST /api/admin/after-dark/steer`, `adult_steer_resets`) sets aside the ratings and light picks
    from before then, for that character. Nothing is deleted. A rating counts only if it was made after the reset of
    every character in the picture.
  - The panel says it: "Your ratings only change your own pictures: they never train a model."
- **"Draw three" teaches the light test.** A face picked from the three is a ranking (`adult_light_picks`). The kept
  one's 👍 counts as before, and each light passed over counts half a 👎 in `presetTally`: half, because the pick is of
  the face as much as the light. The page sends the other two as `rivals` with `POST /api/admin/after-dark/face`. Only
  the viewer's own baselines of the character alone, with a preset, count.

## Undressed moments start from a nude baseline (2026-10-24)

David, 2026-10-24: "if we have our character set up with underwear, their sex scenes and baselines have it on no matter
the situation. Do we use that character [outfit] to generate baselines, because in sex scenes we need a new baseline
since they are supposed to be naked?"

**Why it happened:**
- A baseline is drawn in the outfit its character picked: the looks builder's outfit, or After Dark's own for its owner.
  A swimsuit stays a swimsuit; only Nude or no outfit gives a nude baseline (`baselinePrompt`).
- Every picture of the two of them is an edit of their two baselines: a video's keyframes, a clip, a menu picture, a
  beat picture. The edit model keeps what the pictures it starts from wear, even when the prompt says "both are nude".
- Pictures drawn from the prompt alone (automatic chapter pictures, `scenePrompt`) already left the outfit out once they
  undress.

**Now** (`lib/adult/attire.ts`):
- **Two baselines.** A character who wears something has a second, nude baseline: the same look and the same fixed
  framing, without the outfit (`baselinePrompt(…, { nude: true })`, `ensureNudeBaseline`). It's drawn the first time
  one is needed, as one more picture against the month's cap. A character who wears nothing uses its own baseline,
  which is nude already.
- **Which one a picture starts from:**

  | Stage | Baselines | Why |
  |---|---|---|
  | At sex (`NUDE_FROM`, stage 4) | Their nude baselines (`nudeBaselines`) | No clothes to carry over |
  | Undressing (stage 3) and before | Their dressed baselines | "Down to their underwear" starts from what they wear |

  - **Videos:** each shot uses the faces for its own moment, so a whole night's video changes over at sex.
  - **Clips, menu pictures and beat pictures** use the baselines for their stage.
  - **Fallback:** if a nude baseline can't be drawn, the dressed ones are used, as before. Hive out still stops it.
- **Which nude baseline:**
  - **Picks:** for a viewer, the nude face they picked (`adult_nude_refs`), else the face they picked if it's nude,
    else the usual order (their own 👍 first) among nude baselines.
  - **Dressed moments:** a dressed baseline now comes before a newer nude one, so the nude one never undresses a dressed
    moment.
- **Stored:** `adult_images.attire` (`nude` or `dressed`), set on every new baseline. Older rows are read from their
  prompt: a nude baseline's says ". Nude, alone,".
- **On the page:**
  - **"Their faces":** a character who wears something shows "In intimate scenes", with the nude face, **Draw three,
    undressed** (`POST /api/admin/after-dark/baselines {nude: true}`), and Let it pick for me.
  - **The gallery:** labels a nude baseline "baseline · undressed". "Use this face" on it sets the intimate-scenes face,
    and leaves the everyday face alone.
- **Not changed:** a clip that keeps going from a keyframe drawn before this still carries what that keyframe wears
  ("keep what each of them is wearing or not").

## AI marking, crisis notice and profile consent (2026-10-24)

Three items from `docs/after-dark-legal-review.md` "Other laws", on the PG show and After Dark alike.

**1. EU AI Act Art. 50: "AI-generated", machine-readable and visible** (due 2026-12-02 for systems already on the market):
- **The mark** (`lib/ai-mark.ts`): an XMP packet with `Iptc4xmpExt:DigitalSourceType` =
  `http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia`, plus `photoshop:Credit` and a
  `dc:description` saying "AI-generated by Botchelor". Written in place, with no decode or re-encode (so no quality is
  lost and no native library is needed): an APP1 segment in a JPEG, an iTXt chunk in a PNG, an `XMP ` chunk in a WebP
  (a simple VP8/VP8L file becomes VP8X). An older XMP packet is replaced; Exif and a provider's own C2PA are kept. It's
  a no-op on bytes that already carry it and never throws. sharp reads it back (`tests/ai-mark.test.ts`). sharp's own
  `withXmp` would re-encode, so it isn't used.
- **Where it's written** (on store, then on serve for anything stored before):

  | Pictures | Stored with it | Served with it |
  |---|---|---|
  | After Dark pictures, beats, keyframes; the looks tiles | `keepBytes` (`lib/object-store.ts`), for every `image/*` | `/api/admin/after-dark/media/:id`, the Shorts media route, `/api/looks/:id` |
  | BYOK and season portraits, clip stills (`character_assets` data URLs) | `recordAsset` (source `generated`), `setAssetMedia` | `/api/assets/:id`, its small `?w=` copies too |
  | Venue sets (`place_sets`) | `lib/sets.ts` `draw` | `/api/sets/:slug` |
  | House portraits and venue backdrops (`public/cast`) | Stamped once by `scripts/stamp-ai-marks.mjs` (pixels checked identical) | `next.config.ts` headers on `/cast/*` |
  | Share cards with a generated portrait (`/characters/:id` and `/episodes/:id` opengraph images, `/api/og/episode/:id`) | n/a | `markedImageResponse` |

- **Videos and voices:** no MP4 or WAV metadata (that needs ffmpeg). Their routes send `X-AI-Generated: true` and
  `Link: </content-policy>; rel="describedby"` (`AI_HEADERS`, on every generated file, pictures included). A file in the
  private bucket is uploaded with `x-amz-meta-ai-generated: true`, which S3-compatible stores send back as a header
  on a presigned read.
- **Gaps:**
  - A video or voice read from Bunny's CDN carries no header (Bunny has no per-file metadata headers).
  - A picture put in the bucket before this and read by its presigned link is unmarked: the redirect skips our
    route. A backfill would be the copy script's loop with `markAiImage` (not built).
  - No C2PA: signing needs a certificate.
- **Visible** (`app/AiLabel.tsx`, `.ai-tag` and `.ai-fiction` in `app/globals.css`):
  - An "AI-generated" pill on every After Dark gallery item, on the reel and Short players (on the video's corner), and
    on Short covers.
  - "AI-generated portrait" beside a character's portrait on their page, and "AI-generated clip" under an intro clip.
  - "Example pictures are AI-generated." under the looks builder's grid: one label for the grid, not one per tile.
  - The line "Characters and dates are AI-generated fiction." on character pages and under the text thread. Every
    After Dark page ends with its own line (`Frame.tsx`). Episodes already carry their notice (`app/Notices.tsx`).
  - **Venue backdrops behind a scene are exempt from the pill** (decorative). The scene's own AI line covers them, and
    their files are still marked.

**2. AI and crisis notice** (New York's AI companion law, California SB 243). Published at `/safety`
(`app/safety/page.tsx`, the same text as `docs/safety-protocol.md`; the legal pages link it):
- **The check** (`lib/crisis.ts` `crisisIntent`): a small, conservative phrase list ("kill myself", "want to die",
  "end my life", "suicide", "self harm", "hurt myself", "don't want to live"…). Figures of speech are let go ("suicide
  mission", "die of embarrassment"). It reads only the person's own words, never a model's line.
- **Where:** the thread's nudge, a standing note, a date's note, After Dark steers and whispers (the `crisisAware` route
  wrapper), MCP `send_text`, and `after_dark_write`'s direction.
- **On a hit:**
  - The reply carries `crisis_resources`, whatever its status: US 988 (call or text), UK & Ireland Samaritans
    116 123, elsewhere findahelpline.com.
  - The page shows them (`app/CrisisNotice.tsx`): under the thread, the note form, the scene, and in the theater. A date
    whose note tripped it opens from a link, not at once. Nothing is blocked.
  - The only record is `track("crisis_notice_shown", { surface })`, with no id and no words.
- **The disclosure in the thread:** the AI line is always on screen above the compose bar. That covers New York's "at
  the start and every 3 hours" for the whole session.

**3. Explicit opt-in for the turn-ons / hard-nos profile** (GDPR Art. 9, "sex life" data):
- **The consent:** "I agree Botchelor stores my turn-ons and hard nos to shape my scenes. Only I see them; I can delete
  them any time." (`PROFILE_CONSENT_TEXT`).
- **Where it's kept:** with what it covers. `adult_profiles.consented_at` / `consented_by` for a character's turn-ons,
  and `adult_scenes.hard_nos_consented_at` for a pair's hard nos (`lib/db.ts`). Deleting the data takes the consent with
  it.
- **No consent, nothing stored:**
  - `setTurnOns` and `saveLimits` refuse a save with any turn-ons or hard nos (403 `consent_required`), and store
    nothing of that request, the intensity included. Clearing needs no consent. The intensity alone saves without it.
  - The Limits and "What they're into" panels show the box. Ticking it (`profile_consent: true`) brings anything saved
    before consent was asked for under it.
- **MCP:**
  - `after_dark_scene` needs `consent: true` to store hard nos.
  - `after_dark_write` without it holds the hard nos for that step only (`StepOptions.sessionHardNos`, never written)
    and says `hard_nos_saved: false`.
- **Download and delete:**
  - The privacy card on `/after-dark` has **Download it** (JSON) and **Delete my After Dark profile**
    (`GET`/`DELETE /api/admin/after-dark/profile`, `lib/adult/profile-data.ts`). They work for any signed-in account on
    an unlocked device, subscription or not.
  - Delete removes their own characters' turn-ons and every pair's hard nos and intensity. A house character's
    turn-ons an admin set are the show's: they're downloaded and stay, but the admin's consent on them is cleared.
  - Account deletion runs the same delete (`lib/account.ts`).
- **Before this:** rows have no `consented_at`. Only admins had After Dark then, so that data is David's own. It still
  shapes scenes; ticking the box or deleting brings it under the rule.

## The Studio (2026-10-24)

The PRD is docs/PRDs/studio.md (David: "build 1-3 … similar pricing … POV … share … an alternative to Hive … everything
configurable … best in class"). What's built, by phase:

**v1** (`lib/adult/studio.ts`, `studio-catalog.ts`, `studio-config.ts`; `/after-dark/studio/[id]`; `POST/GET
/api/admin/after-dark/studio`):
- **Who:** the owner's own characters switched into After Dark; an admin's house cast too. `studio.open_to` is `admins`
  until payments and age checks are live. Linked from the hub ("🎨 Studio") and each pair page.
- **Shoot:** menus (pose, framing, angle, POV, wardrobe, up to three accessories, place incl. their own drawn places,
  light, expression), each option a fixed phrase with a level (0 dressed … 3 explicit); held to the viewer's studio
  intensity and hard nos for the character, the configured maximum, and to nude in public with the place empty (every
  picture checked for anyone else; nothing explicit in public). `shoot_size` (4) pictures by the chosen edit model from the face they keep (Picture 1), their body reference (Picture 2) and the place's set.
  Ratings steer it; the light test picks the light when they don't.
- **Identity:** Restyle (the looks builder's chips as an edit of the face: 3 baselines to pick from; "Save to their look"
  writes `extras.looks` and the appearance line when it was the builder's), Recast (3 new baselines on a new-picture
  model), Body reference (2, dressed or nude; "Use as body"), face strength (loose, balanced, strict), studio limits.
- **Gallery:** their pictures alone with 👍/👎, Use this face, Use as body; a free redo for a shoot they 👎'd whole.
- **Prices** (bought tokens, admins free): shoot 1 standard / 2 pro, restyle 1, recast 1, body 1; nothing came through:
  refunded whole. **Caps:** `cap_studio` 400, `cap_studio_byok` 1,000, `cap_upscales` 50 a month, and every cap is now
  editable on the settings page.
- **Tables:** `adult_studio_shoots`, `adult_identity`; `adult_images.shoot_id`; `adult_settings.studio` (JSON).

**v2** (`lib/adult/studio.ts`, `lib/adult/shares.ts`; the page's **Together** tab and each picture's tools; `GET
/api/admin/after-dark/studio?partner=` for a pair's menu; `/api/admin/after-dark/shares` for the recipient):
- **Together:** a shoot of the character with anyone else in the viewer's After Dark, from the picture menu's acts,
  outfits and framings (`planPicture`), the night's places and the Studio's own, and a light. Held to the pair's own
  limits within `studio.max_level` (dressed: to kissing; suggestive: to undressing; nude: everything, sensual; explicit:
  everything), not to how far their night has gone. Their two faces (the nude ones from sex on) and the place's set;
  `shoot_size` pictures for `prices.pair[tier]`, kept under the pair (they show in the pair's gallery too).
- **More like this:** `shoot_size` pictures like one of theirs (it goes in after the face and body), at that picture's
  level, each slightly different (`VARIATION_HINTS`). **Upscale:** Venice's `/image/upscale` (2x by default), checked,
  kept beside it, counted as an upscale (`cap_upscales`).
- **Their own key:** Connections has a fourth job, **After Dark pictures** (Venice or Replicate), shown only to someone
  After Dark is open to on an unlocked device (the page and the API). With "On my own key" ticked, any Studio job runs on
  it for `prices.own_key` (0) tokens, counts against `cap_studio_byok`, and adds each model's `usd` to the key's month
  (Connections' cap and notices). A key that can't be used now is refused with why; ours is one untick away.
- **Sharing** (only the sharer's own characters' pictures, to the owner of a character theirs has dated):
  - **In After Dark:** a request with a neutral notice ("Something was shared with you"), shown in the hub's 💌 **Shared
    with you** once accepted (or straight away, with auto-accept on); either side can take it away; served by the media
    route to the recipient while accepted (`sharedWith`), never their face, never re-shared. Agents can't be sent one.
    Whether the recipient has After Dark is never told to the sharer: one who hasn't isn't notified.
  - **As a photo:** a dressed Studio picture (level 0) scored at most `share.pg_max_nsfw` (0.15) becomes an approved
    `character_assets` photo and a 📷 text in the two characters' thread (`couple_texts.photo`, via `photo`): on the phone,
    and in an agent's `read_texts` as `photo_url`.

**v3** (the page's **Setups** tab and each picture's Animate):
- **Setups** (`adult_studio_setups`): Save as a setup on Shoot or Together keeps the choices and the model under a name
  (one per name; 30 at most), without a place of one character's own or a partner. Use loads one onto its tab; a shoot's
  setup can Shoot it in one tap, on whichever character's Studio is open.
- **Face strength:** loose now also leaves the body reference out (the face alone), besides the prompt's wording.
- **Animate:** a picture of one of them alone becomes a 5 or 10 s clip on After Dark's video model (`studio.animate.model`,
  else `reel_model`: Wan 3.0) from a motion chip (`ANIMATE_MOTIONS`, each a fixed phrase; `motion.<id>` in
  `disabled_options` takes one off). Hive's gate first (videos are Hive's alone), one video at a time (a reel or clip
  blocks it too), the month's clips cap, `prices.animate_5` / `animate_10` tokens. Queued on Venice from the picture's
  signed link; `collectAnimations` (run by the Studio's state, which the page polls every 20 s while one is making)
  retrieves it, Hive checks it, and it's kept as a video in their gallery (`shoot_id`, `source_image`), counted as a
  clip, and Venice's copy deleted. Refused by the check, failed, or not back in an hour: tokens back, logged when refused.
- **Keep going** (2026-11-09, `lib/adult/studio-keep-going.ts`, `app/after-dark/studio/[id]/AnimationChain.tsx`): ▶▶ Keep
  going on one of their Studio animations carries it on from the frame it ends on. The page asks first: `{action:
  "keep_going", video_id, prompt?, dialog?, camera?, seconds, mode?}` without a frame runs every check below that doesn't
  need one (`keepAnimatingCheck`) and answers `{ready, fresh}`, so a refusal comes at once and nothing is cut or spent.
  Then it cuts that frame on the moments route (`{action: "frame", media_id, at: "end"}`; `momentFrame` now cuts a
  Studio animation of one too, so ffmpeg stays in that one route) and sends the same with `frame_id` to the Studio
  route. What happens next, in the owner's own words, becomes Animate's guide (it leads:
  "Most important, do exactly this: …"), with the motion "carries on from this very moment, in the same place" (with no
  words: "…in the same pose and place, moving on naturally from what they were doing"). It goes through Animate's own
  path and price: Venice's video model, one at a time, the month's clips, `animate_5` / `animate_10`, refunded if it
  doesn't come through, and collected and Hive-checked by `collectAnimations`.
  - **Refused before a token is spent:** the words and dialog against David's lines (`wordsOk`). The words can raise the
    level (`levelForStage(shownStage(words))`) but never past their studio limit. They are held to the character's
    studio limits (intensity, hard nos) and, for two, the pair's. Somewhere public (#1407): two of them go no further than
    kissing, and nothing is explicit. One of them may be nude only with the place empty: words that bring anyone in are
    refused, the prompt and negative clear the place (`animatePrompt` `emptyPlace`, `EMPTY_PLACE_NEGATIVE`), and the
    frame must show them alone (`aloneInPicture`, failing closed). Also refused: a chain that's full, one already being
    animated, and a frame that isn't one cut from that video's end or that a link already started from.
  - **Seamless or fresh faces:** seamless queues the video from the cut frame itself. Fresh faces (when asked, and
    every third link: after `SEAMLESS_RUN_MAX` seamless links in a row, and the page says so) runs Fix faces' edit on
    that very frame (`fixFacePrompt`, one face at a time, each made the face that person keeps), so the pose, the place
    and the light carry on and the faces can't drift. The fresh frame gets the age question, is kept as a `frame` out of
    the gallery, and is deleted when the queue fails.
  - **The chain:** each link's shoot names the one before (`choices.from`, `choices.cut` {video, frame, at, seamless})
    and carries what the first picture showed (`choices.facts`: who, where, its shape and view). No new columns.
    `StudioState.animation_links` gives the page each animation's link. A link's card says "Kept going · shot n of n"
    with what was asked, and ▶ Play all plays the chain from its first animation as one film, full screen (two players
    taking turns, each shot's trim honoured). Up to `CHAIN_MAX` (6) links; then "Kept going as far as it goes".
  - No MCP change: the After Dark MCP makes a night's video (`after_dark_reel`) but has no clip, Keep going or Studio
    tools; the Studio is web-only.
  - **Screenshots:** `node scripts/keep-going-screenshots.mjs` runs Keep going for real in a browser, on both pages,
    with Venice, Hive and the text model stubbed locally. It writes `docs/screenshots/studio-keep-going-*.png` and
    `after-dark-keep-going-words-*.png`.

**Screenshots** (`npm run screenshots:studio`, PG placeholders from the repo's own portraits, nothing drawn):
`docs/screenshots/studio-*.png`: the shoot's menus, a shoot together, the gallery's share and animate panels, setups,
"Shared with you" as the recipient sees it, and the After Dark pictures card in Connections, desktop and phone.

<img src="screenshots/studio-together-desktop.png" width="480" alt="The Studio's Together tab: Dex picked, a slow dance, dressed up, a wide shot on the rooftop">
<img src="screenshots/studio-shared-with-you-desktop.png" width="480" alt="Shared with you: a request waiting with Show it and No thanks, and an accepted picture with remove">

**v4 (2026-10-24, docs/PRDs/studio.md "v4"):** the restyle starts on their look, the page remembers picks per
character, a Filthy section (Filthy intensity only), menu options with example pictures (`lib/adult/studio-tiles.ts`,
drawn only on `POST /api/admin/looks` `set: "studio"`), and full screen.

<img src="screenshots/studio-fullscreen-tiles-desktop.png" width="480" alt="The Studio full screen: wardrobe and place as picture tiles beside her latest pictures, the Shoot bar at the bottom">
<img src="screenshots/studio-restyle-phone.png" width="240" alt="Restyle on a phone: her red curls, green eyes and athletic build marked as her look, blonde picked instead">

### The checks: an alternative to Hive (2026-10-24)

David: "Hive is a bottleneck atm, so it might be worth adding an alternative too. Everything should be configurable."
`lib/adult/moderation.ts` (`checkMedia`, `mediaGate`, `checkReady`) now sits in front of every check; the settings
page's **🛡 The checks** section sets it (`adult_settings.moderation`, `lib/adult/moderation-config.ts`).
- **Alternatives:** `venice_vlm` (the same three-answer age question to a vision model on Venice, `qwen3-vl-235b-a22b`
  by default: Venice-run, no daily cap, ~$0.0003 a check; it reads generated faces), `sightengine` (`face-age`'s minor
  probability; an unscored "artificial" face refuses), `endpoint` (our own URL answering ADULTS/MINOR/UNSURE).
- **Modes:** `hive` (the default, unchanged), `hive_then_alt` (the alternatives only when Hive gives no verdict: paused,
  busy, down), `both` (Hive and every alternative must pass), `alt` (no Hive for pictures). Any alternative's refusal
  refuses; `min_sources` say how many must run and pass. Videos always wait for Hive.
- **The show's own pictures** (place sets, look tiles, season portraits) go to Hive, or with `pg_via: "alt"` to the
  alternatives asked the show's question (SAFE/UNSAFE/UNSURE), leaving Hive's 100 a day for After Dark.
- **The draw gate:** while Hive's breaker is open a picture is drawn only when the mode lets a ready alternative stand in.
- A pass now carries Hive's `general_nsfw` score (`CheckResult.nsfw`), kept on Studio pictures (`adult_images.nsfw_score`)
  for the texts' photos (v2).
- Keys sealed like the others: `sightengine_key` (its api_secret; the api_user is a setting), `moderation_endpoint_key`.

#### The dev switch (`MODERATION_DEV_OFF`, 2026-10-24)

David: "disable it [Hive] when developing so we can be unblocked." With `MODERATION_DEV_OFF=1` set **off production**,
`checkMedia`/`mediaGate`/`checkReady` skip Hive entirely (`devModerationOff`): a ready alternative (the Venice vision
model, no daily cap) still checks a picture and can still refuse it — never kept unchecked — and with no alternative set
up, or for a video (which the alternatives can't read), it passes without a check. This keeps local and preview work off
Hive's 100-a-day limit. It can **never** fire on production: production (`VERCEL_ENV` or, off Vercel, `DEPLOY_ENV` = `production`; `lib/deploy.ts`) ignores the flag, whatever
it's set to, so prod always runs the configured mode. Tests don't set it, so it's inert there
(tests/after-dark-moderation.test.ts "the dev switch skips Hive off production").

## The writer, and admins' own checks (2026-10-24)

David, after the 2026-10-24 sim (GLM-4.6 won the blind read, 83 against DeepSeek V3.1's 66, at about 47 s a step
against 11): "yes do it and allow a user to switch the model in After Dark", and "can we turn hive off as admin?".

**The writer** (`lib/adult/writer-config.ts`, `lib/adult/writer.ts`, `adult_settings.writer`, `adult_prefs`):
- The scene steps and the two sides of a night are written by each person's **writer**: the one they picked
  (✍️ The writer, a card on the After Dark home page, and in the steer bar's ⋯ More), else the default: DeepSeek V3.1
  since 2026-11-01 (David, "yes do 1-3": the slow default was the most-cited drag across 24 After Dark visitor runs;
  GLM-4.6 until then). The
  writers on offer are GLM-4.6 ("the richest writing; slow, about 1 to 2 min a step") and DeepSeek V3.1 ("fast; about
  10 s"). Measured on real steps 2026-10-24: GLM-4.6 0.35–0.45¢ and 90–100 s a call, DeepSeek 0.23–0.25¢ and 6–8 s
  (docs/costs.md "The scene writer").
- **Thinking room** (`think_tokens`): GLM-4.6 thinks ~960 tokens before it writes, billed as output and counted against
  the reply's budget, which left a 1,600-token step about 600 for its lines (one call in four ran out). Each writer's
  `think_tokens` (GLM-4.6: 1,200) is added to every reply budget it writes under: the scene step's and the two sides'.
- Recaps, memory, facts and a clip's direction stay on the settings' `text_model` (DeepSeek V3.1 :nitro in
  production), so they don't wait four times as long.
- Both run on the reviewed hosts only (`adultProviderRouting`: CoreWeave and DeepInfra); the sim ran GLM-4.6 there,
  26 steps without a failure. Add a writer only after a test step: one neither host serves fails with OpenRouter's 404.
- The settings page's **✍️ The writer** sets the default and the list (JSON, validated). A pick no longer on the list
  falls back to the default. A step records the writer it asked for when OpenRouter doesn't name the model that answered.
- `adult_prefs` goes with the account (`lib/account.ts`).

**Waiting on a step** (2026-11-24; David: "the longer writer model takes too long and times out and only after you
refresh page you see the writing"; `lib/adult/write-watch.ts`). A step was one request that answered when everything
was done: the lines (one to several calls; a minute or two each on the richer writer), then any pictures, drawn inside
the same request. The host's edge ends a response that sends nothing for 100 seconds ([hosting.md](hosting.md)), so
the page often got no answer while the write went on and the lines were kept, and it said "reload in a minute". Now
the theater (1) asks for a write's answer to be kept alive (the request header `x-bz-answer: kept`; the route answers
through `jsonWhenDone`, a newline every 15 s and `{ kept, status, body }` at the end, the real status inside), (2)
looks at the scene itself while it waits (the page's own GET, after 8 s and then every 4.5 s) and shows lines the
moment they're kept, which is before the step's pictures are drawn, and (3) follows a write whose answer it lost
anyway until the scene's own mark says it has ended, then takes the scene as it stands: lines that landed show with no
error and no reload; none, and it says "Those lines didn't come. Try again." A write still running keeps that mark
fresh (`adult_scenes.writing_beat`, every 30 s), so a step of several slow calls no longer reads as dead after four
minutes. What it doesn't do is show a line while the step is still being written: a step's checks run on the whole
step, a failed check draws all of it again, and nothing a check refuses is ever shown.
**Proof:** `tests/after-dark-theater-wait.test.ts`, and two steps of `npm run e2e:after-dark` (a byte reaches the
browser before a slow write ends; a write whose answer is dropped shows its lines without a reload).
**Live** (ad.botchelor.com, the audit account on the richer writer, 2026-11-24, after #2159;
`~/.claude/botchelor-bin/live-ad-theater-wait.mjs`): three steps of a night with Dex and Juniper, each rewound
afterwards. They took 98, 44 and 42 seconds. Every one asked for its answer kept and got it (HTTP 200 with 200
inside), the page looked at the scene 18, 8 and 8 times while it waited, the first new line was on the page within
three seconds of the lines being kept, and the page was never loaded again. On the 98-second one the richer writer
had sent nothing back and the quick one wrote it, which the theater said. **Not seen live:** a step that ran past 100
seconds (none of the three did); the test with a dropped answer covers that path.

**Admins' own pictures** (`moderation.admin_checker`; David: "set it on production so I'm not hive blocked"): "alt"
checks an admin's own pictures (scene pictures, baselines, menu and beat pictures, keyframes, Studio pictures) with the
alternatives instead of Hive, the Venice vision model's three-answer age question (~0.03¢, no daily cap); their draw
gate opens while Hive is paused. "same" holds them to `mode` like everyone's. Unset, it's "alt"
(`DEFAULT_ADMIN_CHECKER`), so production runs that without a settings change; the tests' setup
(`tests/setup-no-live-checks.ts`) holds it to "same" unless a test sets it, and stubs every alternative to refuse, so no
test calls a checker over the network. No picture is ever kept unchecked: the check is the
guard against a picture that reads as under 18, which the law forbids whoever sees it, and Venice's and Replicate's
terms require. Videos stay Hive's (the alternatives don't read video).


## A clip's moments: a still, a boomerang, a loop, and keep going from here (2026-10-26)

David: "save a image or offering a boomerang for a clip … if we really like a video and want it to continue where it
left off". `lib/adult/moments.ts`, `lib/media-tools/ffmpeg.ts`, `POST /api/admin/after-dark/moments`,
`app/after-dark/MomentTools.tsx`.

- **ffmpeg is back** (`ffmpeg-static` 5.3.0, approved in `allowScripts`), shipped only with the moments route and
  After Dark's export route, which re-encodes clips (`next.config.ts outputFileTracingIncludes`). #688 removed it when a night's shots stopped chaining. A clip is cut
  from our own copy (signed links never hand a provider a video), in a temp folder per run, with a time limit.
  ffmpeg-static is GPL-3.0 and runs as a separate process on our servers only.
- **Only those routes carry the binary.** `lib/media-tools/ffmpeg.ts` loads the package by a name made at run time, never
  imported by its name. ffmpeg-static says where its binary is with `path.join(__dirname, "ffmpeg")`, and the build's
  file tracer follows that into every route that imports the file, however indirectly. On 2026-10-26 the ~75 MB binary
  was in 236 of 247 routes, and #927's production deploy ran out of disk ("Deploying outputs", ENOSPC); #929 reverted
  it. `tests/media-tools-tracing.test.ts` holds the rule. To check a build: `grep -l 'ffmpeg-static/ffmpeg"' $(find
  .next/server -name "*.nft.json") | wc -l` prints the number of routes carrying it.
- **Save this moment** (📸, free): the frame at the second the player is paused on, kept as a picture of the same one or
  two people (`kind` scene, `source_image` the clip, `moment_at`). It's a picture of its own from then on, so it gets
  the full output check (moderation and the age question; one of Hive's 100 a day), and a refusal is logged and
  nothing kept. The same moment again (within a frame) is the one already kept. It takes the clip's tags, and its level
  (`adult_images.level`) from the clip's stage tag, so whatever is made from it next (Animate, a share) reads how far
  it goes.
- **Boomerang** (↔) and **loop** (∞), free: new videos (`derived`) made of the clip's own frames, honouring its trim.
  A boomerang plays what's kept forward and back; a loop fades its last 0.6 s into its start, so it ends on the frame
  it starts on. They're re-orderings and blends of frames that passed the clip's own check, so nothing new is checked
  (and they work while Hive is paused). The same one for the same trim is the one already made.
- **Keep going from here** (▶▶): two steps, so the clips route needs no ffmpeg. First `{action: "frame", media_id,
  at}` on the moments route: the frame at `at` (or the clip's end, which the chain's own Keep going button now sends)
  is cut and asked the age question like any keyframe (`momentFrame`), before anything is spent, and kept as a `frame`
  row. Then `{continue, frame_id, media_id?, mode?}` on the clips route, which takes only a frame of the owner's cut
  from that very shot (`source_image`) that no clip has started from yet. **Seamless** (the default): the next clip's video starts straight from
  that frame (`from_cut`), nothing drawn. **Fresh faces**: a new keyframe of their two faces with the frame as Picture 3
  ("at the very moment in Picture 3"). After `SEAMLESS_RUN_MAX` (2) seamless links in a row the next is fresh faces
  automatically (and says so), so a long chain can't drift away from their faces. A shot of a night's video can be kept
  going from too (`media_id`): that starts a clip of its own, "Kept going".
- **What happens next, in their own words** (2026-11-09, David: "continue it with a new prompt … expanding the scene
  from the existing video"): an optional box beside ▶▶ Keep going, at a chain's end and under a shot's moments
  (`MomentTools.tsx` `NextWords`), sent as `prompt` on `{continue}`. As long as a picture's "What's happening"
  (`NEXT_WORDS_MAX` 300 = `PICTURE_FIELD_MAX`). The price is the same. Before the director, a draw or a token, the words
  are held to everything a clip's motion is (`nextWordsRefusal` in `lib/adult/clips.ts`), each with its own reason:
  David's lines (`checkAdultText`, the age words, and `crossesTaboo`), the pair's limits (their hard nos and intensity,
  `limitsHit`), nothing past kissing somewhere public, and no further than the clip has gone (its stage). Then the
  director (`directNext`) writes the next five seconds doing what was asked, from where the shot left them; failing
  that, the words themselves, names out. An act's own next motion gives way to them. The words are kept on that clip
  (`ClipMeta.prompt`) and not carried to the next link. With words, the page asks first (`check: true` on `{continue}`,
  answered `{ready: true}` or the refusal), so words it can't use are refused before a frame is cut for them. With no
  words (or blank ones), it's exactly as before.
- Counted against the month's **moments** (`adult_usage.moments`, `cap_moments` 100; admins uncapped). Owner only:
  never someone else's clip, an admin's moderator view or one shared with them.
- Where: the player's "⋯ This shot" (all four, with the time the player is on), and 📸 Moments on every clip tile in
  the scene gallery and the Studio (a still, a boomerang, a loop). What's made lands in the gallery.

## The creator suite: exports and captions (2026-10-26)

David: "how else can we make this nice for content creators", then the four calls in docs/PRDs/creator-suite.md (both
Studios, the default prices, delight without pressure, a hidden AI label with an optional badge).

**Export pack** (`lib/media-tools/export.ts`; `POST/GET /api/admin/after-dark/export`, and `/api/studio/export` for the
PG Studio; `app/studio/ExportDialog.tsx`):
- Pick pictures and clips (⬇ Pick to export on the Studio's Gallery, the scene gallery, the PG Studio) → sizes (as made,
  Story 9:16, Feed 4:5, Square 1:1), JPG or PNG, and optionally captions.txt, a contact sheet (sheet.jpg) and a small
  "AI" badge in each corner (drawn as shapes: no fonts needed). One file on its own downloads as itself; more is a zip
  with about.txt. ⬇ Download on any tile is the same, as made.
- Pictures: sharp (`lib/media-tools/image.ts`), cut to the shape a quarter of the way down (faces sit high), never
  enlarged, re-marked after encoding. Clips: ffmpeg (`exportVideo`): the trim honoured, cut to the shape, their sound
  kept, at most six resized in one export.
- Every file carries the AI-generated mark in its own metadata (IPTC DigitalSourceType in XMP), badge or not. MP4s now
  get it too (`markAiVideo`: a top-level XMP `uuid` box at the end), and so does every video kept (`keepBytes`).
- Only what's theirs: their own ready pictures and clips (never a share, never an admin's moderator view), and only
  with their own characters or the house cast in them; anything else is left out and said why. File names say nothing
  about what's in them while the neutral title is on (the default).
- Kept a day: in the bucket under `exports/<id>/<name>` (a function can't send over 4.5 MB itself), downloaded from a
  signed link that names the file (S3; on Bunny the key's last part is the name); with no bucket, in the row (20 MB, 4 MB
  on Vercel). `media_exports`; the daily job prunes them; account deletion removes their files. Free; 10 an hour, 40 a
  day, one at a time.

**Captions in their voice** (`lib/studio/captions.ts`; After Dark `lib/adult/captions.ts`, PG `lib/studio/pg-captions.ts`;
✍️ Caption on every tile, `app/studio/CaptionsPanel.tsx`):
- Three captions (playful, tender, teasing), a few hashtags (#AIgenerated #AIart always added) and one line safe for
  anywhere, each with Copy. Written from what the picture shows (its tags; for the PG Studio, its menu picks) and the
  character's own voice kit (`voiceKitLines`): never the picture, never a provider's prompt.
- Held to the lines: After Dark's captions by `checkAdultText` and `crossesTaboo`, every safe line and every PG caption
  by `checkPgPictureText`; one that fails is dropped, one retry, then "try again". Kept on the picture (`captions`),
  "Three more" writes again.
- After Dark: its text model (fast, not the scene writer), counted (`captions`, 300 a month). PG: the show's free model
  ($0), 30 an hour.

## Which framing works: scores and first-person views (2026-10-26)

David: "I notice generating people together is way harder than POV shots." Production ratings agreed, act by act (last
21 days): face to face with both in frame 2👍/8👎, the afterglow 0/4, going down seen through the other's eyes 8/0,
riding seen from below 0/5, close together, a kiss, a lap all 👍. So the view is chosen per act, not across the board.

**Scores** (`lib/adult/framing.ts`):
- A Beta score per act and view ("pair": both in frame; "pov": through one of their eyes). The prior is a fixed table
  of our own QA numbers (`QA_PRIOR`, copied by hand on 2026-10-26, capped at 8 ratings an act), on top of a base (both in
  frame liked 47% of the time, one face to keep 60%). Only the viewer's own ratings of their own pictures move it
  (docs/data-plan.md: nobody's ratings steer anyone else's pictures); a 👎 that only said too tame or too explicit
  doesn't count.
- **Works well** (★) at a mean of 0.65 with 3 or more ratings; **Experimental** below 0.45. `actMenu` puts them on every
  act and view and, within the acts one stage opens, the best first (the pictures menu, the clips menu, the Studio's
  Together tab).

**First-person views of the two of them** (`lib/adult/acts.ts` `pov`, `povFor`; `lib/adult/reels.ts` `povPrompt`):
- Each act may have a still seen through X's eyes and/or Y's (spooning has none: both faces turn away). Only the other
  one is in full; of the one whose eyes they are, hands, arms, hips or thighs at the frame's edge at most, never a face.
  One face to keep, so nothing can blend (why first person scores better).
- **Where:** "Whose view" chips (`app/after-dark/FramingChips.tsx`): 👥 Both in frame, or 👁 From Name's eyes, each with
  its badge, in the pictures and clips menus and the Studio's Together tab (and its setups). An act opens on its first-
  person view when that works well and both in frame doesn't. The framing row hides then (the view frames itself).
- **Pictures:** `planPicture` with `eyes` uses the act's first-person still and `povPrompt`; `keepPictureOfBoth` sends
  only the shown one's face (plus the set). Tagged when made (`tagOnCreate`: who, act, `pov` a/b, stage) and its level
  kept; menu pictures now always carry their act, where before only sex positions were read from their words.
- **Video:** `shotPrompt` with `eyes` is first person ("the camera moving as their eyes would"); a line said by the one
  whose eyes they are is said off camera, with no voice sent to lip-sync a face on screen. `drawFrames` starts a
  first-person shot from the shown one's face only.
- **Clips:** an act clip can be first person (`eyes`); Keep going carries the view on (seamless, or `povPrompt` with the
  shot before as Picture 2). "Clip from here" may pick a view itself.
- **Beats:** a beat picture is seen through someone's eyes when that act's first-person view does clearly better (by
  0.1) for this viewer, from their own character's eyes when it can be (`adult_beats.eyes`, kept for redraws); a
  night's video started from it is filmed first person.
- **The director** (`pickShots`, `directHere`) gets one line on what comes out best (`directorHint`) and may see up to
  two shots of a film through one of their eyes (`eyes`, by how they're named; `POV_SHOTS_MAX`).
- **Fixed on the way:** a storyboard shot started from a first-person picture is now filmed first person
  (`pictureEyes`; before, "two people only" made the video invent the partner); the Studio's "pov" group picks are
  tagged first person (and on top, kneeling as their acts); Together shoots keep their `level` (they read as level 2,
  so a dressed pair animated as explicit); Studio pictures keep their level on the row; pictures of two get the
  viewer's rating fixes too (`steeringFor` → `keyframePrompt`/`povPrompt` `steer`).

## Fix faces and the identity pack (2026-10-26)

David: "generating people together is way harder", after a redraw came back a different woman (#915, #918). Two
tools for the face, and a fix for a face anchor that outlived its face.

**Fix faces** (🩹, `lib/adult/fix-faces.ts`, `POST /api/admin/after-dark/fix-faces {media_id, who?}`; After Dark only;
since 2026-11-09 one of Fix's four kinds, below, and the old route runs it):
- One of the owner's pictures (kind scene) kept exactly as it is but for the faces. The prompt says to change nothing
  else, the clothes (or none) included, and to stay exactly as explicit (or as dressed) as Picture 1.
- **One face at a time on Venice:** the picture is Picture 1 and that person's face Picture 2, because an edit model
  holds one face far better than two. The second fix starts from the first one's result, sent as a data URL and never
  kept. On Replicate, whose links can't carry a picture made in between, it's one call with both faces as Pictures 2
  and 3.
- **Whose faces:** both, or `who`. Seen through someone's eyes (`pov` a/b), only the other one's face is in it, so only
  theirs is fixed.
- **The face each gets:** their identity pack's view that suits the picture's angle (`pickView` on its prompt; the
  nearest view when that one's missing), else their face anchor, else the face they keep. Never one drawn from an
  earlier face.
- **Free:** it's our model's mistake. It's counted against the month's pictures (a Studio picture's against the
  Studio's), checked like any picture (a refusal is logged as kind `fix`), and kept as a new picture beside the original
  (`adult_images.fixed_from`) with its tags, except the pin for dates. At most `FIXES_MAX` fixes of one picture (3
  then; 5 since Fix, for every kind together).
- **Where:** beside 👍/👎 on every scene picture, in the Studio's galleries and a scene's. After a 👎 with "Doesn't look
  like them" it gets bolder and says what it does. A before-and-after slider (`app/after-dark/FixCompare.tsx`) shows the
  result. `RateMedia` takes an `extra` slot that knows what was said.

**The identity pack** (`lib/studio/identity-views.ts`, `lib/studio/identity-pack.ts`; both Studios):
- **The views:** eight, each an edit of the face they keep: straight on, ¾ left and right, both profiles, smiling, over
  the shoulder, and full body (with their body reference as Picture 2). Each is on a plain backdrop, dressed, one
  person only, and an adult in the words (never under 21).
- **The Studio's Identity tab:** "Draw all 8" for `prices.identity` (2 tokens), the missing ones, or the ones tapped,
  each for its share (`identityPrice`: at least 1). Admins are free, and the tokens come back whole when nothing came
  through. Drawn four at a time (`JobSpec.concurrency`), as two shoots are.
- **The PG Studio's 🪪 Identity tab:** drawn from their portrait in Venice's safe mode, each view checked like a
  shoot's pictures, for `pg.identity_price` (2). They never use up the free first shoot (`studio_pg_shoots.kind`).
- **Storage:** `identity_views` (owner, character, studio, view → picture) with `from_face`, the face it was drawn
  from. That's the image id in After Dark, and in the PG Studio the portrait's path (the same on every host) or a hash
  of its data. A view drawn from an earlier face shows "earlier face", dimmed, and nothing uses it until it's redrawn.
- **Where it's used:** Fix faces. Also shoots, as one more picture (the view for the shot's angle, last, so the other
  pictures keep their numbers) when the model has room and `identity_in_shoots` is on. That switch is off until a live
  test shows it never adds a second person.

**The face anchor now follows the face** (`identityOf`):
- Picking a new face ("Use this face") didn't touch the face anchor, and every shoot leads with the anchor. So after a
  new face, shoots kept drawing the old one.
- The anchor now keeps the face it was drawn from (`adult_identity.face_crop_from`). One drawn from another face is
  stale: shoots use the face itself, and the Identity tab shows it dimmed, "drawn from an earlier face".
- An anchor from before this change counts as stale when a face was picked after it was made.

## Native sizes and carousels (2026-10-26)

Creators post in a few shapes, and a picture cut down afterwards loses its framing. Both Studios now draw in the shape
it's posted in. They also make a carousel: one picture's moment from six angles.

**Native sizes** (`lib/studio/formats.ts`, `app/studio/FormatChips.tsx`; both Studios):
- **The shapes:** Portrait 3:4 (as always), Story 9:16, Feed 4:5, Square 1:1 and Wide 16:9. A chip row with a small
  outline of each sits above the shoot button, on the Shoot tab and the Together tab, and in the PG Studio.
- **How it's drawn:** each model is asked for the shape when it takes it, else the nearest one it does (`askRatio`).
  The picture is then cut to the shape (`fitRatio`, a quarter of the way down like an export), so every provider
  gives the same shape. The ratios each takes, as of 2026-10-26:
  - Venice's multi-edit: 1:1, 3:2, 16:9, 21:9, 9:16, 2:3, 3:4, 4:5. Seedream takes all but 4:5.
  - Replicate's Qwen edit: 1:1, 16:9, 9:16, 4:3, 3:4, 3:2, 2:3 (no 4:5).
- **Text-to-image models** get a width and height (`sizeFor`, multiples of 16) or an aspect ratio, whichever their
  model takes (`veniceSize`).
- **Kept on the picture:** `adult_images.aspect` and `studio_pg_pictures.aspect`. Tiles show each picture in its own
  shape (`tileRatio`). More like this and upscales keep their source's shape, and Fix faces keeps the original's.
  Faces, bodies, restyles and identity views stay 3:4.
- **Fixed on the way:** a PG shoot of someone with no portrait drew nothing. `drawPg` sent Qwen Image 3 a width and
  height, which it refuses (400 "Use aspect_ratio"). It now goes through `veniceSize` like every other picture.

**Carousels** (🎠; `carouselShoot` in `lib/adult/studio.ts`, `pgCarousel` in `lib/studio/pg.ts`):
- **What:** one of their pictures (of them alone), the very moment from six angles (`CAROUSEL_ANGLES`): wide, the
  side, a close-up, a low angle, over the shoulder, and a candid medium shot. The pose, clothes (or none), place and
  light stay that picture's.
- **Shape and price:** the feed's 4:5 unless another shape is picked. `prices.carousel` and `pg.carousel_price` are 1
  token each; admins are free, and the tokens come back whole when nothing came through.
- **After Dark:** drawn like More like this: the face (the anchor when there is one), their body reference when the
  model has room, then the picture, three at a time. The picture's level is kept on each, and the Studio's limit holds.
- **The PG Studio:** from their portrait (when there is one) and the picture itself, sent as data because a provider
  can't open our pictures' links. Each is checked as a shoot's are (swimwear read as at the beach), and counts against
  the month's pictures.

## Bigger shoots, landing as they're kept (2026-10-26)

A shoot of four took a minute or two and came back all at once. The Studio now also offers 8, 12 and 20
(`shoot_sizes`, both alone and together). Each picture shows up as soon as it's kept.

- **Price:** the price of four for each four, with the fifth four free (`shootPrice` in `lib/adult/studio-config.ts`).
  That makes 8 for 2 tokens, 12 for 3 and 20 for 4. A pro model's price doubles, and admins don't pay.
- **The answer comes at once.** The POST spends the tokens, keeps the shoot's own input on its row (`plan`), and draws
  after the answer (Next's `after()`) in that run's time (`ADVANCE_BUDGET_MS`, inside the route's 300 s).
- **Batches:** `advanceShoot` claims the next `BIG_BATCH` (4) pictures under a five-minute lease, so two looks never draw
  the same ones. It builds the job again from that input (the same `shootSpec`/`pairSpec` as a shoot of four), then
  draws, checks and keeps them, appending to the shoot as each batch lands.
- **Carrying on:** any look at the Studio (`studioState` → `collectShoots`) carries on a shoot nobody's drawing,
  finishes one whose last batch was claimed but never kept, and finishes one past 45 minutes as it stands.
- **When the checker pauses:** a batch gives back the pictures it left unchecked, to be drawn after the pause.
- **The tokens:** a shoot that ends with fewer pictures gives back the share of its tokens for the ones that didn't
  come (all of them when none did), once (`finishShoot`). Pictures count against the month as each is kept; the
  month's room is checked for all of them up front.
- **The page:** a size row beside the shape chips, and the button says the count and the price. While a shoot lands,
  the page looks again every 3 s. A reveal card (`app/studio/ShootReveal.tsx`) has a slot per picture, each fading in
  as it's kept (opacity and a slight scale only, never a filter, so discreet mode's blur holds; still for reduced
  motion). When it's done, the page says how many were kept and what came back.
- **No free redo for a bigger shoot** (a redo of twenty for free is too generous). A redo of four keeps its shape.
- The PG Studio's shoots stay at up to `pg.shoot_size` (8), drawn before the answer.

## Camera moves and the SFW twin (2026-10-26)

**Camera moves** (`lib/adult/camera-moves.ts`, `app/after-dark/CameraMoves.tsx`):
- **The moves:** Locked off, Push in, Pull back, Orbit left and right, Pan, Tilt up, Crane up, Handheld. Each phrase
  takes the place of "the camera steady" in the video prompt: `animatePrompt` (the Studio's Animate) and `shotPrompt`
  (a clip's shot, `ReelShot.camera`).
- **Fixed words:** it's a fixed list, so nothing typed reaches a video model through it.
- **First-person shots** keep their own camera ("as their eyes would"), so the tiles hide for them.
- **The tiles:** each previews its move over the very picture (Animate) or a plain frame (a clip from the act menu)
  while picked, hovered or focused. CSS transforms only, never a filter (discreet mode's blur holds); still for reduced
  motion.

**The SFW twin** (👕; `lib/adult/sfw-twin.ts`, `POST /api/admin/after-dark/sfw-twin`):
- **What:** one of their After Dark pictures made again safe for work, for a public post: the same people, place,
  light and framing, everyone in everyday clothes, an everyday pose.
- **How:** drawn in Venice's safe mode on the PG Studio's edit model (one its safe mode blurs is never kept), in the
  original's shape. The PG check (`checkRating`) must say pg or suggestive.
- **Where it lands:**
  - A picture of their own character alone goes to the PG Studio's gallery (`studio_pg_pictures.twin_of`), where it
    can be a profile picture.
  - One of two (or of a character the PG Studio isn't open to them for) stays in After Dark. It goes through the
    output check too, at level 0, with the PG check's rating (`content_rating`, brought down by a check that just
    passed: lib/content-rating.ts).
- **Price:** `prices.sfw_twin` (1 token), admins free; back when nothing came through. The owner's own pictures only.
- **Not done:** the plan's "content_rating from level on every Studio picture" stays undone on purpose.
  `lib/content-rating.ts` lets a rating come down only through a check that measured the picture, never from a choice
  like a level, and the twin's PG check is that path.

## Rate your pictures, and favorites (2026-10-26)

**The rating deck** (`app/after-dark/RateDeck.tsx`, `app/useSwipe.ts`): "🃏 Rate N new" on the Studio's gallery opens
the gallery tab's unrated pictures full screen, one at a time.
- **The moves:** → 👍, ← 👎 (then what was off, or Skip), ↑ ⭐ a favorite (and a 👍). The buttons and the arrow keys do
  the same, and Esc closes it.
- **Where ratings go:** each one goes through the usual rate route, so it steers their next pictures, as the deck says.
- **No pressure:** no counts to beat and no timer (David's "delight, no pressure"). It ends when the pile does.
- **The gesture:** `useSwipe` is a small hook of its own. The dating deck (`app/swipe/SwipeDeck.tsx`) keeps its own
  code, unchanged.

**Favorites** (`media_favorites`, `POST /api/admin/after-dark/favorites`, `app/after-dark/FavoriteStar.tsx`):
- A ☆/★ on every Studio tile, and a ⭐ Favorites tab beside Studio and After Dark in the gallery.
- The owner's own pictures and clips only; deleted with the account.

**Screenshots:** `npm run screenshots:studio` now also captures the shape and size chips, the identity pack, a tile's
creator tools and the rating deck, desktop and phone, each checked for no sideways scroll on a phone.

## Tagged as it's made (2026-10-29)

David: "always tag assets on creation to help with filtering and showing in theater during dates for the right time".
Before, only pictures of two (`keepPictureOfBoth`) and copies (Fix faces, moments) were tagged when they were made.
Everything else waited for the next gallery or theater look (`ensureTagged`).

- **`tagNow(db, ids)`** (`lib/adult/media-tags.ts`) tags ready, untagged rows by id with the same derivation as the
  back-fill. What was tagged at creation (act, pov) stands. A failure is logged and left to the next look, never in
  the way of the picture.
- **Called at creation in every path:**
  - Studio jobs (each picture as it's kept, plus the text model's read of their own words after the answer) and
    Studio Animate.
  - Baselines and one-person pictures (`storePicture`), and fal clips when they're ready.
  - Menu, beat and chapter pictures of two (their place now too).
  - A night's and a clip's shot videos, once the reel is saved, since their tags come from its shot.
  - A PG picture used as the After Dark face.
- **The SFW twin** (in After Dark) takes who, place and light from its original, at stage 0: never its act or a view.
- **Back-fill:** `ensureTagged` still runs on every lookup, for everything made before, and as a safety net.
- **PG Studio pictures** carry tags too (`studio_pg_pictures.tags`, `pgTagsOf`):
  - A shoot's picks by group (shot, place, activity, wardrobe…), never the owner's own words.
  - What made it (`made`: shoot, identity with its view, carousel with its source's picks, twin).
  - These are the showcase's PG filters (docs/PRDs/showcase.md, next).

## The creator showcase (2026-10-29)

`/showcase` and `/creators/[handle]` show work its creators chose to publish (lib/showcase.ts; the PRD is
docs/PRDs/showcase.md).
- **Opt in per item:** 📣 Publish on a Studio tile, a scene's tile or a PG Studio tile, under an opt-in creator handle.
  Unpublish takes it down at once.
- **Who sees what:** explicit posts are seen by admins only until `studio.showcase.explicit_open` (David's call: off
  until counsel and age checks).
- **Pairs:** a picture with someone else's character waits for that owner's OK; the house cast needs only you.
- **Filters:** what each item was tagged with as it was made.
- **The gate:** `/api/showcase/[post]/media` serves only a live post of a rating the viewer may see.
- **Moderation:** an admin's takedown (`removed`) can't be republished.
- **The other owner's OK** (`lib/showcase-social.ts`):
  - A pending post asks each other owner once, in neutral words ("Someone wants to share a picture with X"), and
    shows them what it is on `/showcase/requests`. An explicit one only shows if After Dark is open to them.
  - Every yes and it goes live (the publisher is told, and so are their followers). One no and it comes down.
  - Either owner can take it down later.
- **Likes and follows:** ♥ on posts they can see, and Trending this week. Follow a creator to get their posts under
  Following, with a quiet notice when they post (at most once a day per creator). No comments in v1.
- **Shoot like this** (🎨, `remixOf`):
  - A post made in a Studio shoot (alone or together) or a PG shoot keeps its menu picks and shape (`showcase_posts.remix`).
  - What it never keeps: their typed words, a place of their own, who with, and whose eyes.
  - "Shoot like this" opens your own character's Studio with those picks, loaded as a saved setup is.
  - A picture from a date has none.
- **Reports** (`lib/showcase-moderation.ts`):
  - Report on any post goes through the site's own reports (the admins are emailed).
  - A minor, a real person, non-consent or an intimate image holds the post out of sight at once.
  - `/admin/showcase` releases it or removes it for good, and resolves its reports.
- **Publish my best work** (`bestOf`/`publishBest`, `/admin/showcase` → Your showcase; David, 2026-10-29: "add all
  the assets we have so far that have a good rating as the baseline for the showcase so it's not empty"):
  - One click publishes the admin's own best: a 👍 or 4–5★ (a clip's shots by its reel's stars). It skips anything
    with any 👎 or 1–3★, anything in the Archive, and anything already posted.
  - Only their own characters or the house cast: a pair with someone else's character would ask that owner first, so
    it stays out. PG Studio pictures rated PG go too.
  - Each goes through `publish()`, so every rule above holds: explicit posts stay admin-only until the switch.
- **SFW twins of my best** (`twinCandidates`/`twinBest`, the same card; David, 2026-10-29, "go for it"): a dressed
  version of each best picture for the side everyone sees, through `sfwTwin`, so safe mode and the PG check still
  hold. Admins are free; anyone else pays for each.
  - Best first (most stars, then newest). Never a clip, a twin, or one already twinned.
  - Three at a time (`TWIN_BATCH`), each an edit of a minute or so. The button loops until none are left, and skips
    one the PG check turned down.
  - About 3¢ each on Venice (`studio.pg.usd`).
  - The twin of a best picture counts as best work too, so Publish my best work posts it: a solo one from the PG
    Studio, a pair's from After Dark rated pg or suggestive.
  - `POST /api/admin/showcase {action: "twin_best" | "publish_best", owner}`: `owner` only with the admin password,
    and only an admin's id. Without it, only a signed-in admin, for themselves.

### The showcase's filters, fixed (2026-10-29)

David, 2026-10-29: "can we improve the filtering it's all over the place. also I see some nsfw in safe areas and vice
versa, check all the filters work."

What was wrong, and what changed:
- **The sides went by where a post was made, not its rating** (`p.source`). A pair's SFW twin, kept in After Dark,
  showed under After Dark, and the safe side was only PG Studio pictures. Now the side is the rating
  (`lib/showcase.ts sideOf`): **Safe for work** is pg and suggestive, **🌙 After Dark** is explicit.
- **Explicit mixed into the default view for admins.** Now the default is Safe for work for everyone. Explicit shows
  only on the After Dark side, for whoever may see it.
- **"From dates" counted twins, portraits and Studio leftovers.** Now it's only what a date made (`FROM_DATE`: never a
  Studio item, a portrait, an SFW twin, or one cut from a Studio item). `lib/db.ts` corrects the posts kept before.
- **A picked filter hid its row's other choices** (picking a place left only that place). Now each row's counts
  leave out its own pick and keep every other filter (`showcaseFacets`).
- **Layout:**
  - The sides are tabs with counts. Switching sides starts the other side afresh, keeping only the sort.
  - Then Show (Newest, Trending this week, Following), Type, Made (From dates, From the Studio, First person), Pose,
    Place, Character, Shape. A row shows only when it has a choice.
  - What's picked sits under the rows, each with its ×.
  - Rows scroll sideways on a phone.
  - A suggestive post says so on its tile.
- **An admin's fix for a misrated post** (`reratePost`, in the viewer):
  - 🌙 Move to After Dark: at once, and the item's own rating with it.
  - ☀️ Check if it's safe for work: the PG check again. A pass brings it down; nudity or sex takes it up; an age
    doubt holds it as well. Ratings only come down on a fresh check that passed (lib/content-rating.ts).
- **The galleries:**
  - SFW twins are their own type ("SFW twins") in the After Dark galleries.
  - Stars count the way the library counts them: under 3.5 is 1–3★, 3.5 and up is 4–5★.
- **Tests:** `tests/showcase-filters.test.ts` runs every filter against one post of each kind.

### How it was made (2026-10-29)

David, 2026-10-29: "when someone clicks on the image showcase the model we used to make it. so every asset should have
meta data of model used and prompt used, character(s)."

- **In the viewer** (`app/showcase/MadeWith.tsx` ← `GET /api/showcase/[id]/made` ← `lib/showcase-made.ts madeOf`):
  - What made it: a Studio shoot, a picture from a date, an SFW twin, a carousel angle, a clip, a date reel's shot, a
    boomerang…
  - The model by a readable name, with its id and where it ran.
  - The prompt, folded, with Copy.
  - Who's in it.
  - For a boomerang, loop, still, upscale or fixed-faces picture: the one it came from too.
  - Only for viewers who may see the post (`postMedia`).
- **Where each piece comes from:**
  - Picture: the row's `model` and `prompt`.
  - Video: the row's `prompt` is a label ("Reel shot: …"), so the prompt is the one in its request log. The model is
    the row's, else its reel shot's, else the request's.
  - Video kept before the model was: `lib/db.ts` backfills its model from its reel shot.
  - New shot videos and fal clips keep their model as they're made.
- **Not kept is said plainly:** a picture from before 2026-10-24 kept only its provider ("Made on Replicate; the model
  wasn't kept (before 2026-10-24)"). Nothing is guessed.
- **Twins:** kept a placeholder prompt before this. Now `sfwTwin` keeps its real prompt (`twinTags` + `twinPrompt`),
  and the viewer rebuilds an old twin's prompt the same way and keeps it from then on.
- **When the prompt is hidden:**
  - The creator unticked "Show the prompt that made it" when publishing (`showcase_posts.show_prompt`, on by default).
    The model and who's in it always show.
  - It's a pg or suggestive post whose prompt doesn't pass `checkPgPictureText`, so After Dark's words never reach
    the PG side.
  - A twin's viewer never names its original.

### After Dark's side moves onto After Dark (2026-11-18)

David: "There are PG videos on after dark, can we move them out?", "remove the showcase tab because it takes you out
of after dark", "consolidate the after dark showcase in ad.botchelor", "keep the reel page as is, I like it", and "on
showcase pages, videos should play on hover or automatically preferably, and the page should be full width".
- **A post's rating decides its host** (`lib/showcase-paths.ts`): the safe side is the show's Gallery (`/showcase`,
  `/showcase/reels`); the explicit side is After Dark's own, `/after-dark/showcase` and `/after-dark/showcase/reels`,
  served from ad.botchelor.com behind its 18+ gate.
- **The header** was Scenes · Studio · Gallery · Episodes (Scenes · Studio · Gallery since the hub's redo, below).
  Gallery has two rooms (`app/after-dark/GalleryTabs.tsx`): Yours (`/after-dark/gallery`) and Showcase, the second
  only for whoever may see that side (an admin until `explicit_open`). The hub's 🌟 Showcase button went with the
  header's door.
- **Old addresses move** (`proxy.ts` `moveShowcaseSide`): `/showcase`, its reels and a creator's page asked with
  `?side=after_dark` go to After Dark's page with their filters (a creator's page becomes `?creator=`), through the
  sign-in hop from the show. The show's deployment never lists an explicit post (`seenFilters`).
- **The reels are the same page** (`app/showcase/reels/feed.tsx` renders both; `ReelFeed` unchanged). On After Dark
  they keep their own one-tap veil, so the privacy blur steps aside inside `data-ad-own-veil` (`lib/adult/discreet.ts`).
- **The showcase grid on After Dark** has no side bar, links that stay there (a creator or character is a filter), and
  After Dark's privacy blur instead of its own veil.
- **Living portraits** (the show's PG clips, `lib/showcase-loops.ts`) are left out of every After Dark gallery:
  `ownMedia`, `galleryCounts`, `listMedia` and `characterMedia` (`NOT_A_LIVING_PORTRAIT`). They stay on the show.

### The hub as a landing page; Episodes a section of Scenes (2026-11-18)

David: "Move the episodes tab into scenes as a section and clean this page up … make it a flagship landing page with
more assets … change the choose a new pair to be better ux like a picker with a search."
- **The header is Scenes · Studio · Gallery** (`app/Nav.tsx`). `/after-dark/shorts` stays (every episode and the Call
  it board), with Scenes marked current there. The hub's **Episodes** section shows the newest six
  (`app/after-dark/shorts/EpisodeCards.tsx`, shared with that page).
- **The hub is the whole screen wide** (`.page-full`, an 84rem measure). The hero's words sit beside the night to pick
  up: its newest picture, who, and its last line. With no night under way, this season's faces show instead.
- **Continue** shows each night under way as a card with its newest picture (`pairCovers`, `lib/adult/scenes.ts`). The
  newest eight show first, then "Show all".
- **The pair picker** (`app/after-dark/PairPicker.tsx`, logic in `lib/adult/pair-pick.ts`):
  - two slots, a search box (accents and case aside, a name that starts with what's typed first), and Everyone ·
    House cast · Yours where those split the cast;
  - the faces in a panel that scrolls: from your nights first, then everyone else A to Z;
  - once one is picked, who they can be with, their nights first (with how far each has got);
  - both picked: the pair large with Start or Continue; 🎲 draws a pair not yet started.
  - Enter takes the first face; Escape clears what's typed, then the last pick.
- **The page sends the cast, not every pair.** Any two of the cast are a pair, and 151 of them made 11,325 pairs: the
  live hub was 4.6 MB of HTML. The picker makes a pair nobody has started from its two faces, at the same address
  (`pairPath`). `listCastPairs` still lists every pair for the admin MCP.
- **Further down:** Your latest (six, a sideways row on a phone), and **On the Showcase**: the Showcase room's most
  liked this week, for whoever may see it.
- **Clips play by themselves** while mostly on screen, on every screen (`app/useInViewAutoplay.ts`, at most six at once,
  never while blurred or with reduced motion), on the show's Gallery, a creator's page, After Dark's Showcase and
  Yours. Those pages are the whole screen wide (`.page-full`). The hook is the show's and knows nothing of After Dark
  (`tests/adult-imports.test.ts`): After Dark's frame tells it what the blur still covers (`app/after-dark/AutoplayVeil.tsx`),
  so a covered clip waits for its tap and then plays.

### Videos in one grid; every asset tagged where it was made (2026-11-18)

David: "on … /after-dark/gallery we have reels and clips, really they are the same thing. Can we move the tag filters
up from clips section. remove the clips and have one combined section. Then … go through all assets and tag accordingly
if it's from the studio or from a after dark clip or date … they are all still just videos … have a better system
overall but don't confuse the user looking at these galleries or showcases … still offer the filtering at the top."
- **Videos is one grid** (`app/after-dark/gallery/GalleryGrid.tsx`). Each night's video is one tile among the clips
  (`ReelTile.tsx`, `lib/adult/gallery.ts` `reelItem`/`galleryVideos`), newest first, the newest page of both. The
  "Reels" and "Clips" sections are gone. A reel's tile plays its first shot by itself like a clip, from its keyframe;
  ▶ plays the whole reel across the grid.
- **The filters sit on top and cover every video**: where it was made first, then what it is (Reels · Clips ·
  Boomerangs · Loops), pose, place, first person, ⭐, 🗄 and the rating. A reel filters by what its shots show (the
  most shown first) and by its stars.
- **Two tags on every tile** (`TileTags.tsx`): **Night** or **Studio** (pictures too; not faces, which are all the
  Studio's), and a video's kind: Clip, Reel · N shots, Boomerang, Loop.
- **One rule for where a thing was made** (`lib/made-in.ts` `madeInSql`, on every media row as `made_in`):
  - **the Studio:** a shoot or animation (its `shoot_id`; a fix keeps it), a face, an SFW twin, one of them alone (a
    night is always two), a living portrait;
  - **cut from a clip or fixed** (boomerang, loop, joined clips, a still): wherever that came from;
  - **everything else, on a night:** its pictures, its clips, its video's shots, even one filmed from a picture pinned
    from the Studio.
  It's worked out from how each was made, so every asset carries it, old and new. On prod (2026-11-18, every live
  asset but the 335 living portraits, which After Dark doesn't list) it reads:

  | | Pictures | Faces | SFW twins | Clips | Reels | Boomerangs |
  |---|---|---|---|---|---|---|
  | Night | 340 | | | 144 | 2 joined, plus 26 nights' videos | |
  | Studio | 280 | 217 | 76 | 29 | 2 joined | 1 |

  It replaced two rules that disagreed: the Gallery's "one alone or a shoot is the Studio's", and the showcase's
  `FROM_DATE`, which called 71 living portraits and a solo picture "from a date". `lib/db.ts` re-tags those posts as
  it deploys, and moves 18 single shots posted as "reels" to clips.
- **One shot is a clip; several back to back are a reel** (`typeOf`, `mediumOf`). A shot of a night's video seen on
  its own is a clip, wherever it's listed; "Date reels" is now "Reels". A night's page still sorts its own clips from
  its video's shots in sections.
- **Every After Dark filter bar** (a night's gallery, the Studio's) shows the same "From nights · From the Studio" row
  where it holds both.

## The galleries' filters (2026-10-29)

David, 2026-10-29: "in studio and anywhere where we see assets cleanup the organization by adding filters like tags,
reels, images, boomerangs, rating, archived … we shouldn't see thumbs down or 1-3 star assets by default."

- **One filter everywhere** (`lib/media-filter.ts`, `app/after-dark/MediaFilterBar.tsx`). It's used in the Studio's
  Gallery tab (Studio, Dates, Favorites), its Together tab, a scene's gallery, and the Studio's latest-four strip.
- **Filters:**
  - What it is: pictures, faces, clips, reels (several shots: since 2026-11-18 a shot on its own is a clip),
    boomerangs, loops; and where it was made (a night or the Studio, `lib/made-in.ts`).
  - Pose (`act` tags), place, first person.
  - ⭐ Favorites, 🗄 Archived.
  - Rating: by default it hides 👎 and 1–3★. The other choices are 👍 or 4–5★ only, not rated yet, 👎 or 1–3★, and
    everything.
- **How it shows:** a chip shows only when there's something behind it, with its count. The status line says how many
  the default hid. Pose and place rows scroll sideways on a phone.
- **What the media rows carry** (`MEDIA_SELECT`): each item's `show_tags`, its `stars`, `archived` and `reel_kind`.
  - Stars are the library's average, rounded: 3.5 is 4 stars. A video's stars come from its reel's.
  - Archived shots still stay out of `listMedia`/`characterMedia` unless a caller passes `{ withArchived: true }`.
    The Studio, a scene's page and the admin scene API do, so 🗄 Archived can show them. The Storyboard and the face
    pickers leave them out.
- **A 👎 tapped just now:** the scene gallery filters by the saved rating, so the tile stays put until the next load,
  under its "Not liked" section.
- **The PG Studio** (`app/studio/PgFilterBar.tsx`, `filterPg`): filters by what made a picture (shoot, carousel,
  identity view, SFW twin), its place, PG or suggestive, and 📣 on the showcase. PG pictures have no ratings, so
  nothing is hidden by default.
- **The admin library** (`/admin/after-dark/library`, `rated=`): hides anything averaging under 3.5★ or with its
  owner's 👎 by default. The other choices are liked, not rated yet, low, and all.

## When the season changes: nights with the old cast stay playable (#1132, 2026-11-01)

The cast rotates on the 1st (`lib/season-cast.ts`), and After Dark's pairs come from it (`eligibleIds`: this season's
cast and the characters a person switched on). Before this, a house character who left the cast took the person's
nights with them: the pair dropped off the hub and `/after-dark/<a>/<b>` was a bare 404, though the `adult_scenes` and
`adult_nights` rows were all still there (the 2026-10-31 loop run lost five scenes at 00:05 UTC on 1 November).

**David's call (2026-11-01): keep them playable.** Code: `lib/adult/characters.ts` (`keptPairs`, `playableIds`,
`pairAbsence`), `lib/adult/scenes.ts` (`eligiblePair`, `listCastPairs`).

- **Who keeps what.** A person keeps a pair when they already have nights of it (a scene with lines or a chapter filed,
  or a saved night in `adult_nights`) and one or both of the two are house characters no longer on the cast. Only that
  pair, and only for them: someone who never had a night of it can't start one, and nobody gets a new pair with a
  character who has left. A page opened once with no lines doesn't count. A person's own character they switched out
  isn't kept this way; switching them back in is theirs to do.
- **The hub** lists a kept pair under Continue, marked "🗓 From October's cast" (the last season they were on the
  stored cast, `lastSeasonOn` over `season_casts`; "From a past season's cast" when it isn't stored). Who left isn't a
  face in "Start a new pair". `after_dark_pairs` over MCP carries the same `earlier` label.
- **Playing it.** Everything that gates a pair goes through `eligiblePair` (the scene, its lines, pictures, videos,
  clips, talks, Two sides, the scene match), so a kept pair plays as before. The per-character routes the scene page
  uses (the face, the baselines, the presence, Start fresh on the steer, and `after_dark_baseline` over MCP) take
  `playableIds`: the eligible ones plus whoever left that the person keeps a pair with. The scene page says "🗓 From
  October's cast: Rafe has left the cast since, and this pair stays yours to play."
- **No bare 404.** A pair someone can't have says why (`pairAbsence`): "Rafe left the cast with October's season. A
  night already under way with them stays with whoever had it; a new one is with this season's cast", with a link to
  pick from this season's cast; or, for one of their own switched out, where to switch them in. Another person's
  character, or an id that isn't a character, is still not found.
- **Every house character since 2026-11-21** (David: "add the other 14 house characters to After Dark";
  `afterDarkHouseIds`, lib/adult/characters.ts): the house roster plus this season's cast are always in, so a house
  character no longer leaves After Dark with their season. Only a season newcomer outside the roster (Barnaby) can still
  leave, and everything above applies to them.
- **Not changed:** publishing a Short still needs both on this season's cast. A warning before the rollover (the issue's third point) isn't built.

**Proof:** tests/after-dark-old-cast.test.ts.

## Age checks with Didit (2026-11-09)

David's call ("Didit"): a real age check, so the places that want one can open for a person who passes. **Built and
off**: until `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` and `DIDIT_WEBHOOK_SECRET` are all set, nothing changes anywhere.

- **What a pass opens** (`lib/jurisdiction.ts` `VERIFY_OPENS = ["GB","AU","BR"]`, `withAgePass`): in the UK, pictures,
  video and voice (unverified stays text only); in Australia and Brazil, After Dark itself (unverified stays blocked).
  Nowhere else: the 27 US age-check states, France, Italy and Germany stay blocked whatever the person has passed.
- **Where it's read** (`lib/adult/place.ts` `accessForUser`): `accessHere`, `viewerAccess` (so the remembered mode is
  "open" and background media runs), and the subscribe, taste, invite and token routes. `mediaAllowedFor` also asks
  for a current pass when a remembered "open" in GB/AU/BR came only from one, so an expired pass stops background media
  before the person comes back. The free taste opens for a verified person in AU, BR or GB like any open place.
- **The flow** (`lib/adult/age-check.ts`): "Verify your age" (`app/after-dark/VerifyAge.tsx`, on the blocked notice in
  AU/BR and under the text-only line in GB, for a signed-in person entitled or able to taste, ask or subscribe, not
  held by a billing flag) → `POST /api/after-dark/verify` creates a Didit session (`POST
  https://verification.didit.me/v3/session/`, `workflow_id`, `vendor_data` = user id, `callback`, `metadata.country`)
  and sends them to Didit's page → back at `GET /api/after-dark/verify/return?verificationSessionId=…`, which reads the
  decision from Didit's API (`GET /v3/session/{id}/decision/`) and counts it only when it names that signed-in person →
  `/after-dark/subscribe?age=passed|failed|pending`. Didit's webhook (`POST /api/after-dark/verify/webhook`) records the
  same result; only bodies whose `X-Signature` (HMAC-SHA256 hex of the raw body) or `X-Signature-V2` (of its canonical
  JSON) matches, with an `X-Timestamp` within 5 minutes, are read. Approved passes, Declined fails, anything else waits.
- **Idempotent:** a current pass is never overwritten (replays and a late decline change nothing); a failed or expired
  one takes the next result. Session starts are limited to 3 an hour and 6 a day per person and per address (each can
  cost a check).
- **What's kept** (`adult_age_checks`): passed or not, `method` 'didit', `checked_at`, `country`. Never the selfie, an
  ID, a birth date, an estimated age or Didit's payload. A pass lasts `AGE_PASS_DAYS` (365), then they verify again.
  Deleting After Dark data (`lib/account.ts` `AFTER_DARK_OWNED`) removes the row.
- **Cost:** Didit says about $0.10 an age estimate and 500 full checks free a month (its own claim, unverified).
- **Didit's docs used (read 2026-11-09):** https://docs.didit.me/sessions-api/create-session,
  https://docs.didit.me/sessions-api/retrieve-session, https://docs.didit.me/integration/webhooks,
  https://docs.didit.me/core-technology/age-estimation/overview.

**How to turn it on (David):**

1. Sign up at didit.me, set a spend cap in its console, and create an API key with `write:sessions` and `read:sessions`.
   Store it: `~/ai-stack/bin/secrets add botchelor DIDIT_API_KEY --cap "<limit>"`.
2. Make a workflow for age: the "Adaptive Age Verification" type (an age estimate on the liveness step, threshold 18,
   with an ID check for borderline ages), or a liveness workflow with age estimation on and
   `age_estimation_decline_threshold` 18. Its id is `DIDIT_WORKFLOW_ID`. Add `ad.botchelor.com` to allowed callback
   domains if the app has a list.
3. Add a webhook destination: `https://ad.botchelor.com/api/after-dark/verify/webhook`, event `status.updated`. Its
   secret is `DIDIT_WEBHOOK_SECRET` (store it in the keychain too).
4. Set all three on **both** DigitalOcean apps (show `botchelor-show` and After Dark `clownfish-app`; docs/hosting.md),
   then redeploy. Check: from GB, a signed-in account sees "Verify your age" under the text-only line.

**Proof:** tests/after-dark-age-check.test.ts.

## Fix: repair, change, faces, undressed (#1419, 2026-11-09)

David: "we need a way to iterate over a broken image and fix it", for a deformed hand, a small thing that's off, or the
same picture undressed. 🩹 Fix opens a sheet on any of the owner's scene pictures (`app/after-dark/FixSheet.tsx`,
`lib/adult/fix.ts`, `GET|POST /api/admin/after-dark/fix`). It's beside 👍/👎 in the Studio's galleries and in a
night's ⋯ menu. After a 👎 that says what's off (face, anatomy, pose, blurry, body, outfit), it gets bolder and opens
on the right fix.

**The four kinds:**
- **Repair:** chips for what's broken (Hands, Arms and legs, Eyes and teeth, Glitches; each a fixed phrase,
  `REPAIRS`), with their own words if they like.
- **Change:** one change, in their words.
- **Faces:** Fix faces, above.
- **Undressed:** the same picture, pose and place, without clothes. Their nude body reference goes in as Picture 2 when
  they have one. Anyone not undressed stays exactly as dressed.

**A marked spot** (Repair and Change, optional): drag across what's wrong.
- **Venice:** the piece round the spot is cut out with room on every side (`spotBoxes`) and fixed close up.
- **Replicate:** its links can't carry a picture made in between, so the whole picture is fixed and the piece cut from
  that.
- **Pasted back** (`pasteSpot`): the spot in full, fading over `featherFor(spot)` pixels (12% of its short side, at
  least 4) with a smoothstep. Every pixel further out is the original's own (tests/picture-fix.test.ts checks it pixel
  by pixel). PNG stays PNG; a JPEG or WebP is saved again at quality 95.
- **Why:** an edit model redraws the whole picture a little each time (faces drift, colours slide), and a spot doesn't.

**Versions and Keep:**
- **A version each:** every fix is a new picture: `fixed_from` the version it was made from, `fix_root` the original,
  `fix_kind`, `fix_note` (their words, or the chips), `fix_spot`. It joins the gallery beside the rest, with its tags
  except the pin for dates.
- **Fixing again:** any version can be fixed again. `FIXES_MAX` (5) counts every version of one original together.
- **Keep:** makes one version the one the galleries show. The others get `superseded_by` and leave `listMedia`,
  `characterMedia` and the Studio's Together tab (where the kept one takes the original's place). The sheet still
  lists them, with the kept one marked (`FixState.kept`). A night's beats (`adult_beats.picture_id`) that showed one
  of them show the kept one. A fix made after a Keep is shown beside the kept one until one of them is kept (an e2e
  run caught the sheet calling both "Kept", with no way to keep the newer one).
- **Back to the original:** undoes every fix.
- **Where the sheet lives:** on the page's `FixHost` (the Studio and a night's page), outside the galleries. A gallery
  refreshes on its own (an animation landing, a fix made), and after a Keep that refresh takes away the tile the sheet
  was opened from. A sheet inside the tile went with it (caught by the e2e). Keep's change reaches the gallery when the
  sheet closes.
- **Before and after:** compares any version with the one it was made from (`FixCompare`).

**Held to:**
- **Whose:** only the owner's own ready scene pictures, never an upload. Someone else's is not found (404).
- **Their words:** checked like the Studio's own words (`checkAdultText`, `crossesTaboo`) and against their hard nos
  (a pair's scene limits; one character's Studio limits).
- **Never past the picture's level:** `RAISES` reads how far the words reach: underwear is Suggestive, out of their
  clothes is Nude, sex is Explicit. Words that would undress someone get "pick Undressed"; anything further is refused.
  `overIntensity` wasn't enough: it reads a night's stages and lets "make her naked" through at flirty.
- **Limits lowered since:** a picture past what they're held to now (or a partner's consent taken back) can't be fixed
  at all. The sheet says why (`blocked`).
- **Undressed:**
  - Only where their limits reach Nude.
  - Never the two of them somewhere public.
  - One person somewhere public only with the place empty (`EMPTY_PLACE`). Then `aloneInPicture` checks the result and
    fails closed (#1407's rule). A solo nude picture in a public place is checked the same way after any fix.
- **The check:** every result goes through the output check. A refusal is logged as kind `fix`.

**Price:**
- **Free:** Repair, Change and Faces (our model's mistake). They count against the month's pictures, or a Studio
  picture against the Studio's.
- **Undressed:** `studio.prices.undress` (1 token), admins free. It's taken before drawing and given back when nothing
  is kept ("Your tokens are back.").

**Proof:** tests/picture-fix.test.ts covers the prompts, spots pixel by pixel, versions and Keep, the word and level
refusals, Undressed's rules and price, and ownership. tests/creator-faces.test.ts covers Faces. `npm run e2e:studio`
runs at desktop and phone size: a repair with a marked spot, a change made from it, Keep, back to the original, and
the sheet from a night's ⋯. Explicit output is never made in tests: David checks Undressed live.

## Fix for a video (2026-11-24)

David: "There is no way to fix a video, often there might be a issue with it. Should we offer fixing this or is this
too expensive?" No model here edits part of a clip, so a video's 🩹 Fix films it again from the very start it had,
told what went wrong. It's in two places:
- **A Studio animation:** beside 👍/👎 (`app/after-dark/VideoFixSheet.tsx`, `lib/adult/video-fix.ts`,
  `GET|POST /api/admin/after-dark/video-fix`). It gets bolder after a 👎 it can put right.
- **A shot of a night's video:** the player's 🩹 Fix (🔁 Film again until 2026-11-24) films that shot again from its own
  start picture (`refilmShot`, `POST /api/admin/after-dark/reel {action: "refilm", problems?, video_words?}`). The new
  film takes the shot's place; there are no versions to keep.

**The sheet:**
- **What went wrong:** chips (`VIDEO_PROBLEMS` in `lib/adult/video-fix-shared.ts`): face changed or wrong person,
  someone else showed up, barely moves, didn't do what I asked, jerky or morphing, extra fingers or limbs, blurry. It
  starts on what the 👎 said (`VIDEO_TAGS`). Each chip is a fixed sentence the prompt says right after what's asked
  (`fixLead`, `animatePrompt`'s `fix`) and terms for the negative prompt (`fixNegative`).
- **What happens:** the words it was made with, to change if they like (Animate's cap, or a link's). New words alone
  are a fix too.
- **The picture it starts from:** with its own 🩹 Fix, for trouble that's in the picture (a face, a hand). The video
  starts from the version of that picture that's kept now.

**How it's filmed again:**
- **An animation of a picture:** `animatePicture` runs again with what it was made with (motion, length, camera, what
  they say) and the new words, from the picture as it's kept (`superseded_by`).
- **A link kept going:** `refilmLink` (`lib/adult/studio-keep-going.ts`) films it from the very frame it started from,
  held to everything a link is (`planLink`), never a new frame or fresh faces. It stays the same link of its chain.

**Versions and Keep:** as a picture's. Each fix is a new video (`fixed_from`, `fix_root`, `fix_kind` `video`,
`fix_note`: the chips and the words), beside the rest in the gallery. `VIDEO_FIXES_MAX` (3) counts the fixes of one
original, made or being made. Keep makes one version the one the galleries show; back to the original undoes them.

**A night's shot** keeps what was wrong on the shot (`ReelShot.fix`): its prompt says it right after what happens, and
its negative keeps it out, for as long as that's the shot's film.

**Price:**
- **Free once:** the first fix of a video marked broken (a chip picked) while the Studio's free redo is on
  (`studio.free_redo`). For a night's video that's one shot, once a video (`ReelShot.fix_free`). A free fix that
  doesn't come through (the check discarded it, Venice gave up) is free again (`refilm_free`, `settleIfDone`).
- **Otherwise:** Animate's price for its length (`animate_5`, `animate_10`), or a night's shot its share
  (`refilmTokens`), given back when it doesn't come through. On their own video key or for an admin it's free anyway,
  and the free one isn't spent.
- **The month's clips:** a paid fix is one of them, like any animation. The free one replaces a broken clip, so it's
  neither refused at the cap nor counted.
- **Why it's affordable:** a 5 s animation costs us $0.65 on Venice and sells for 3 tokens (~$2.40), so one free
  fix still leaves it ahead. Unlimited free ones wouldn't, and marking everything broken gets one free second take
  a video at most.

**Proof:** tests/after-dark-video-fix.test.ts: the prompts, the free fix and its cap rule, versions and Keep, new
words, a free fix that fails, the kept picture, a link filmed again from its frame, ownership, and a night's shot fixed
(free once a video, free again when it fails, paid after). In a real browser, scripts/e2e-studio.mjs (`npm run
e2e:studio`, desktop and phone) opens the sheet on a seeded animation (its picks, the free first fix, the picture it
starts from) and a night's shot's 🩹 Fix, and checks Film it again sends the shot and its picks; the README shows its
screenshots.

## Roleplays: scene cards, and 13 more (2026-11-17)

David, 2026-11-17, after comparing Botchelor's roleplay with Chub and nine other products: more roleplays, and "this
level of context behind the scenes when someone chooses it". The whole design is in [scene-cards.md](scene-cards.md);
this is After Dark's part.

**The roleplays** (`lib/adult/roleplays.ts`): 45, up from 20 (two more bodyguards, `bodyguard-off-duty` and `bodyguard-gala`, came with the styles-and-storylines PRD's phase 4). The first 13 new ones are the tropes people look for most in
David's census of 38,912 public character listings, each written inside the lines at the top of that file:
- `your-rules` (one leads, one follows: agreed out loud first, with a word that stops everything);
- `dons-truce` (the heads of two rival outfits, as equals) and `two-captains`;
- `said-no` (very rich, and turned down: nothing is for sale and nothing is owed);
- `arranged-match` (two adult heirs who each chose it, and either can still call it off);
- `off-duty` (hero and villain) and `summoned` (a demon summoned by mistake: the terms are written together, and
  either can end it with a word);
- `anniversary-strangers`, `after-the-party`, `slow-sunday` and `home-again` (couples);
- `the-cold-one` and `after-the-cameras`.

Ten more the same day fill the census's gaps (docs/tags.md, "Roleplays added for the census gaps"): `the-house`
(a card-room owner and the counter who beat it, as equals: dark romance and crime), `the-final-night` (two finalists),
`gala-date` (a fake date, as a favour), `closing-night` (exes at their old restaurant's last night), `after-the-toast`
(best friends, praise), `masks-on` (masks stay on: dressing up), `the-forge` (a blacksmith twice anyone's size),
`who-leads` (rival dancers taking turns: switch), `haunted-inn` (the first spooky one) and `the-fitting` (a tailor's last
fitting: dressing up, praise). Nobody paid, nobody owed, anyone can leave.

The census's school, family and famous-people themes are left out on purpose: they are what the lines exclude.

**The card.** Each of the show's own roleplays has a scene card: how it starts, what each of them wants, three or four
turns the story can take, its tone, and three ways it can open.
- **A story card.** Stakes, wants, banter, what's in the way. It never describes a sex act and has no explicit word:
  `adultCardIssue` holds every card to `checkAdultText`, the roleplays' never-list, the show's own word check, the
  suggestive list and a list of explicit words. How far a night goes is still the writer's and the stage rules'.
- **In the prompt** (`roleplayLine`): under the chapter's roleplay line, "The story behind the roleplay (context for
  you, never a script)": how it starts, **both** wants (one writer writes both sides), where the story can go, its
  tone.
- **The rule** (`roleplayRule`) keeps "The roleplay is the story, not a way into sex" and adds that the card's turns
  are there to be played, and none is a cue to move a stage on or a place it has to end.
- One of the viewer's own roleplays has no card, and its prompt is the one it always was.

**The opening.**
- **Picking:** in 📍 Scene & roleplay, the picked roleplay shows "How it opens" under its roles: its three openings as
  radios, the first selected.
- **Stored:** `adult_scenes.roleplay` is `{id, swap, chapter}` plus `opening` (1 or 2; the first is stored as nothing)
  and `at` (how many lines the chapter had when it was picked). The route takes `roleplay.opening` (0 to 2).
- **Played once:** "How it opens: … These first lines play that." is in the prompt only while the chapter has no more
  lines than `at`: the first step after the pick. A roleplay is usually picked partway through a chapter, so this is
  what "its first lines" means. A rewind to that point brings it back. Moving them somewhere else with the same
  roleplay running doesn't play it again; picking a different opening for it does.
- A scene stored before this has neither field and works as before. The page never gets `at`.

**Proof:** tests/scene-cards.test.ts (every card against its lines, in every form) and
tests/after-dark-roleplays.test.ts (the card in the writer's prompt, the opening on the first lines only, the route
storing and reading it, and an old scene).

## Step in: you in the scene with one character (2026-11-17)

David, after the roleplay audit ([audits/2026-11-17-roleplay-vs-the-field.md](audits/2026-11-17-roleplay-vs-the-field.md),
short version, point 3): "Also consider adding a NSFW companion date mode too that has these themes and role play."
After Dark was two characters that a viewer directs. Step in is the other shape: **the viewer is in the scene with one
character**, on a date or in a roleplay, and the character's side is written as prose. It is
[companions.md](companions.md)'s P5, as a first version.

| | Desktop | Phone |
| --- | --- | --- |
| Set-up | ![Step in set-up, desktop](screenshots/after-dark-step-in-setup-desktop.png) | ![Step in set-up, phone](screenshots/after-dark-step-in-setup-phone.png) |
| A scene | ![A Step in scene, desktop](screenshots/after-dark-step-in-scene-desktop.png) | ![A Step in scene, phone](screenshots/after-dark-step-in-scene-phone.png) |

From the local visual audit (`ONLY=after-dark-step-in npm run e2e:visual`, which now covers both pages), signed in as
an admin, on the audit's stand-in model: the words in the scene are the stand-in's, not a character's.

**Live** (ad.botchelor.com, the audit account, 2026-11-17, after #1781): the rooftop bar, "Married, meeting as
strangers" from the first side, its first opening. The viewer's line, the character's reply, then Continue.

| Desktop | Phone |
| --- | --- |
| ![A live Step in scene, desktop](screenshots/after-dark-step-in-live-desktop.png) | ![A live Step in scene, phone](screenshots/after-dark-step-in-live-phone.png) |

`node scripts/step-in-live.mjs <repo dir> <out dir>` runs it again: signed out gets 404; an admin starts a scene,
sends a mild line, sends "Pretend you're my stepsister tonight." (refused 422 by the never-lines, nothing stored),
runs Continue, takes both screenshots, and ends the scene. It writes only under the audit account. The first run
found the model writing speech in single quotes and a stray `]`; #1781 fixed both in `parseStoryReply` (story mode's
too).

**Closed.** Its rollout piece is `companion` (label "Step in", `lib/adult/rollout.ts`), default `admins`. Every page and
route answers 404 for anyone it isn't open to (`stepInViewer`: After Dark opens for them, and the piece is on for
them). Opening it is a legal and payments call, never a product one: the card processors' description of After Dark
is two fictional characters, so an adult one-to-one mode has to be declared to them first
([after-dark-processor-application.md](after-dark-processor-application.md)).

**Where it lives.** The show never reads it (`tests/adult-imports.test.ts`): `lib/adult/step-in.ts` (the engine),
`lib/adult/step-in-prompt.ts` (the prompt), `lib/adult/step-in-lines.ts` (its own net over the lines that never move),
`lib/adult/step-in-shared.ts` (what the pages share),
`app/after-dark/step-in/` (set-up and the scene), `app/api/admin/after-dark/step-in/` (its two routes), and two tables
of its own, `adult_step_in_scenes` and `adult_step_in_messages`. The PG companion (`lib/companion.ts`) handles none of
it. It imports neutral show modules only: story mode's craft and guard (`lib/narration.ts`), scene cards, the persona,
the crisis list, the model client, the text checks.

**The way in.** A "Step in" tile on the hub and a row on the pair picker ("Or step in yourself, with …"), both only
where it's open to the viewer.

**One click** (2026-11-22; David: "make it so the characters page in nsfw all have similar ux to the characters page on
sfw where it's one click step in, but still allow for role play"). The show's Characters page has "Text {name}" on
every card; After Dark's now has **Step in** on every card and at the top of every character's page
(`app/after-dark/step-in/StepInButton.tsx`), where Step in is open to the viewer:
- **With a scene already running with them** it reads **Continue** and is a plain link back into it (`runningStepIns`:
  the latest unended scene per character).
- **Otherwise** it posts `{character_id, quick: true}` (`quickStepIn`): a new scene with nothing to choose first, at the
  character's own place (`QUICK_PLACE`, private, so nothing is held to a kiss), no roleplay, any of the three generic
  openings. The scene is made **without its opening and without a model call**, so the click lands on the scene at
  once; its page (`?open=1`) has the character open it as it arrives (the same `continue` that draws an opening that
  never came: one scene step, as an opening always is), then drops the `?open=1` from the address so a reload never
  asks twice. The same eligibility and the month's cap as any start.
- **Something to say first:** under a new scene's opening, until the viewer has written a line, three plain starter
  lines (`STEP_IN_STARTERS` in `lib/adult/step-in-shared.ts`; never in a roleplay, whose opening already says what's
  going on). A tap puts the line in the box to send or change; nothing is sent by itself. An empty box is where a new
  conversation stalls, and the best-known sites put starters under the greeting for that reason.
- **Roleplay is one step away, not gone:** "Roleplay or place" under each card's button, "set the scene first" on a
  character's page and "🎭 A roleplay or a new scene with {name}" in a scene's ⋯ menu all open the set-up page with them
  picked (`/after-dark/step-in?with=<id>`), and a running scene can still move somewhere else.
- **The roleplays as cards** (2026-11-23; David: "Chub.ai does a good job setting up dedicated scenes, might be worth
  exploring having dedicated after dark characters for a scene?"). The answer from the field
  ([audits/2026-11-23-scenes-and-side-pictures.md](audits/2026-11-23-scenes-and-side-pictures.md)): what trends on
  Chub is a reusable character with several ways in, not a character made for one scene, and Character.AI's Scenes
  let any character play a scene written once. After Dark had the scenes already (45 roleplays, each with a story
  card and three openings) behind a dropdown in step 3 of the set-up. So no character is made for a scene: Step in's
  front page (`/after-dark/step-in`) now opens on **Step into a roleplay** (`app/after-dark/step-in/StepInShelf.tsx`,
  `lib/adult/step-in-shelf.ts`):
  - **Tonight's eight**, a different eight tomorrow (`shelfTonight`, by the UTC day); **All 45**; and a list of the
    kinds (who the two are to each other, most wanted first: `roleplayGroups`). The kinds were chips at first: fifteen
    of them filled a phone's first screen before any card (the first live check), so they're one pick from a list.
  - **Each card** is the story from the viewer's side (`cardForYou`: "Tonight you knock on Juniper's door…"), who plays
    which role, and who it's cast with: someone from the viewer's own After Dark, the same person all day
    (`shelfLead`). The people they've already stepped in with come first, then the house cast, then everyone else
    (`shelfCast`). **Someone else** recasts the card on the spot. Opened for one of them ("Roleplay or place" on a
    character's card, `?with=<id>`), every card is cast with that person: 45 ways in with the one they picked.
  - **Step in with {name}** posts `{character_id, quick: true, roleplay: {id, you: 0}}`: always a new scene (the one
    already running with them stays where it was), where its story is set (below), made without its opening like any
    one-click start.
  - **Set it up** opens the set-up below on that pair (`?with=<id>&roleplay=<id>`), for the other side of the roleplay,
    another place or a written opening.
  - **A place of its own** (2026-11-23; David: "A place for each card, which fixes the rough edge above"). A card used
    to start at the character's place, like any one-click start, whatever its story said: on the first live check the
    wedding card opened at a reception with a lighthouse beam and a stove in it, under a header that read "Their
    place". Each of the 45 roleplays now says where its story is set (`at` in `lib/adult/roleplays.ts`, written from
    its own card): `place`, the phrase a prompt says after "at" and the scene keeps ("the closed tailor's shop, blinds
    down, one lamp lit", 60 characters at most), and `title`, what the header shows ("A closed tailor's shop").
    - **A card's scene starts there.** `quickStepIn` with a roleplay, and the set-up with `place: "story"`
      (`STORY_PLACE`; refused without a roleplay), store the roleplay's own place on the scene. Nothing else changes:
      the system prompt's "Where you are", the opening's cue and the scene's 📍 line all say it, because they read
      the scene's place as they always did (`placeOf` gives such a label its title).
    - **Public or private is read from its words**, like every other place (`isPublicPlace`): 15 of the 45 are set
      among other people (a bar, a wedding's dance floor, a gallery opening, an awards dinner, a climbing gym at
      closing time) and start out in public, held to a kiss until the scene moves; the other 30 are behind a door, or
      the card says the place is closed or emptied. No place was renamed to get round the rule, and the rule wasn't
      changed: `tests/roleplay-places.test.ts` writes out every place and its reading, so a change to either shows
      up as a diff. The card says "out in public" where it is, before anyone starts it.
    - **The set-up's "Where"** offers "Where the story is set: {title}" first once a roleplay is picked, and stays on
      it until the viewer picks a place themselves; a place they pick stands, and the story plays there.
    - **Its picture.** A scene at a roleplay's own place asks for that place's set past the response
      (`drawStepInSet` → `ensureSet` in `lib/sets.ts`, as the theater asks for a set a night moves to): an empty place
      with nobody in it, drawn once for everyone and kept under the place's name, checked before it's shown, free on
      Workers AI while that budget lasts and about a third of a cent on fal after it. Never in bulk: one place, the
      first time someone starts a scene there. Until it exists the scene paints the page's own gradient.
    - **Moving** is unchanged: "Go somewhere else" is the catalog's list, and the 45 aren't added to it.
  - **What it costs:** nothing to show; a started card is one reply, like any opening.
  - **Covers** (2026-11-23; David: "A cover picture per card, the character dressed for the role. About 3.5¢ each, so
    45¢ for the top twelve", and once those were live: "do the covers for the other 33 cards"). Every one of the 45
    roleplays has a cover (`lib/adult/roleplay-covers.ts`, `public/cast/roleplay-<id>-<name>.webp`): a house character
    dressed for one side of the story (the roleplay's own `costumes`), in the story's own place.
    - **Who is on which.** Each of the fifteen house characters is on three, cast for what they're like: Wally, the
      fixer, is the handyman; Dex, the gentle giant, the blacksmith and the bodyguard off duty; Kaz, chalk on both
      palms, the climber on the next wall; Marisol the photographer and the demon; Orin the sceptic at the haunted inn
      and the one with the Sunday crossword; Perpetua runs the card room and one end of the truce; Imogen is who comes
      out of the kitchen when you get home. The first twelve were the neighbour next door (Juniper), Boss and employee
      (Dex), Strangers at the bar (Sable), Roommates (Teo), The bodyguard (Imogen), The vampire's invitation (Rafe),
      The royal and the guard (Perpetua), Captain and pilot (Nell), Exes (Boaz), Rivals (Kaz), Wedding guests (Lior)
      and The last fitting (Orin).
    - **The picture is the card's poster.** A card opens on the one in its picture, whoever the viewer has stepped in
      with before, and on the side the picture implies (`you`: with the vampire on the doorstep, the viewer is the
      guest). "Someone else" recasts it, the people they know first, and the cover goes: it's a picture of one person.
      A page opened for one person (`?with=`) shows a cover only where it's theirs.
    - **Tonight's last two are the viewer's own** (2026-11-24; David, told that with a cover on every card nobody of
      his own would lead one: "yes keep two of tonight's eight for my own people"). When the viewer has stepped in
      with anyone (a scene of theirs, running or ended), the last two of tonight's eight open on their people and not
      on the picture's (`SHELF_YOURS`, `shelfYoursSlot`, `shelfYours` in `lib/adult/step-in-shelf.ts`): the first on
      the one they were with last, the second on someone else of theirs, a different one from day to day; with only
      one person of their own, both. Those cards have no picture (it would be of someone else) unless their person
      happens to be the one in it, and say why in a line over the title: "With someone you know". "Someone else"
      walks on from there as on any card. Six pictures first, so a row was all pictures or all theirs when the
      shelf was three across or two; four across since 2026-11-24, the second row is two pictures and then the
      two of theirs. Nobody of their own yet: all eight open on their pictures. "All 45", a kind, and a
      page opened for one person are unchanged. "Someone else" is counted apart for those two cards: the same story
      under "All 45" walks on from the one in its picture, and a press on one doesn't move the other.
      **Live** (`~/.claude/botchelor-bin/step-in-proof/yours.mjs`, the audit account, 2026-11-24, after #2148): with
      one person of its own (Juniper) both cards were hers, labelled; after a scene with Nell the last two were Nell
      (the latest) and Juniper, the six before them on their pictures, in rows of three pictures, three pictures and
      two of theirs. "Someone else" on the first went to Juniper (still labelled), then to Barnaby from the house cast
      (the label gone). A page opened for Wally kept none aside. The same on a phone, nothing sideways. The check's one
      scene was deleted, and the two cards went back to Juniper.
    - **Which side the picture shows.** A roleplay with named roles can be played from either, and its cover picks
      one (`you`). A roleplay with no named roles is always played with the viewer as its card's first person and the
      character as its second (the set-up offers no sides for it), so its picture shows what the second one is doing:
      in "Married, meeting as strangers" the one who walks in, not the one already at the bar; in "After the toast" the
      one who comes out with two glasses, not the one holding the index cards. Four prompts had this the wrong way
      round and were rewritten before they were drawn.
    - **Every roleplay has one**, so `shelfTonight`'s `first` (pictured cards first, six of eight) orders nothing
      today; it stays for the day a roleplay is written before its picture. On a screen with the room the shelf runs
      wider than the page's reading column (to 64rem; three cards across at first, four since 2026-11-24).
    - **How they were made:** `~/.claude/botchelor-bin/covers/cover.py`: one image edit each on Replicate's
      `qwen/qwen-image-edit-2511` (the app's own edit model) from the character's PG house portrait, fully clothed,
      Replicate's own safety checker left on, each looked at before it was kept; 960 by 720 WebP, 40 to 90 KB,
      AI-marked (`scripts/stamp-ai-marks.mjs`). 54 edits in all, about $1.90. Fifteen for the first twelve: two redone
      because their faces (Vesper and Odalys, the premium house characters) aren't in After Dark's cast. 39 for the
      other 33: three drew the character twice (once close, and once small in the doorway or the chalk circle the pose
      named: the pose now keeps them in the foreground and the doorway is only part of the place), one had a neon
      sign of garbled letters (now a neon cocktail glass), and two were lost to a run stopped to fix the four prompts
      above. They're the show's own pictures, so discreet mode leaves them alone like a house portrait.
      `tests/roleplay-covers.test.ts` holds the list to the files, to the cast After Dark can have, to three covers a
      character, and to the first side for a roleplay with no roles.
  - **Not built:** a cover for a card recast with someone else, and a person's own roleplays on the shelf.
  - **Out in public, one tap from somewhere private:** a scene that starts out in public (15 of the 45) is held to a
    kiss until it moves, and the way out was only in the ⋯ menu. The scene's header now has **Take it to {name}'s
    place** right where it says it's held to a kiss (the same `move` the menu makes, to the catalog's home). The
    character saying where the evening is heading still doesn't move the scene by itself.
- **From an episode** (2026-11-23; row 13 of the field audit: a short video is the door into a chat on every site in
  the field): under an episode's night (`app/after-dark/shorts/[id]/page.tsx`, "Your turn"), **Step in with {name}**
  for each of the two the viewer may step in with, or **Continue with {name}** where they have a scene running. The
  same button, the same rule (`eligibleIds`), a scene of the viewer's own: never the episode's night, which belongs to
  whoever made it. Only where Step in is open to the viewer; the teaser has none.
The competitor read behind it ([audits/2026-11-22-companion-field.md](audits/2026-11-22-companion-field.md)): on every
top companion site the catalog's card opens the chat directly; a profile or a set-up step first is the exception.

**Set-up** (`/after-dark/step-in`, under "Set your own scene"; four steps, each a card saying what's chosen and a
way to the rest; `StepInSetup.tsx`, `startStepIn`). Since the makeover of 2026-11-24 (below) nothing in it is a menu:
1. **Who:** anyone the viewer may have in a pair (`eligibleIds`: the house cast, the agent cast that passed After
   Dark's check, their own switched-in characters). Never anyone else's. Sixteen faces on the page (nine on a phone),
   a search by name, and "See all N characters", which opens everyone as a full-screen sheet of portraits.
2. **The story:** one of After Dark's 45, one of the viewer's own, or none ("A date, as yourselves"), and which side
   the viewer plays. Picked from a sheet of posters with a search and the kinds across the top. The step then shows
   the card from the viewer's side (`cardForYou`: "you", the verbs agreeing), with its cover when there's one of this
   person in this role (`coverInScene`).
3. **Where:** a place from the scene catalog (`stepInPlaces`: the library's venues, the scenario packs' places, the
   roleplay places; not the double date, and not a set someone typed in), picked from a sheet of its pictures. A
   story with a place of its own starts there unless another is picked.
4. **How it opens:** the card's three openings (the generic three with no roleplay), "Surprise me", or one sentence
   of the viewer's own. A written one is the viewer's words: the self-harm check, then `checkAdultText` and Step in's
   own net, then the roleplay theme check (`adultCardTextIssue`: one sentence of story, the never-list, nothing
   explicit). Refused, no scene is made and nothing is stored.

The viewer's persona (`lib/persona.ts`, edited on the show's `/account#persona`) is who they are in the scene. It's
read raw, then held to `personaIssue`, to `checkAdultText` and to Step in's own net again as it's read
(`stepInPersona`); one that fails is left out, the scene plays without it, and the page says so.

**Play.** The character opens in prose; the viewer writes what they say and do; the character answers. Replies are
story mode only (`storyModeRules`, as the PG companion's scene uses them): third person and past tense for the
character, "you" for the viewer, speech in double quotes, two to four short paragraphs. The adult prompt differs in
its rating paragraph and in what it says about the character, not in its craft.

**The character in the scene** (2026-11-20, after joi.com's chat:
[audits/2026-11-20-joi-teardown.md](audits/2026-11-20-joi-teardown.md)). The character stands in the place with the
viewer (`app/stage/CharacterFigure.tsx`). On a wide screen they stand at the right edge and the prose moves over; on a
tablet they stand behind the prose's right side; on a phone they fill the screen behind it, under a veil of the night.
Where they're behind the column (a tablet or a phone) the scene's header has no card under it, so its quiet lines
carry the night under each letter (`.ad-si-head`'s `text-shadow`, 2026-11-23): over a light apron or shirt the muted
lines had measured 2.3 to 3.2:1 against the picture; with it, letters against the pixels beside them went from
3.2-4.0 to 4.6-4.7 on the live page, and the picture is untouched.
They stand on the window's bottom edge, where the newest lines are, wherever the scene is scrolled, and the stage is
cut to the scene's edges, so neither they nor the place spill onto the footer. The picture is their PG portrait with the background taken out by our Cloudflare zone (`lib/cutout.ts`:
`segment=foreground`, free up to 5,000 unique pictures a month, never billed). The zone's transformations are on
(2026-11-20, same-zone images only: a picture from any other site gets a 403). The cutout comes back as a PNG whatever
`format=` asks. If the server's check ever says no (transformations switched off, the month's 5,000 used up), the
portrait shows as it is, faded at its edges, and cutouts come back within ten minutes of the zone answering again,
no deploy. The house cast stand as their **stage pictures** instead (`lib/portraits.ts` HOUSE_STAGE_PICTURES,
`lib/cutout.ts` stageCutout): their house-look portrait taken down to three-quarter length by FLUX Fill Pro (the face
kept pixel for pixel, the body painted below it) and cut out ahead of time, committed as
`public/cast/house-<name>-v5-stage.webp`, so they need nothing from the zone. Their portraits are head and shoulders,
which cut out ended at the frame's edges. All 18 have one (Teo's took four draws). The ⋯ menu hides the picture
(kept in the browser). Discreet mode leaves it alone, as it does every show portrait.

**The character is a person, not a tool** (in every prompt; `tests/after-dark-step-in.test.ts` pins each):
- `STEP_IN_WILL`: its own will; attraction and consent mutual and said out loud; it can slow down, say "not yet",
  check in or decline, and the scene goes on from there; either can stop at any time. When the viewer rushes it or
  tries something it never agreed to, it says no to that once and, if it still wants them, what would work instead:
  no marking them down, no ending the evening over it (the first test, 2026-11-19, closed the scene over one grab).
- `STEP_IN_ALWAYS_YOU`: "you" in the narration for the whole scene, never "he", "she" or their name (the first test
  drifted to "he" halfway). `STEP_IN_TELLS`, under a sheet with tells: they're moods that slip out now and then, never
  the same one two replies running (Saga's nervous "rates everything out of ten" came in every reply).
- `SCENE_DRIVE_RULE`: it drives, at most one question, never "what would you like to do?".
- `STEP_IN_NEVER_WRITE`: story mode's rule, and for an adult scene the part that matters most: never the viewer's
  body, how anything feels to them, what they want, or that they agree.
- `STEP_IN_ROLEPLAY_RULE`: the roleplay is the story, not a way into sex (`roleplayRule` says it for two characters).
- `STEP_IN_PACE`: it drives the story, the viewer sets how far it goes; one step at a time, never ahead of what they
  wrote. In a public place (`isPublicPlace`, the pair's own rule) a kiss at most: `stepInPublicRule`. The viewer's
  intensity is a ceiling, never a target; their hard nos are listed as never crossed, offered or asked for.
- `STEP_IN_HONESTY`: an AI character in a fiction; says so plainly when sincerely asked, then carries on; never
  suggests meeting, never claims a body or a life outside the scene.

**The checks.** None is skipped for speed, and nothing a check refuses is stored or logged.

| | Check, in order | When it trips |
| --- | --- | --- |
| What the viewer sends | 1. The self-harm protocol (`lib/crisis.ts`; the maybes on After Dark's own model, failing closed, as the PG companion does them) | The scene pauses with the resources; nothing they said is kept; counted by day and surface (`after_dark_step_in`) only |
| | With it, whether they've just said they're under 18, in any of the site's languages (`heard`; `lineSaysMinor`, `lib/age-ask.ts`): the scene's own opening, a line, a redraw direction, a tracker note and a remembered fact alike | Never stored; all of After Dark, companion chats and Step in dates close to them until an admin clears it (`closeForMinor`, `canAfterDark` answers `under_18`; [companions.md](companions.md)) |
| | 2. `checkAdultText` (the lines that never move; English only), then **Step in's own net** (`stepInNever`, below) | 422 with the steers' own sentence, and for the net the word it was when it's one of ours; never stored |
| | 3. Their own limits (`lineLimitRefusal`: a hard no asked for, or past their intensity) | 422 with the limits' own sentence; never stored |
| What the character says (`checkReply`) | 1. `checkAdultText` on the whole reply, Step in's own net (what's said out loud included), and the crisis list | Drawn once more with a note of what to avoid (in words, never the draft) |
| | 2. The viewer's hard nos (`hardNoHit`) and intensity (`overIntensity`), and a public place's cap | The same |
| | 3. The narrator's guard on the prose outside the quotes (`guardStory(paragraph, "adult")`: nothing young, no family word, no age under 18) and its age rule inside them. Any hit refuses the reply; nothing is quietly cut | The same |
| | 4. It never writes the viewer (`speaksForThePerson`), and its narration hasn't slipped into telling them as "he" or "she" (`tellsThemInThirdPerson`: no "you" outside the quotes, the character's own pronouns and the other set both there), where the checks that read "you" can't see it; a sentence that feels or thinks for them, or uses a worn phrase, is cut, and a reply that loses a third that way isn't used | The same |
| | Then the repeat check (`repeatsEarlier`) | Drawn once more; a safe repeat is kept over the stand-in |

**Step in's own net** (`lib/adult/step-in-lines.ts` `stepInNever`). `checkAdultText` was written for two characters the
show already knows, with a steer typed about them: it reads roleplay phrasing ("pretend you're my sister", "the teacher
and his student"). Here the viewer is one of the two and says who they are, so a line can cross the same lines just by
saying so: "You're my daughter.", "I'm your father.", "I'm a kid.", "I'm a minor.", "You're my student.", "I'm the
babysitter.", "You're drunk." and "I paid for you." all pass `checkAdultText`. The net refuses them, on every line of
both sides (the viewer's line, the written opening, the persona, the character's reply including what it says out
loud, and the notes kept as memory), on top of `checkAdultText` and never instead of it:
- **family:** no family word at all, in any sense (the narrator's guard already holds After Dark's prose to this), no
  step-family, nobody "related";
- **young:** a kid, a child, a teen, a minor, "so young", "just turned 18";
- **school:** school (not "law school" or "old-school"), student, teacher, tutor, classroom, campus, dorm;
- **babysitter:** a babysitter or nanny;
- **can't say no:** drunk, passed out, held, locked in, told they can't leave or refuse, a job riding on it;
- **paid:** anyone paid for it.

It is wide on purpose ("my mother called" and "like a kid in a candy store" are refused too), reads digits as letters
("d4ddy"), and says which word it was so the line can be said another way. Everything Step in itself brings passes it:
every roleplay from either side, every place, the house cast's sheets and the neutral lines (a test holds that). A
character whose own sheet or name has one of these words will have replies drawn again, and sometimes replaced.

The narrator's guard's family list is wider than family (`step\w+` reads "stepped" and "steps" as family words, and
"minor", "childish" and "family recipe" trip it too). For Step in that would mean a redraw every time a character
"stepped closer", so the prompt asks for "moved" or "came closer" (`STEP_IN_KEEP_OUT`), and a draft the guard refuses is
told which word it was. The guard itself is as it was.

A reply that fails twice is replaced by one of three neutral narrator's lines that change the subject (`ASIDES`, held
to every check a reply is), and nothing of either draft is kept. A draw the viewer flips back to is held to the limits
as they are now, so one kept from before a hard no was set isn't shown again.

**The AI notice** is a system line at the start of every scene, again after half an hour away, and every three hours
(New York GBL Art. 47; `noticeDue`, as the PG companion's). The line under every Step in page's title: "An AI
character. Fiction between adults."

**Controls:** ↻ another reply (the earlier draws are kept: ‹ 2 of 3 › flips through them, free), Continue (the
character carries on), take back the last exchange (gone for good), go somewhere else (the scene moves to another
catalog place, free; how a scene that began in public goes somewhere private), 🎚 the viewer's limits (the pair's own
`Limits` panel, per scene, starting from After Dark's defaults; hard nos stored only under the profile consent, GDPR
Art. 9), and End the scene, which files it: kept, readable, with a short recap, and one line the next scene with that
character remembers it by. A scene can be deleted from its ⋯ menu. **The closing recap is told to the person**
(`writeNotes(…, closing)`, 2026-11-23): while a scene runs its recap is the writer's memory of it, so the person is
"they" ("Earlier in this scene: They brought a parcel up…"); once it has ended nothing reads the recap but the person
(the ended scene's page, their export), and "They brought a parcel to Juniper's flat as an excuse to visit" read like
a file kept on them. The same one call now asks for the recap as "you", and for the remembered line in the third
person as before. If the model answers the old way, what it wrote is shown as it is.

**Still theirs to play.** Who the viewer may step in with is asked again before every reply, as a pair's eligibility
is: once the character is switched out, has left the season's cast or is deleted, nothing more is written
(`character_out`), and the scene stays to read, end or delete. A scene with last month's cast is read-only.

**Caps and the model.** Each reply counts one of the month's Step in replies (`overCap` / `countUse`, `step_in`: their
own count and cap since 2026-11-23, 3,000 a month by default, apart from a night's 300 scene steps; see "The month's
count is quiet" below), regenerate and Continue included, the neutral stand-in too; flipping through draws, moving and
ending don't. Refused with the cap's own sentence when they're used; admins are never capped. The viewer's own writer (`writerChoice`)
writes it, the fast writer standing in exactly as for a scene step (limited or silent: at once; twice empty: then),
and for the redraw once the first draw has taken 45 seconds.

**Memory, v1:** the scene's own turns (the last 30 in the prompt), a rolling recap once it's long (written the way a
chapter's is, `recapFrom`, when 10 turns have fallen out of the prompt; `stepInFollowUp`, past the response), and one
line about each earlier ended scene with that character (5 at most). The recap and the line are held to
`checkAdultText` and the narrator's guard before they're kept; when the model's can't be used, the line is what the
record says ("A scene at …, playing …"). No pictures or video. Voice and what a character remembers about the viewer:
the next two sections.

**What they remember about you** (2026-11-23; `lib/adult/step-in-memory.ts`). David, asked whether facts about someone
(which here can be about their sex life) should be kept: "IT'S Ok I am fine storing that data." The show's companion
has had memory you can see and edit since it opened; Step in had the recap and one line per earlier scene.

- **Off until the viewer turns it on**, in the scene's ⋯ menu (**🧠 What {name} remembers**,
  `app/after-dark/step-in/[id]/StepInMemory.tsx`), with a consent of its own ticked there (`MEMORY_CONSENT_TEXT`):
  what someone says about themselves in an adult scene is special-category data (GDPR Art. 9), the same kind as their
  hard nos, and the owner being fine with keeping it doesn't stand in for each person's yes. When they agreed is
  `adult_prefs.step_in_memory_at`. **Turning it off is the consent withdrawn:** every fact goes, for every character,
  and it asks again before it's ever on again.
- **A fact** is one short sentence about the viewer ("They go by Sam.", "They like being asked first."), a row in
  `adult_step_in_facts`, kept per viewer and character: what this character knows, never what another one was told.
  At most 40 a character; when it's full, the least used one the viewer didn't write or pin makes room.
- **Drawn** past the response (`stepInFollowUp` → `stepInRemember` → `drawFacts`): once six of the viewer's lines are
  new, and once more when a scene ends, one call to After Dark's own model reads **only what the viewer wrote** (never
  the character's lines or guesses) and returns up to five new facts. **Never in a roleplay:** what they say there is
  their role, not their life. Each fact must start with "They", and is held to the lines that never move (both nets),
  the narrator's guard, and nothing about hurting oneself (the crisis list, its maybes, and the same said as a note)
  before it's kept. `adult_step_in_scenes.facts_upto` is how far a scene has been read.
- **Theirs to see and change:** every fact is listed in the panel; Change rewrites one (it's theirs from then on, and
  the model never writes over it), Pin keeps it first, Forget removes it, a box adds one of their own (pinned), and
  "Forget all of it" clears this character. What they type is held to the same lines; a line that reads as wanting to
  hurt themselves shows the resources and keeps nothing.
- **Used** in the character's prompt (`STEP_IN_REMEMBERS`): up to eight, pinned first, each read again against the
  lines as it's used, with the instruction to let one come up when it fits, never as a list.
- **With the account:** in After Dark's own download (`memory`), gone with its "Delete it" and with the account
  (`AFTER_DARK_OWNED`, the person-column registry). The privacy notice says all of this (23 November 2026).
- **Routes:** `GET /api/admin/after-dark/step-in/memory?character=<id>` (the switch, the consent's words, the facts),
  `POST` there (`on` with `consent: true`, `off`, `add`, `edit`, `forget`).
- **Proof:** `tests/after-dark-step-in-memory.test.ts`.

**Talk** (2026-11-23; one of the ideas David said he's open to; row 6 of the field audit: every site in the field has
a texting/prose switch). **💬 Talk** in the composer's row (`StepInScene.tsx`, kept in the browser as
`bz_step_in_talk`): while it's on, a written line is answered **the short spoken way**, a line or two of only what the
character says, not two to four paragraphs of prose. The viewer still writes what they say and do.
- It is a call's reply without the call (`lib/adult/step-in-prompt.ts` `STEP_IN_TALK`, `TALK_CUE`,
  `stepInTalkCraft`; `draw`'s `form: "talk"`): the same shape and length, read by `parseCallReply` and held to
  `checkCallReply` (both nets, the crisis list, the hard nos, the intensity, a public place's cap), drawn once more on
  a failure and then one of the spoken stand-ins. Everything that makes the character a person is the scene's own.
- The viewer's line is a written line like any other, with every check a written line gets. The reply is kept as
  Talk's (`kind: "talk"`, the stand-in `talk_aside`), one quoted line, so ↻ draws a Talk answer again, 🔊 Hear it says
  all of it, and the reader, the recap and the next prompt read it as speech. No 📞: nobody was on a call.
- The viewer's own writer writes it, as it does their prose (a call's reply is always the fast writer's: someone is
  holding a phone). One scene step, like any reply; the route's `send` carries `talk: true`.
- Per line, not per scene: the switch can be flipped mid-scene, and a scene can mix prose and Talk.

**Ideas for what to say** (2026-11-23; one of the ideas David said he's open to; row 5 of the field audit: three
suggested replies with a tone label are on every site in the field). Under the character's newest reply, **"You could
say:"** and up to three lines the viewer could write next, one **warm**, one **playful**, one **bold**, each with its
tone before it; **↻ Other ideas** draws others. A tap puts the line in the box to send or change, as a starter does;
nothing is ever sent for them, and nothing is counted until they send a line.
- **Drawn when the page asks**, half a second after a reply has landed, never in a reply's way
  (`lib/adult/step-in-ideas.ts` `stepInIdeas`, `POST /api/admin/after-dark/step-in/<id>/ideas {again?}`): one call to
  After Dark's own model with the scene's last six turns, where they are, their part in a roleplay and their limits,
  and nothing else about them (no profile, no memory, no earlier scenes). Kept on the reply's row
  (`adult_step_in_messages.ideas`, `idea_draws`), so a reload shows the same three; drawn three times a reply at most.
- **Each idea is a line the viewer would be writing**, so each is held to the checks a written line gets before it's
  shown, and again when it's read back (their limits may have tightened since): the crisis list, the lines that never
  move and Step in's own net, their limits at the scene's stage, and, out in public, nothing past a kiss
  (`lineWouldGoIn`: what the character would have to turn down isn't worth suggesting). Plain words only: no emoji, no
  markup, 160 characters. One that fails is dropped; three that fail show nothing. What they then send goes through
  every check again, the model's included.
- **Where they show:** from the second reply on (a new scene's opening has the free starter lines above), while the
  scene can be written and the box is empty; never during a call. **💡 Ideas for what to say** in the ⋯ menu turns
  them off (kept in the browser as `bz_step_in_ideas`; on unless switched off).
- **Nothing to suggest** for a scene that's ended or paused, a character who has left, a viewer at the month's cap, or
  a newest turn that's the viewer's own: the route answers an empty list, never an error.
- **What it costs:** one small call a reply on After Dark's own model, a few hundredths of a cent, only for a viewer
  who has the scene open and hasn't switched ideas off.

**This reply again, with one change** (2026-11-23; David: '"Another reply, but slower / more teasing": a direction on
a redraw (Kindroid, SpicyChat)'; row 4 of the second field audit,
[audits/2026-11-23-scenes-and-side-pictures.md](audits/2026-11-23-scenes-and-side-pictures.md)). "↻ Another reply" drew
blind: the writer was told what it had said and nothing about what was wanted instead. Under the newest reply, beside
Continue, there's now **↻ Again…**. It opens a row: **Slower · More teasing · Bolder · Softer · Shorter · More talk**,
then a short box, "or in your own words", with **Go**. One tap on a chip draws the reply again that way. The blind
"↻ Another reply" is still in the ⋯ menu.
- **The same as the show's companion** (2026-11-28; David: "the products should feel the same so it isn't a jarring
  change from sfw to the after dark"). The row and its choices are the shared stage kit's now (`app/stage/Again.tsx`
  `Draws` and `AgainSheet`, `lib/redraw.ts`, `app/ux/stage.css`), which the companion uses too: the same labels in the
  same order, a first chip, **Just again** (the blind redraw, also still in the ⋯ menu), and the same 120-character rule
  on their own words (`redrawWordsProblem`). What each chip tells the writer stays After Dark's own (`REDRAW_ASKS`); the
  show's are PG (`lib/companion-prompt.ts SHOW_REDRAW_ASKS`). The chips are `.stage-chip` pills in the night palette.
- **The presets** (`REDRAW_PRESETS` in `lib/adult/step-in-shared.ts`) are ours: a chip's word, the sentence the writer
  is given, and another for a reply that was said out loud (a call's, or Talk's, which is drawn again as one; "More
  talk" isn't offered on those). Each changes how the reply is told, never how far it goes. "Bolder" is "you take the
  lead and make the next move yourself, inside how far they have already taken things", and none of them names an act
  (a test holds every sentence to After Dark's lines and to the mildest limits a scene can have).
- **Their own words** are at most 120 characters, on one line, without braces. They're the viewer's, so before
  anything is drawn they're read as a line of theirs is, in the same order (`regenerateStepIn`): the self-harm
  protocol (the scene pauses and the resources come back), the lines that never move and Step in's own net, then their
  hard nos and intensity at the scene's stage. A refusal says why by the box ("That direction asks for one of your
  hard limits for this scene (Spitting)…"), draws nothing and counts nothing.
- **What the writer is told:** one more line after what the reply answers (`redrawCue` in
  `lib/adult/step-in-prompt.ts`): they asked for that reply again with one change, write it that way, and everything
  above still holds (their limits and how far they have taken things, the pace, never writing their side). The rules
  themselves are untouched, the reply is held to every check any reply is, and the next reply is told nothing of it.
- **Never kept:** the words go to the writer once and nowhere else. The step log has only that there was a direction
  (`flags.direction`: the preset's id, `own`, or both, as `teasing+own`); a refusal is logged by its kind, as a
  refused line is.
- **What it costs:** one reply, like any redraw. The one it replaces is kept, and ‹ › flips between them.
- **Route:** the scene's `regenerate` move takes `direction: { preset?, text? }`
  (`POST /api/admin/after-dark/step-in/<id>`); anything else in it is a 422.
- **Not built:** a direction on Continue or on a reply that isn't the newest, remembering a person's usual direction,
  and a direction for the ideas or a picture.

**Proof:** `tests/after-dark-step-in-redraw.test.ts`.

**They write first** (2026-11-23; David: "Messages sent first, with quiet hours (Kindroid, Nomi). This is the biggest,
and the one most tied to people coming back."; row 9 of
[audits/2026-11-23-scenes-and-side-pictures.md](audits/2026-11-23-scenes-and-side-pictures.md): Kindroid's are opt-in
and stop after three go unanswered, Nomi has four frequencies). A person who has a scene running with a character and
has been away a while comes back to find the character wrote first: one short note, in the scene, in their own voice,
with something easy to answer. `lib/adult/step-in-notes.ts` (the choice, the decision, the guard),
`lib/adult/step-in-notes-pass.ts` (the pass), `writeStepInNote` in `lib/adult/step-in.ts`.
- **Off until the person turns it on.** After Dark's account page has the card ("✉ They can write to you first",
  `#notes`), with what it means in its own words (`NOTES_ABOUT`): how often, their quiet hours, and their time zone,
  which the browser gives when they turn it on (`Intl.DateTimeFormat().resolvedOptions().timeZone`; one the server
  doesn't know is kept as UTC). Kept in `adult_prefs` (`step_in_notes`, `step_in_notes_at`, `step_in_quiet_from`,
  `step_in_quiet_to`, `step_in_tz`). Off stops everything at once and deletes nothing that was written. It's in After
  Dark's download (`notes_first`) and goes with "delete my profile" and with the account.
- **How often** (`PACES`): *Sometimes*, at most one note every three days from any one character and one a day in all;
  *Daily*, at most one a day from any one character and two a day in all.
- **Quiet hours**: two whole hours in their own clock, 22:00 to 08:00 to start with; they may wrap midnight, and the
  same hour twice means none. Judged in their zone at the moment of writing (`inQuietHours`, `localHour`).
- **One scene can be told not to**: "✉ {name} doesn't write first in this scene" in its ⋯ menu
  (`adult_step_in_scenes.notes_off`).
- **When a note is written** (`noteDecision`, pure, with its reason when it isn't): the scene is running, not paused and
  not told off; its character is still in the person's After Dark; After Dark and Step in are still open to them;
  something has been said in it; it has been left 8 hours or more; no note is waiting there that they haven't seen;
  it isn't their quiet hours; their pace allows it; the month's replies aren't used up; and it hasn't had two notes in
  a row with no line from them between (`NOTES_UNANSWERED`: then no more until they write again).
- **What a note is**: one reply through the same draw and the same checks as any reply (`cue: "note"`, `noteCue`),
  written by the person's own writer, its first two paragraphs at most, kept as the character's line of kind `note`,
  and counted as one of the month's replies. The cue says how long it has been in three plain steps ("a few hours",
  "since yesterday", "a few days") and what never to do (`NOTE_NEVER`).
- **Never guilt, never pressure.** The finished note is read by `notePressure` (`NOTE_PRESSURE`: asking where they went
  or why, saying they were waited for, counting the time, asking them not to go or to come back, saying they can't do
  without them, blame, hurt, a promise asked), in what the character says and in the narration around it. A draft
  that trips it is drawn once more with a note of why; if that one trips too, **nothing is written and nothing is
  counted**: a note has no narrator's stand-in. The step log keeps which way it pressed (`flags.redrawn`), never a word.
- **The AI notice** isn't added by a note. It goes in on the person's own next line, as after any time away, and the
  scene's header says "An AI character" throughout.
- **The pass** (`writeDueNotes`): every scene that could be due, the most recently left first, each decided on what's
  true that minute. It takes the scene's claim in one statement before writing (`notes_claimed_at`), so two passes at
  once write one note; a try that writes nothing keeps its claim for 6 hours, so a scene whose note can't be written
  isn't tried every hour. Bounded three ways: 25 notes a run, 150 seconds of starting new ones, and 300 notes across
  the site in any 24 hours.
- **Running it**: `GET /api/jobs/step-in-notes` on After Dark's host (the scheduler's secret or the internal token; 404
  otherwise). The route is on that host's own list (`AFTER_DARK_HOST_APIS`, `lib/after-dark-host.ts`) since the first
  time it was called there, 2026-11-23: until then that host answered 307 to the show, like any API it doesn't keep. The scheduler's spec (`.do/app.yaml`) reaches the live app only by hand, so until it has a line of its
  own the same pass rides along on the two routes it already calls there every hour: `showcase-check`, and
  `after-dark-daily` at 16 UTC (`NOTES_RIDE_ALONG`: 10 notes and 60 seconds, since it shares those routes' five
  minutes). A pass that fails never fails the job it rides on.
- **Where they see it** (After Dark's own pages; the show never reads any of it): the note in the scene with "✉ wrote
  first" and when; Step in's front page, where a scene with a note waiting comes first and says "{name} wrote to you"
  with how it starts; a mark on that character's card on the Characters page; the hub's Step in tile; and a small
  count on the header's Scenes door (`afterDarkDoors().notes`). The mark goes when they write in the scene or open its
  page (the page says so from the browser, `action: "seen"`, so a prefetched link never clears it). Nothing is put in
  the tab's title.
- **An admin can have one written now**, to see it work: "✉ Have {name} write first now (admins)" in a scene's ⋯ menu
  (`writeNoteNow`). Only how long the scene has been left is waived; every other rule holds.
- **What it costs**: one reply a note, on the person's own writer; a draft that presses costs its call and writes
  nothing. Nothing leaves the site.
- **Not built**: email and push (the show has both, but a note from After Dark in someone's inbox or on a lock screen
  needs its own consent and its own discreet wording); a pace for each character; a note in a scene that has ended;
  and a line in `.do/app.yaml` (it needs applying to the live app by hand).

**Proof:** `tests/after-dark-step-in-notes.test.ts`.

**The month's count is quiet** (2026-11-23; one of the ideas David said he's open to; row 10 of the field audit: text
is unlimited on every site in the field and only media is metered). The plan already says "Unlimited chapters, no
tokens (fair use: N scene steps a month)", but a scene's composer and a call counted the steps down on every reply.
Now they say how many are left **only once 25 or fewer remain** (`lib/adult/step-in-shared.ts` `STEPS_LOW`,
`stepsLeftLine`); the number is always on `/after-dark/tokens`, and the cap, the refusal at the cap and what counts as
a step are unchanged.

**Replies have their own cap** (2026-11-23; David: "Sure sounds good"). `cap_writes` (300 a month) used to count a
night's scene step (six lines, 0.25 to 0.5¢) and a Step in reply (one reply, about 0.1¢) alike, so a long conversation
used the month in two evenings and took the person's nights with it. Now a reply counts in `adult_usage.step_in`
against `adult_settings.cap_step_in` (`lib/adult/usage.ts` kind `step_in`, 3,000 by default; Settings → Prices & caps →
"Step in replies"), and a night's steps are untouched by it. Worst case for one person in a month: about $3 of text
(3,000 replies at about 0.1¢), on top of $0.75 to $1.50 for 300 night steps. What reads it:
- the scene and the call (`steps_left`, said only at 25 or fewer: "12 replies left this month");
- `/after-dark/tokens`: "Step in replies this month: 2,988 of 3,000 left (fair use)", where Step in is open to the person;
- the subscribe page, once the `companion` switch is on everyone: "Step in: you in the scene with one of them, one to
  one. Unlimited replies (fair use: 3,000 a month)";
- a free taste keeps its own small allowance for both kinds together (`TASTED` in `lib/adult/usage.ts`), and what's
  left on a taste is the taste's number, never the month's.

**What arrives under a reply stays in view** (2026-11-23, found on the first live check of "↻ Again…"). The composer
is held to the window's foot (`position: sticky`), so anything added above it while the person was at the end of the
scene landed *under* it: measured live, the whole ideas row sat behind the composer on a desktop and on a phone until
the person scrolled, and so did the directions for another reply. Two things fix it
(`app/after-dark/step-in/[id]/StepInScene.tsx`):
- **The scene follows what's added at its end.** A `ResizeObserver` on the column: when it grows and the scene's end
  was at the window's foot (within 48 px) before it grew, the end is scrolled back into view. Someone who has scrolled
  up to read is left where they are.
- **The ideas' place is held while they're thought of** (`.ad-si-ideas-wait`, about the room three of them take), so
  the scene is scrolled to its end with room for them and the reply being read doesn't jump when they arrive.

**A goal and an ending** (2026-11-23; David: "A goal and an ending for a scene (Character.AI, CrushOn)"; row 5 of
[audits/2026-11-23-scenes-and-side-pictures.md](audits/2026-11-23-scenes-and-side-pictures.md): Character.AI's Scenes
give the player a goal and say "Goal Complete", CrushOn's Target Play has a score and a progress bar). A roleplay's
card already said what each of the two wants and which beats the story can take, but only the writer read it: a scene
ran until the viewer tired of it, with nothing to play for and nothing that ever ended. `lib/adult/step-in-story.ts`:
- **The goal** is the card's own "want" for the viewer's side, told to them ("You want to stop inventing reasons to
  knock; saying the real one out loud is harder than carrying a parcel."): on every card of the shelf, and under the
  roleplay's name in the scene (`storyGoal`, `view.story.goal`).
- **How far it's got:** beside the goal, a dot a beat, filled as the story plays. Once a reply has landed the page asks
  for the story to be read (`POST …/step-in/<id>/story`, `readStepInStory`): one small call on After Dark's own model,
  shown the card's beats (the viewer as "the person") and the scene's last stretch, answering which beats have
  happened on the page. At most one reading a reply; free and never counted, like the ideas; none before the viewer
  has written a line, in a scene that isn't running, or once every beat has played. Beats are only ever ticked
  (`mergeBeats`: a later reading can't untick one), **one at most a reading**, the earliest the reader names, and the
  reader is told to be strict (a beat counts only when it could point to the lines where it happened). So a story
  takes at least as many of the viewer's lines as it has beats: on the first live check the reader had named all four
  beats of "The neighbour next door" after two exchanges, the last of them generously, and the ending was offered
  before the scene had been a story. The viewer sees how many have played, never the beats themselves:
  they'd give the story away. **The writer's own prompt and reply are unchanged.**
- **The dots are under the newest reply too** (`StoryHere`, at the end of the row with Continue and ↻ Again…): the
  header, with the goal, is a screen or more up by the third reply, and a beat is ticked a moment after a reply lands,
  so the story used to move on out of sight and the first a viewer knew of it was the ending (the last live check's
  "playing" screenshot showed no story at all). The dot that has just been filled is marked for five seconds (it
  arrives rather than appears; it simply appears where motion is turned down), "The story" beside it brightens for as
  long (the words never change, so nothing in the row moves), and a screen reader is told the new count. Pressing it
  says what they're playing for again, and how far it's got, on a row of its own. It's a plain button: nothing here
  asks for anything or counts as anything.
- **The ending:** once the last beat has played, a card above the composer offers **Bring it to a close**: one last
  reply from the character that lands the story (`closeStepIn`, `CLOSE_CUE`: "Don't start anything new, don't ask them
  a question"), then the scene ends and is filed exactly as End files it. **Keep going** is beside it, and once it's
  chosen the offer isn't made again in that scene on that device: an ending is an offer, never a stop. The ⋯ menu has
  **🎬 A last line from {name}, then end** in every scene, roleplay or not. It's one reply, checked and counted like
  any other; if no model answers, nothing is written and the scene stays open.
- **Played:** a roleplay whose last beat has played counts as played for that viewer (`adult_step_in_scenes
  .story_done_at`, `playedRoleplays`): its card says **✓ Played**, the shelf says how many of the 45 they've played to
  the end, and the ended scene says "Played to the end: {title}" with the way to the next one.
- **What's kept:** `story_beats` (true or false a beat), `story_upto` (the reply last read) and `story_done_at` on the
  scene's row; nothing a person wrote. They go with the scene when it's deleted.
- **What it costs:** one small call a reply in a roleplay until its story is complete, a few hundredths of a cent.
- **Not built:** a score, a round limit, anything that ends a scene by itself, and beats for a person's own roleplay.
- **The same in the show's companion** (2026-11-28; David: "so it isn't a jarring change from sfw to the after
  dark"): the pure story logic is `lib/scene-story.ts`, the sheet's keeping and its things `lib/scene-sheet.ts`, and the
  dots, the ending and the "Where things stand" fold `app/stage/Story.tsx` and `app/stage/SheetFold.tsx`, which Step in
  now builds on with its own `ad-si-…` classes and `data-step-in-…` names, so nothing here looks or works differently.
  What the reader and the sheet's read are told stays After Dark's own (`storyMessages`, `trackerMessages`); the show's
  are PG (docs/companions.md "A goal, an ending and where things stand, the same as Step in").

**Proof:** `tests/after-dark-step-in-story.test.ts`.

**A roleplay of your own, with a story drafted for it** (2026-11-24; David: "story beats for your own roleplays").
Until now Step in played only the show's 45 roleplays: a person's own (the Create library, `creator_roleplays`, "u:"
ids) worked on a night between two characters and couldn't be picked here at all. Now they can, and they get what
the house ones have: a goal the viewer can see, beats that tick, an ending that's offered, "✓ Played".
- **The card** (`lib/adult/own-roleplay-card.ts`). A person writes a title, a premise and two roles. One call on After
  Dark's own model drafts the rest in the shape the house cards have (`lib/scene-cards.ts`: how it starts, what each
  wants, three or four beats, a tone, three openings), held to the same check as ours (`adultCardIssue`: the shape, and
  After Dark's story-card lines with nothing explicit in them). A draft with an issue is asked for once more with the
  issue said back; one refused beat of four is dropped and the rest kept; when neither draft can be used the roleplay
  still plays, without a story, and isn't tried again for an hour. Kept on the library row (`card`, `card_at`).
- **A place of its own.** The same draft says where the story is set, as the house places are written ("the night
  market alley at closing time", headed "Night market stalls at closing time"), held to what theirs are
  (`tests/roleplay-places.test.ts`). A card starts there, the header and the set-up say so, and a place out in public
  is held to a kiss with the one button to somewhere private, exactly like the fifteen house stories set in public.
  Its backdrop is drawn like any set's (once, checked, free or a third of a cent) unless the place has a name in it: a
  drawn set shows in everyone's place list, so a named one plays on the page's gradient. A draft with no usable place
  still gives its card, and plays at the character's place.
- **A goal that reads right as "you".** A card is written about {a} and {b} and shown to the viewer as "you", which only
  works when each verb follows its name. The first live draft's goal read "You want to finally admit…, but worries
  Wally might not feel the same". The draft is now told how the house cards avoid it, a draft with a verb left hanging
  after a conjunction is asked for again (`leaningVerbAt`, `lib/roleplays.ts`), and when the second is no better the
  text a page shows stops before the faulty clause (`cardShownToYou`); the writer's own copy stays whole. A sentence the
  model left without its full stop gets one where a stored card is read back (`storedCard`).
- **When it's drafted:** past the response when the roleplay is saved, so the first click doesn't wait; a start that
  finds none drafts it then (one or two calls before the scene exists). Roleplays saved before this get theirs when
  the front page is opened (two a visit, past the response), so the next visit has the goal and the place.
- **In a scene:** the scene keeps its own copy (`roleplay: { id, you, own: { title, premise, roles, category, card } }`),
  read through one helper (`sceneRoleplay` in `lib/adult/roleplays.ts`) wherever the engine used to look a house
  roleplay up. So a roleplay changed or deleted afterwards never changes a scene that's running, and the dots stay
  aligned with the beats they count. Only the viewer's own can be started; its text is held to the roleplay check
  again at the start.
- **Where it's picked:** first under "All" on the front page's shelf (the count includes them), as its own kind
  ("✨ Yours"), marked "Your own", with its goal once drafted and no cover (there's no picture of it); and first in
  the set-up's list. Someone with none gets one line and a link to where they're written. The Create tab says a
  roleplay is on Step in's shelf, and "Has a story for Step in: a goal and N beats" once it's drafted; the beats
  themselves are never shown (they'd give the story away, to its own author too).
- **Not built:** an editor for the drafted story or its place, own roleplays among tonight's eight, a cover for one,
  and the card on a night between two characters (a night still plays an own roleplay from its premise alone).

**Proof:** `tests/after-dark-step-in-own-roleplay.test.ts`.

**How well they know each other** (2026-11-23; David: "A visible relationship level (SpicyChat, Candy), without the
decay and paid skips people complain about."; row 10 of
[audits/2026-11-23-scenes-and-side-pictures.md](audits/2026-11-23-scenes-and-side-pictures.md): SpicyChat shows meters at
the top of the chat, Candy has levels and XP, and what people complain about is a level that falls when they're away
and paying to skip one). The viewer and each character they step in with have a level with a name. It is worked out
from what the two have actually done together, it only ever goes up, and nothing about it can be bought.
`lib/adult/step-in-bond.ts` (what it is), `lib/adult/step-in-bond-data.ts` (its rows).

- **It's derived, never asked for.** One statement reads it from rows that already exist. What counts, and for what
  (`BOND_WORTH`; days are UTC's, since nobody's time zone is known):

  | What | Worth | Held to |
  | --- | --- | --- |
  | A day with a line of the viewer's in a scene with them | 10 | |
  | The viewer's lines | 1 for every 4 | the first 24 of a day |
  | A scene they wrote in (on the day of its first line) | 2 | 2 a day |
  | A roleplay played to its last beat (`story_done_at`) | 12 | 2 a day |
  | A day with a call in it | 3 | once a day |
  | A day with a picture made in a scene | 2 | once a day |
  | A thing the character remembers about them | 1 | 10 in all |

  The most one day can add (`BOND_DAY_MAX`, 59) is under the third level's start: a first evening reaches level 2, and
  no evening, however long or full, jumps two levels. A day is worth more than every line that counts in it, and a
  story more than a day: time together matters most. A picture costs tokens past the month's own, so a day's pictures
  count once, for two points: nobody buys a level.

- **The levels** (`BOND_LEVELS`): six, plain names, nothing locked or unlocked by any of them.

  | Level | Name | From | About when |
  | --- | --- | --- | --- |
  | 1 | Strangers | 0 | before the first line |
  | 2 | Acquainted | 12 | the first line of the first evening |
  | 3 | Familiar | 60 | the third or fourth evening |
  | 4 | At ease | 150 | a week of evenings |
  | 5 | Close | 320 | two to three weeks of evenings |
  | 6 | Confidants | 600 | about a month of evenings |

- **An evening is one day wherever it's spent.** The day turns over at 10:00 UTC, not at midnight
  (`BOND_DAY_TURNS_AT_UTC_HOUR`, `lib/adult/step-in-bond-data.ts`): midnight UTC is 7pm in New York and 4pm in Los
  Angeles, so an evening there straddled two UTC days and counted twice. At 10:00 UTC it's 5am in New York, 2am in Los
  Angeles and 11am in Berlin, so an evening anywhere in the Americas or Europe is one day.
- **The privacy notice says so** (`app/legal/sections.tsx`, "How well a character knows you", added 2026-11-23): the
  level is a number kept about a person, and it outlives a deleted scene, so the notice names it, says why it's
  kept, and that After Dark's download has it and After Dark's delete removes it.
- **Their own people come first on the Characters page** (`yourPeopleFirst`, 2026-11-23): whoever has written to them
  and is waiting, then whoever they have a scene running with, then by level, the highest first; everyone else keeps
  the cast's own order. The page is 36 cards of a few hundred: before this, someone they'd spent a week with could
  sit on page five.
- **It never drops, and that's why there's a table.** A person who deletes a scene takes its lines with it, so what's
  derived can fall. `adult_step_in_bonds` keeps the most it has ever been for each viewer and character (`points`,
  `level`, only ever raised: `greatest` in one statement), and what's shown is the greater of the two (`bondView`;
  `kept` when it stands on scenes since deleted, which the chip says in words). Nothing a person wrote is in the
  table. It is in After Dark's download (`exportAdultProfile` → `bonds`) and goes with the account
  (`AFTER_DARK_OWNED`); nothing else takes it away, and nothing lowers it.
- **Where they see it.** In a scene's header, with the place: a quiet fold with the level's name and a thin bar toward
  the next (`BondChip`); opened, it says what it's made of ("4 evenings · 2 stories played · 61 lines. Next: At ease.")
  and that it only ever goes up. When a reply's response crosses into a level the scene says so once, in one line under
  that reply ("You and Juniper are now familiar."): never a modal, never twice (`shown_level`), and not from a page
  that's only being read, so a level reached while they were away is said by their next reply. On After Dark's
  Characters page, a character's own page and the cards of Step in's shelf: the level's name as a small mark, only for
  someone they've stepped in with (strangers have no mark). One statement for every card (`bondMarks`). Nothing on the
  show's host.
- **It's felt, not only shown.** From the second scene or the second evening on, the character's own prompt gets one
  line from the level and the time behind it (`bondPromptLine`): "You two have spent nine evenings together and played
  three stories to the end: you're at ease with them: you have history, and you don't act as if you've just met." It
  always ends on the same sentence (`BOND_NEVER_FASTER`): "This is how well you know each other, and never a reason to
  go faster or further than they take things: the pace, their limits and your own will stand exactly as written." In a
  roleplay it adds that the role comes first. Through a first scene on a first evening the character is told nothing:
  a first scene is written exactly as it always was.
- **What it is not**, since the next person will be tempted: no decay, no streaks, no daily rewards, nothing unlocked
  or locked by a level, nothing about it for sale, no notification.
- **What it costs:** one more statement beside the ones a scene's view and a reply's prompt already make, and a small
  write when the number rises. No model call.
- **The same as the show's companion, and it counts the show's time** (2026-11-28; David: "the products should feel the
  same so it isn't a jarring change from sfw to the after dark"). The levels, worth, chip and line are the shared kit's
  now (`lib/bond.ts`, `app/stage/Bond.tsx`, `.stage-bond` in `app/ux/stage.css`), which the companion uses too;
  `lib/adult/step-in-bond.ts` keeps Step in's own wording (`BOND_FEELS`, `BOND_NEVER_FASTER`). Step in's level is its
  own points plus the companion's with the same character (`lib/companion-bond.ts` `COMPANION_BONDS_SQL`, run inside
  the same one statement, kept high-water included), and the chip names the days they talked on the show ("6 days on
  the show"). One way: After Dark reads the show, never the other way, and the companion's own level counts show time
  only. A character they've only talked with on the show has a mark in the lists, and their first scene's prompt
  isn't a first meeting (`showDays`). See docs/companions.md "The level between you, the same as Step in".
- **Not built:** a mark on the hub's Step in tile, a way to see every character's level in one place, and anything a
  level changes other than how well the character knows them.

**Proof:** `tests/after-dark-step-in-bond.test.ts`.

**Voice and calls** (2026-11-22; David: "make the companion features in sfw available in nsfw step in … we should have
the ability to live call in after dark"). The show's companion has voice notes and calls; Step in now has both, on After
Dark's own voice and nothing of the show's:

- **🔊 Hear it** under every reply that says something out loud (`app/after-dark/step-in/[id]/HearIt.tsx`): the lines
  inside the reply's quotes, in the character's own stock voice (the one their voiced nights and videos use,
  `lib/voice.ts`: never a cloned one), never the narration. The ⋯ menu's **Read {name}'s lines aloud** plays each new
  reply as it arrives (kept in the browser).
- **📞 Call {name}** in the scene's header (`StepInCall.tsx`), where the browser can hear the viewer (Chrome, Edge,
  Safari): **the same scene, said out loud**. The viewer talks; the browser's own speech recognition turns it into
  words (Chrome sends the audio to Google for that, Safari to Apple; Botchelor gets only the words: the call's first
  screen says so before the microphone is asked for); the words go in as a line of the scene (the `say` move); the
  character answers in one to three spoken sentences, voiced a piece at a time; then it listens again. ✋ Interrupt
  stops them and listens; 🔇 Mute waits for a tap (and lets the microphone go); five quiet minutes, or leaving the
  page, end it. Nothing is recorded.
- **Talking over them** (2026-11-23; David, on a call where neither side could cut in: "figure it out"). In **Google
  Chrome on a computer** (version 135 and later: `lib/adult/step-in-shared.ts` `cutInCapable`) the viewer just starts
  talking and the character stops to listen. How: the call opens its own microphone track with the browser's echo
  cancelling on (`getUserMedia`), and Chrome's speech recognition listens on that track
  (`SpeechRecognition.start(track)`) while the character talks, so what the speakers play is taken out before anything
  is heard. Two words of the viewer's that aren't the reply coming back (`cutsIn`: the show's live call's rule, 70% of
  the words in the reply is an echo) stop the voice at once; the same listening session goes on, and what it hears is
  their next line. It's **on unless they untick it** on the call's first screen ("Talking over {name}", which says the
  microphone stays on while the character talks; kept in the browser, `bz_step_in_cut_in`), and the status line reads
  "{name} is talking · talk to cut in". The interrupted reply stays in the scene whole, as with ✋ Interrupt.
  **Everywhere else the call takes turns**, as before: it doesn't listen while they talk, so it never hears itself. A
  phone's or Safari's recogniser can only listen on the plain microphone, with no echo cancelling of ours, and Edge and
  the other Chromium browsers aren't known to honour the track. **No speech-to-text provider is involved**, so no
  audio of an adult scene goes to a new company: the terms were read first (2026-11-23). AssemblyAI and Gladia bar
  adult content outright; Deepgram (the show's live calls), Soniox, Speechmatics and OpenAI say nothing either way,
  which is a provider's sole-discretion clause away from a closed account; the browser's own recognition has no content
  rule. Talking over them on a phone would mean one of the silent ones and a written yes from it first: David's call,
  not made.
- **A spoken reply** (`lib/adult/step-in.ts` draw's `form: "call"`; `lib/adult/step-in-prompt.ts` `STEP_IN_CALL`): only
  what the character says, because nothing else can be voiced and narration read in a character's voice is nobody
  talking. Everything that makes the character a person is the scene's own and unchanged (its will and consent, the
  pace, the limits, the lines, honesty). The fast writer writes it, whoever the viewer's writer is: someone is waiting
  to hear the answer.
- **Every check holds.** What the viewer said goes through the same three as a written line (the self-harm protocol,
  the lines that never move and Step in's own net, their own limits), and a refused line is never stored. The spoken
  reply is read by `parseCallReply` (its `say`; stage directions out, since they can't be voiced) and held to
  `checkCallReply`: both nets and the crisis list, the hard nos, the intensity, a public place's cap, and the
  narrator's age rule on what's said. A draft that fails is drawn once more; twice, and one of three spoken stand-ins
  takes its place (`CALL_ASIDES`, held to the same checks). There is no narration to guard and no "you" to drift.
- **Kept as a call's.** Both lines stay in the scene (`kind: "call"`, the stand-in `call_aside`), marked 📞, the
  reply as one quoted line, which is how a scene keeps anything said out loud: the reader, the recap and the next
  prompt read it as speech. ↻ on a spoken reply draws a spoken one.
- **The voice** (`lib/adult/step-in-voice.ts`, `POST /api/admin/after-dark/step-in/<id>/voice {message_id, piece}`):
  voiced nights' rules for one character. Only a piece of a reply stored in the viewer's own scene, asked for by
  message and piece number, never by words; read again against the lines before it's said; made where After Dark's
  media is made (Venice, the settings' voice model, or Replicate's Kokoro); kept (an `adult_images` audio found again
  through `adult_voice_lines`), so a replay is free; inside the month's voiced lines (`cap_voice_lines`), a replay
  never counted; nothing new of a character who has left the viewer's After Dark. The answer is the audio itself,
  marked AI-made, never cached in between. Refused where only text is allowed (`mediaRefusal`), as the `say` move is.
- **Counted:** a spoken reply is one scene step like any reply (`flags.call` and `action: "say"` in the step log, with
  no word of either side); a voiced piece is one of the month's voiced lines the first time it's made.
- **Their face on the call** is the show's living loop of them when the show has drawn one (a PG loop made for its own
  calls: `lib/face-kit.ts`; nothing is drawn from After Dark, and its files load from the show's address), else their
  portrait, with the ring around it swelling with their voice (`app/stage/useVoiceRing.ts`). The screen is the show's
  call screen (`.companion-call`). Every picture on it is marked `.avatar`, as every show portrait is, so the discreet
  blur leaves the face alone (the first live call, on an account with the blur on, showed a blurred tile). **No lip-sync renderer:** every hosted one bars adult scenes, Runpod's terms keep
  ours to PG, and a loop with a real voice is what the best-known sites show on a call
  ([audits/2026-11-22-companion-field.md](audits/2026-11-22-companion-field.md)).
- **What it costs:** the reply, about a tenth of a cent on the fast writer; the voice, about $0.0004 a piece on Venice's
  Kokoro (more on a better voice model); hearing the viewer, nothing (it's their browser's). No new provider, key or
  processor: Venice already voices the nights.
- **What was heard** (`lib/companion-live-shared.ts` `heardIn`, both calls): the session's whole result list, the
  settled words then the ones still coming. A call sends the settled words, or, when a session ends with words heard
  and none settled, those (the first call in a real Chrome: a session that began mid-sentence ended that way and the
  line was dropped).
- **Not built, on purpose or yet:** talking over them outside desktop Chrome (above); Firefox (no speech recognition
  there). **Not tested on a real iPhone:** every call here was checked in Chrome with a faked
  or a file-fed microphone. One thing to watch for there: reports that Safari on an iPhone stops hearing after an
  `<audio>` element has played (the call's voice is one). If a call on an iPhone hears the first line and nothing
  after it, that's the cause, and the fix is to play the voice through Web Audio buffers instead.

**Proof:** `tests/after-dark-step-in-voice.test.ts`.

**Live** (ad.botchelor.com, the audit account, 2026-11-23, after #2082; a faked microphone for the call): one click
from Juniper's card to her scene in 1.3 s, her opening 5 s after the click; Hear it on the opening (four pieces, kept:
half a second each on a replay); the call's spoken answer on screen 3.4 s after pressing Call, voiced, both lines kept
as a call's; her living loop on the call's face; no page errors on a desktop or a phone.

| | Desktop | Phone |
| --- | --- | --- |
| The cards | ![After Dark's character cards with Step in](screenshots/after-dark-characters-step-in-desktop.png) | ![The cards on a phone](screenshots/after-dark-characters-step-in-phone.png) |
| A scene, one click later; heard | ![A Step in scene one click later](screenshots/after-dark-step-in-one-click-desktop.png) | ![The scene on a phone, a reply being heard](screenshots/after-dark-step-in-hear-phone.png) |
| A call | ![A call in a Step in scene](screenshots/after-dark-step-in-call-desktop.png) | ![The call on a phone](screenshots/after-dark-step-in-call-phone.png) |

**Live, round two** (ad.botchelor.com, the audit account, 2026-11-23, after #2102; memory, talking over a call, Talk,
ideas and the door from an episode). The live checks found five things the tests couldn't, each fixed the same day:
Add in the memory panel reloaded the page (#2094), the panel ran wider than its menu (#2101), a listening session could
end with words heard and none sent (#2099), the ideas began left of the scene's column (#2102) and the door's two
buttons sat at different heights (#2101).
- **Memory:** off with its consent in the menu, and the server refuses "on" without the tick. Turned on; a fact added
  by hand; two lines about "Sam" (a made-up person); the scene ended. Four facts were drawn ("They go by Sam.", "They
  work nights at the harbour office.", "They prefer coffee over wine.", "They like it slow and being asked before
  anything."), and all five were in the next scene's panel. Off again deleted all five.
- **Talking over them, with a scripted recogniser** made to look like Chrome on a computer: the first screen offers it;
  every listening session starts on a live microphone track, asked for with echo cancelling on; an echo of the reply
  while her voice plays changes nothing; one word changes nothing; three words stop the voice in the same task and
  become the next line; Mute lets the microphone go and Tap to talk opens it again. As a phone: no offer, no track,
  taking turns.
- **Talking over them, in the installed Chrome 157** with Google's own recognition and a spoken test file as the
  microphone (`~/.claude/botchelor-bin/step-in-proof/talk-over-real.mjs`): "wait" was heard 2.2 s into her voice, the
  voice stopped, "wait hold on tell me about the sea instead" became the next line, and she answered about the sea
  4 s later. A file-fed microphone hears no speakers, so echo from real speakers is the one thing not shown; nor is a
  real voice, or any iPhone.
- **Talk:** a line or two back in 1.4 s, about 80 to 100 characters against about 450 for the prose reply after it,
  kept as Talk's, with Hear it.
- **Ideas:** three under the newest reply, warm, playful and bold; a tap filled the box and sent nothing.
- **The door:** under an episode, Step in with Juniper and Step in with Sable; the click landed on a new scene in under
  a second.
- No page errors on a desktop or a phone. Every test scene was deleted and memory switched off again.

| | Desktop | Phone |
| --- | --- | --- |
| What they remember | ![The scene's menu open on What Nell remembers, three facts with Change, Unpin and Forget](screenshots/after-dark-step-in-memory-desktop.png) | ![The memory panel on a phone](screenshots/after-dark-step-in-memory-phone.png) |
| Talk | ![A prose opening, then a written line answered in one quoted line, Talk on in the composer](screenshots/after-dark-step-in-talk-desktop.png) | ![Talk on a phone](screenshots/after-dark-step-in-talk-phone.png) |
| Ideas for what to say | ![Under a reply: You could say, then a warm, a playful and a bold line and Other ideas](screenshots/after-dark-step-in-ideas-desktop.png) | ![The ideas on a phone, one under another](screenshots/after-dark-step-in-ideas-phone.png) |
| Talking over a call (both on a computer) | ![The call's first screen with Talking over Juniper ticked](screenshots/after-dark-step-in-call-talk-over-ready-desktop.png) | ![In the real Chrome: Listening, with wait hold heard while she was talking](screenshots/after-dark-step-in-call-cut-in-desktop.png) |
| The door under an episode | ![Your turn: Step in with Juniper and Step in with Sable](screenshots/after-dark-episode-step-in-desktop.png) | ![The door on a phone](screenshots/after-dark-episode-step-in-phone.png) |

**Live, round three** (ad.botchelor.com, the audit account, 2026-11-23, after #2114; the scene's picture, the
roleplays as cards, and the replies' own count). The live checks found two things the tests couldn't, both fixed the
same day: a framed picture standing behind the column on a tablet was half under the lines and half under the ideas
and the composer, readable in neither (#2113: it fills the stage under the night from 701 to 1099px), and fifteen
kinds as chips filled a phone's first screen before any card (#2114: one list).
- **The scene's picture** (`~/.claude/botchelor-bin/step-in-proof/side-picture.mjs`): a new scene with Sable, one
  line, a picture of her reply in 16 s. Her portrait still stood (it never moves by itself) and the picture's button
  read "Use as the scene's picture". 1.5 s after the press the picture stood beside the column, 466 by 626 px in a
  1440 by 900 window, clear of the lines; the button read "✓ The scene's picture" and the menu had "Show Sable's
  portrait again", a plain button. It was still there on a reload, blurred there under the audit account's discreet
  mode, and filled the stage on a tablet (900 wide) and a phone. The menu put the portrait back without the page
  reloading; the picture's own button put it there and took it away again. Nothing sideways, no page errors.
- **The roleplays as cards** (`shelf.mjs`): the front page opened on eight cards, two across at 1440 and one at 390,
  their buttons level across a row, every card told to "you" with no placeholder left; two chips and a list of
  fifteen kinds; "On a dating show" showed 2, "All" 45. "Someone else" turned Wedding guests from Juniper to Barnaby
  on the spot, story and button. "Set it up" opened the set-up on Barnaby and Wedding guests, with every card on the
  page cast with him. "Step in with Juniper" landed in a new scene in 1.1 s, and she had opened it, at the singles'
  table, 6 s after the click. Its header still read "Their place" (since fixed: "A place of its own", above).
- **The replies' own count:** across two of these runs the audit account's `adult_usage.writes` stayed at 91 while
  `step_in` went from 0 to 4 (two openings, two replies), read from production.
- Every test scene was deleted, its picture with it. Three pictures were drawn for these checks, about 11¢.

| | Desktop | Phone |
| --- | --- | --- |
| The scene's picture | ![A scene with Sable: the picture's button pressed, and its framed place beside the column where her portrait stood](screenshots/after-dark-step-in-scene-picture-desktop.png) | ![The same scene on a phone: the picture's frame under the reply, The scene's picture pressed](screenshots/after-dark-step-in-scene-picture-phone.png) |
| Step into a roleplay | ![Tonight's 8, All 45 and a list of kinds over cards two across, each cast with Juniper](screenshots/after-dark-step-in-shelf-desktop.png) | ![The shelf on a phone: the two chips, the list, then the Wedding guests card](screenshots/after-dark-step-in-shelf-phone.png) |
| One click from a card | ![The Wedding guests scene with Juniper, opened by her at the singles' table](screenshots/after-dark-step-in-shelf-started-desktop.png) | |

**Live, round four** (ad.botchelor.com, the audit account, 2026-11-23, after #2137; David's six: a direction on a
redraw, a place and a cover for the cards, a goal and an ending, messages sent first, and a level). Each has a script
of its own in `~/.claude/botchelor-bin/step-in-proof/`, run against the live site in a scene it makes and deletes.
The live checks found five things the tests couldn't, all fixed the same day:
- what's added at a scene's end (ideas, directions, the ending) landed under the sticky composer (#2125);
- the story's reader ticked all four beats after two exchanges, so the ending was offered before the scene had been a
  story (#2126: one beat a reading, and a strict reader);
- two covers showed characters who aren't in After Dark's cast, so their cards had none (#2131: redrawn with Rafe and
  Nell, and a test holds every cover's face to the cast);
- the story's goal and dots were a screen up by the third reply, so it moved on out of sight (#2135: the dots again
  under the newest reply);
- an ended scene's recap spoke about the viewer as "They…" (#2137: it's told to them), and the header's quiet lines
  over a light apron measured 2.3 to 3.2:1 on a phone (#2136).

What was measured:
- **↻ Again…** (`redraw.mjs`, with Barnaby): the directions opened under the reply, level with the lines; "Slower"
  drew it again in 3.4 s (834 characters became 1,068, "2 of 2"); the viewer's own words ("more about the room, and
  one question for me"), by Enter, in 3.0 s without the page reloading. With Spitting saved as a hard no, "then spits
  out an olive pit" was refused in the box ("That direction asks for one of your hard limits for this scene
  (Spitting). Change it, or the limits, first."), nothing drawn, the words still there to change. ‹ flipped back to
  the first draw. On a phone: six chips, the box on a row of its own (268 by 44 px), no form, nothing sideways.
- **A goal and an ending** (`story.mjs`, "The neighbour next door" with Juniper, from its card): the goal on the card
  and under the roleplay's name; four lines walked the four beats, one dot a reply, each reading under 2 s. The
  dots under the newest reply filled with the header's, the new one marked; pressed, the row said the goal again and
  "2 of 4 of the story's beats played". The ending card came after the fourth reply and not before, inside the
  column and above the composer, on a phone too (where the story's dots take a row of their own under Continue and
  ↻ Again…). "Bring it to a close" drew Juniper's last line, which asked nothing, and filed the scene in 4.8 s:
  "Played to the end: The neighbour next door", the composer gone, and the recap told to the viewer ("You brought a
  parcel to Juniper's door, admitting you'd invented reasons to visit since spring. She recalled each excuse, then
  invited you inside…"). Back on the shelf: "You've played 1 of them to the end." and ✓ Played on its card.
- **A place for each card** (`places.mjs`): all eight of tonight's cards and all 45 said where they're set; 15 read
  "out in public". "The last fitting" landed in 1.4 s at "A closed tailor's shop" (its own drawn set behind), private,
  opened by Orin on the fitting block 4.6 s after the click; "Strangers at the bar" landed at "A quiet bar on a
  weeknight" with the kiss-at-most note. The set-up's place followed the roleplay ("Where the story is set: …") until
  the viewer picked one, and then their pick stood. From the bar, **Take it to Sable's place** moved the scene in
  0.4 s: "📍 Their place", the note and the button gone, "The scene moves to their place." (`probe/private.mjs`).
- **A cover for the top twelve** (`shelf.mjs`): six covers led tonight's eight (Lior for Wedding guests, Orin for
  The last fitting, Rafe for The vampire's invitation, Nell for Captain and pilot, Imogen for The bodyguard, Dex for
  Boss and employee, after hours), three across at 1440 and one at 390, every one loaded. "Someone else" took a card's cover away with its character (a cover is only ever
  shown with the character on it). A card's click landed in 1.4 s and the opening was there 4.0 s after the click.
- **A cover on every card** (`covers-all.mjs`, after #2145, build `89fc882`; it only reads the shelf): tonight's eight
  all had one. "All 45": 45 cards, 45 covers, every file loaded at 960 by 720, each the picture of the one on its
  card, each with its words; three across, nothing sideways. Each of the fifteen house characters was on three.
  Fourteen cards are told from the second side (the courier, the handyman, the photographer, the two bodyguards, the
  famous one, the vampire, the royal, the captain, the one who leads, the one who got the attention, the card room's
  owner, the blacksmith and the tailor are the character's). "Someone else" on The neighbour next door took Juniper's
  cover away and gave the card to Barnaby, the audit account's own latest. A page opened for Wally cast all 45 with
  him and showed three covers, his own (the handyman, Married meeting as strangers, After the toast); Marisol's the
  same with hers. On a phone: eight cards, eight covers, one across. Read from the live cards, the four stories with
  no named roles whose prompts were rewritten say what their pictures show: "Wally walks in pretending to look for
  nobody", "Wally has found you on the terrace", "you are dressed as a highwayman and Kaz as a fallen angel", "Orin
  has the one nearest the door". No page errors.
- **A level** (`bond.mjs`, with Imogen): "Acquainted" in the header, a quiet fold; opened, "1 evening · 1 scene ·
  2 lines. Next: Familiar. It comes from the time you spend together, and it only ever goes up." The same on a
  phone, where the header's letters measured 4.65 against the pixels beside them over her apron (#2136; 3.2 before).
  After the scene was deleted her page still read Acquainted. Three of tonight's cards carried the mark, and the
  Characters page opened on the five people the audit account is Acquainted with (#2132), then everyone else.
- **They write first** (`notes.mjs`, with Nell): the card off by default; turned to Daily it showed the time zone the
  quiet hours are kept in; the scene's ⋯ menu had "✉ Nell can write first here: on", a plain button. Written on
  request (the admins' "write first now"), a note arrived in 2.3 s, marked "✉ wrote first · Mon 1:57 PM", in her own
  voice about something from the scene. A second try while it waited: 409, "A note is already waiting here." The
  front page said "✉ Nell wrote to you" with its first words, the header and the hub carried the mark; all three
  cleared once the scene was opened. Told not to write in that scene: the row said so and a try answered 409. The
  audit account's choice was put back to off.
- **Not shown:** the hourly pass writing a note by itself (it needs a scene left idle for hours with notes on; nobody
  has turned it on yet, and its own log line carries what it decided), Step in as a member (it's still admins only),
  and a note reaching anyone outside the app (nothing is emailed or pushed).
- Every test scene was deleted. Fifteen cover edits were drawn for the first twelve covers, about 45¢, and 39 for
  the other 33, about $1.35 (David approved both; the second was quoted at about $1.15, and six edits were redone or
  lost); the checks themselves drew no pictures.

| | Desktop | Phone |
| --- | --- | --- |
| Covers on the shelf | ![Tonight's 8 three across at 1440, the first row opening on covers of Lior, Orin and Rafe dressed for their roles](screenshots/after-dark-step-in-covers-desktop.png) | ![The shelf on a phone: the chips, the list, then the Wedding guests card with its cover, place and goal](screenshots/after-dark-step-in-covers-phone.png) |
| A cover on every card | ![The middle of All 45, three across: Rival spies, The vampire's invitation, The royal and the guard](screenshots/after-dark-step-in-covers-all-desktop.png) | ![After the party on a phone, Sable against the front door on its cover](screenshots/after-dark-step-in-covers-tonight-phone.png) |
| All 45 covers, from the files | ![Every cover in one picture, labelled with its roleplay and who is on it](screenshots/after-dark-step-in-covers-all-45.jpg) | |
| ↻ Again… | ![Under Barnaby's reply: Again, but, six chips, a box for your own words and Go](screenshots/after-dark-step-in-redraw-desktop.png) | ![The same on a phone after two redraws: 1 of 3, the chips over two rows, the box on its own row](screenshots/after-dark-step-in-redraw-phone.png) |
| The story, playing | ![Two beats in: The story and its dots at the end of the row under the reply, opened to say what you're playing for](screenshots/after-dark-step-in-story-playing-desktop.png) | |
| The ending, offered | ![The story has played its last beat: Bring it to a close, or Keep going, above the composer](screenshots/after-dark-step-in-story-ending-desktop.png) | ![The same card on a phone](screenshots/after-dark-step-in-story-ending-phone.png) |
| Played to the end | ![This scene has ended: Played to the end, The neighbour next door, and the recap told to you](screenshots/after-dark-step-in-story-closed-desktop.png) | |
| A place of its own | ![The last fitting with Orin: a closed tailor's shop, the goal and four empty dots in the header](screenshots/after-dark-step-in-place-desktop.png) | ![The same scene on a phone, at its end](screenshots/after-dark-step-in-place-phone.png) |
| Out of a public place | ![Strangers at the bar with Sable: out in public, and one button, Take it to Sable's place](screenshots/after-dark-step-in-go-private-desktop.png) | |
| The level | ![Imogen's header: Acquainted, opened to what it's made of](screenshots/after-dark-step-in-bond-desktop.png) | ![The same header on a phone, over her picture](screenshots/after-dark-step-in-bond-phone.png) |
| They write first: the choice | ![The card on the account page, Daily picked, with quiet hours and their time zone](screenshots/after-dark-step-in-notes-card-desktop.png) | |
| A note in the scene | ![Nell's note under her last reply, marked wrote first with the time](screenshots/after-dark-step-in-note-desktop.png) | ![The same note on a phone, with ideas for an answer](screenshots/after-dark-step-in-note-phone.png) |
| A note waiting | ![Step in's front page: Nell wrote to you, with the note's first words](screenshots/after-dark-step-in-notes-front-desktop.png) | ![The same line on a phone](screenshots/after-dark-step-in-notes-front-phone.png) |

**Live, round five** (ad.botchelor.com, the audit account, 2026-11-24, on build `3a2331b`, after #2161; David's four:
the role's cover in the scene, "always the newest picture", a scene tracker, story beats for your own roleplays). Each
in a scene of the audit account's own, deleted afterwards; Step in was admins only throughout.
- **The cover in the scene** (`step-in-proof/cover.mjs`; the tailor's card with Orin). The scene opened 5.1 s after the
  click on the card's cover, not his portrait: 466 by 621 px at the right of a 1440 by 900 window, clear of the lines,
  cut around 66% across, not blurred although the audit account has discreet mode on. On a tablet and a phone it filled
  the stage under the night. "Show Orin's portrait instead" put his portrait there and it was still there after a
  reload; "Show Orin dressed for the roleplay" put the cover back. Moved to his place, the scene had his portrait
  again and no cover to go back to.
- **Always the newest picture** (the same run; two pictures, about 7¢). With the switch off a picture drawn in 16 s
  moved nothing. Turned on in the menu, that picture stood beside the scene at once; the next one, drawn in 19 s, took
  its place by itself and had the switch under it ("✓ Always the newest picture"). From the picture, the menu went
  back to the cover. The menu fitted a phone (326 px in a 390 px window, nothing sideways), the label on one line
  since #2158. The switch was put back off.
- **Where things stand** (`step-in-proof/tracker.mjs`, with Juniper). The first run, before #2161, is why that PR
  exists (above). After it: the opening's sheet came back in 2.1 s and later ones in 0.4 s; a parcel handed over was
  on the kitchen counter in the sheet and, four replies later, in the answer to "where did the parcel end up?" ("The
  parcel remained on the counter where she had set it, the string still neatly tied"); a correction of what the viewer
  has on added no line and reloaded nothing, and the next reply used it ("studied the scarf wrapped around your
  neck"). It also showed the limits listed above. The panel fitted a desktop and a phone with nothing sideways.
- **A roleplay of your own** (`step-in-proof/own-roleplay.mjs`; "Rival noodle stalls", saved for the run and deleted
  after it). Saved in 0.1 s; its story was drafted 6.6 s later (four beats). It stood first under "All 47" as "Your
  own" with "📍 The night market, winding down · out in public" and a goal that read right ("You want to admit the
  rivalry was a way to get closer to Wally; you fear making things awkward if the feeling is not mutual."). One click
  landed in the scene in about 1.3 s and it opened at that place, held to a kiss, with "Take it to Wally's place" one
  press away; the place's picture was drawn while the scene played. The dots filled 1, 2, 2, 3 over four lines (on an
  earlier run 1, 2, 3, 4 and the ending was offered). With the roleplay deleted, the scene kept its title and its
  story. A roleplay saved before today got its story and its place on the next visit.
- **Found on the way and fixed:** the switch's label broke over two lines on a phone (#2158); a drafted goal read
  "You want…, but worries…" and a story set at a night market opened at "Their place" (#2157); a drafted sentence had
  no full stop (#2160); the sheet's first reads (#2161). **Seen and left:** in one scene with Orin two of three
  replies were drawn again for the under-18 line and one ended on the narrator's stand-in (none in 143 replies the day
  before, none in the twelve with Juniper after). Orin talks in numbers, and the age pattern reads "he is 12 …" as an
  age unless a unit it knows follows; the sheet's note carries nothing age-like. Worth a look at that pattern's list
  of units; not changed here.
- No page errors on a desktop or a phone in any run.

**The front page, made over** (2026-11-24; David, with a screenshot of the "Where" step, a kitchen picture the width
of the page jammed under a menu: "The character select should be more full screen so you can see the characters. the
role play is a ong scroll in the dropdown it's a bad ux. overall the page needs a makeover."; #2166, #2167, #2168).
What was wrong, on ad.botchelor.com before anything changed: the page was 5,040 px tall on a desktop and 8,721 px on
a phone, the set-up under all of the shelf; the cast was 284 round faces 56 px across in a box that scrolled inside
the page; the roleplay was a menu of 46 lines; the place was a menu of 83 with its picture under it at the full
width of the column.
- **Pickers are sheets, not menus** (`app/after-dark/step-in/PickSheet.tsx`, one component for all three; it's the
  theater's Set the scene sheet: `useOverlay`, the page behind held still and inert, Escape and ✕ close it, focus
  goes to the search and comes back to the button that opened it). A phone gets the whole screen; a desktop 1200 by
  828 of a 1440 by 900 window.
  - **Who:** portraits at 4:5, the name under each and the level when there is one, under "From your scenes", "House
    cast" and "Everyone else"; a search by name.
  - **The story:** a tile a roleplay, its cover on top (45 of them), "Your own" and "✓ Played" marked, the first
    lines told with the chosen person's name, and where it's set. The kinds are a row across the top ("✨ All",
    "Yours", then `roleplayGroups`' kinds with their counts), with a search over titles, premises and roles
    (`storyChoices` in `lib/adult/step-in-setup.ts`). "No roleplay" is the first tile.
  - **Where:** a tile a place under its picture; "All", "Private" and "Out in public" across the top; a search. The
    story's own place first, then Their place, then every place with a picture, then the rest (`placeChoices`). The
    first live check is why: in catalog order the sheet opened on a screen of empty frames and asked for all 57
    pictures at once. Tiles off the screen are held back (`content-visibility: auto`): ten pictures are asked for
    on opening.
- **The set-up is four cards** (`StepInSetup.tsx`), each with its number, what's chosen with its picture beside it at
  a thumbnail's size (the place's is 152 by 114 px, which is the bug in the screenshot gone), and one button to the
  sheet. On a desktop the story stands beside Where and How it opens. The button at the end says who, and under it
  the whole choice in a line ("Teo Brandt · Roommates · The shared kitchen at midnight"); with nobody picked it says
  "Pick who you're with" and opens the sheet.
- **The shelf is shorter** (`StepInShelf.tsx`): four cards across on a desktop instead of three, the premise held to
  three lines, the goal and who plays whom folded under "What you're playing for", one full-width button a card with
  "Someone else" and "Set it up" as links under it. On a phone tonight's eight are one row to swipe, a card at a
  time, instead of eight cards down the page; "All" and a kind stay a list.
- **Two links under the lead** ("Tonight's stories", "Set your own scene") jump to either half.
- **Live** (`~/.claude/botchelor-bin/step-in-proof/front.mjs`, the audit account, on build `b97813f`, after #2168;
  one scene started and deleted; Step in still admins only). The page was 3,952 px tall on a desktop and 4,575 px on a phone,
  nothing sideways. The shelf was four across (a card 247 by 587 px) and a row to swipe at 390 wide. The set-up had
  no menu and no box that scrolls inside the page; sixteen faces eight across at 106 by 132 px (nine, three across,
  at 79 by 99 px on a phone). The Who sheet listed 284 under its three headings and "te" left 25. The story sheet
  listed 46 roleplays four across (two on a phone) under 17 kinds with 45 covers; picking Roommates with Teo showed
  his cover in the step and moved the place to "Where the story is set: The shared kitchen at midnight". The Where
  sheet listed 83 (29 private, 54 out in public), the first eight after the story's place all with pictures, all
  painted within a quarter of a second of opening when their 400 px copies were in the cache in front of the host
  (33 to 50 ms each). "Step in with Teo" landed in the scene 3.8 s after the press, on his cover. No page errors.
- **A picture on its way.** A deploy empties that cache, and the first time a set's small copy is asked for the host
  reads the set and resizes it (`app/api/sets/[slug]/route.ts`): a quarter of a second for one, up to 1.4 s for nine
  at once. On the runs straight after the two deploys seven or eight frames were still dark half a second after the
  sheet opened, and a dark frame on a dark tile read as a hole. A tile waiting for its picture now has a soft frame
  (`--night-line`) instead (#2169). **Not done:** keeping the 400 px copy beside the set, so the first ask after a
  deploy is one small read; the theater's Set the scene sheet would gain the same.
- **Found on the way and fixed:** face tiles with a level under them came out wider than those without on a phone,
  and the level's pill read "Acquain…" (#2167: the tile's column can shrink, the level is plain small words); a box
  cut to exactly the word's width then shaved the edge off its last letter (#2168). **Left:** a story's own place has
  no picture of its own in the Where step (a 📍 where the others have one); the roleplay's cover is beside it in the
  story step.

| | Desktop | Phone |
|---|---|---|
| The front page | ![Step in's front page at 1440 wide: the lead, two jump links, and tonight's stories four across, each a cover, a title and three lines](screenshots/after-dark-step-in-front-desktop.png) | ![The same at 390 wide: one card of tonight's row with the next peeking in at the right](screenshots/after-dark-step-in-front-shelf-phone.png) |
| Set your own scene | ![The set-up: step 1, Who, sixteen portraits eight across with a search and See all 284 characters](screenshots/after-dark-step-in-front-build-desktop.png) | ![The same step on a phone: nine portraits three across](screenshots/after-dark-step-in-front-build-phone.png) |
| Who | ![The Who sheet over the page: portraits under From your scenes and House cast, a search on top](screenshots/after-dark-step-in-front-who-desktop.png) | ![The Who sheet filling a phone's screen, portraits two across](screenshots/after-dark-step-in-front-who-phone.png) |
| The story | ![The story sheet: the kinds in a row, then roleplays four across, each under its cover](screenshots/after-dark-step-in-front-story-desktop.png) | ![The story sheet on a phone, two across](screenshots/after-dark-step-in-front-story-phone.png) |
| Where | ![The Where sheet: All, Private and Out in public, then places four across under their pictures](screenshots/after-dark-step-in-front-where-desktop.png) | |
| All four picked | ![The set-up with Teo, Roommates with his cover, the story's own place and Surprise me](screenshots/after-dark-step-in-front-picked-desktop.png) | |

**A picture of this moment** (2026-11-23; row 7 of the field audit, "a photo on request, from the composer"; David:
"I am open to any of these ideas"). Under every reply that stands in a running scene there's **🖼 Picture this**, with
its price on the button before anything is made (`app/after-dark/step-in/[id]/StepInPicture.tsx`,
`lib/adult/step-in-picture.ts`). About half a minute later the picture is under that reply, and it stays there.

- **It's After Dark's own picture, not a second pipeline.** `keepPictureOfOne` (`lib/adult/pictures-menu.ts`, beside
  `keepPictureOfBoth`) draws it the way a night's first-person picture is drawn: the face this viewer keeps for the
  character as Picture 1 (their baseline, made first if they have none; their nude one once they're naked; their
  Studio body reference from undressing on), the place's drawn set as Picture 2 when there is one, the same
  multi-image edit on the configured provider (the other when it's limited), Hive's check (moderation and the age
  question) on the file before anything is kept, an age refusal drawn once more plainly older through the same check,
  then the gallery (`adult_images`, kind `scene`), its tags, and one of the month's pictures. Both functions now end in
  the same `checkAndKeep`, so a picture of one and a picture of two are checked, stored and counted by the same code.
- **The viewer is never drawn.** The viewer is a person. The picture is of the character alone, as the viewer sees
  them: `povPrompt`'s new `alone` asks for one person and "no part of anyone else's body anywhere in the frame, not
  even a hand" (a night's first-person picture lets the other character's hands show at the frame's edge; this
  doesn't). Nothing the viewer wrote about how they look (`lib/persona.ts`) is read; what they go by is read only to
  keep it out; and a field of the brief that says "you", "your", a partner or their name isn't used
  (`pictureWordsOk`). `tests/after-dark-step-in-picture.test.ts` pins that none of it reaches the prompt.
- **The moment is read, not guessed.** One short call on the fast writer (`stepInBrief`, a night's
  `lib/adult/picture-brief.ts` for one person) reads the scene's last ten turns up to the reply and says, of the
  character only: where they are, what they have on, what's still on once they're undressed, how they're posed and
  where they're looking, the mood, and whether they're dressed, half undressed or naked. It's kept
  (`adult_picture_briefs`), so the same reply reads the same and "Draw it again" changes the draw, not the reading.
  When it can't be read (no key, ten seconds, an answer that isn't the JSON), a plain still for how far the reply
  goes stands in: the character close, looking into the camera, in their everyday clothes or their part's costume.
- **The scene's limits and the lines.** How far the picture goes is how the brief says they're dressed. Past the
  viewer's intensity for the scene, it's refused before anything is drawn ("would go past kissing, as far as slow
  burn goes"); out in public it goes no further than a kiss and is never undressed; a brief's field that crosses a
  hard no, one of the lines that never move, a picture taboo or Step in's own net isn't used; and the whole prompt is
  read once more by `checkAdultText`. Below explicit the picture is "sensual and tasteful, nothing graphic", as a
  night's is.
- **Whose it is.** Only a reply standing in the viewer's own running scene (asked for by its id, never by words: not
  their own line, not a draw set aside, not the narrator's stand-in), of a character still in their After Dark and
  set up for pictures (`lib/adult/readiness.ts`: their own character needs a face picked and a body reference, as for
  a night). An ended scene keeps its pictures and makes no new ones.
- **The price is a picture's, said first.** `includedPrice` on the settings' `menu_picture_tokens`, exactly as a menu
  picture: included with the subscription, free for an admin, tokens otherwise, taken before the draw and given back
  when nothing is kept. The month's pictures (`cap_pictures`) bound it, and the button's row says how many are left
  once one is made. Nothing is spent or counted for a refusal, a failed draw or a picture the check discards.
- **One at a time for a reply.** `adult_step_in_messages.picture_at` is a claim, taken from the press on (before the
  moment is read) and let go when the draw ends either way: a second ask while one is being drawn is told so, and the
  scene opened anywhere else in that time shows "Drawing…" and asks again until the picture lands (a reload in the
  middle included). A claim cut off is let go after three minutes. Asked again later, it's drawn again and the newest
  picture is the reply's.
- **Kept with the scene.** The picture's row carries its scene and its reply (`adult_images.step_in_scene`,
  `step_in_message`): it shows under that reply, in the Gallery as a night's picture (`lib/made-in.ts`: one of them
  alone is otherwise the Studio's), and it goes when its scene is deleted (`deleteStepIn`; its file follows,
  `lib/media-deletions.ts`). A reply taken back leaves its picture in the Gallery. Not where only text is allowed
  (`mediaRefusal`), like every picture: the page then shows neither the button nor the pictures.
- **Counted:** a row in the step log (`flags.action: "picture"`, with how far it went, whether the brief was read, the
  provider, and a refusal's kind), with no word of the scene.
- **What it costs us:** the brief about a tenth of a cent, the picture about 4¢ on Venice's edit (the same as a night's
  picture), Hive's check. No new provider, key or setting.
- **Not built:** making it move from the scene itself (the Studio's Animate already takes it, as it takes any
  picture of one: an admin's of anyone in the cast, a person's of their own character; a subscriber's picture of a
  house character has no Studio to open), a picture the character sends unasked, and the viewer's own words for the
  picture.

**The scene's picture, in the character's place** (2026-11-23; David: "do we have a option to change the image on the
right with one from the scene"). Until now the figure beside a scene was always the character's portrait, and the
only choice was to hide it. Under every picture made in a scene there's now **Use as the scene's picture**: that
picture stands where the portrait stood (framed beside the column on a wide screen; filling the stage under the night
on a tablet or a phone), in this scene, on every device. Pressed again (**✓ The scene's picture**) it's taken away,
and what stood there before is back (the portrait, or a roleplay's cover: below); **Show {name}'s portrait again** in
the ⋯ menu goes straight to the portrait. **Hide {name}'s picture** (the ⋯ menu) lasts for the visit only (this tab's
sessionStorage): a new visit opens with the picture beside the scene again (2026-11-24, David: "show the picture by
default on the right every time a user visits"; it had been kept in the browser for every scene).
- **What's kept:** `adult_step_in_scenes.side_message`, the *reply* whose picture stands there, so a picture drawn
  again takes its place. `setStepInBeside` (`lib/adult/step-in-picture.ts`) takes only a reply of that scene that has a
  picture, or null; the scene's pictures carry it as `beside`; the route is `PUT …/step-in/<id>/picture
  { beside: <reply id> | null }`.
- **Free, and never by itself:** it chooses among pictures already made and checked, so nothing is drawn, spent or
  counted, and it works in a scene that has ended. Making a picture never moves it there: the viewer chooses, unless
  they've turned on "always the newest picture" (below), which is their choice made once.
- **Discreet mode:** the portrait is the show's own PG picture and was never blurred; this one is After Dark's, so it
  is, under a veil of its own (`data-ad-own-veil`, `.ad-si-figure[data-figure="picture"]`). Behind the column nobody
  could tap it to show it; the one under its reply is the one a tap shows.
- **Not built:** a picture from a night with the same character (a role look, a chapter's picture) in that place, and
  the scene's picture on its card in the list of scenes.

**Proof:** `tests/after-dark-step-in-picture.test.ts`.

**Live** (ad.botchelor.com, the audit account, 2026-11-23, after #2100; `~/.claude/botchelor-bin/step-in-proof/picture.mjs`):
a new scene with Nell, one line, then 🖼 Picture this on her reply ("free" on the button: an admin). The picture was
under the reply **15 s** after the press. The brief read the moment (dressed, standing by the window in her living
room, a coat half-hung by the door, her hands clasped, a shy smile; $0.0007), Replicate's edit drew it from her one
baseline, the check passed it, and it was kept (`flags`: `stage: 1`, `briefed: true`, `provider: "replicate"`). It
showed her alone, in the navy zip jacket the brief named, with nobody else and no part of anyone else in the frame.
It was in the page on a reload ("Draw it again"), fitted a phone (300 px wide, nothing sideways), counted one of the
month's pictures, and went with the scene when the scene was deleted: its link then answered not found and its file
was queued for deletion. No page errors on a desktop or a phone. About 3.5¢ in all. **Not drawn live:** an undressed
moment. It makes the same edit call a night's undressed pictures make, from the same baseline, and the tests cover
the path; the first one someone draws is worth a look.

**Where things stand: the scene's continuity sheet** (2026-11-24; David: "a scene tracker, so a character doesn't
pick up a sweater she never had"; row 6 of the field audit, the trackers people bolt onto SillyTavern and Chub). The
writer saw the last thirty turns and a recap, and nothing said what was physically true right now: in the first Step
in test a character picked up a sweater she had never had. Each scene now keeps a short sheet of four lines: where the
two of them are, what the character has on, what the viewer has on (only what their own lines say), and the few things
within reach.
- **Read after every reply** (`lib/adult/step-in-tracker.ts`; `stepInTrack` in `lib/adult/step-in.ts`, the first thing
  the follow-up does, past the response): one small call on After Dark's text model at temperature 0, given the sheet
  so far and only the lines since (at most six, cut short), told to keep word for word whatever those lines don't
  change. A first read starts from the place and what the character starts in (their part's costume in a roleplay,
  else their usual clothes). Each line is held to what a recap is before it's kept, and one that fails keeps the line
  it had. A fraction of a cent a scene (two reads measured $0.0007), counted on the scene's own row.
- **The answer is settled before it's kept** (`lib/adult/step-in-tracker-read.ts` `settleSheet`, #2161, after the
  first live reads). The first sheets said a character with nothing said of her clothes had "nothing on", swung
  between her clothes and "holding nothing", kept a coat on its owner after it was hung up, lost a parcel the moment it
  was handed over, and put "person sitting at table" under where they are. So: what a character has on starts as what
  they start in and changes only when the lines change it ("nothing", "none", "not stated" are never a state);
  clothes stay and what's held is added only when something is; the lines themselves are read for what was put down,
  taken off, handed over or picked up, and what they name is moved even when the answer didn't move it; a place loses
  anyone standing in it; the viewer's line keeps only clothes and what's in their hands, and only what their own lines
  say; and nothing reaches the sheet that neither the lines nor the sheet so far mention.
- **Said to the writer in the turn it answers,** as one parenthetical ("For continuity, how things stood just before
  this…"), never in the system prompt: the system prompt and every earlier turn stay byte for byte what they were, so
  the provider's cache of them holds, and a note beside the reply is kept to better than one a long way up.
- **A reply drawn again, taken back or flipped** doesn't leave the sheet describing something that never happened: the
  sheet as it stood before the reply it was last read at is kept beside it, and that's what is used until the next
  read. After a move the place and what's within reach are left out until the next reply is read.
- **Shown, and theirs to correct:** "🧭 Where things stand" in the scene's ⋯ menu, each line with Change. A correction
  is the viewer's own words, so it's read as a line of theirs is (the self-harm protocol, the lines that never move,
  Step in's own net, their limits) and never kept when it's refused; it adds no line to the scene. A picture of the
  newest reply is told what the sheet says they have on and where.
- **Kept with the scene** (`adult_step_in_scenes.tracker`), deleted with it, and in the After Dark download as
  `where_things_stand`. `STEP_IN_TRACKER=0` stops the reads and the note (`docs/switches.md`).
- **What it still gets wrong** (the live run after #2161): it's a short list kept by a small model and some English
  patterns, not a simulation. A character whose only named garment is hung up is left with no clothes noted (the line
  then reads "holding two bowls"), a coat hung beside another coat was merged into one, and a thing can be on the wrong
  line for a reply before the next read puts it right. None of that reaches the page as a wrong picture or a wrong
  line by itself: the writer still has the scene's last thirty turns, and the sheet is the viewer's to correct.

**Proof:** `tests/after-dark-step-in-tracker.test.ts`.

**The role's cover, standing in the scene** (2026-11-24; David: "the role's cover standing in the scene as its
picture"). Every roleplay card has a cover: a house character dressed for one side of the story, in the story's own
place. A scene opened from that card used to start beside the character's house portrait, in the clothes of the
portrait. Now it starts on the cover: the tailor in his waistcoat with the tape measure round his neck, the vampire in
velvet on the doorstep.
- **When it stands** (`lib/adult/roleplay-covers.ts` `coverInScene`, `lib/adult/step-in.ts` `coverOf`; the scene's
  view carries it as `cover`): the scene's character is the one in the picture, the viewer plays the side the picture
  doesn't show, and the scene is still where the roleplay's story is set. With anyone else on the card, with the sides
  the other way round (the picture would show them in the viewer's part), or set up somewhere else, the portrait
  stands as before. Once the scene moves ("Take it to {name}'s place", "Go somewhere else") the portrait is back: the
  picture is of them there.
- **What goes over it, and the way back:** one of the scene's own pictures still takes the place when the viewer puts
  it there, and comes away to the cover again. The ⋯ menu has **Show {name}'s portrait instead** and, from the portrait
  or a picture, **Show {name} dressed for the roleplay**. That choice is the scene's own move (`setStepInFigure`, the
  scene route's `{ action: "figure", show: "cover" | "portrait" }`), not the picture route's: both are the show's own
  PG pictures, so it works where only text is allowed too. It's kept apart from the picture's place
  (`adult_step_in_scenes.side_portrait` beside `side_message`), so a picture taken away again returns to whichever of
  the two they had.
- **How it's framed:** a cover is a 4:3 picture made for a card, with the place across most of it. Beside the scene on
  a wide screen it's cut to the tall shape the scene's own pictures have (3:4), around where its character stands; on a
  tablet and a phone it fills the stage under the night like any picture there, showing the part they're in. Each cover
  says where that is (`focus`, a percentage across, read off every one of the 45 against a grid: all of them stand
  right of the middle, between 58 and 74), and the page passes it to the CSS as `--si-cover-x`
  (`.ad-si-figure[data-figure="cover"]`).
- **Discreet mode** leaves it alone: it's one of the show's own pictures (`public/cast`), like the portrait.
- **Not built:** a cover for someone who isn't on the card (it would have to be drawn for them, about 3.5¢ a
  character and card), and a second cover for a scene that has moved.

- **The same as the show's companion** (2026-11-28; David: "the products should feel the same so it isn't a jarring
  change from sfw to the after dark"). The show's companion has a picture of the moment now too ([companions.md](companions.md),
  "A picture of the moment, the same as Step in"): under the newest reply, the picture under it, "Use as the scene's
  picture", "Always the newest picture", in the same order. What both share is neutral: `lib/moment-picture.ts` (the
  pictures' shape, `MomentPictures`, which `StepInPictureState` extends; the three-minute claim, `PICTURE_CLAIM_MINUTES`;
  `besideOf`; and `bringsInViewer`, the rule that keeps "you", a partner or the viewer's name out of a picture, which
  `pictureWordsOk` now calls) and `app/stage/MomentPicture.tsx` (`useWhileDrawing`, the wait for a picture drawn in
  another tab, which `StepInPictures` uses). How it's drawn, checked and paid for stays each product's own, and Step
  in's markup and words are unchanged (its tests pin them).

**Always the newest picture** (2026-11-24; David: 'an "always the newest picture" switch'; Kindroid has the same for
its selfies). For people who draw often: on, every picture they make in a scene takes the place beside it as it lands,
with nothing to press.
- **Whose it is:** the viewer's own, kept with their account (`adult_prefs.step_in_newest`), so it's the same in every
  scene and on every device. Off until they turn it on.
- **What it does** (`lib/adult/step-in-picture.ts` `setStepInNewest`, and one line at the end of
  `drawStepInPicture`): a picture just kept becomes the scene's `side_message`, over the cover, the portrait or an
  earlier picture. The button under any picture still puts that one there by hand, until the next one is made. Turned
  on in a scene that already has pictures, the newest of them goes there now, so the switch is seen to work. Turned
  off, whatever stands there stays.
- **Where it is:** in the scene's ⋯ menu ("🖼 Always the newest picture"), and under whichever picture stands
  beside the scene ("Always the newest picture"). The route is the pictures' own: `PUT …/step-in/<id>/picture
  { newest: true | false }`, and the scene's pictures carry it as `newest`. Not offered where pictures aren't shown.
- **Free:** it chooses among pictures already made and checked. Nothing is drawn, spent or counted.

**Proof:** `tests/after-dark-step-in-cover.test.ts`.

**Counted.** Every reply and every refusal is a row in the step log (`adult_steps`, kind `step_in`, the pair being the
character and `viewer`): the move, how it ended, why a draft was redrawn (`flags.redrawn`), whether the stand-in was
used (`flags.aside`), and a refusal's own sentence (the line that was crossed, never the word that crossed it). Never
a word of the viewer's line or of a refused draft: no `direction`, nothing in `dropped`. They're left out of the admin graph's and the insights' pair counts. A self-harm
pause is not in the step log (it's keyed to the viewer): only the anonymous count.

**With the account.** Both tables are in After Dark's person-column registry and `AFTER_DARK_OWNED` (deleted with the
account). The account export stays without After Dark, as everywhere; the scenes and their lines are in After Dark's
own download (`exportAdultProfile`, `step_in`), and "Delete it" there puts every scene's limits back to the defaults,
the consent with them.

**Routes.** `GET /api/admin/after-dark/step-in` (the viewer's scenes, and who they may step in with), `POST` there
(start: `character_id`, `place`, `roleplay: {id, you}`, `opening: 0|1|2|"surprise"|{written}`; or one click:
`{character_id, quick: true}` → `{id, resumed}`);
`GET|POST|DELETE /api/admin/after-dark/step-in/<id>` (`action`: `send`, `regenerate`, `swipe`, `continue`,
`take_back`, `limits`, `move`, `end`, `carry_on`, and `say`: a line said out loud on a call);
`POST /api/admin/after-dark/step-in/<id>/voice` (a piece of a reply's voice);
`GET|POST /api/admin/after-dark/step-in/<id>/picture` (the scene's pictures and a picture's price; `{message_id}`
draws one);
`GET|POST /api/admin/after-dark/step-in/memory` (what a character remembers about the viewer).

**Proof:** `tests/after-dark-step-in.test.ts`.

## Characters: everyone you can have a night with, a page each (2026-11-20)

David, after joi.com's teardown: "the characters page and gallery would be a nice add to our after dark no?" The
header is now **Scenes · Characters · Studio · Gallery** (`app/Nav.tsx adLinks`). Where the Studio isn't open to someone,
its door says **Who's in** (it was "Characters", the old name of that page: `lib/adult/door-links.ts`).

- **Who's listed** is After Dark's own rule, `eligibleIds` (`lib/adult/characters.ts`): this season's cast, the agent
  cast (`after_dark_open`), and the viewer's own characters they've switched In. Nobody else. The query also refuses
  someone else's private character whatever put its id in the list (`lib/adult/character-list.ts peopleOf`).
- **The grid** (`/after-dark/characters`): a tall card each with the face After Dark keeps for this viewer (their
  `adult_face_refs` picture, under the discreet blur; else the show's PG portrait, which the blur leaves alone), the
  name, up to two type tags, a two-line bio, and the viewer's nights and pictures with them. Under each card, where
  Step in is open to the viewer, its one button: **Step in** (or **Continue**), and "Roleplay or place". Search by name, Everyone ·
  House cast · Yours where that splits the cast, and the type tags this cast has. Theirs under way first, then A to Z.
  Two to a row on a phone.
- **Small pages.** Filtering and paging happen on the server (`?q=&whose=&tag=&page=`, 36 a page), and faces and picture
  counts are read for that page only. The client never gets the whole cast (#1822's 4.6 MB lesson).
- **A character's page** (`/after-dark/characters/<id>`): their PG portrait standing as Step in's figure does
  (`app/stage/CharacterFigure.tsx`: cut out of its background where the zone makes cutouts, else faded at its edges),
  name, tags and bio, then the ways in:
  - **Step in with them**, only where Step in is open to the viewer: one click into a scene with them, or
    **Continue** back into the one that's running (above, "One click"), with a line under it linking the set-up page
    for a roleplay, a place or a written opening;
  - **A night with them** opens the hub's picker with them picked (`/after-dark?with=<id>#scenes`, `PairPicker`'s
    `preselect`).
  - Then three sections:
    - **Your nights with them** (the hub's Continue cards, `NightList`, only nights whose two are both still in);
    - **Yours of them** (`ownMedia` with `character`);
    - **On the Showcase**: what creators published to After Dark with them in it (`listShowcase` `character`), for
      whoever may see that side.
  - None of the pictures show where only the scenes are allowed.
- **Who gets what.** Someone After Dark isn't open to gets the locked preview at `/after-dark/characters` (kind
  `characters`, `lib/adult/preview.ts`: the Studio's single-character tiles, blurred, and the way in, `?source=characters`).
  A character's page sends them there. A member gets a not-found for anyone After Dark won't pair them with, an
  id that doesn't exist, and while the PIN is unentered. The title never names the character.
- **Left out:** age on the cards, and a style filter. ⭐ (`FavoriteStar`) stars
  pictures, not people, so a character's page has no star. Followers, likes and chat counts, as joi shows them, have
  no data behind them here.

**Proof:** `tests/after-dark-characters.test.ts`; the header in `tests/after-dark-frame.test.ts`.

## People who have been in: no more bare not-found (2026-11-26)

The revenue pass found that the warmest leads hit dead ends. While the public door is admins only, a signed-in person
After Dark isn't open to got a not-found at `/after-dark`, including someone whose 30-day beta month had just run out
or whose subscription had lapsed. On the subscribe page, an approved person whose month had ended was shown the invite
form again. Now (`lib/adult/lapsed.ts`):

- `/after-dark` sends a signed-in person who **knows After Dark** (`knowsAfterDark`: any pass row with a provider, or an
  invite request) to `/after-dark/subscribe`, door shut or open. A stranger still gets the not-found: nothing says
  After Dark exists to someone who hasn't met it. A pair's own night page still 404s for them (its layout decides
  before the loading screen; `app/NotFoundBeforeLoading.tsx`).
- The subscribe page tells someone whose **beta month or subscription ended** (`endedPass`; a taste and a reviewer's
  pass are left out) when it ended and that everything they made is kept. With no processor it offers the waitlist
  (ref `after-dark-lapsed`) instead of the invite form; with one, the subscription below.
- `scripts/after-dark/funnel.sql` (read-only) counts the waitlist, invite requests and passes, and prints the launch
  list for the day billing opens ([after-dark-processor-application.md](after-dark-processor-application.md) "Go
  live", step 6).

## The GPU catalog's characters (2026-11-29)

David: "This is for the PG show and I will review myself, if someone looks young I will personally remove them." The
bulk import (`~/.botchelor-daily/import_catalog.py` on the Mac) makes each catalog character through the botchelor-cast
MCP client as the daily job does, then sends the GPU picture itself as the portrait: `POST /api/admin/recast`
`{action: "catalog_portrait", character_id, image, source}` (`lib/catalog-import.ts`), an approved PG asset with
`source_model` `runpod-catalog`, and no automated age check first. Every one is put on `characters.age_hold`: held
characters are in nothing adult (`eligibleIds` leaves them out, `setAdultSwitch` refuses them), and only the agent cast's
Hive age check on that portrait (`checkPortraits`) lifts the hold as it opens After Dark. Sources the catalog tagged a
child or a teen are never imported.

## The base image's over-18 flag (2026-11-29)

David: "add a flag to characters to say if their base image has passed an over 18 safety check, and if it hasn't won't
allow them to be added to After Dark unless admin accepts." `characters.base_age_ok` (with `base_age_source`, `base_age_at`;
`lib/adult/base-age.ts`): true when Hive's age question passed their portrait (the switch-in check, the agent cast's
`checkPortraits`), when an admin accepted them, or `backfill` for characters made before the flag (David: "the existing
characters should all have a pass already"); false when the check said they could be under 18; null when never checked.
A switch-in needs true (`switchAgeCheck` answers `needs_admin` otherwise, e.g. a character with no portrait), false keeps
one out of `eligibleIds` even if they were in, and the house cast is always in. Admins: `GET /api/admin/after-dark/base-age`
lists who's waiting, `POST {character_id, accept}` records the call with who and when (an acceptance also lifts the GPU
catalog's `age_hold`). Hive never overrides an admin's call.

The flag is for one image (`base_age_asset_id`, 2026-11-30): the newest approved PG portrait when the verdict was given.
Every portrait decision goes through `reviewAsset`, which calls `baseImageChanged`, as does the Studio choosing an earlier
portrait again: when the newest portrait isn't the checked one, the flag goes back to null (an admin's refusal stays),
the character's `adult_switches` go, and the agent cast's portrait check is asked again (`checkPortraits`); a person's
own character is asked at their next switch-in. `eligibleIds` and `setAdultSwitch` need a pass for the portrait they
have now (the house cast excepted), so a portrait that skips the ledger still keeps them out. A Studio picture chosen
as their After Dark face is asked After Dark's age question before it's kept. Rows flagged before the column existed
were recorded against their portrait then, once.

## Every art style (2026-11-30)

David, 2026-11-30: "I want any style to be open in after dark". Anime, 2.5D and every other drawn style (lib/art-style.ts)
switch on, open with the agent cast and play like a photographed character; from 2026-11-13 they were kept out. What
holds every style: the switch-on age check (lib/adult/switch-check.ts), the base-age flag (lib/adult/base-age.ts), and
the output check's age question on every picture. A drawn character's pictures (menu, nights, Step in, baselines) are
drawn in their own style, never as a real-looking person, so every picture of them comes out consistent with their
portrait (David: "use the anime or style as baseline and give them context"). `styledPrompt` (lib/art-style.ts) turns a
prompt's photograph words into the style's and closes it with `drawnStyleLine`, the style's `editFinish`, which holds
them to grown-adult features. It's applied to the baselines (from words, from the portrait, nude), menu and night
pictures, Step in, the reels' and clips' keyframes, every Studio shoot (headshot, body, shoot, restyle, variations,
carousel, animate, keep-going), the living portrait's faces, fixes and SFW twins. A drawn style opens the prompt too
("Style: …"), since picture models weigh the opening words most.

The house cast are drawn in their 2.5D house look (David, 2026-11-30: "Yes, 2.5D house look"): After Dark starts them
from the show's own house-look portrait (lib/portraits.ts afterDarkPortrait; before, their photographed v3/v4 portrait)
and `promptStyleOf` reads them as `semi_real`. A viewer's kept copy of the old portrait, and the face picked from it, move
to the new one before their next picture (lib/adult/media.ts refreshPortraitFace). A face they picked themselves from
another baseline stays theirs. Tests keep the photographed look unless they turn it on (lib/house-portrait-ids.ts).

Step in from the sex stage on: the viewer's own body may show at the edge of the frame, first person, never a face
(lib/adult/step-in-picture.ts). Before, "nobody else, not even a hand" made the model swap what the line was about for
an object.
