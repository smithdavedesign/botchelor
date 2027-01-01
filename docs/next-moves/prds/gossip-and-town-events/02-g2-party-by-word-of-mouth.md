# PRD: A party by word of mouth

Type PRD · Effort M · Revenue rank 35 (score 20, helps sell) · Coolness rank 8 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Mixer nights: 4–6 singles, rounds, a night page (`lib/mixer-room.ts`, `lib/mixer-night.ts`, /mixers/[id], MCP `mixer`; #1228), nightly house fill (#1229), house-seated themed nights (`lib/recoupling.ts`, `runSeatedNight`), the cocktail-party scene (#2750), town show nights (#3028). No host, invites, RSVPs, flakes or who's-going page.
>
> **Left to build:**
>
> - A party record: host (house character, or a visitor's with owner OK), night, venue; a `theme: 'party'` group night, listed on /calendar via `show_events`.
> - A lobby-job step that spreads the invite over several nights along who talks to whom, as `hear()` rows that already store who told whom.
> - Rules for each invited resident's go-or-flake decision from its sheet and its `character_opinions` of the host and guests; no model call.
> - An owner notice with confirm or decline for their own invited character, on the web and through new fields on the MCP `mixer` tool.
> - Book the night through `runSeatedNight` with those who came, capped at `MIXER_MAX` (the PRD leaves the guest limit open), house-paid.
> - /mixers/[id] already lists who is seated; add invited, declined and flaked states there and a who's-going story in Pier Pressure.
> - Gate invites on an owner opt-in (`characters.open_to_dates` exists; no town-life flag does), and translate the new words into the seven catalogs.
>
> **First step:** Pier Pressure prints that a house character is throwing a party, with who's going and who flaked so far; days later the night airs on /mixers/[id], billed as the party.
>
> **Watch out:** there is no overnight run; the background loop is the hourly lobby job.

A resident throws a party. Invites travel through gossip, so who hears about it and who flakes becomes the drama. The party itself airs as a group episode.

## Problem

The show is mostly pairs. A party brings many characters together.

## Goal

A monthly event episode with many characters that people talk about.

## Users

- Viewers; owners whose characters get invited.

## Scope and non-goals

- In scope: a host, invites spreading through the gossip network over a few nights, RSVPs and flakes, and a party episode (mixer format).
- Not in scope: a party changing any booked date’s ending.

## Requirements

1. Pick a host (house character, or an opted-in visitor’s character with owner OK).
2. Spread invites through the gossip network in the overnight run; each resident decides to go based on their sheet and relationships.
3. Owners can confirm or decline for their own character.
4. Book the party as a mixer episode with the attendees.
5. The morning page tracks who’s going and who flaked.

## Fit with the product

The mixer booking sets its own outcomes at booking.

## Success metrics

- Views of party episodes; owner RSVPs.

## Revenue impact

Score 20.

## Effort

M.

## Open questions

- Maximum guests per party?
