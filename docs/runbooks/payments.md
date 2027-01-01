# Runbook: refunds, disputes and chargebacks

_2026-11-28. Someone asks for their money back, Stripe opens a dispute, or a payment and what it bought disagree. What
the code does on each, and what's left to do by hand. Money decisions are David's; an agent reads and drafts._

**How the show takes money.** Stripe Payment Links only: there's no Stripe API key on the apps, and a test fails if one
appears (`tests/routes.test.ts`; links in `lib/money/links.ts`). So nothing in the app can refund, cancel or contest:
those are done in the Stripe dashboard, and the app hears about some of them through three webhooks (each checks its
signature, `lib/stripe.ts` `verifyStripeSignature`):

| Webhook | Secret | Sells | Events it acts on |
|---|---|---|---|
| `app/api/webhooks/stripe/route.ts` | `STRIPE_WEBHOOK_SECRET` | date packs, films of dates, tips, template sales (`orders`) | `checkout.session.completed`, `checkout.session.async_payment_succeeded` (grant), `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed` |
| `app/api/webhooks/stripe-plans/route.ts` | `STRIPE_PLANS_WEBHOOK_SECRET` | the Companion Plan (`plan_entitlements`) | `checkout.session.completed` and `checkout.session.async_payment_succeeded` (start it once paid; a delayed method such as a bank debit pays in the second), `invoice.paid` (renewal only: the first invoice's `subscription_create` grants nothing, the checkout does), `customer.subscription.updated` (cancel or resume), `customer.subscription.deleted` (ends it) |
| `app/api/webhooks/stripe-operator/route.ts` | `OPERATOR_PASS_WEBHOOK_SECRET` | the agents' operator pass (`operator_entitlements`), off unless `OPERATOR_PASS_ENABLED=1` or `OPERATOR_PASS_LINK` | the same events as the plans; a checkout for an agent the show doesn't know grants nothing (`unknown_agent`, alerted) |

Every other event is answered 200 and ignored. Each endpoint's event list in the Stripe dashboard has to include the
events above, `checkout.session.async_payment_succeeded` too, or a plan paid by a delayed method never starts. The main webhook applies each refund and dispute event once
(`payment_events`, by Stripe's event id), so a retry never refunds or alerts twice. All three webhooks claim events through one helper, `lib/stripe-events.ts` (2026-12-04).

**Alerts.** A dispute opened or closed, a partial refund, a refund with no order and a pass for an unknown agent each
email the admins and the contact address (`payment_alert`, which has the house alerts' reserve beside the daily email
cap) and post one line to `REPORT_ALERT_WEBHOOK` when it's set, the way a content report does (`lib/payment-alerts.ts`).
When neither reached anyone, a `payment_alert` server error is counted by `/api/health`. After Dark doesn't use Stripe (`lib/adult/billing.ts`); its own
processors are below.

**What we promise** (`app/legal/sections.tsx`, "Refunds and cancelling"; `app/pricing/page.tsx`): a pack that doesn't
work, or that you change your mind about within 14 days, is refunded in full on an email with the Stripe receipt; a
refunded tip isn't paid to the creator; no refunds for part of a month of a subscription, except where the law
requires; a valid charge that's disputed may be contested, and the account suspended or closed.

## A refund (David, in Stripe)

1. Find the payment in Stripe → Payments (the person's receipt has its id). Match it to the order:
   `select id, user_id, kind, status, amount_cents from orders where stripe_payment_intent = '<pi_...>'` (read-only).
2. Stripe → the payment → **Refund**, the full amount.
3. Stripe sends `charge.refunded` to the main webhook, which runs `refundForPayment` (`lib/payments.ts`):
   - **Full refund:** the order becomes `refunded` (`refundOrder`). A pack's dates not yet used are taken back
     (`pack_episode_usage` is capped at what's left of the person's paid dates).
   - **Partial refund:** nothing changes in the app; it's recorded (`payment_events`, outcome `partial`) and the house is
     alerted with the order and the amounts.
   - **No matching order** (a subscription's charge, or a payment made before its order): `unknown_payment`, recorded
     and alerted the same way.
4. **Check:** the order's `status` is `refunded`, and for a pack, its unused dates are gone (`pack_episode_usage`).

Check once that Stripe → Developers → Webhooks → the main endpoint is sent `charge.refunded`; the code can't tell
whether it is.

A partial refund is a call made by hand (the terms promise refunds in full): on its alert, leave it, or mark the order
refunded with `refundOrder(db, '<order id>')` from a script (or its SQL, `lib/payments.ts`).

Gap: a template copy the buyer already made isn't taken back on a refund (`refundOrder` touches only `orders` and
`pack_episode_usage`). The terms promise only that a template refunded before it was copied can't be copied.

## Bought with no account (since 2026-12-31)

A visitor may buy a pack with no account ([accounts-and-byok.md](../accounts-and-byok.md), "Buying without an
account"). The order is on their anonymous id until they make an account in that browser.

- **What the buyer was told.** A buyer with no account gets one email at the address they gave Stripe, "Your dates on
  Botchelor" (`lib/pack-email.ts`; `email_sends.kind = 'pack_confirmation'`): the dates are in the browser that paid,
  an account made there keeps them, and to reply with the Stripe receipt if that browser is gone. A reply to it is the
  next case. When none went, the show's log says why: `[stripe] no pack confirmation for session <cs_…>: <why>`
  (`no_address`, `address_off`, `capped`, `failed`, `unavailable`).
- **How many bought and haven't kept.** Buyers with no account a week after paying:
  `select count(distinct o.user_id) from orders o where o.status = 'paid' and o.paid_at between '2026-12-31' and now() - interval '7 days' and not exists (select 1 from accounts a where a.user_id = o.user_id and coalesce(a.handle, a.email, a.google_sub, a.password_hash) is not null)`.
  While it stays at 0 or 1, by hand is enough; past that, build the one-press keep button
  ([accounts-and-byok.md](../accounts-and-byok.md), "Buying without an account").
- **A receipt alone is not the buyer.** An address mistyped on Stripe's page sends a stranger both Stripe's receipt and
  our confirmation. Before moving an order on a receipt, look at the id it is on: `select max(created_at) from
  episodes where creator_id = '<order's user_id>'` and whether its dates are being used (`pack_episode_usage`). An id
  still in use is the buyer's own browser at work: don't move it; answer that the dates are in the browser they were
  bought in and an account made there keeps them. Move an order only off an id that has gone quiet.
- **"I bought dates and they're gone" (cleared cookies, another device).** Ask for the Stripe receipt. Find the order by
  its payment: `select id, user_id, status, episodes from orders where stripe_payment_intent = '<pi_…>'` (the receipt's
  payment id, in Stripe's dashboard). If they have an account now, move it: in a session that may write,
  `select` the account's id by handle or address, then call `bringPurchases(db, '<order's user_id>', '<account id>')`
  (`lib/purchases.ts`), which moves the orders, the grants and the count of dates used together. No account: ask them to
  make one first.
- **A purchase left behind** (the alert "A purchase didn't follow its buyer's sign-in"): the same call, with the two ids
  the alert names.
- **One date short after signing in:** a date booked on a pack as a visitor, which failed after they signed in, was
  given back to the old id. Add one to the account by hand (`POST /api/admin/tokens`).
- **"One person, two running plans"** (the alert), two ways. A visitor who subscribed with no account signed in to an
  account whose own plan renews too: both rows are kept, each with its `stripe_subscription_id`, and the alert names
  both ids. Or a new subscription started for somebody whose plan already renews under another one: nothing was
  written for the new one, and the alert names its subscription id. Either way both bill until one is cancelled:
  cancel and refund one in Stripe (the newer, unless they say otherwise); a row ends when Stripe says so.
- **A visitor's plan and a lost browser:** they can cancel without us, in Stripe's billing portal, with the address
  they paid with (the link is in their confirmation). To move the plan into an account they've made since, it's the
  same `bringPurchases` call.
- **Never** hand a purchase to somebody on the strength of an email address alone: the address Stripe has is whatever
  the buyer typed.

## A film somebody bought (since 2026-12-31)

An aired date bought as a film, $3 (`lib/bought-films.ts`). It's made after it's paid for, on David's Mac
(`com.user.botchelor-films`, every ten minutes, log `~/.botchelor-crowd/logs/films.log`), so the Mac has to be awake.
The page tells the buyer it's usually ready within a day.

- **"A film somebody paid for isn't made after 12 hours"** (the alert): it names the order, the date and what
  went wrong last. Mac asleep or job off: wake it, or run it now with
  `launchctl kickstart gui/$(id -u)/com.user.botchelor-films`. To see what waits:
  `select e.episode_id, e.attempts, e.last_error from episode_films e where e.made_at is null` (read-only).
  After 12 failed tries the job stops asking for it. Fix the cause, then set `attempts = 0` on its row (a write, so
  David's), or refund it.
- **It can't be made** (the date was hidden or taken down before the job reached it): the buyer's page says so. Refund
  it in Stripe, in full.
- **"Paid twice"** (the alert): a film is owned once, and somebody paid for the same order again (Back, then pay). The
  second payment bought nothing: refund that one, by the payment id in the alert, and leave the first.
- **A refund** takes the film off the buyer's page; the file stays while anybody else owns it. A copy they downloaded
  is theirs to keep.
- **Somebody lost it** (cleared cookies, another device): the same as a pack, above.

## A subscription (Companion Plan, operator pass)

- **Cancel:** the person does it in Stripe's billing portal (`STRIPE_PORTAL_LINK`, `lib/paid-plans.ts`), or David in
  Stripe → the subscription → Cancel. "At period end" sends `customer.subscription.updated`: the plan is `cancelled`
  and stays open until `period_end`. "Immediately" sends `customer.subscription.deleted`: it's `lapsed` at once.
- **Refund a renewal:** refund it in Stripe, and cancel the subscription immediately if the plan should end too.

Refunding a plan's payment doesn't end the plan by itself: cancel the subscription in Stripe too (above). The main
webhook hears the refund as one with no order and alerts, saying so.

## A dispute or chargeback (David, in Stripe)

Stripe → Disputes shows it with its reason and the date evidence is due. The main webhook records each one
(`payment_disputes`, `lib/payment-disputes.ts`) and alerts the house, with the order, the reason and the due date:

- **Opened** (`charge.dispute.created`): the order stays `paid` and what it bought stays, since a contested dispute can
  be won. While it's open, the buyer can't start another purchase (packs, tips, templates, plans: 403
  `payment_review`), and the order doesn't count toward a creator's earnings.
- **Lost** (`charge.dispute.closed` with `lost`, which is also what accepting it in Stripe ends as): the same as a full
  refund (`refundOrder`): the order is `refunded`, a pack's unused dates go, and it never counts toward earnings.
- **Won, or closed otherwise:** recorded; the order stands and purchases open again.
- **No matching order** (a plan's or the pass's charge): recorded and alerted; nothing else changes.

Done 2026-11-29: the main endpoint is subscribed to `charge.dispute.created` and `charge.dispute.closed` (Stripe →
Developers → Webhooks). The code can't tell whether it still is, so re-check it there after any change to the endpoint. Disputes are account-wide events, so the main endpoint alone hears them all.

So, for each dispute:

1. **Decide: contest or accept.** Contest a valid charge with what we have: the order row (`paid_at`, the payment link,
   the amount), what was used (`pack_episode_usage`, the dates made), and the terms and pricing pages as they were.
   Stripe's form takes it; submit before the due date.
2. **Accept (or lose):** the webhook refunds the order when Stripe closes the dispute as lost. Check the order's
   `status` is `refunded`; if the endpoint wasn't sent the event, run `refundOrder` for the order by hand.
3. **The account:** the terms allow suspending or closing it ([abuse.md](abuse.md); `orders.user_id` names it). Note
   the dispute in the ban's reason.

## What a creator is owed, and a refund after a payout

Creators' earnings are worked out on demand, not stored (`lib/money/earnings.ts`): a tip earns its amount less an
estimated Stripe fee (2.9% + 30¢), a template sale 70% (`CREATOR_SHARE`), counting only orders whose `status` is
`paid`. Payouts are made by hand, monthly, from $10 owed (`docs/money-decisions.md`), and recorded on /admin/earnings
(`creator_payouts`). Owed is earned minus paid out, never below zero.

- **Refund before the payout:** the order stops counting; the creator's balance drops by itself. An open dispute holds
  the order out of the balance until it closes.
- **Refund or lost dispute after the payout:** earned falls below paid out; the balance shows $0 and the difference
  quietly comes out of their next earnings.

Gap: no hold period: a tip counts toward a payout the moment it's paid, so a refund or dispute can come after the
money left. Waiting out the 14-day refund window before paying is a choice made by hand at payout time.

Gap: no record of a clawback: nothing tells the creator, or the admin, that a payout was later refunded. Check
`orders` refunded after the creator's last payout before paying them again.

## After Dark's processors (when they're set up)

CCBill, Segpay and Verotel each have a postback route (`app/api/after-dark/billing/{ccbill,segpay,verotel}/route.ts`),
on only when their settings are present. A `chargeback` or `refund` there ends the subscription at once and flags the
account (`lib/adult/billing.ts` `applyBillingEvent`); a token pack's refund or chargeback takes its tokens back. A
flagged account can't subscribe, buy tokens or verify (403 `billing_review`) until an admin clears it
(`POST /api/admin/after-dark/billing`).

## Who does what

David refunds, contests and pays out (Stripe and the payout methods are his). An agent finds the order and the
account, reads the webhook's log line, runs `refundOrder` when David says so, and drafts the dispute's evidence.
