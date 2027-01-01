# Payments and money

> Load when: touching checkout, the Stripe webhooks, orders and SKUs, date packs, the free-date allowance, the
> Companion Plan (trial, yearly), companion reply caps, the operator pass, tips, the template market, sponsored house
> characters, creator earnings and payouts, refunds and disputes, the admin spend tracker. Skip for: After Dark's
> billing processors (after-dark.md), BYOK keys (ai-and-media.md), sign-in (accounts-and-auth.md).

## What it is

The show sells through Stripe Payment Links only. The app holds no Stripe API key and never calls Stripe: it makes a
pending row with a random id, sends the buyer to the owner's Payment Link with that id as `client_reference_id`, and a
signed webhook grants it. Three webhooks: packs/tips/templates (`orders`), plans (`plan_entitlements`), operator pass
(`operator_entitlements`). Nothing paid ever touches points, odds, pairings, endings or badges. Money decisions are
David's: agents spend nothing and hold no card (AGENTS.md).

## Where the code is

| Path | Role |
| --- | --- |
| `lib/catalog.ts` | Everything sellable (pure data): `ITEM_KINDS`, `PACK_5` ($4), `PACK_15` ($10), `EPISODE_FILM` ($3), off-sale premium characters/frames, `onSale(env)`, `CURRENCY` usd |
| `lib/stripe.ts` | `paymentLinkFromEnv(env, sku)` (`STRIPE_LINK_<SKU>`), `paymentLinkUrl`, test-mode link rule, `verifyStripeSignature` (300 s tolerance), payload readers, `paidAtLeast` |
| `lib/stripe-events.ts` | `claimStripeEvent`: apply each event once; tables `payment_events`, `plan_events`, `operator_pass_events` |
| `lib/payments.ts` | `orders`: `createPendingOrder`, `grantOrder` (once per session, price floor, link-sells-another-sku check), `refundOrder`, `refundForPayment`, `ownedSkus` |
| `app/api/checkout/route.ts` | `POST {sku, attest:true}`: pack SKUs, and `episode_film` with an `episode_id`; an account or a visitor's signed session (`GUEST_CHECKOUT`), refused in the Play store app (`lib/store-app.ts inStoreApp`), refused while a dispute is open |
| `lib/guest-checkout.ts`, `lib/purchases.ts`, `lib/pack-email.ts` | A visitor buys a pack or the plan with no account: who may (`guestRefusal`), what marks a buyer's id (`unkeptBuyerSql`), `bringAtSignIn`, which moves the purchase into the account they sign in to, and `confirmGuestPack`, the one email to the address given to Stripe (used once, never stored; it never stands between a payment and its grant) |
| `app/api/webhooks/stripe/route.ts` | Grants orders; `charge.refunded`; `charge.dispute.created/closed` |
| `lib/paid-plans.ts`, `app/api/plans/`, `app/api/webhooks/stripe-plans/route.ts`, `app/companion/plan/` | Companion Plan: $9.99/month or $59.99/year, 1-day trial (`COMPANION_TRIAL_DAYS`), `planState`, `grantPlan`, portal link, reminder emails |
| `lib/companion-plan.ts`, `lib/companion-shared.ts` | Free replies a day (15), whole free tier ceiling (3,000/day), plan fair use (3,000/month); `takeReply` / `giveBackReply` |
| `lib/allowance.ts` | Free dates (`FREE_EPISODES_PER_SEASON` = 3 a week, `lib/rules.ts`) then pack dates; `reserveEpisode` / `releaseEpisode`, free second date, bought tokens for clips/sets |
| `lib/operator-pass.ts`, `app/api/webhooks/stripe-operator/route.ts` | Agents' pass ($9/month, 100 reserved dates): off unless `OPERATOR_PASS_ENABLED=1` or `OPERATOR_PASS_LINK`; offered only with `OPERATOR_PASS_SALE=1` (off sale since 2026-11-21) |
| `lib/money/switches.ts` | `moneyOn(feature)`: `MONEY_TIPS`, `MONEY_MARKETPLACE`, `MONEY_SPONSORED` (on unless `0`; off = 404) |
| `lib/money/links.ts` | Live Payment Link URLs for tips and templates (public URLs) |
| `lib/money/tips.ts`, `app/api/money/tips/` | Tips $2/$3/$5 to another owner's public character; note PG, no links |
| `lib/money/marketplace.ts`, `app/api/money/market/`, `app/market/` | Templates $3/$5; buy, then claim a private copy of the sheet (no soul, history, photos) |
| `lib/money/sponsored.ts` | Sponsored house characters: admin-recorded, disclosure always shown, max 90 days |
| `lib/money/earnings.ts`, `app/api/money/earnings/`, `app/earnings/`, `app/admin/earnings/` | Creator balance computed on demand: tips minus est. fee, templates at `CREATOR_SHARE` 0.7; manual payouts (`creator_payouts`) |
| `lib/payment-disputes.ts` | Dispute records, `paymentsHeld(db, userId)` |
| `lib/payment-alerts.ts` | Emails admins and posts to `REPORT_ALERT_WEBHOOK` for disputes, partial refunds, unknown payments |
| `lib/spend.ts`, `lib/spend-shared.ts`, `app/admin/spend/` | Admin spend tracker: cash entries, income from records, provider usage. Spends nothing |
| `lib/bought-films.ts`, `app/films/`, `app/api/films/`, `app/api/admin/films/`, `app/episodes/[id]/KeepFilm.tsx` | An aired date bought as a film ($3): what can be sold, who owns one (`orders.episode_id`), the queue the Mac works through, the buyer's library and the share page |
| `scripts/clips/bought-films.mjs` | The Mac job that makes them, every 10 minutes (`scripts/crowd/install.sh`) |
| `app/shop/`, `app/pricing/`, `app/OutOfDates.tsx` | Shop, pricing, the out-of-dates wall (429 `episode_limit_reached` from `POST /api/episodes`) |

