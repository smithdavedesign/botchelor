# The relationship chart maker

`/tools/relationship-chart`, in eight languages. Up to 12 characters on one picture, and what each of them feels about
the others: a face (a picture, or their initial), a name, and arrows with a few words on them. It saves as a picture,
1600 × 2000, and as a link.

## Why it's here

- 41 people opened `/graph`, the show's own map of who dated whom, in the 45 days to 28 December 2026. 24 of them were
  outside the English-speaking countries and 11 came from Google.
- People search for a relationship chart *maker*: "OC relationship chart", 相関図, 관계도. What they find is office diagram
  software, or pages made for a computer. We found none made for a phone and for original characters.
- None makes the point easy: **what Mira feels about Rafe isn't what Rafe feels about Mira.** Here those are two arrows.

## What it promises

- **Nothing on a chart is sent to us.** Names, feelings and pictures stay in the browser (`shelf.ts`). A link carries
  the chart after its `#`, which browsers don't send, and never a picture: whoever opens it sees initials.
- **No account, no AI, no upload.**
- **What's counted** is that a chart was started, saved, copied as a link or led on to another page, with how many
  characters and arrows ([analytics.md](analytics.md)). Never a name or a word. The whole maker is `data-private`, so no
  click in it is logged.

## How it's made

| Where | What |
|---|---|
| `lib/relationship-chart/` | The chart itself: pure functions, no page. `model.ts` (what a chart is), `kinds.ts` (the ten feelings, each with a colour, a line and a sign, so none is told by colour alone), `list.ts` and `link.ts` (a chart as text), `sounds.ts` (which feeling a few words sound like, in each language), `text.ts` and `japanese.ts` (where a line may break), `casts.ts` and `example.ts` (the casts to start from, the finished chart to look at and the link that's shown), `places.ts` (who stands where), `routes.ts` (how each arrow bows and where its words sit), `scene.ts` (all of it as numbers, and what's wrong with it), `draw.ts` (the only file that touches a canvas), `desk.ts` (the chart being made, and every step back) |
| `app/tools/relationship-chart/` | The page. `maker.ts` is its logic with no page in it, so it's tested without one; `Stage.tsx` and `stage-view.ts` are the canvas and what a finger lands on; `coach.ts` is the bubble that says what to try, and where it covers least; the `…Dock.tsx` files are the panels |
| `public/charts/<language>.webp` | An example the maker drew, for the page, the tools hub and search |

- **"Tidy up" and a new character** search for places where few arrows cross and every word has room. When somebody
  comes or goes, everybody else keeps their place as far as that allows: how far people walk is part of a place's cost
  (`walkCost`). A big chart opened from a hand-written list is drawn at once and settles while it's looked at.
- **Limits:** 12 characters and 40 arrows (`LIMIT`). More than that can't be read on a phone, or worked out quickly on
  one.
- **The screen, the saved picture and the little faces** are the same drawing (`draw.ts`), so what's saved is what's
  seen.

## A chart as text

One feeling to a line, `->` one way and `<->` both ways. A name on its own adds somebody. `[love]` names the feeling
outright; without it the words decide.

```
# The Lantern Court
Mira -> Rafe: has a crush on
Rafe -> Mira: thinks they're friends
Mira <-> Dex: rivals
Jo
```

The Mermaid graphs that AI assistants write are read too (`mermaid.ts`). A line that can't be read is shown with the
reason, never dropped.

The same lines make a link, with `;` between them and `_` for a space. An assistant can write one, so `/llms.txt` says
how:

```
https://botchelor.com/tools/relationship-chart#Mira->Rafe:_loves;Mira<->Dex:_rivals&t=My_cast
```

## Tests

- `tests/relationship-chart.test.ts`: the engine. No arrow through a face, no words on words, in every example cast and
  in every language.
- `tests/relationship-chart-maker.test.ts`: the page's logic, with no page.
- `scripts/relationship-chart-live.mjs`: a real browser on the live page, phone and desktop. It names three characters,
  changes a feeling, saves the picture, opens a link written by hand and the Japanese page, and fails if anything the
  browser sends holds a name that was typed. It takes the pictures in `docs/screenshots/`; with `--examples` it draws
  `public/charts/` again, one picture a language.
