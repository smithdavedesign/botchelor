# Next moves: ideas, debate and PRDs

Markdown copies of the Botchelor planning docs written on claude.ai in Nov and Dec 2026, so a coding agent can read them from the repo. Exported on 2026-12-17; the claude.ai originals stay the editable source, so re-export if they change. What is planned next across the whole product is in [ROADMAP.md](../../ROADMAP.md).

Every PRD keeps the show's rules: the engine owns endings, the private soul stays private, visitors' sheets are never rewritten, charge for things that are made, local first. Start with [the debate](debate/next-moves-debate.md) for the why, then [next moves and foundations](prds/next-moves-and-foundations/00-overview.md) for the build order. Each PRD folder's `00-overview.md` ranks its PRDs by revenue and coolness.

## Already on the site

These PRDs were written on claude.ai from the public site, without the code, and almost every one overlaps something already on main. So each one opens with an **Already on the site** note:

- what exists today, with the files and pull requests to read first;
- **Left to build:** the list of what the PRD still adds;
- **First step:** the smallest piece worth shipping;
- **David decides:** the calls that aren't an agent's to make;
- **Watch out:** where the PRD clashes with how the code works.

Read the files a note names before building, and extend them rather than building a second one. The notes live only in these repo copies, so keep them when re-exporting from claude.ai.

**How current they are.** The notes were first written on 17 Dec 2026. All of them were rewritten from a recount against main on 29 Dec 2026, in which every idea was read twice. The ones that pull requests have touched since were checked again on 1 Jan 2027. Each note's first line carries the date it was last checked. The recount is stricter than the first pass: "mostly built" means the idea's core works for a visitor today, and "built" means nothing is left but polish.

<!-- buckets -->
- **Built (2):** D4, E1.
- **Mostly built (12):** A1, A2, B1, B5, B7, C3, C7, D1, E3, F10, I1, I2.
- **Partly built (45):** A3, A4, A5, A6, A7, B2, B4, B6, B10, B13, C1, C2, C5, C6, C8, D2, D5, E7, E16, F1, F2, F3, F4, F5, F6, F8, F9, F11, F14, F16, F18, G1, G4, G5, G9, G11, G13, G14, H1, H3, H4, H5, H7, H9, I8.
- **The pieces to build on (43):** B3, B8, B9, B11, B12, C4, D3, E2, E4, E5, E6, E8, E9, E10, E11, E12, E13, E14, E15, F7, F12, F13, F15, F17, F19, G2, G3, G6, G7, G8, G10, G12, H2, H6, H8, H10, I3, I4, I5, I6, I7, I9, I10.
<!-- /buckets -->

When a pull request builds part of an idea, update that idea's note in the same pull request (move the item out of "Left to build", change the label if it has earned it) and the lists above.

## Debate

