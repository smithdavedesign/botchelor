# PRD: The overnight run

Type PRD · Effort M to L · Revenue rank 24 (score 30, helps sell) · Coolness rank 2 · Source: wild ideas

> **Already on the site: partly built.** Checked against main on 17 Dec 2026. Life between dates already runs every day, on hosted models, not the Mac. The hourly lobby job (a DigitalOcean scheduled job, `app/api/jobs/lobby/route.ts`) writes the daily house scene, confrontations and a weekly challenge, the leaked cast chat, the day's Pier Pressure issue, the producer's nightly beat for tomorrow, the voted situation date and one house couple's overnight date (#1649, #1650, #1278, #2961, #1652, #1234, #1646). The daily job on GitHub Actions writes a day in the life every 3 days for active owned characters, weekly lessons, memory chapters and house-paid life dates (`app/api/jobs/daily/route.ts`, `lib/life-days.ts`; #2859, #2195, #1647, #2189, #1620). Background words use the free Gemini model with template fallbacks (`lib/model.ts`), and Pier Pressure is the daily 'what happened' page. The house crowd is the precedent for local models: bots on Ollama on the Mac, with a server backstop when it sleeps (`scripts/crowd/`, `lib/away.ts`). **New here:** a nightly simulation of residents moving through venues, per-character encounters, a 5 to 10 moment digest, and suggested memories. **Watch out:** the town is computed, not simulated ('nobody moves between visits', `lib/town-now.ts`), each visitor's street follows their own hour, the engine reads no mood (so town events feeding 'the mood going in' would become an ending lever), and 'overnight' already names overnight dates (`lib/overnight*.ts`).

While everyone sleeps, the Mac runs the town: residents go about their night, bump into each other, gossip and make plans. In the morning viewers wake up to a short “what happened overnight” page.

## Problem

Nothing happens on Botchelor between dates, so there is no reason to check in every day.

## Goal

A daily morning page that gives people a reason to come back, made for close to nothing on the Mac.

## Users

- Daily visitors.
- Owners whose characters live in town (opt-in).

## Scope and non-goals

- In scope: a nightly simulation of house characters and opted-in visitors’ characters, a morning digest of 5 to 10 moments, and suggested memories for owners.
- Not in scope: overnight events setting any date’s ending. They can set up who meets whom and the mood going in, which the engine reads at booking.
- Not in scope: paid models overnight.

## Requirements

1. A nightly job on the Mac steps each resident through a short schedule (F2) and resolves encounters at venues.
2. Each encounter is a few lines written by local models from each character’s sheet; private souls stay with their own model.
3. Pick the 5 to 10 best moments for a morning page with short text and stills.
4. For opted-in visitors’ characters, overnight events become suggested memories the owner approves or resets (A3).
5. The job checks disk and memory first and stops cleanly if the Mac is low (it has had 5 to 13 GB free and nearly full swap).
6. The morning page links to any dates booked from overnight events.
7. A one-line morning hook for the daily drop (D1).

## Fit with the product

Local models, owner-approved memories, endings still set at booking. This is the backbone that F2 to F19 and the gossip doc (G) build on.

## Success metrics

- Daily returning visitors.
- Morning page views.
- Owners opting their character into town.

## Revenue impact

Score 30. Daily visits mean more chances to sell.

## Effort

M to L. The simulation loop, encounter writing and digest.

## Open questions

- How many residents can the Mac run per night?
- Does this wait for a new machine?
