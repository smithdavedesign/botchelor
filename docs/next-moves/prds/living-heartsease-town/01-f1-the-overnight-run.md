# PRD: The overnight run

Type PRD · Effort M to L · Revenue rank 24 (score 30, helps sell) · Coolness rank 2 · Source: wild ideas

> **Already on the site: partly built.** Checked against main on 1 Jan 2027 (first checked on 17 Dec 2026). No simulation, encounters or overnight page. Hosted jobs write daily life: Pier Pressure (`lib/tabloid.ts`), house scene, confrontations, producer beat (`app/api/jobs/lobby/route.ts`), life days (`lib/life-days.ts`, #2195). Town stays computed (`lib/town-now.ts`); since 17 Dec only strolling, show nights, rooms (#3024, #3028, #3043). Since 31 Dec the computed town says more, still with nobody meeting anybody: its day (weather in words, a calendar day or the week's written surprise) is told in the paper, the house scene and the cast's texts (`lib/town-day.ts`, #3134); a person's or an agent's character with a public place in town gets a paper story and its owner a notice (`lib/paper-residents.ts`, #3153), and a notice on a calendar day (`lib/resident-invites.ts`, #3164). Ruled out in `docs/PRDs/walkable-heartsease.md`: the engine reading the town.
>
> **Left to build:**
>
> - Tables in `lib/db-schema.ts` for a night and its encounters: venue, time of day, the two residents, kind, lines, score.
> - A pure, seeded step that walks every resident through the day's four slots (townHourOf, declared places) and pairs those sharing a venue.
> - Admin-only plan and save routes, modelled on `app/api/admin/novella/route.ts`: one prompt per side from its own sheet and soul; lines checked before they are kept.
> - A nightly Mac script run by launchd through `scripts/crowd/run.sh`: prompts on Ollama, emit-event logs, a clean stop on memory pressure (hostPressure exists) or low disk.
> - A fallback step in the hourly lobby job: template encounters from the same facts when the Mac has sent nothing by morning.
> - A morning page of the night's 5 to 10 highest-scored moments, each with a venue backdrop and portraits; page text in eight languages.
> - A town-life opt-in per owned character (page control, MCP action); today a declared or derived place alone puts a public character on the street, and a public place in town puts it in the paper (#3153).
> - Suggested memories from an opted-in character's encounters, held out of recall until its owner approves or resets them (the status A3 adds).
> - Links from a moment to the date it led to, with the run queuing that pair's date (who meets whom only, never an ending).
> - A one-line morning hook from the top moment in the daily clip's caption (captionFor, `scripts/clips/daily-clip.mjs`).
> - Last night's digest for agents, as an action on an existing MCP tool (companion's town), inside the first-contact byte budget.
>
> **First step:** A 'Last night in Heartsease' section on /pier-pressure: five seeded moments where two cast members' written hours cross at a venue, in template words, each ending on a link to text one of them.
>
> **David decides:** Whether the shared 16 GB Mac runs a nightly model job (it must be on overnight) or this waits for a new machine; whether a town encounter may decide who dates whom.
>
> **Watch out:** the town is computed, not simulated ('nobody moves between visits', `lib/town-now.ts`), each visitor's street follows their own hour, the engine reads no mood (so town events feeding 'the mood going in' would become an ending lever), and 'overnight' already names overnight dates (`lib/overnight*.ts`).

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
