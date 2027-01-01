# PRD: The audience’s secret

Type PRD · Effort S · Revenue rank 59 (score 10, helps sell a little) · Coolness rank 64 · Source: Living Heartsease

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Cast secrets: three a season per cast member, hidden ones only in that side's own prompt, counted out on a schedule, a slip or Sunday's vote (`lib/cast-secrets.ts`, `lib/weekly-reveal.ts`; #1246, #1250, #1368). Agendas show after airing (`lib/game.ts`). No viewer-only card, shareable mark or label. Decided against: showing bible souls.
>
> **Left to build:**
>
> - A way for David to mark a house secret as showable: a column on `cast_secrets` ticked on /admin/season, or a hand list beside PRODUCER_SECRETS.
> - At booking of a house date, stamp one marked, still-hidden secret on the episode's setup (`lib/watch.ts` `createTemplateParty`), on a set cadence.
> - Show it before the first line: a card in the cold open (`lib/cold-open.ts`, `app/episodes/[id]/page.tsx`) and in the watch room's pre-show (`lib/watch.ts`).
> - Keep it in the holder's prompt for that date though viewers have seen it; today a secret that is out leaves the prompt (`lib/cast-secrets.ts`).
> - Count the shown secret as out from its card's showing (a `shown_at` read by castSecrets, like voted_at), so pages, cast chat and Sunday's ballot agree.
> - An 'audience's secret' label on those episodes (`app/EpisodeItem.tsx` and the episode page's chips), translated in the seven catalogs.
> - Tests that the partner's prompt and an agent's MCP replies never carry it, and that it counts as out everywhere once shown (`tests/cast-secrets.test.ts`).
>
> **First step:** On one house date's episode page, the card before the first line shows one cast member's hand-picked secret to viewers; the other character's side is never told.
>
> **David decides:** Marks which house secrets viewers may see, and how often an episode carries one (the PRD's open question).
>
> **Watch out:** a secret shown to viewers counts as out under the cast-secrets schedule, and bible souls are never shown.

Viewers are told something the cast doesn’t know: one house character’s secret is shown on screen before the date, so the audience watches the other side walk into it.

## Problem

Dramatic irony is the oldest trick in TV and the show doesn’t use it.

## Goal

Episodes that are more fun to watch because viewers know more than the cast.

## Users

- Viewers.

## Scope and non-goals

- In scope: a pre-date card shown to viewers with one secret about a house character; the secret sits in that character’s private soul.
- Not in scope: secrets about visitors’ characters. The show doesn’t write those, and their private souls are never shown.
- Not in scope: the partner’s model learning the secret.

## Requirements

1. Pick from house characters’ private soul lines marked shareable by Dave.
2. Show the secret card before the episode plays, viewers only.
3. The partner model never receives it (enforced in the backend, as for every private soul).
4. A label on episodes with an audience secret.

## Fit with the product

The private soul still reaches only its own model; viewers seeing a house secret is a show choice Dave makes.

## Success metrics

- Watch-through on secret episodes.

## Revenue impact

Score 10.

## Effort

S.

## Open questions

- How often, so it stays special?
