# Pawchelor

A visitor's pet goes on a playdate with one of the house cast's pets (2026-12-11, expansion idea 22). The cast member
who owns the host watches from the sofa and says how it went. It is a free tool like the quiz: a way in for someone who
has watched nothing yet, and a result made to be sent.

- **Pages:** `/pawchelor` (the form) and `/pawchelor/result` (the playdate; followed, never indexed). The share card is
  `/api/og/pawchelor` with the same answers in its address.
- **Code:** `lib/pawchelor.ts` holds all of it: the four house pets, the lines, the score and the links.
- **No model, no database, no photo.** The same answers always tell the same story, so a result's link is the result.
  Nothing is stored.
- **A playdate, never a date.** These are animals and the page is PG. A pet is not a character: it has no row, so it
  can never reach the swipe deck, companions, Studio or After Dark.
- **The only free text is the pet's name.** It is cleaned to letters, digits and a few marks, capped at 30, and must
  pass the show's text checks before any page or card shows it. Habits are picked from a list, never typed.

## How a playdate is decided

The host is the one named in the link (`with=`), or the show's pick: steady for the same pet, spread across the four.
The score starts at 56, goes up 14 for each habit the host loves and down 17 for each it can't stand, up or down 12 for
the alter ego it falls for or can't stand, and moves up to 6 either way by the pet's name. 68 and over is a second
playdate, 45 and over is friends at the park, under that is a beautiful disaster.

## alterpaw

alterpaw is the owner's other product: one photo of a pet becomes a wanted poster, a newspaper front page and a trading
card. Pawchelor asks what alterpaw asks (a name, dog/cat/other, up to three traits, one of alterpaw's six alter egos by
its own ids), so one set of answers works in both.

- `ALTERPAW_URL` (https only) turns on the poster offer on a result. Unset, no page mentions alterpaw. The link carries
  `name`, `species`, `ego`, `traits` (the habits' words, separated by `|`) and `utm_source=botchelor`.
- The other way, alterpaw can link to `/pawchelor?name=…&species=…&ego=…` and the form opens filled in.

## Checks

`tests/pawchelor.test.ts`: every host can come up, every ending can happen with every host, the name check, the links
both ways, the two pages and the card.
