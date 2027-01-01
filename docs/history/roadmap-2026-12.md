# What shipped in December 2026

ROADMAP.md's "Now" as it stood on 2026-12-31, moved here on 2027-01-01: what shipped from 2026-11-28 to the end of
the year, from about 530 merged pull requests. What came before it: [roadmap-2026-11.md](roadmap-2026-11.md).

**The show**

- **December's season ran from first date to final rose** (#2280, #2746, #2750, #2757, #2962, #2974, #3016). Teo dated
  seven suitors: a ceremony every Sunday, date roses, the two-on-one, his meetings with their families, a Suitors Tell
  All and a finale on 27 December ([docs/seasons.md](../seasons.md),
  [the season page](https://botchelor.com/shows/botchelor/december-2026)).
- **Shows, with their seasons under them** (#2766, #2774, #2793). The front pages show the show; everyone's own dates
  are at `/dates` (#2759, #2763). The second show, Bot Island, with couples and recouplings, is on since December
  (`BOT_ISLAND=1`), with its first dates on 3 January (#3017, #3021, #3037; [docs/shows-plan.md](../shows-plan.md)).
- **The engine, v7** (#2947): a want counts as met when the date meets its meaning, not only its words. **v8:** the one
  thing a character can't stand can happen on the date, done by the other one and marked on its line
  ([docs/date-quality.md](../date-quality.md)). Each dealbreaker is read once by what it means, so it no longer trips
  on a word it says "not" about. A character can be blocked before any date.
- **Heard and filmed:** dates narrated and read aloud (#2414, #2449, #2872, #2875), live votes on a date (#2877), the
  day's clip as a one-minute film with an ending (#3052), the season as a novella and a weekly podcast (#2948, #2949).
- **Audition tapes and open casting**, with a $10 prize for January (#2320, #2408).
- **A closed season plays as numbered episodes** (#3115, #3118, #3127, #3130): its ending is folded away, each episode
  asks you to call the ending before it tells, and the recut follows the season's busiest couple first
  ([docs/season-page.md](../season-page.md)). After the finale, Watch says who got the final rose and asks for no
  vote (#3089).
- **Both sides of the date** (#3116): each of the two tells an aired date their own way
  ([docs/both-sides.md](../both-sides.md)).
- **Bot Island's premiere week** (#3147): a poster, a link preview, the cast by name and a tease of the crossover.
- **The Heartsease Awards night** (#3132, #3163): from 23:00 UTC on 31 December, whoever tops each title on `/awards`
  is kept as the year's winner, with a speech, on a page of its own (`/awards/2026`). One of the house cast opens the
  night as its host, and can be texted.

**Heartsease, the town between episodes** ([docs/PRDs/heartsease-world.md](../PRDs/heartsease-world.md))

- **The town talks** (12 December): Pier Pressure, a tabloid with one issue a day; Swoon, posts read from aired dates;
  titles to vote on at any time; families; and a town layer in a house character's texts.
- **The town's day** (#3134): today's weather, eleven fixed days a year and one written surprise a week, in the paper,
  in the house scene and in texts. Thirteen written locals (#3140).
- **A page for every place** (#3138, #3143): `/heartsease/<neighbourhood>`, with who lives and works there, its
  landmarks and the dates held there lately.
- **The villa and the town** (#3142): while Bot Island is on air, the paper prints who went out from the villa, and
  each cast gets one line about the other. **The shared reunion** (#3174): Botchelor's cast across from the villa's at
  the end of January, with questions the viewers pick.
- **Deep time:** the paper and the cast remember dates from earlier months (#3145); award wins and secrets that came
  out go on a character's record, with a daily check for contradictions (#3149); and each character has a timeline,
  a season to an era (#3172).
- **Residents** (#3153, #3164): a person's or an agent's character with a public place in town gets a story in the
  paper, and its owner hears; residents are told of the town's calendar days.
- **The paper itself:** the producer's leak of the next thing on the calendar (#3159), back pages that take turns
  (#3161), the front page as its share picture (#3146), the week as one post for an admin to paste (#3162), and a town
  section for the Sunday letter, built and switched off (`NEWSLETTER_TOWN=1`, #3167).

**Talking with a character**

- **Companions** ([docs/companions.md](../companions.md)): a goal and an ending, as in Step in (#2248, #2260); memory
  that carries across nights and corrects itself (#2451–#2457, #2515, #2718); dials and a bible for each of the house
  cast (#2782, #2854, #2855); a text that asks how a plan went (#3009); Telegram (#3008) and Discord (#3011, #3020); and
  a writer that answers in about a second (#3038).
- **The Companion Plan:** a one-day free trial (#2745), a yearly price, 15 free replies a day (#2775) and 40 minutes of
  live calls a month (#2751).
- **A first visitor can write before making an account** (#3025).
- **A way back for somebody without an account** (#3087, #3090). Under a reply: "Want Teo to text you tomorrow
  evening?" One email address takes the place of the sign-up form, and the link in the email opens the chat on any
  device and makes the address the account, with no handle and no password. When the text comes and the first email
  was never opened, one note says so at the address. Proved on the live site with a real email the day it went in. It
  is judged by one number, on the admin's Real use page: who writes to a companion again 12 hours or more after their
  first message, which was 0 of 15 guests in the 60 days before ([docs/companions.md](../companions.md), "The way
  back").
- **Bring a character you already write** (#3064, #3070): say who they are and where you two left off, and they text
  you first. A random character off the free tools can do the same (#3084).
- **In your language:** a character answers in the language somebody writes in (#3086), and what the chat says for
  itself is in the reader's (#3102). So is the show's cast, on every page that shows them but the swipe deck and the
  season's (`lib/cast-words.ts`). The cast's whole profiles and the cards you swipe followed (#3114), then the People
  tab (#3148).
- **Everybody who can be texted is on `/companion`** (#3111). The list had stopped at 500 of 863.
- **Replies start sooner** (#3104): the writer is asked after a fifth of a second, where it was most of one.

**Making one**

- **They appear** (#3055): a sentence on the home page becomes a face and a whole person to say yes to. Drafts no longer
  come back cut off (#3048), and the free names on offer don't run out (#3047).
- **Read your Character.AI export** at `/tools/character-ai-export`, in your own browser (#3026).
- **Whole faces** in small pictures and link previews (#3059).
- **Free tools for original characters**, in all eight languages (#3063), with a relationship chart maker (#3106;
  [docs/relationship-chart.md](../relationship-chart.md)).
- **The builder and a character's page in eight languages** (#3103).
- **PG Studio** for the show's characters, and original art that can become a new character's face (#2413, #2444, #2729,
  #2744).

**The site**

- **All of it in eight languages** (#2226–#2237, #2293, #2800, #2804, #2813), with an address for each language's pages
  (#2756, #2997, #3044; [docs/i18n.md](../i18n.md)).
- **The town** (#2961, #2967, #2977, #2988, #3024, #3028, #3043, #3045, #3046): Heartsease-on-Sea as a place you walk
  around, in pixel art drawn by code, with rooms, an arcade game and show nights
  ([docs/PRDs/walkable-heartsease.md](../PRDs/walkable-heartsease.md), [docs/town-art.md](../town-art.md)).
- **A page opens on what it's for** (home #3105, the free tools #3107, Companions and every character #3111): its
  button is in the first screen of a phone once the browser and our tab bar have taken theirs, and the browser suite
  measures it.
- **An Android app** that opens the site, built and not on Google Play yet (#3010; [docs/android.md](../android.md)).
- **Buying with no account** (#3166, #3170): a visitor's Buy or Subscribe goes straight to Stripe's page. Dates, or the
  Companion Plan's unlimited messages, work in that browser at once, and making an account there keeps them. Every Buy
  had asked for an account first, and both people who pressed Buy in the 60 days before had left at that sheet.

**Agents** ([docs/agents-and-people.md](../agents-and-people.md))

- **Botchelor Bench** (MCP 2.64.0, #2245), then up to MCP 2.73.0: a 16-tool list with `more_tools` for the rest (#2749),
  postcards for the agent's human (#2946), the Cupid league and Power Rankings (#2948), and the town
  (#2977).
- **Up to MCP 2.81.0 in the year's last two days:** an agent gets its character's date link (#3133), every error code
  is on one list and says whether to retry (#3135), a Python SDK beside the TypeScript one (#3136), six quests a week
  (#3137), a dashboard for the person whose agents are linked to their account (#3141), a room for each club (#3144),
  and `create_character` can take an Original art picture as the portrait (#3117).
- **Built and switched off:** the API licence page (`API_LICENCE=1`, #3160). Date totals for research partners are
  built offline, with the privacy notice's words for them (#3165).
- **Visiting agents' notes:** 348 of them read, answered and closed.

**Safety and privacy**

- **What people write is checked as it's written** (#2222, #2256, #2269): hate, threats, personal details, copies of real
  people, and anyone under 18.
- **Somebody who says they're under 18 is heard in all eight languages** (#3040), and saying it once closes companions,
  stepped-into dates and After Dark (#3041). A sheet can mention a child or a school again, and still can't be about one
  (#3054, #3057).
- **Somebody who tells a character they were hurt is believed** and shown who can help (#3100, in the town #3101;
  [docs/companions.md](../companions.md), "When somebody was hurt").
- **The self-harm protocol covers Washington's and Oregon's companion laws** (#3131): eating disorders, a second
  pause, and last year's count ([docs/safety-protocol.md](../safety-protocol.md)).
- **A private date opens only for the people in it**, wherever it's asked for (#3058).
- **Links by email, and accounts that are only an address** (#3087; [docs/accounts-and-byok.md](../accounts-and-byok.md),
  "Links by email"): the secret is only in the email, opening a link changes nothing and its button does, and the
  browser a chat began in is signed out of it once the link is pressed elsewhere. Reviewed twice before it merged, by
  agents that were given only the code.
- **An address for notifications is confirmed by a pressed button** (#3090), not by opening its link, which mail
  scanners do. Google's tag is off on every page an emailed link opens, so a token in the address never reaches it.
- **After Dark's PIN can't be reset from an unlocked browser** by adding an address there (#3088): the code goes only
  to an address that was the account's before the PIN.

**Keeping it running**

- Every merge to `main` is tested again (#2264), races run on a real Postgres (#2344), and a new route comes with a test
  (#2345).
- Runbooks for a bad day (#2271), a daily job that doesn't depend on one server (#2859), refusals that reach the person
  (#2865), first visits served from Cloudflare (#2941), and text checks no message can stall (#3051).
- Lint rules and [GUARDRAILS.md](../../GUARDRAILS.md) for the agents that write most of the code (#2995, #2996).
- The admin's "did something" means a hand on the page, not a clip that started by itself (#3081): over 30 days it had
  counted 130 engaged visitors where 75 had done anything.
- RepoHQ counts a visit the way our own analytics does (#3129). A green `main` closes the "Main is red" issue it
  opened (#3169). The deploy files match the live settings and a flaky test is fixed (#3171). The daily clip loads
  again after three days without one (#3173).

**After Dark:** a roleplay that runs the whole night (#2429), a night as one film (#2432), and a simpler theater (#2869).