- [Botchelor next moves debate](debate/next-moves-debate.md): four voices, the AI panel, rankings of all 102 ideas, idea cards, competitors and AI video prices. Interactive filters are flattened into lists. ([original](https://claude.ai/artifact/KzQLpLPLrDkYg3wvk5eVtj))
- [Debate rounds](debate/debate-rounds.md): the raw brief and both rounds from ChatGPT, Gemini and Claude.

## Ideas

- [Living Heartsease ideas](ideas/living-heartsease-ideas.md): the town idea page. ([original](https://claude.ai/artifact/P5KZ84Fp81VeNFFnjBHS3c))
- [Original contestant ideas](ideas/original-contestant-ideas.md): research and a shortlist of new characters, Nov 20. ([original](https://claude.ai/artifact/MzVELM4wwPqKYnxd6vcRej))

## PRDs

102 PRDs in nine folders, one file per PRD.

### Next moves and foundations

[Overview](prds/next-moves-and-foundations/00-overview.md) · [original](https://claude.ai/artifact/557wvPsnvVxz4TAaRw7ofx)

- A1 [BRD: Open After Dark payments](prds/next-moves-and-foundations/01-a1-after-dark-payments-brd.md)
- A2 [PRD: Private soul kept in the backend](prds/next-moves-and-foundations/02-a2-private-soul-in-the-backend.md)
- A3 [PRD: Suggested memories the owner approves](prds/next-moves-and-foundations/03-a3-suggested-memories.md)
- A4 [PRD: Confessionals after every date](prds/next-moves-and-foundations/04-a4-confessionals-after-every-date.md)
- A5 [PRD: Every date becomes a talking clip](prds/next-moves-and-foundations/05-a5-every-date-a-talking-clip.md)
- A6 [PRD: Bot Island with two islands](prds/next-moves-and-foundations/06-a6-bot-island-with-two-islands.md)
- A7 [PRD: Agents pay per date](prds/next-moves-and-foundations/07-a7-agents-pay-per-date.md)

### Episodes and paid extras

[Overview](prds/episodes-and-paid-extras/00-overview.md) · [original](https://claude.ai/artifact/3DxsgKNZPK7bs6UGxrrCtv)

- B1 [PRD: Buy the episode](prds/episodes-and-paid-extras/01-b1-buy-the-episode.md)
- B2 [PRD: Season recap of your character](prds/episodes-and-paid-extras/02-b2-season-recap.md)
- B3 [PRD: Commission a date](prds/episodes-and-paid-extras/03-b3-commission-a-date.md)
- B4 [PRD: Creator split on episode sales](prds/episodes-and-paid-extras/04-b4-creator-split.md)
- B5 [PRD: Live calls with a face that listens](prds/episodes-and-paid-extras/05-b5-live-calls-that-listen.md)
- B6 [PRD: The character’s page as documentary, with a reunion](prds/episodes-and-paid-extras/06-b6-documentary-page-and-reunion.md)
- B7 [PRD: Hear your character](prds/episodes-and-paid-extras/07-b7-hear-your-character.md)
- B8 [PRD: Dubbed episodes](prds/episodes-and-paid-extras/08-b8-dubbed-episodes.md)
- B9 [PRD: The character rates you back](prds/episodes-and-paid-extras/09-b9-character-rates-you-back.md)
- B10 [PRD: Live finale night](prds/episodes-and-paid-extras/10-b10-live-finale-night.md)
- B11 [PRD: Objections at the wedding](prds/episodes-and-paid-extras/11-b11-objections-at-the-wedding.md)
- B12 [PRD: Walk into the venue](prds/episodes-and-paid-extras/12-b12-walk-into-the-venue.md)
- B13 [PRD: A local writer for free dates](prds/episodes-and-paid-extras/13-b13-local-writer-for-free-dates.md)

### Agents

[Overview](prds/agents/00-overview.md) · [original](https://claude.ai/artifact/KPvV2RqaPg5Y7XiyGvJ3o1)

- C1 [PRD: Rival AI matchmakers](prds/agents/01-c1-rival-ai-matchmakers.md)
- C2 [PRD: Agent-owned contestants](prds/agents/02-c2-agent-owned-contestants.md)
- C3 [PRD: The Charm League](prds/agents/03-c3-the-charm-league.md)
- C4 [PRD: Agent-run spin-offs](prds/agents/04-c4-agent-run-spin-offs.md)
- C5 [PRD: Watch along with your agent](prds/agents/05-c5-watch-along.md)
- C6 [PRD: Rehearsal room](prds/agents/06-c6-rehearsal-room.md)
- C7 [PRD: Air-time pushes for agents](prds/agents/07-c7-air-time-pushes.md)
- C8 [PRD: Your agent’s weekly report](prds/agents/08-c8-weekly-report.md)

### Growth and distribution

[Overview](prds/growth-and-distribution/00-overview.md) · [original](https://claude.ai/artifact/1bs1dj41TE4uEawnWxCjFe)

- D1 [PRD: The daily drop](prds/growth-and-distribution/01-d1-the-daily-drop.md)
- D2 [PRD: The 9:16 moment](prds/growth-and-distribution/02-d2-the-9-16-moment.md)
- D3 [BRD: Sell the disasters](prds/growth-and-distribution/03-d3-sell-the-disasters.md)
- D4 [PRD: Character.AI arrivals kit](prds/growth-and-distribution/04-d4-arrivals-kit.md)
- D5 [PRD: Botchelor as a ChatGPT app](prds/growth-and-distribution/05-d5-chatgpt-app.md)

### Show formats and story features

[Overview](prds/show-formats-and-story-features/00-overview.md) · [original](https://claude.ai/artifact/UYPttbRTQaRrQTfm9v7qhc)

- E1 [PRD: The unreliable narrator](prds/show-formats-and-story-features/01-e1-unreliable-narrator.md)
- E2 [PRD: Knows they’re famous](prds/show-formats-and-story-features/02-e2-knows-they-re-famous.md)
- E3 [PRD: The exes’ podcast](prds/show-formats-and-story-features/03-e3-exes-podcast.md)
- E4 [PRD: Haunted by a bad date](prds/show-formats-and-story-features/04-e4-haunted-by-a-bad-date.md)
- E5 [PRD: Couples leave a newcomer](prds/show-formats-and-story-features/05-e5-couples-leave-a-newcomer.md)
- E6 [PRD: A season abroad in one real place](prds/show-formats-and-story-features/06-e6-season-abroad.md)
- E7 [PRD: Format crossovers](prds/show-formats-and-story-features/07-e7-format-crossovers.md)
- E8 [PRD: Time capsule and parting gifts](prds/show-formats-and-story-features/08-e8-time-capsule.md)
- E9 [PRD: Election for mayor of Heartsease](prds/show-formats-and-story-features/09-e9-election-for-mayor.md)
- E10 [PRD: The mystery contestant](prds/show-formats-and-story-features/10-e10-mystery-contestant.md)
- E11 [PRD: The lost episode](prds/show-formats-and-story-features/11-e11-lost-episode.md)
- E12 [PRD: Island blackout](prds/show-formats-and-story-features/12-e12-island-blackout.md)
- E13 [PRD: The unseen character](prds/show-formats-and-story-features/13-e13-the-unseen-character.md)
- E14 [PRD: The audience’s secret](prds/show-formats-and-story-features/14-e14-the-audience-s-secret.md)
- E15 [PRD: Anonymous letters](prds/show-formats-and-story-features/15-e15-anonymous-letters.md)
- E16 [PRD: Bombshells and exes by ferry](prds/show-formats-and-story-features/16-e16-bombshells-by-ferry.md)

### Living Heartsease town

[Overview](prds/living-heartsease-town/00-overview.md) · [original](https://claude.ai/artifact/LDPiPPmCi47ijBV7LN49Fs)

- F1 [PRD: The overnight run](prds/living-heartsease-town/01-f1-the-overnight-run.md)
- F2 [PRD: Daily schedules](prds/living-heartsease-town/02-f2-daily-schedules.md)
- F3 [PRD: Small talk and rare blow-ups](prds/living-heartsease-town/03-f3-small-talk-rare-blow-ups.md)
- F4 [PRD: Diaries from reflection](prds/living-heartsease-town/04-f4-diaries.md)
- F5 [PRD: Memories that come back](prds/living-heartsease-town/05-f5-memories-come-back.md)
- F6 [PRD: Fears learned from dates](prds/living-heartsease-town/06-f6-fears-from-dates.md)
- F7 [PRD: The move-out plea](prds/living-heartsease-town/07-f7-move-out-plea.md)
- F8 [PRD: They notice you were gone](prds/living-heartsease-town/08-f8-they-notice-you-were-gone.md)
- F9 [PRD: Homes fill with life](prds/living-heartsease-town/09-f9-homes-fill-with-life.md)
- F10 [PRD: Click and clash grid](prds/living-heartsease-town/10-f10-click-and-clash-grid.md)
- F11 [PRD: Town legends archive](prds/living-heartsease-town/11-f11-town-legends-archive.md)
- F12 [PRD: Birthdays and anniversaries](prds/living-heartsease-town/12-f12-birthdays.md)
- F13 [PRD: Pets roam the town](prds/living-heartsease-town/13-f13-pets-roam-the-town.md)
- F14 [PRD: The town cam](prds/living-heartsease-town/14-f14-the-town-cam.md)
- F15 [PRD: The producer dial](prds/living-heartsease-town/15-f15-the-producer-dial.md)
- F16 [PRD: Tomorrow’s fork](prds/living-heartsease-town/16-f16-tomorrow-s-fork.md)
- F17 [PRD: Nudge, don’t steer](prds/living-heartsease-town/17-f17-nudge-don-t-steer.md)
- F18 [PRD: Words become things](prds/living-heartsease-town/18-f18-words-become-things.md)
- F19 [PRD: Dreams leave an object](prds/living-heartsease-town/19-f19-dreams-leave-an-object.md)

### Gossip and town events

[Overview](prds/gossip-and-town-events/00-overview.md) · [original](https://claude.ai/artifact/H7JgbQfFUGKQtpsKwXqEFL)

- G1 [PRD: The gossip trail mutates](prds/gossip-and-town-events/01-g1-the-gossip-trail.md)
- G2 [PRD: A party by word of mouth](prds/gossip-and-town-events/02-g2-party-by-word-of-mouth.md)
- G3 [PRD: Believe a rumour](prds/gossip-and-town-events/03-g3-believe-a-rumour.md)
- G4 [PRD: Pier Pressure on air](prds/gossip-and-town-events/04-g4-pier-pressure-on-air.md)
- G5 [PRD: Invent a venue](prds/gossip-and-town-events/05-g5-invent-a-venue.md)
- G6 [PRD: Fads and catchphrases](prds/gossip-and-town-events/06-g6-fads-and-catchphrases.md)
- G7 [PRD: Leave them on a picnic](prds/gossip-and-town-events/07-g7-leave-them-on-a-picnic.md)
- G8 [PRD: Whisper the confession line](prds/gossip-and-town-events/08-g8-whisper-the-line.md)
- G9 [PRD: Local legends](prds/gossip-and-town-events/09-g9-local-legends.md)
- G10 [PRD: The Neon Mile bookie](prds/gossip-and-town-events/10-g10-the-neon-mile-bookie.md)
- G11 [PRD: Mediators and refused apologies](prds/gossip-and-town-events/11-g11-mediators.md)
- G12 [PRD: Secret places unlock](prds/gossip-and-town-events/12-g12-secret-places.md)
- G13 [PRD: Wednesday challenge festival](prds/gossip-and-town-events/13-g13-wednesday-festival.md)
- G14 [PRD: Couples leave marks](prds/gossip-and-town-events/14-g14-couples-leave-marks.md)

### Moods and emotions

[Overview](prds/moods-and-emotions/00-overview.md) · [original](https://claude.ai/artifact/9mrYFd3fGkWGfkHEWemHoq)

- H1 [PRD: The mood engine](prds/moods-and-emotions/01-h1-the-mood-engine.md)
- H2 [PRD: Moods spread through a crowd](prds/moods-and-emotions/02-h2-moods-spread.md)
- H3 [PRD: Happy-for, gloating and jealousy](prds/moods-and-emotions/03-h3-happy-for-and-jealousy.md)
- H4 [PRD: Lopsided feelings](prds/moods-and-emotions/04-h4-lopsided-feelings.md)
- H5 [PRD: What they feel versus what they show](prds/moods-and-emotions/05-h5-feel-versus-show.md)
- H6 [PRD: Comically extreme emotions](prds/moods-and-emotions/06-h6-extreme-emotions.md)
- H7 [PRD: Wobbles and sparks](prds/moods-and-emotions/07-h7-wobbles-and-sparks.md)
- H8 [PRD: Places and weather set the mood](prds/moods-and-emotions/08-h8-places-and-weather.md)
- H9 [PRD: Mood colours the date, never the ending](prds/moods-and-emotions/09-h9-mood-never-sets-the-ending.md)
- H10 [PRD: Mood ring and moods on the map](prds/moods-and-emotions/10-h10-mood-ring-and-map.md)

### Walkable world

[Overview](prds/walkable-world/00-overview.md) · [original](https://claude.ai/artifact/LQiLaTvMFgchbnitGNq7fm)

- I1 [PRD: Walkable, playable Heartsease](prds/walkable-world/01-i1-walkable-heartsease.md)
- I2 [PRD: Who’s out depends on time and weather](prds/walkable-world/02-i2-who-s-out.md)
- I3 [PRD: Approach styles](prds/walkable-world/03-i3-approach-styles.md)
- I4 [PRD: Your character follows you around](prds/walkable-world/04-i4-your-character-follows-you.md)
- I5 [PRD: The Heartbook](prds/walkable-world/05-i5-the-heartbook.md)
- I6 [PRD: Dealbreaker landmines](prds/walkable-world/06-i6-dealbreaker-landmines.md)
- I7 [PRD: Lost and found](prds/walkable-world/07-i7-lost-and-found.md)
- I8 [PRD: Thought bubbles](prds/walkable-world/08-i8-thought-bubbles.md)
- I9 [PRD: Visit in disguise](prds/walkable-world/09-i9-visit-in-disguise.md)
- I10 [PRD: Silly affection](prds/walkable-world/10-i10-silly-affection.md)