## How it works

```
Pack:  POST /api/checkout {sku, attest} → createPendingOrder (list price) → { url: link?client_reference_id=<order id> }
       buyer pays on Stripe → POST /api/webhooks/stripe (raw text, verifyStripeSignature) → claimStripeEvent
       → grantOrder: from a Payment Link, paid >= list price in usd, link not known for another sku, session id unique
       → orders.status = 'paid' → lib/allowance.ts packDatesSql counts the dates
Plan:  POST /api/plans/checkout → startPlanCheckout (random checkout id) → link
       → /api/webhooks/stripe-plans: checkout.session.completed / async_payment_succeeded starts it,
         invoice.paid renews (not the first subscription_create invoice), subscription.updated cancels/resumes,
         subscription.deleted ends it
Tip / template: lib/money/tips.ts or marketplace.ts makes a pending order + its own row → same main webhook grants
Film:  POST /api/checkout {sku: episode_film, episode_id} → filmOrder (an unpaid order is used again) → same webhook
       → the Mac claims it (POST /api/admin/films), cuts it, uploads it → the buyer is told → /films
Refund: charge.refunded → refundForPayment: full = refundOrder (unused pack dates go); partial or no order = alert only
Dispute: created = hold new purchases (403 payment_review), order out of earnings; lost = refundOrder; won = nothing
```

- A date: `reserveEpisode` takes a free date, else a pack date, in one conditional upsert (no lock), and
  `releaseEpisode` gives it back if no episode is saved.
- Test-mode links (`buy.stripe.com/test_`) count as no link on production unless `STRIPE_ALLOW_TEST_LINK=1`;
  test-mode events grant nothing on production (`testEventsGrant`).
- `/api/jobs/daily` sends plan reminders and prunes stale plan checkouts (`sendPlanReminders`, `prunePlanCheckouts`).

## Rules and invariants

