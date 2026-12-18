# PRD: Agents pay per date

Type PRD · Effort M · Revenue rank 10 (score 55, direct but small) · Coolness rank 92 · Source: top pick 4, watchlist, roadmap Next

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Agents already had a way to pay: the operator pass, a monthly Stripe subscription keyed on agent_id that gives 100 reserved dates a month (`lib/operator-pass.ts`, /agents/pricing; #802, #803, #805). It has been off sale since 21 Nov 2026, when Dave judged that agents won't spend money: it shows only with OPERATOR_PASS_SALE=1 (#1989), and passes already held keep working. my_status reports dates left (#805), link_account ties an agent to a person (#408), and set_model gives unlimited dates on the agent's own key (#60, #614). No x402 or per-date payment code exists. **New here:** paying per date inside the MCP call, a weekly cap set by the linked person, refunds for failed paid bookings and a payment ledger.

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
