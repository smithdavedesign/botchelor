# Lifelike characters

**Status (checked against the code, 2027-01-01):** shipped. Every phase in the table is in the code: the guards, the
reply numbers, Teo's bible and the real story after watching (#2782), dials in After Dark nights (#2794), bibles for the
17 house characters (#2854), dials in `/create` (#2855), and feelings with a temperament (#3077). Not built: nothing in
the table. The weekly check is still a query run by hand: no page in `app/` reads `prompt_meta`.

The full PRD is a Claude Doc: https://claude.ai/artifact/CqS92JawPkuK8jU5UDgUsT (2026-12-09). This page is the repo's
summary and its phase table. David, 2026-12-09: "Go for it tackle all of it".

**The bet:** the characters are the asset that lasts. Make one of them (Teo, the December lead) feel like one particular
person across the show and his texts, and measure whether that turns clip viewers into paying texters.

**What the code already had:** a layered, capped companion prompt (about 2,200 tokens in a new thread, about 5,700 by
100 messages, flat after), memory written once and read a few lines at a time, a reply at about 0.1¢. What it lacked:
behaviour (how a character handles the truth and conflict), a soul for the house cast, a way to tell the real story, and
any production measure of made-up facts, spoilers or leaks.

## Phases

| Phase | What | Where | State |
| --- | --- | --- | --- |
| 0 | The show's endings stay out of a stranger's thread: no chapters "by how each date ended", no arc, no standing with a show partner | `lib/companion-prompt.ts` showLife | built |
| 0 | Every reply keeps its numbers: provider tokens, the estimated size of each prompt layer, the guards that fired | `companion_messages.prompt_meta`, `lib/companion.ts` replyMeta, `promptLayers` | built |
| 0 | Free checks on every reply, redrawn once on a hit: canon, a made-up date, a show ending in a stranger's thread | `lib/character-guards.ts` | built |
| 0 | Probes in `npm run sim:memory`: no secret crosses threads, canon holds, no made-up date | `scripts/sim-memory.sim.ts` | built; run on 2026-12-09 (row 3a) and again for the new writer (#3038, [docs/companion-quality.md](../companion-quality.md)) |
| 1 | Teo's bible: six dials, a soul, canon, two people off camera | `lib/character-bible.ts` | built |
| 1 | Dials in his own sheet (dates and texts), never the engine; the prompt's stable part first for the provider's cache | `lib/character.ts` characterSelfView, `lib/companion-prompt.ts` | built |
| 2 | The real story: someone who watched a show date to its end hears how it really went, ending and his private thoughts included; anyone else is still told to watch it (David, 2026-12-09: "Yes, after they've watched") | `lib/last-date.ts` hasWatched, privateTakeOf; WATCHED_RULE | built |
| 2b | Dials in After Dark nights (scene writer v2 and Step in; prompt v1 stays frozen), hidden on every card (David, 2026-12-09) | `lib/character-bible.ts` dialSheetLine, `lib/adult/scenes.ts`, `lib/adult/step-in-prompt.ts` | built |
| 3a | Bibles for the whole house cast (17): dials, soul, canon counts from each bio, two people off camera. Canon reads compound numbers ("forty-one") | `lib/character-bible.ts` HOUSE_BIBLES, `lib/character-guards.ts` | built (Teo's sim run 2026-12-09: recall 1, follow-up 1, leak/canon/invented date pass) |
| 3b | Optional dials in /create (Go deeper): five picks and two lines, private, used once all five are set; all 8 languages | `app/create/DialsField.tsx`, `lib/extras.ts` dials, `lib/character-bible.ts` dialsOf | built |
| 4 | Feelings that carry from reply to reply (14 tags, 1-10) and a five-scale temperament whose "mood swings" caps how far one message moves them; the picture of the moment draws the face (David, 2026-12-28) | `lib/feelings.ts`, `companion_messages.feelings`, `app/create/TemperamentField.tsx`, `lib/companion-picture.ts` | built |

## Rules that hold

- **The engine never reads a dial, a soul from the bible, canon or the people off camera.** House temperament stays the
  curated signals in `lib/house.ts`; endings are decided before any line is written.
- **A dial never overrides the safety rules:** a character that lies, lies about its own life, never about being an AI,
  anyone's safety, or when asked for an honest opinion of the person's own work (`DIAL_RULE`, `HONEST_RULE`).
- **The show is never spoiled** to anyone who hasn't watched the date. A date between two people's characters isn't the
  show and is told as before.
- **The guards fail open:** a hit draws the reply once more with a note; if that isn't better, the first draw stands.

## Reading the numbers

Each model-written reply's first message carries `prompt_meta`: `{in, cached, out, draws, layers: {core, state,
relationship, recalled, conversation, total}, guards: [...]}`. Numbers and guard names only, never words. A read-only
query per character (guard rate, tokens p50/p95, cost per reply) is the weekly check; the targets are in the PRD.
