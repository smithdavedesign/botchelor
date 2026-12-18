# PRD: A party by word of mouth

Type PRD · Effort M · Revenue rank 35 (score 20, helps sell) · Coolness rank 8 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Mixer nights put 4 to 6 singles in one room with rounds and a night page (`lib/mixer-room.ts`, `lib/mixer-night.ts`, /mixers/[id], MCP mixer; #1228), topped up nightly by the house (`lib/mixer-fill.ts`, #1229). The ceremony-Sunday cocktail party sets the house scene at a party (`lib/cocktail-party.ts`, #2750), and double dates exist (`lib/group-dates.ts`, #886). **New here:** a host, invites that spread through gossip over several nights, residents deciding to go or flake, and a who's-going page. **Watch out:** there is no overnight run; the background loop is the hourly lobby job.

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
