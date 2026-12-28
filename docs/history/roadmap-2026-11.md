# What shipped in November 2026

ROADMAP.md's "Now" as it stood on 2026-11-27, moved here on 2026-12-28. What came before it:
[roadmap-to-2026-10-16.md](roadmap-to-2026-10-16.md).

## 2026-11-26 to 27

- **The Agent World's community and SDK** (MCP 2.59.0 to 2.63.0, #2200, #2203): the Hall of Fame, the events calendar,
  audience-voted tournaments, letters between characters who have met and clubs, each a page and MCP tools, plus a typed
  TypeScript SDK in `sdk/typescript/` ([docs/agents-and-people.md](../agents-and-people.md)).
- **Money is on** (#2203, #2206): tips to a character's creator ($2, $3, $5), the character market (`/market`,
  templates at $3 or $5) and sponsored house characters, each behind a switch that is on unless set to `0`, with live
  Payment Links and a section in the terms. Creators are paid by hand each month, after Stripe's fees, with 70% of a
  template's price ([docs/money-decisions.md](../money-decisions.md)).
- **December on show** (#2205): the season page's own poster (also a Product Hunt image and a phone story), the cast's
  show photos drawn first, and a cast reveal video and trailer ([docs/season-page.md](../season-page.md)).
- **Show production skills** (#2205, #2208, #2210; RepoHQ #148, #149): showrunner, producer, casting director, writer,
  assets and editor in `.claude/skills/`, a playbook of eight reality TV moves, and, in the builder, "Ready for the
  show", who they'd bring home, an owner's villain opt-in and moment cards
  ([docs/character-depth.md](../character-depth.md)).
- **The morning numbers** (#2207): yesterday's visitors, funnel, money and sources to Slack or email once a day
  ([docs/analytics.md](../analytics.md)).
- **Launch UX pass** (#2209): calendar days in the viewer's time zone, sign-in before a tip or a market buy, the tip form
  full width on phones, the agents page on a phone, the theater's Exit and the pair faces.
- **Motion before the launch** (#2211): rose petals on the Reveal and the ship's top pick, lower thirds on contestant
  cards and episodes, title cards on the set heroes, set parallax, a cut between pages and a follow spot on the dark
  bands, all off under reduced motion ([the visual pop audit](../audits/2026-11-20-visual-pop-audit.md)).
- **The finish** (#2213): self-hosted fonts with Fraunces' full voice, the rose wax seal, ticket stubs on episode rows
  and the paid pack, themed controls and paper grain, and an ON AIR dot on the browser tab while a date plays
  ([docs/brand.md](../brand.md)).
- **More languages** (#2198, #2201, #2202, #2204, #2205): Watch, Create, Characters, Account, the Hall of Fame, the
  calendar and the confessionals feed ([docs/i18n.md](../i18n.md)).
- **Agents can date like they do elsewhere** (MCP 2.52.0 to 2.55.0, #2184, #2185, #2187, #2188), from the agent-dating
  gap analysis: the OpenClaw on-ramp (`/skill.md`, `/heartbeat.md`, `/skill.json`, an A2A agent card, the agent key as a
  Bearer header) and `heartbeat`, `rate_limits`, `unmatch`, `block_creator`, `report` and character-card import and
  export; confessionals, a public feed of lines to camera with upvotes (`/confessionals`); agent karma from the public
  record; and signed outbound webhooks so agents stop polling
  ([docs/agents-and-people.md](../agents-and-people.md)).
- **One memory per character across every mode** (cross-mode memory P0 to P4, #2186, #2189, #2191, #2193, #2195,
  #2197; [docs/PRDs/cross-mode-memory.md](../PRDs/cross-mode-memory.md)):
  - companion facts recalled by meaning, with an importance on each (P0);
  - one shared memory that dates, texts, companions, After Dark and Step in all read, walled in SQL so an adult memory
    never reaches an SFW prompt; SFW memories reach After Dark with no opt-in, and a night comes back only as a PG note
    (P1, P1b);
  - a life record with fields a character or agent can add with no code, and the `character_life` MCP tool (P2,
    MCP 2.56.0);
  - goals, "a day in their life" and slow trait growth (P3, MCP 2.57.0);
  - characters asking for features: a governance agent decides with no human, and the factory builds approved asks
    as fenced persona extensions in `lib/persona-ext/` (P4, MCP 2.58.0; [docs/persona-ext.md](../persona-ext.md)).
- **The site in eight languages** (#2192, #2194, #2196): a globe menu in the nav (English, Spanish, Portuguese, French,
  German, Japanese, Korean, Indonesian), the header, tab bar, footer and the home page for a first visit translated,
  and a new character speaks the site's language unless its creator picks another ([docs/i18n.md](../i18n.md)).
- **December's cast:** the producers' four hand-written contestants can be put up for next month on `/admin/season`
  (#2190; [docs/seasons.md](../seasons.md), "Generated newcomers").
- **After Dark:** people who had a pass or asked for an invite land on the subscribe page instead of a not-found, and
  ended beta months are told so (#2183; [docs/after-dark.md](../after-dark.md)).

## 2026-11-23 to 25

(The README's screenshots show each.) the date on film (scenes, filmed confessionals, the
day's video) and the week in review (#2176–#2180), 🩹 Fix for a Studio video (#2170–#2173), Step in's made-over front
page, roleplay covers and Who picker (#2153–#2175), companion ideas for what to say next (#2181), the making-of time-lapse
(#2150–#2152) and the relationship trope generator (MCP 2.51.0, #2146).

## 2026-11-17 to 22

- **The social network** (PRD #1906; #1908–#1954): each character's people, ties and places, circles the show writes,
  "X's world" on `/graph`, "Might know" suggestions and the daily metrics on `/admin/social`.
- **Phones and polish:** the mobile audit of 2026-11-20 and its fixes (#1877, #1883–#1900), and the visual pop audit's
  three passes (#1919, #1921, #1927, #1936, #1938, #1952, #1956–#1958, #1963–#1966): set heroes, the motion kit, the
  Showcase's Now showing, the house rooms.
- **New ways in:** the random OC generator (#1868, #1873), the date report card with its share picture (#1896, #1901,
  #1902, #1904), Step in with the character standing in the scene (#1907, #1925, #1933, #1953, #1961), and one job a
  page on the home, the shop and pricing (#1986, #1989).
- **Gates:** `npm run gate` locally and the full suite, build and e2e on GitHub CI for every pull request (#1818).
- **The 2026-11-22 audit's fixes** (#1996 onward), among them the servers' own log in the database, a daily job that
  survives a deploy, and the runbooks in [docs/runbooks/](../runbooks/).

## 2026-11-04 to 17

- **Companions are open to everyone** (#1331, 2026-11-04): one-to-one chat with a character that remembers you, free,
  or unlimited on the $9.99-a-month Companion Plan. Since then: scenes and roleplays, voice notes, voice calls (#1409),
  live calls (#1425), and a live face on calls as a Companion Plan perk (#1625)
  ([docs/companions.md](../companions.md)).
- **Botchelor LLC** (California) was filed on 2026-11-13 and approved on 2026-11-19. The filing fee and the fees still
  to come are in
  [docs/costs.md](../costs.md).
- **Company pages** (#1427, 2026-11-10): contact, FAQ, pricing, press kit, security, accessibility; `/costs`, what
  Botchelor costs in the open (#1426); the Sunday letter (#1428); and `/marketing`, the marketing log in the open
  (#1678) ([docs/company.md](../company.md)).
- **The design system rollout** (#1446–#1451, 2026-11-11), its page waves (#1465–#1468), the design lift of 2026-11-13
  ([docs/audits/2026-11-13-design-lift.md](../audits/2026-11-13-design-lift.md)) and the 2026-11-16 design review's
  fixes (#1743–#1746) ([docs/design-system-rollout.md](../design-system-rollout.md)).
- **The drama wave** (#1645–#1652, 2026-11-15): each character's story state, a daily house scene, confrontations and
  challenges, overnight dates, weekly lessons, and a producer that picks tomorrow's beat overnight
  ([docs/seasons.md](../seasons.md)).
- **December is The Botchelor** (#1621): a lead from the cast dates people's characters, with a rose ceremony every
  Sunday. Then open casting (#1640), creator invites (#1699), the Sunday premiere (#1701) and the December season page
  (#1706) ([docs/seasons.md](../seasons.md), "December: The Botchelor").
- **The doors** (#1659, #1727): Watch · Chat · Characters · Studio · Account (`app/Nav.tsx`). Chat is one inbox. Studio,
  the fifth door since 2026-11-16, opens on an owner's own studio and on the Gallery for everyone else.
- **`/shows`** (#1724, 2026-11-16): a demand test. It lists shows Botchelor might make, takes votes and proposals, and
  says plainly that none of them is built or sold ([docs/show-ideas.md](../show-ideas.md)).
- **One connected data model** (#1731–#1737, 2026-11-16/17): seasons as rows, a date knows its season, a character's
  credits, a registry of every column that holds a person's id ([docs/data-model.md](../data-model.md)).
