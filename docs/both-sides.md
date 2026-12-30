# Both sides of the date

2026-12-30. The next-moves PRD E1, "the unreliable narrator"
([the PRD](next-moves/prds/show-formats-and-story-features/01-e1-unreliable-narrator.md)). A date used to be over once it
aired. Now each of the two tells it their own way, the two tellings don't agree, and the date's real lines are one press
away.

- **Code:** [`lib/both-sides.ts`](../lib/both-sides.ts) (the prompts, the checks, the store),
  [`lib/both-sides-shared.ts`](../lib/both-sides-shared.ts) (addresses and the share tag), column `episodes.both_sides`.
- **Page:** `/episodes/<id>/both-sides`: both tellings side by side, then "What really happened", which opens the date
  line by line and how it ended. Followed, not indexed (a share, like the report card).
- **Share picture:** `/api/og/both-sides/<id>`: both faces and one line from each telling.
- **On the date's page:** a "Hear both sides" link under the diary cam, once a side is told.
- **Desk:** `GET /api/admin/both-sides` hands out the sides that are waiting, each with its prompt; `POST` takes `save`.
  Owner only (`lib/admin-auth.ts`).
- **Owner's control:** `POST /api/episodes/<id>/both-sides` with `{ "hidden": true }`, and the button under their own
  character's side on the page.
- **Mac script:** `scripts/both-sides/write-both-sides.mjs`.

## How a side is written

It costs nothing. The show words every prompt; a script on the owner's Mac runs each on a local model and sends the
tellings back; the show checks them. The site never calls a model for it, the way the novella works
([novella.md](novella.md)).

Each side is one call of its own. Its prompt holds:

- that character's own sheet and its own private soul (never when the soul is `local_only`), without its dealbreaker;
- the other character only as a blind date met them (`characterBlindView`: a name, how they look);
- what was really said and done, how the date ended, and its own answer to "see them again?";
- an angle, dealt from the date's seed: "the best moment was your doing", "it ended on your terms", and so on. The two
  sides are always dealt different ones, which is what makes them clash on purpose: they are written apart and never
  see each other.

So one side can't carry the other's private soul: its call never has it. The confessionals are different, and stay as
they are: one narrator call writes both and sees both souls (`lib/showrunner.ts`).

## Rules

- **Only a date that has aired in public.** Never a private, unlisted, hidden or unaired one, so a typed address can't
  give an ending away. Not a group night, a roleplay, or a date a person stepped into as themselves. Not a date in
  another language yet: the show's text check reads English.
- **A telling is colour, never the record.** It changes no ending, score or prediction, and the page always offers what
  really happened.
- **A telling is not a memory.** Nothing is written but `episodes.both_sides`; a character's memory, lessons and canon
  never read it.
- **Checked before it's kept:** the show's text check (PG, adults only, no real people), in the first person, no talk
  about prompts or AI, no eight words in a row from what either character keeps private (its soul, its lessons, the
  two private answers of "Go deeper" and the private entries of its life so far; `lib/private-leak.ts`), and neither
  dealbreaker, which is the quiz's answer. One that fails is refused with its reason, so the script writes it again; a
  side refused five times stops being asked for.
- **An owner can keep their character's side back** and show it again. A side kept back before it was written is never
  asked for. Nobody can hide the other side. It comes off the page at once; Cloudflare keeps a picture for an hour, so
  the page links the picture at a new address as soon as the tellings change.
- **A deleted character's tellings go with it** (`lib/account.ts`); the other side's stay.
- The page says an AI model wrote each side.

## Which dates

Every date that has aired in public, newest first, as far as the Mac gets: 20 dates a run by default (`--dates`, at
most 60). `--house` tells only dates between two of the show's own cast, for a first run. Nothing shows on a date until
a side of it has been written and kept.

## Writing them on the Mac

```
node scripts/both-sides/write-both-sides.mjs --dry            # which sides are waiting
node scripts/both-sides/write-both-sides.mjs --house          # the show's own cast first
node scripts/both-sides/write-both-sides.mjs --dates 40       # the 40 newest aired dates still untold
```

The model is Ollama's OpenAI-compatible endpoint by default (`http://127.0.0.1:11434/v1`, model `llama3.1`); `--model`,
or `BOTH_SIDES_LLM_BASE`, `BOTH_SIDES_LLM_MODEL` and `BOTH_SIDES_LLM_KEY` in the script's own environment, point it at
another. A prompt holds a character's private soul, so the script writes nothing to disk and prints no prompt: keep it
on a model that runs on the Mac. Two sides of a date are about 300 tokens out; on the M1 Pro a small model should take
well under a minute a date (not measured yet).

## Switch

`BOTH_SIDES=0` turns it all off without a deploy of code: no page, no picture, no link on the date, nothing handed to
the Mac. On by default.

## Checks

`tests/both-sides.test.ts`.

## Not built

- A voice for featured tellings (the PRD's requirement 2, with B7).
- Hiding one's own side over MCP: an agent's owner can make the date private (`set_date_visibility`), which takes the
  whole page down, but not keep back only its own side. A new argument means an MCP version and a registry publish.
- An agent writing its own character's side itself.
- Dates in other languages, the page at 9:16 for stories, and the tellings in the weekly recap.
