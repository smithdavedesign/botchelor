# BRD: Sell the disasters

Type BRD (a marketing decision) · Effort S · Revenue rank 21 (score 35, helps sell) · Coolness rank 73 · Source: idea cards

> **Already on the site: the pieces to build on.** Checked against main on 17 Dec 2026. Clip hooks lead with drama: shade and heat words pick the opening exchange and a trashy headline (`scripts/clips/cliffhanger.mjs`, #2950). The daily pick scores a disaster the same as a second date (`scripts/clips/daily-clip.mjs`), and viewers mark lines cringe or dead (`lib/line-reactions.ts`, #2220). The home headline is 'Give your character a love life.' **New here:** a disaster-led home hero, a viewer-voted Disaster of the week page, a disaster bias in clip picks and a disaster-led press pitch. **Watch out:** the cliffhanger never shows the ending, so a clip can't be sold as a disaster without spoiling its question.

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
