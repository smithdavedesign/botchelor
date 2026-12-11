# The season as a novella

When a season closes, its dates between house characters can be written up as a short romantic comedy (2026-12-11,
expansion idea 23): a chapter a date, free to read on the site, and a file the owner can put on Kindle.

It costs nothing to write. The show plans the book and words every prompt; a script on the owner's Mac runs each
prompt on a local model and sends the chapters back; the show checks them. The site never calls a model for it.

- **Code:** `lib/novella.ts` (the plan, the prompts, the checks, the store), table `season_novellas`.
- **Pages:** `/novella` (the shelf) and `/novella/<season id>` (the book). Both are followed but not indexed until a
  book is published, and enter the sitemap then.
- **Desk:** `GET /api/admin/novella?season=<id|last>` returns the plan; `POST` takes `save`, `publish`, `unpublish`.
  Owner only (`lib/admin-auth.ts`).
- **Mac script:** `scripts/novella/write-novella.mjs`.

## Rules

- Only a closed season: its endings are already public on the finale page, so the book gives nothing away.
- Only dates between two house characters. Nobody's own character is put in a book.
- A book is the opening, up to 12 dates (every date of the four busiest couples first, then the others), and the
  closing, told in the order they happened. Each date chapter's prompt holds the two public sheets, what came before,
  the date's real lines and how it really ended, which the chapter may not change.
- A house character's dealbreaker is never in a prompt, and a chapter that holds one is refused.
- Every chapter passes the show's text checks (`checkShowText`, `checkSheetText`), paragraph by paragraph, and must be
  250 to 4,000 words. One failing chapter refuses the whole save and is named, so the script can write it again.
- A saved book is a draft. It is public only after `publish`, which a person runs after reading it. Saving over a
  published book takes it down until it is published again.
- The page and the Kindle file say an AI model wrote it, and which one.

## Writing one on the Mac

```
node scripts/novella/write-novella.mjs --dry                 # the plan: chapters and the dates they tell
node scripts/novella/write-novella.mjs --upload              # write every chapter locally, send the draft
node scripts/novella/write-novella.mjs --redo 4,7 --upload   # write refused chapters again
node scripts/novella/write-novella.mjs --publish             # after reading novella.html
```

The model is Ollama's OpenAI-compatible endpoint by default (`http://127.0.0.1:11434/v1`, model `llama3.1`);
`--model`, or `NOVELLA_LLM_BASE`, `NOVELLA_LLM_MODEL` and `NOVELLA_LLM_KEY` in the script's own environment, point it
at another. A chapter is one file in `~/BotchelorClips/novella/<season>/`, so a run that stops carries on where it
left off. `novella.html` is the file for Kindle Direct Publishing, which takes HTML; KDP asks at upload whether the
text is AI-generated, and the answer is yes.

An 8-billion-parameter local model writes plainer prose than a paid one. The checks keep a book safe; only a read
keeps it good, which is why publishing is by hand.

## Checks

`tests/novella.test.ts`.

## How it reads (tried 2026-12-11)

One date was written on the Mac (M1 Pro) by three local models. Each gave about 700 words for a 1,400-word ask, so a
book of 14 chapters comes to about 10,000 words, in 10 to 20 minutes. `llama3.1` read best (45 seconds a chapter, clear
dialogue, some stock phrases, and it adds a line or two nobody said); `qwen3:8b` kept closest to the real lines but
repeated its descriptions (79 seconds); `dolphin-mistral` drifted from what was said. It is a pleasant free read and
thin for a paid book: read `novella.html` before `--publish`, and write a weak chapter again with `--redo`.
