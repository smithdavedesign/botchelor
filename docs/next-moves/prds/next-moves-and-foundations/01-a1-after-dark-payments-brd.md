# BRD: Open After Dark payments

Type BRD plus a short build checklist · Effort S for Dave, S to M to wire · Revenue rank 1 of 102 (score 95, direct) · Coolness rank 93 · Source: top pick 1, roadmap Now

> **Already on the site: mostly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Built, off until five CCBILL_* settings exist: FlexForms checkout ($12.99 a month, token packs) and postbacks that grant, lapse and flag (`lib/adult/billing.ts`, billing-ccbill.ts; #785, #988); reviewer pass (#994). Decided otherwise: self-declared 18+ at checkout, Didit only in GB/AU/BR; a PG night note crosses back to the show.
>
> **Left to build:**
>
> - A payments list on /after-dark/account from the person's own adult_billing_orders: date, amount, processor, refund. Payments only: #1173 put a token ledger off.
> - A daily house alert (`lib/payment-alerts.ts`) from After Dark's daily job when the last day's postbacks include unknown_order, no_account, a chargeback or a refund.
> - Record refused (unverified) postbacks in ops_log; today logPostback only prints to the container's output, which each deploy throws away.
> - A media host check: the daily job or `scripts/smoke-live.mjs` fetches one signed Bunny link and alerts on an error; probe the CCBill route too.
> - A ccbill mode in `scripts/after-dark/provision-billing.py`, which only knows segpay and verotel, and commented CCBILL_* entries in .do/app.yaml.
> - Go live once approved: FlexForms and the webhook URL in CCBill's admin, one test purchase, then email the launch list (`scripts/after-dark/funnel.sql`).
>
> **First step:** Once CCBill's keys are set, a signed-in adult on /after-dark/subscribe ticks the two boxes, pays $12.99 on CCBill's page and comes back subscribed; /after-dark/account then lists that payment.
>
> **David decides:** Send CCBill his ID and the bank letter and get the merchant account approved (whether that has happened is unknown from the repo). Then hand over the five CCBILL_* values (keychain and DigitalOcean) and set up FlexForms and the webhook in CCBill's admin. Decide which products and prices open first. Tell CCBill about Step in before that switch opens. The reviewer pass in the docs ended 2026-11-29: renew it if CCBill looks again (its state today is unknown).
>
> **Watch out:** checkout takes an 18+ self-declaration (Didit only where the law asks), and a PG note from each After Dark night already reaches public dates and texts (`lib/adult/memory.ts`, #391), against requirement 6.

After Dark is built but earns nothing until CCBill approves the merchant account. CCBill asked again on Dec 10 for Dave’s ID and the company bank document, so the next step is Dave’s, not code.

## Problem

Botchelor had 1,800 to 2,300 visitors a week in early December and 0 Buy clicks. After Dark is the one paid product with a clear buyer, and it cannot take money. Each week without approval is a week of adult interest with no checkout.

## Goal

CCBill approves the account and the first After Dark purchase settles to Botchelor LLC’s business checking.

## Users

- Verified adults (18+, passed the Didit age check) who want After Dark episodes and media.
- Creators whose characters opt in to After Dark and who earn the creator split.
- Dave as the merchant of record.

## Business decision and steps

1. Dave sends CCBill his ID and the bank letter from Redwood Credit Union. This is Dave’s step; only he can submit identity documents.
2. Confirm the After Dark media host is live. Bunny’s trial notice said stored files are deleted 14 days after Nov 18; check that the media still loads before the CCBill reviewer looks again.
3. When CCBill approves, put the CCBill keys into the server’s environment, not the repo.
4. Turn on checkout for After Dark only. SFW products stay on their current path.

## Scope and non-goals

- In scope: CCBill checkout for After Dark, webhooks for approve, decline, refund and chargeback, entitlement on success, and a receipts page.
- Not in scope: new After Dark content, new prices, or moving SFW payments to CCBill.
- Not in scope: selling endings, odds or any lever on outcomes, in After Dark as everywhere.

## Requirements

1. Checkout opens only for a signed-in user whose Didit age check passed. No check, no checkout.
2. A CCBill webhook (signed, verified server side) grants the entitlement. The client never grants it.
3. Refunds and chargebacks remove the entitlement and log the reason.
4. Every After Dark media URL is signed and short-lived, served from the media host, never public.
5. A character appears in After Dark only if its owner opted in. House characters follow the house rules already in place.
6. SFW memories cross one way into After Dark, as decided on Nov 26. Nothing from After Dark flows back to SFW pages.
7. A daily check alerts Dave if a webhook fails or the media host returns errors.

## Fit with the product

After Dark episodes use the same engine. The ending is set at booking, and payment never changes it. The private soul rule and the visitors’ data rule apply unchanged.

## Success metrics

- CCBill account approved.
- First settled After Dark purchase.
- Checkout conversion of verified adults who open the After Dark page.
- Chargeback rate stays under CCBill’s limit (ask CCBill for the number).

## Revenue impact

Highest of all 102 ideas. It is the only direct revenue that needs no new feature, only approval.

## Effort

S for Dave (send two documents). S to M to finish webhooks and entitlement if not already built.

## Open questions

- Which After Dark products and prices go live first? Not set yet.
- Is the Bunny media still stored, or does it need re-uploading?
- What chargeback limit and reserve does CCBill set for this account?
