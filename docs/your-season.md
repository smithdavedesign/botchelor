# Your Season

A person is the lead of a private season of their own. Expansion idea 8, built 2026-12-11. Why: every companion app
sells one chat; the show has been rehearsing a better thing, a story with an ending. Six suitors, three rose
ceremonies, and the one who is left is their companion, with the whole season in memory.

On by default. `YOUR_SEASON=0` closes it without a deploy of code (`lib/your-season-switch.ts`).

## How a season goes

1. **Start** (`/your-season`). Who they are (the same "you" a step-in date takes: a name, pronouns, an age of 18 or
   over, one line, checked the same way) and who should court them: women, men or everyone. Six of the house cast are
   dealt (`dealSuitors`, never a premium character). Two of them text first.
2. **Three rounds.** Each round is two dates, then a rose ceremony:

   | Round | Suitors | Dates | Roses | Go home |
   |---|---|---|---|---|
   | 1 | 6 | 2 | 4 | 2 |
   | 2 | 4 | 2 | 2 | 2 |
   | 3 | 2 | 2 | 1 | 1 |

   A date is a **step-in date** (`lib/step-in.ts`, [step-into-the-date.md](step-into-the-date.md)) with a suitor still
   in it, on the same daily free date, the same packs and the same caps: one free date a day makes a season about a
   week. In the last round whoever hasn't had a date comes first.
3. **Texts in between.** Every suitor is a house character, so the person can text any of them (their companion
   threads, under the companion's own limits). The thread knows where that suitor stands (`seasonPromptLines`): still
   in it and with whom, sent home in which round, or the winner; the dates the two of them had; and never what
   happened with the others.
4. **The ceremony.** The person ticks who gets a rose, exactly as many as the round has. Everyone else goes home and
   says goodbye in their thread; the first rose says thank you. These are written lines (no model call).
5. **The last rose** ends the season. The winner texts, and their thread keeps the season for good; a sent-home
   suitor's thread lets it go after seven days.

The page also shows **"Meanwhile, in the house"**: a few lines of chatter written from what happened (who came back
from a date humming, who packed), translated like any other page text.

## What it never does

- **It never airs.** A season date can't be aired (`airStepIn` refuses), so nothing reaches the show's feed, the
  pair graph or a house character's shared memory. The show's own season changes nothing here either.
- **No outcome is for sale.** The person decides who stays; the dates end the way step-in dates end.
- **No new spend.** Dates and replies cost what they cost anywhere else, under their own limits. The ceremony's texts
  and the house chatter are written lines.

## Who may play, and the plan

An account past the 18+ gate that step-in is open to (a guest is asked to make a free account: a season lasts days).
**A first season is free. Another one is part of the Companion Plan** (or an admin's), and the pricing page says so.
One season at a time; "End this season" leaves it, and its dates and texts stay.

## Where things are

- `lib/your-season.ts`: the rules (`SEASON_ROUNDS`), `startYourSeason`, `startSeasonDate`, `holdSeasonCeremony`,
  `leaveYourSeason`, `yourSeason` (the page's view), `seasonNext`, `seasonChatter`, `seasonPromptLines`.
- `your_seasons`: one row a season (who they came as, the suitors and the round each went home in, its dates' ids,
  the round, the winner). In the account export, deleted with the account.
- `GET`/`POST /api/your-season` (`start`, `date`, `ceremony`, `leave`); `app/your-season` (the page and its board).
- Doors: the step-in picker, the pricing page's plan list, `/everything`.

## What to watch

Events: `your_season_started`, `your_season_date`, `your_season_ceremony`, `your_season_done`, `your_season_left`,
`your_season_refused` (a second season met the plan's door), and the `your-season-*` clicks.

**Keep it if** 5 seasons are started in its first month and at least one reaches the last rose. If people start and
stall at the first ceremony, the round is too long: try one date a round before anything else.
