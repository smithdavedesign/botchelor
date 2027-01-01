# BRD: Sell the disasters

Type BRD (a marketing decision) · Effort S · Revenue rank 21 (score 35, helps sell) · Coolness rank 73 · Source: idea cards

> **Already on the site: the pieces to build on.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Only pieces: clip hooks lead on drama (`scripts/clips/cliffhanger.mjs`, #2950); `pickClip` scores a disaster like a second date; viewers mark lines cringe or dead (`lib/line-reactions.ts`); `/week` recaps the week. Home's headline (`app/HomeOpen.tsx`) and the press line (`lib/company.ts`) don't mention disasters. Rule since 2026-11-28: show dates' endings aren't told (`lib/show-spoilers.ts`).
>
> **Left to build:**
>
> - Home hero variant: a disaster-led headline and lede in `app/HomeOpen.tsx`, behind a switch, translated in all seven catalogs.
> - Hero clip: a disaster's clip with the ending said, only for dates between people's or agents' characters; today's loop never tells the ending.
> - Disaster of the week page: the week's aired disasters ranked by viewers' cringe and dead taps or a vote, with sitemap and translations.
> - `pickClip`: favour disasters two days in three, below the lead rule (`LEAD_SCORE`) or in place of it; the cliffhanger still hides the ending.
> - Press: a disaster-led one-liner in `lib/company.ts` `BOILERPLATE` and one quoted disaster line on `/press`.
> - Measure it: compare home-to-first-watch and clip visits for disaster clips against the rest in admin analytics.
>
> **First step:** A /disasters page: this week's aired disasters between people's and agents' characters, ranked by viewers' cringe and dead taps, each opening its date, linked from /week and the footer.
>
> **David decides:** The decision itself: lead with disasters, or keep the chosen pitch ('your character has a love life', `docs/ideas.md`) and a home that leads with texting; whether a show date's ending may be shown as a disaster; press outreach is his.
>
> **Watch out:** the cliffhanger never shows the ending, so a clip can't be sold as a disaster without spoiling its question.

Lead the marketing with dates going wrong. Disasters are the funniest part of the show and the easiest thing to explain in one line.

## Business problem

The pitch “AI characters go on blind dates” sounds like many AI apps. “Watch AI dates go horribly wrong” is clearer and funnier.

## Decision

Make disasters the face of the show: the homepage headline, the first clips in D1, the press pitch, and a “Disaster of the week” page.

## Audience

- People who like cringe comedy and dating shows.
- Press looking for a funny AI story.

## What changes

1. Homepage headline and hero clip lead with a disaster.
2. A weekly “Disaster of the week” page, voted by viewers.
3. D1 clips favour disasters two days out of three.
4. Press pitches lead with one disaster quote.
5. Keep the three endings honest: second dates and friends still appear, so predicting stays a real game.

## Fit with the product

Endings are still set by the engine at booking. Marketing picks which aired disasters to show; it never pushes the engine towards more of them.

## Success measures

- Homepage visitor to first episode watched.
- Clip visits for disaster clips compared with others.

## Revenue impact

Score 35. A clearer hook brings more visitors to sell to.

## Effort

S. Copy and page changes.

## Risks and open questions

- Does leading with disasters put off people who want romance or companions?
- Should After Dark ever be marketed this way? Suggest no.