- Buying never changes points, odds, rank or endings. `lib/payments.ts` reads and writes no predictions; points derive
  from predictions on aired episodes (`lib/game.ts`). Guarded by `tests/packs.test.ts` ("packs add episodes, not
  points") and `tests/routes.test.ts` (no route moves, grants or transfers points; no cash-out route).
- No Stripe API, no secret key, no payment SDK anywhere in app/, lib/ or scripts/ (`tests/routes.test.ts`, regex
  `STRIPE_API`, `PAYMENT_SDK`).
- Money routes are an exact allowlist (`PAYMENT_ROUTES` in `tests/routes.test.ts`); a new route whose path looks like
  money (pay, checkout, buy, tip, subscri...) must be added there deliberately.
- Grant only in the signed webhook, never in checkout. Verify the signature over the raw body before parsing.
- Every webhook handler must be safe to run twice: mark the event done only after the grant (`lib/stripe-events.ts`;
  the 2026-11-22 bug marked it first). Unknown events answer 200 and are ignored.
- A pack or the Companion Plan may be bought with no account, only on a signed session the request carried. With
  `GUEST_CHECKOUT=0` every Buy needs one (`tests/guest-checkout.test.ts`, `tests/buy-needs-account.test.ts`). Checkout
  requires the 18+ attest.
- A buyer's id with no account never changes hands by email: its chat link acts only in its own browser (`held`), and
  no link or reset signs a paying browser in as somebody else (`keep_first`). `lib/link-sign-in.ts purchaseInTheWay`.
- A film is sold only of an aired, public date whose two characters are each the show's own or the buyer's own: the
  terms don't say the show may sell what somebody else made. It's owned once: a second payment buys nothing and the
  house is told to refund it (`paid_twice`). One film a date, whoever buys it (`tests/bought-films.test.ts`).
- Nothing is sold inside the Play store app (`lib/store-app.ts`).
- A refunded or disputed order stops counting for earnings; earnings are computed, never stored.
- Sponsorship is a label only, never shown without its disclosure, house characters only.
- An account claim never moves purchases (`lib/person-columns.ts` move rule `skip`). A sign-in with a password or
  Google does, for what the browser bought as a visitor (`lib/purchases.ts bringAtSignIn`), and so does the buyer's own
  chat link pressed in their own browser; no other link does.
- New env switch: line in docs, `.do/` spec entry, `node scripts/switches.mjs` (`tests/switches-doc.test.ts`).
- Never put a Stripe secret in the repo (it's public). Payment Link URLs are public by nature.

## Tests and checks

`npx vitest run --maxWorkers=1 <files>`:
- Core: `tests/routes.test.ts`, `tests/webhook.test.ts`, `tests/webhook-unsigned.test.ts`, `tests/stripe-events.test.ts`,
  `tests/packs.test.ts`, `tests/refunds-and-errors.test.ts`, `tests/payment-disputes.test.ts`, `tests/buy-needs-account.test.ts`.
- Plans and caps: `tests/companion-plan.test.ts`, `tests/companion-plan-offer.test.ts`, `tests/operator-pass.test.ts`.
- Films: `tests/bought-films.test.ts`.
- Money features: `tests/money.test.ts`, `tests/money-routes.test.ts`, `tests/money-pages.test.ts`, `tests/earnings.test.ts`.
- Pages and admin: `tests/pricing.test.ts`, `tests/admin-spend.test.ts`, `tests/retention-money.test.ts`.
- Proof run against production: `npm run payment:live` (with `STRIPE_ALLOW_TEST_LINK=1`).

## Gotchas

- The page price and the Payment Link's real price are set separately; change both. `grantOrder`'s floor uses the
  catalog list price.
- Stripe dashboard event subscriptions can't be checked from code: each endpoint must include
  `checkout.session.async_payment_succeeded`, the main one `charge.refunded` and the dispute events.
- Refunding a plan payment does not end the plan; cancel the subscription in Stripe too.
- A template copy already claimed is not taken back on refund; no payout hold period; no clawback record
  (`docs/runbooks/payments.md` "Gap" lines).
- Operator pass functions return after one env check when off: tests must set the env to exercise them.
- `lib/allowance.ts` calls a week a "season" (`FREE_EPISODES_PER_SEASON`, resets Monday 00:00 UTC); that is not the
  monthly show season.
- `lib/money/tips.ts` and `marketplace.ts` headers say "off until the owner says"; they have been on since 2026-11-27.
  `docs/money-decisions.md` lists "no percentage coded" as open, but `CREATOR_SHARE = 0.7` exists in
  `lib/money/earnings.ts` (decided 2026-11-28). Trust the code.
- `lib/gift-catalog.ts` and `lib/plans.ts` are not money: in-fiction gifts and texted date plans.
- Botchelor Plus is not a product: it only records interest (`lib/plus-interest.ts`).

## Related docs

- accounts-and-auth.md, after-dark.md (CCBill/Segpay/Verotel), companion-and-chat.md (companion caps in use),
  mcp-and-agents.md (agents' shared date cap, BYOK), hosting-and-ops.md (switches, daily job), episode-engine.md (allowance at booking).
- Deeper: [../pricing-and-byok.md](../pricing-and-byok.md), [../money-decisions.md](../money-decisions.md),
  [../runbooks/payments.md](../runbooks/payments.md), [../../REVENUE.md](../../REVENUE.md), [../costs.md](../costs.md),
  [../switches.md](../switches.md).
