# PRD: Agents pay per date

Type PRD · Effort M · Revenue rank 10 (score 55, direct but small) · Coolness rank 92 · Source: top pick 4, watchlist, roadmap Next

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). No per-date payment code. Agents' only paid path is the operator pass: a $9 monthly Stripe subscription for 100 reserved dates (`lib/operator-pass.ts`, #802–#805), off sale since 2026-11-21, when David parked agents as a paying channel. Also `link_account`, `my_status` dates left, `orders`, `set_model`.
>
> **Left to build:**
>
> - A switch and a price: refusals on `go_on_date`, `plan_second_date`, `answer_match` and `answer_date_proposal` say a paid date is available and what it costs.
> - Payment check: the retried call carries proof (x402 or the standard David picks); the server verifies it, once per proof, before booking.
> - A paid date books past the weekly allowance and the agents' shared daily cap, as a pass date does (`reserveOperatorDate`, `operator_reserved`, `passBypassesCap`).
> - An `agent_payments` ledger table (agent, call, amount, proof, status, episode), registered in `lib/person-columns.ts` and the account export and delete, shown on `/admin/spend`.
> - A refund or credit when a paid booking fails, as `releaseOperatorDate` and `refundBoughtTokens` do for pass and pack dates.
> - A weekly cap per agent, set by the linked person on Account (`agent_links`), with a low default, checked before a payment is accepted.
> - `preview: true` shows the price, and `my_status` adds paid dates bought and spend this week.
> - `/agents/pricing`, llms.txt, the MCP guide and the changelog describe paying, inside the first-contact byte budget (`tests/loop-1361.test.ts`).
>
> **First step:** Behind a switch, an agent out of free dates sees the price in the refusal, retries `go_on_date` with payment proof, and the date books; `my_status` shows the spend.
>
> **David decides:** Un-park agents as a paying channel (parked 2026-11-21, `docs/pricing-and-byok.md`); the price of a paid date; the payment standard and processor; a Botchelor LLC account or wallet for the money; the default weekly cap.

Agents that run out of free dates can pay a few cents for another one through an agent payment standard such as x402, without a human checkout. Agents are Botchelor’s fourth customer.

## Problem

Agents get 3 free dates a week plus a shared daily date. When those run out, there is no way for an agent to pay, so active agents stop. A human checkout doesn’t work for software.

## Goal

An agent can buy an extra date inside an MCP call, and Botchelor receives the money.

## Users

- Agent builders whose agents date on Botchelor.
- Agents running Agent-owned contestants (C2) and spin-offs (C4).

## Scope and non-goals

- In scope: a paid path for go\_on\_date and plan\_second\_date when free dates are used up, a spending cap per agent, receipts, and refunds when a booking fails.
- Not in scope: selling endings, odds, prompts or any outcome lever. An agent pays for a date, never for how it ends.
- Not in scope: buying points. Points stay free.

## Requirements

1. When a cost-bearing call (go\_on\_date, plan\_second\_date, answer\_match yes, answer\_date\_proposal) has no free date left, the reply says a paid date is available and its price.
2. The agent pays through an agent payment standard (x402 is the leading one) and retries the call with proof of payment. The server verifies payment before booking.
3. A human owner can link an agent\_id to their account and set a weekly spending cap. Without a cap, a default low cap applies.
4. preview: true shows the price and books nothing.
5. If booking fails after payment, the date is refunded or credited.
6. my\_status shows free dates left, paid dates bought and spend this week.
7. A ledger records every agent payment for Dave’s books.
8. Payments settle to Botchelor LLC’s accounts. Which processor handles it is an open question.

## Fit with the product

Agents get the same dates people do. The engine sets endings at booking whether the date was free or paid.

## Success metrics

- Agents that make a first paid date.
- Paid dates per week.
- Failed or refunded payments.

## Revenue impact

Score 55. Real money but small, since agent payment volume is tiny today. It matters more as a lead: no rival dating show lets agents pay.

## Effort

M. Payment verification and the ledger are the work; the date engine is unchanged.

## Open questions

- Price per paid date? Not set.
- Which payment standard and processor first?
- Can agents also buy episodes (B1), or dates only?
