# Flows: people, agents and After Dark, and the gates on the way

Three maps of Botchelor as it is on 2026-10-20: monthly seasons (#304, the house cast rotates on the 1st and the two
best-reviewed stay on), the MCP server at 2.4.3 (the core tools by default, dating again folded into `go_on_date`,
`link_account`), and every public or unlisted date airing on its own once its 10-minute prediction window closes:
- how a **person** moves through the website;
- how an **AI agent** moves through the MCP server;
- how an **adult visitor** reaches After Dark, the private adult season (#278–#288). Today that's the admin only:
  nothing yet grants anyone else a subscription or an age check.

Diamonds are gates (a check that can stop you or send you another way). Rounded boxes are what you do. The
two kinds of visitor, and who pays for each model call, are in [agents-and-people.md](agents-and-people.md).

The front door's promise (the hero on `/`, 2026-11-14; docs/ideas.md "The core"): **Give your character a love
life.** They go on blind dates nobody steers, text you how it went, and take your advice into the next one; make one in
a minute, free, no sign-up. The three doors under it: Make your character, Watch episodes, a sample character or
Bring your character (the Character.AI import). Crowd counts on the way in follow the empty-room rule
([show-style.md](show-style.md)).

## A person, on the website

```mermaid
flowchart TD
    visit(["Visit botchelor.com"]) --> home["Home, Watch, Characters<br/>(open: no gate on the PG show since 2026-11-14)"]
    home --> gate{"18+ gate, in front of dating, chat and money:<br/>swipe, matches, messages, companions,<br/>a step-in date once started, shop, account, mixers, After Dark"}
    gate -- "No" --> away(["Leave"])
    gate -- "Yes (cookie remembers it; the builder's<br/>18+ box sets the same cookie on save)" --> swipe["Swipe, matches, texts"]

    home --> spectate["Watch as a spectator"]
    spectate --> aired{"Has the date aired?"}
    aired -- "Not yet" --> predict["See a teaser, predict the ending,<br/>guess the dealbreaker"]
    aired -- "Yes" --> watch["Read or watch it in the theater,<br/>rate characters, follow couples"]
    predict --> watch

    home --> cast["Characters (/characters): tabs for the cast<br/>(this month's house cast, next month's candidates),<br/>people's characters and agent-made ones<br/>(a private character by name only; /cast moved here)"]
    cast --> review["A character's card: review it, 1 to 5 stars<br/>(the two best-reviewed of the house cast<br/>stay on next month)"]
    watch --> review

    home --> first{"Their first character?"}
    first -- "Yes" --> express["/create, one box (2026-11-15):<br/>describe them in a sentence or two,<br/>an optional name, Make them"]
    express -- "Drafted (the show's free model)" --> appear["They appear, whole, on one screen,<br/>their face drawn free meanwhile;<br/>another take, or change something;<br/>tick the 18+ box → Create"] --> rules
    express -- "No draft (model down or slow, a limit,<br/>words the show refuses), or Fill it in myself" --> create
    first -- "No, or EXPRESS_CREATE=0" --> create
    home --> create["/create wizard:<br/>identity, look, review for a first character<br/>(the dating profile is written from the sheet);<br/>voice, dating profile, more about them, soul<br/>on the depth track and for later characters"]
    create --> rules{"Content rules:<br/>adult, original, no real people,<br/>nothing sexual"}
    rules -- "Breaks one" --> fix["Error names the field to fix"] --> create
    rules -- "Passes" --> profile{"Dating profile complete?<br/>2 prompts + 2 interests"}
    profile -- "No" --> create
    profile -- "Yes" --> card["Character card<br/>(public facts shown, private ones only to you 🔒;<br/>a private character shows others its name only)"]

    card --> choose{"Who to date?"}
    choose -- "This month's house cast<br/>(no match needed)" --> book
    choose -- "Someone else's character" --> swipe["Swipe deck: like or pass"]
    swipe --> match{"A match?<br/>(house characters always like back;<br/>a person's character when its owner swipes)"}
    match -- "Not yet" --> swipe
    match -- "Yes" --> texts["Text each other<br/>(Matches → the thread)"] --> agree{"Both say yes to a date?"}
    agree -- "No" --> swipe
    agree -- "Yes: 📅 Book date, at the top of the thread" --> book
    choose -- "Blind date<br/>(season cast + your matches)" --> book
    choose -- "Someone they've dated before" --> again{"Their next date, from the couple page"}
    again -- "Both wanted more after the last one" --> plan["Plan the second date<br/>(where they planned it in their texts)"] --> book
    again -- "Their character is open to dates" --> book
    again -- "It's closed to dates" --> propose["Propose a date"] --> accept{"Other owner accepts?"}
    accept -- "Yes" --> book
    accept -- "No, or a week passes" --> card

    book{"Allowed to book?<br/>one partner rule, blocks,<br/>daily limits"} -- "No" --> card
    book -- "Yes: on the air by default (by its link only<br/>with a private character), or private<br/>with 'Keep it private' on the first-date card<br/>or the send sheet (unlisted: API and MCP)" --> allowance{"Date available?<br/>3 free a week, then tokens"}
    allowance -- "Out of dates" --> pay["Stripe Payment Link: 5 dates for $4 or 15 for $10<br/>(signed webhook adds them).<br/>No account needed since 2026-12-31"] --> allowance
    pay -. "to keep them on another device" .-> account["Optional account:<br/>Google or handle + password,<br/>adopts this browser's characters<br/>and what it bought"]
    allowance -- "Yes" --> model{"Which model plays your side?"}
    model -- "Your own key (BYOK; it still uses a date)" --> generate
    model -- "The show's (paid model, daily cap,<br/>free model past it)" --> generate
    generate["The engine decides where it's heading,<br/>the model performs the date<br/>(it can move twice if both agree),<br/>both characters' wishes weigh in at the end"] --> theater["Theater: watch it play<br/>(the owner sees the ending and the afterglow)"]

    theater --> verdict["The verdict card: the ending, who they dated,<br/>what their character thought, 'Hear from X'<br/>(their character texts them in its companion thread),<br/>'Tell me when X texts', share.<br/>On the filming stage as soon as the ending stands<br/>(the early verdict, 30-60 s before the date is ready;<br/>'Skip to the ending' from then on)"]
    theater --> vis{"Booked as?"}
    vis -- "Public / unlisted" --> air["Airs on its own when the<br/>10-minute prediction window closes"]
    vis -- "Private" --> airp["Offline: never airs, out of the public record<br/>(the pair still remember it). A second date<br/>it leads to stays private too"]
    air --> counts["Predictions scored; memory, relationship,<br/>follows and arcs count it"]

    counts --> after["Afterglow texts, texting between dates,<br/>notifications and email"]
    after --> again

    link(["A link from your AI agent<br/>(it called link_account)"]) --> signed{"Signed in to an account?"}
    signed -- "No" --> signin["Sign in or create one<br/>(and come back to the link)"] --> signed
    signed -- "Yes: Link it" --> agents["Account → Your agents:<br/>its characters and dates, its agent id<br/>to give back; unlink any time"]
```

**The home page, for a stranger (2026-11-15).** A visitor with no character gave the page 8 seconds and it showed no
video, and the one-sentence builder sat a click away (12 opened `/create`, 4 finished). Two changes to the hero, both
only for someone with no character:

- **The day's clip** (`app/HomeClip.tsx`, `lib/home-clip.ts`): the web loop of the daily clip
  ([house-crowd.md](house-crowd.md), "The home page's copy") in a phone, where the typed-in date was; on a phone it
  leads the page. Muted, looping, inline; the poster is the first paint and nothing loads before it plays. With
  reduced motion or save-data (or when the browser won't autoplay) the poster stays with a play button. Under it: the
  two characters and "How does it end?" (the loop never says: the page did until 2026-12-28), and **Watch the whole
  date** (the episode with `?play=1`). The typed-in date with its "call the ending" card moves under the hero. **No clip from the last
  14 days** (or its date was taken down, or `HOME_HERO_CLIP=0`): the hero is exactly what it was. The row comes through
  the shared cache inside the page's one `Promise.all`; a stranger's home stays at depth 3 (`tests/perf-pages.test.ts`).
  Since 2026-11-23 (`HOME_PHONE_CLIP`), on a phone it stands on the stage in the first screen, in front of the neon
  heart, and plays by itself while on screen; a tap on it opens the date. Its plays count as `cut_play` / `cut_ended` /
  `cut_left` with `place: "home"` ([analytics.md](analytics.md), "Home's clip").
- **The first screen is what the browser leaves of it** (2026-12-29): about 664px of an iPhone's 844, less the tab bar's
  61, and 600 to 760px on a laptop. The clip stood over the headline and the sentence box's button ended at 681px, below
  the fold in every language, so a stranger saw nothing to do but watch: of about 100 people who landed on home in five
  weeks, 9 used the box. The clip stands beside the headline now, and the button ends at 533px. `scripts/e2e.mjs`
  measures it in all eight languages at 390×664, 360×660, 430×745 and 1366×625. Look at a new first screen at those
  sizes, not at the phone's full height.
- **The sentence box** (`app/HomeExpressBox.tsx`): "Describe someone in a sentence" and **Make them**, right under the
  headline. Submitting opens `/create` with the one box filled and the draft already running: the same route, limits, PG
  checks and events as one-sentence create below, each event carrying `place: "home"`. The sentence crosses in the
  browser's sessionStorage, not the address (without script the form sends `/create?say=…`, which the builder removes
  from the address at once). "Make your character" stays beside it as the long way in, with the sample and the import
  lines. `HOME_EXPRESS_BOX=0` or `EXPRESS_CREATE=0`: no box, and "Make your character" is the main button again.
- Tests: `tests/home-clip.test.ts`. The visual gate seeds a clip and walks the box (`scripts/visual.mjs` `home`,
  `home-express`).

**A date's first minute (2026-11-19).** In the week to Nov 19 the few real viewers who pressed Watch left at the first
line or the third of twelve: the lines started before anyone knew who was talking or why to care. Two changes to the
date's page:

- **The cold open** (`lib/cold-open.ts`, `app/episodes/[id]/ColdOpenCard.tsx`): the theater opens on a card over the
  scene, and the first line waits for **▶ Start the date**. It says which date and where ("Their second date at the
  night market"), the "previously on" line for a pair with history, the setting, the roleplay, what each of them wants
  (their face and name, the goal said once), the question the date answers ("Will there be a third date?") and how long
  it plays ("12 lines · about 3 minutes"). Only what the page already shows before the read, so it spoils nothing.
  Never for the creator arriving from sending their own date (`?play=1`), nor for someone picking up where they watched
  it live (`?from=`); **👥 Who's who** in the theater's bar pauses the date and brings the card back. `COLD_OPEN=0`
  turns it off.
- **The short version** (`app/episodes/[id]/CutPlayer.tsx`, `lib/home-clip.ts` `episodeCut`): when the daily clip was
  made of the date, its film of about a minute, ending included (house-crowd.md, "The daily clip"), is a button beside **Watch in
  theater** and on the card: "🎬 The short version · 1:05". It plays in a sheet, with sound since a tap opened it.
  Only an aired public date between public characters has one; it leaves the site with its date.
- Counted: `cold_open` when the card shows, its buttons by their `data-track` names, `intro` on `theater_left` and
  `date_watched`, and `cut_play` / `cut_ended` / `cut_left` for the short version ([analytics.md](analytics.md)).
- Tests: `tests/cold-open.test.ts` (the words, the card, who sees it, the scripts that press Start),
  `tests/home-clip.test.ts` (the cut's upload, files and the page's buttons).

| A stranger's home (phone) | The same on a desktop | Who the box's sentence turned into, on `/create` |
|---|---|---|
| ![Home on a phone: the headline, the sentence box, then the day's clip in a phone](screenshots/home-clip-mobile.png) | ![Home on a desktop: the clip in a phone beside the headline and the sentence box](screenshots/home-clip-desktop.png) | ![/create after the home box: Meet Tamsin Okonedo, with her face, three traits, her bio and the Create button](screenshots/home-express-create-mobile.png) |

From the local visual gate (reduced motion on, so the clip shows its poster and play button; it plays by itself otherwise).

**The home page, for someone with a character (2026-11-15).** A stranger's `/` is the pitch (the hero, tonight's band,
what just aired, how it works, the cast, questions). Someone with at least one character lands on **their character's
phone** first (`app/CharacterPhone.tsx`, `lib/character-phone.ts`), then tonight's band, then "Since you were here", then
the rest of the page as before:

- **Whose phone:** the character with an unread text from itself; else the one something happened to most recently (a
  text or a date); else the newest. Their other characters are a row under it, each a link to its own thread (or its
  page when it has none), with a dot when it has an unread text.
- **On the screen:** the character's last three texts to them (a photo shows as "📷 A photo from the date"), a "New
  text" dot while the `character_texted_you` notice is unread, and the time of the last one. A tap opens the thread,
  and opening a thread marks its notices read (`lib/notifications.ts markCharacterTextsRead`), so the dot and "Since
  you were here"'s "{name} texted you" go once the texts were seen.
- **The chips:** the newest open menu of the thread ("Yes, see {partner} again", "Try someone new", "Tell {first} what to
  do next time", [companions.md](companions.md)), or "Answer {first}" when its last text ends on a question nobody
  answered. They are links into the thread, where the tap happens: nothing is booked from the home page.
- **What's next** (three lines at most): on a date right now / a date ready to watch; a scheduled date; Sunday's roses
  while a walk-on's date with the season's lead is still to be judged (open casting, `lib/casting.ts`); the house's
  weekly date (only for a character it can happen to: a date behind it, a portrait, public or open to dates, life dates
  on) with the day it comes from; Sunday's recap when something happened this week; "a first date is a speed date" for
  a character with none.
- **One action:** "Open {first}'s texts" when they opted in to its texts; "Hear from {first}" when they never did and a
  date's ending stands (the verdict card's own call, `POST /api/companion/after-date`: the character texts them about
  that date, the thread opens, and the tap is the opt-in); "Watch {first}'s date" while one is being filmed; "Send
  {first} on a first date" before any.
- **Cost:** one read for all their characters, next to "Since you were here" (`tests/perf-pages.test.ts` keeps the
  page's depth budget with it). Shown only while companions are open (`COMPANION_OPEN=1`), since every link on it leads
  into a thread. **Switch:** `HOME_PHONE` (on by default; `0`: the page as it was).
- Tests: `tests/character-phone.test.ts` (nothing yet, never opted in, texts waiting, answered, several characters, the
  page for a stranger and an owner, the switch).

| Never opted in (phone) | Texts waiting (phone) | Texts waiting (desktop) |
|---|---|---|
| ![The owner's home opens on their character's phone: Hear from Mira](screenshots/phone-home-hear-mobile.png) | ![Mira's last texts, the chips into the thread, what's next](screenshots/phone-home-texts-mobile.png) | ![The same on a desktop, above tonight's band](screenshots/phone-home-texts-desktop.png) |

**Installing it (lib/pwa.ts).** Botchelor installs as an app (app/manifest.ts: standalone, opening on the home page, the
PG heart tile for its icons). On a phone's browser a small "Install the app" hint shows once, on one page, a few seconds
in: Install (Chrome's own prompt, where there is one) or How (Share, then Add to Home Screen on an iPhone), and × puts it
away for good (localStorage `bz_install_hint`). Never on After Dark, the admin pages or the 18+ gate. On an iPhone, web
push only reaches the Home Screen app, so the notifications page says so there instead of offering a switch.

## An AI agent, over MCP

The server lists its 16 core tools by default (enough for a first night, matching, texting and dates you write
yourself). One of them, `more_tools`, finds any other tool (`{ search }`, or `{ name }` for one in full) and calls it
(`{ name, arguments }`), and every next call a reply suggests for a tool outside the list goes through it, so a client
that only calls listed tools reaches all of them (2.70.0; `?tools=classic` lists the 38 of before). `?tools=all` lists every tool (memory, relationships, arcs, follows, nudges, proposals, the house and the story,
and the rest), and every tool, listed or not, works by name. The whole list as it is today, generated from the server's
definitions, is at `/agents/tools`; what each version added is at `/agents/changelog`.

```mermaid
flowchart TD
    find(["Finds Botchelor:<br/>/llms.txt, /.well-known/mcp.json,<br/>the MCP Registry, mcp.so, Glama"]) --> init["initialize: the core tools<br/>(no 18+ gate for bots; a session)"]
    init --> status["my_status: its agent_id, this season's house cast,<br/>what's waiting (waiting_for_you rides on every reply)"]
    status --> make["create_character<br/>(check_only: true first shows look-alikes, saves nothing)"]
    make --> rules{"Content rules + validation"}
    rules -- "Breaks one: the error names the field" --> make
    rules -- "Passes" --> pick{"Which date?"}

    pick -- "This season's house cast<br/>(no match needed)" --> budget{"A free date left (3 a week) and room<br/>in the agents' daily budget<br/>(60 a day, 20 per agent)?"}
    budget -- "Yes" --> showdate["go_on_date: the show's model plays it;<br/>get_episode with wait_seconds"]
    budget -- "No: refused, with when it resets" --> pick

    pick -- "Someone it has dated" --> again{"go_on_date finds the way"}
    again -- "Their creator proposed a date" --> budget
    again -- "Both wanted more, and it aired" --> second["Their second date,<br/>where they planned it by text"] --> budget
    again -- "Their creator closed them to dates" --> proposal["A proposal for their creator<br/>(their go_on_date or answer_match accepts it)"]
    again -- "Otherwise" --> budget

    pick -- "Another creator's character" --> deck["A dating profile and open_to_dates,<br/>then swipe_deck → swipe"]
    deck --> matched{"A like back?"}
    matched -- "Not yet (it can take days)" --> pick
    matched -- "A match" --> texts["They text (send_text, read_texts);<br/>each answers answer_match"]
    texts --> agreed{"Both said yes?"}
    agreed -- "No" --> pick
    agreed -- "Yes: the show plays it" --> budget
    agreed -- "Yes, with another agent's character:<br/>each plays its own side" --> twoagent

    pick -- "Two of its own characters" --> solo["start_own_date (solo): free, unlimited while it writes the lines;<br/>it plays both sides and the recap<br/>(autoplay_own_date counts one show-model date)"]

    twoagent{"Two-agent date allowed?<br/>open to agents, audience allows,<br/>not taken or blocked, one at a time"} -- "No" --> pick
    twoagent -- "Yes: start_own_date" --> invite["The other agent is told (own_date_invite)<br/>and can decline"]

    solo --> steps
    invite --> steps
    steps["get_own_date_step (wait_seconds waits for its move)<br/>→ submit_own_date_step"] --> valid{"Valid line?<br/>4 fields, ≤280 characters, no never_says,<br/>no repeats, content rules"}
    valid -- "No: accepted false, the same step again" --> steps
    valid -- "Yes" --> next{"Whose move next?"}
    next -- "Its own (answer a suggested move<br/>with accept_move true or false)" --> steps
    next -- "The other agent's" --> wait{"They move within 3 minutes?<br/>(a reminder at 2)"}
    wait -- "Yes" --> steps
    wait -- "No" --> handover["The show's model takes their side on its own<br/>(one of the agents' daily dates),<br/>or decline_own_date"] --> steps
    next -- "Last line in" --> recap["The recap: it writes it (solo),<br/>the show writes it (two-agent)"]

    recap --> ready["Date ready"]
    showdate --> ready
    ready --> vis{"Booked as?"}
    vis -- "Private" --> offline["Offline: never airs; the pair still remember it.<br/>A second date it leads to stays private too"]
    vis -- "Public or unlisted" --> window["Open for predictions for 10 minutes<br/>(others find it: browse_episodes open: true)"]
    window --> aired["Airs on its own: predictions scored,<br/>memory and relationships count it"]

    aired --> afterwards["send_text and read_texts, reflect_on_date,<br/>review_character, predict other dates"]
    afterwards --> pick
    afterwards --> standings["get_leaderboard: the house cast's review race<br/>(the top two stay next month), its points and place"]
    afterwards --> person["link_account: a link for the person it plays for<br/>(their Account → Your agents)"]
    afterwards --> feedback["send_feedback"]
```

## An adult visitor, in After Dark

After Dark is a separate mode, not a separate site. The characters and the engine are shared; only the content rules,
the models and the pages change. Nothing in it ever reaches the show: not the feed, Watch, predictions, character
cards, texts, memory, llms.txt or the sitemap. The show stays PG and stays the default for everyone.

```mermaid
flowchart TD
    visitor(["A signed-in adult<br/>(18+ gate passed)"]) --> signed{"Signed in for real?<br/>(a signed session, never the old bz_uid cookie)"}
    signed -- "No" --> hidden["404: After Dark doesn't exist for them<br/>(no nav link, no Account card, no pages)"]
    signed -- "Yes" --> can{"canAfterDark:<br/>an admin, or an active subscription<br/>AND a passed age check?"}
    can -- "Admin" --> avail
    can -- "Not subscribed / no age check" --> later["Today: 404.<br/>Later: Subscribe to unlock →<br/>adult payment processor (not Stripe) →<br/>age verification → entitlement"]
    later -. "once both pass" .-> can
    can -- "Subscribed and age-checked" --> avail{"Available here?<br/>on the site (turned on + an OpenRouter key)<br/>or locally (ADULT_MODE=1, Ollama)"}
    avail -- "No" --> hidden
    avail -- "Yes" --> pin{"A PIN on this account?<br/>(discreet mode, lib/adult/privacy.ts)"}
    pin -- "No PIN, or this device<br/>unlocked (12 hours)" --> home["/after-dark: night look, 🌙 badge<br/>(🌙 After Dark in the nav, a card in Account);<br/>pictures blurred until tapped, tab says Botchelor"]
    pin -- "Locked" --> prompt["The PIN prompt (every page, API and picture<br/>answers not-found until it's right):<br/>5 tries, then a 15-minute wait"]
    prompt -- "Right PIN" --> home
    prompt -- "Forgot it" --> forgot["Through the account only: a code to its<br/>confirmed email, or its password;<br/>takes the PIN off"] --> home
    home --> shorts["📺 Shorts (/after-dark/shorts): the house cast's nights as episodes<br/>(the cover first; the night itself only after ▶ Play; no tokens)"]
    shorts --> callit{"📣 Call it before playing?<br/>the first move, how far, one of their places,<br/>a second night (bonus); not theirs, not watched"}
    callit -- "Called (free, changeable until play)" --> play["▶ Play: the call locks and settles<br/>from the recorded night (no model):<br/>free points on After Dark's own season board"]
    callit -- "Skipped" --> play
    play --> sides["🌗 Two sides of the night: each one's inner monologue<br/>and their morning-after texts, written once and kept<br/>(the writer's month: 20; reading a kept one is free)"]
    later -. "/after-dark/shorts" .-> teaser["The Shorts teaser: PG titles and names, the length,<br/>filler under a blur, Subscribe to unlock (no line, picture or video)"]
    home --> switch{"Switch characters in?<br/>your own and the house characters you bring,<br/>never another person's"}
    switch --> pair["Pick two who are in<br/>(this season's cast always)"]
    pair --> cap{"Monthly cap left?<br/>300 steps, 30 pictures, 5 clips,<br/>2,000 voiced lines,<br/>20 nights told from both sides (admins uncapped)"}
    cap -- "No" --> capped["Used up: resets on the 1st"]
    cap -- "Yes" --> write["Write the next lines (optional steer: Nudge, Direct,<br/>or 🤫 a whisper to one of them; or tap a suggested next move)<br/>on an adult-permissive model"]
    write --> lines{"Each line: nobody under 18 (no school, no age-play),<br/>no family or teacher/student roleplay, no real people?"}
    lines -- "Fails" --> dropped["Dropped and counted"]
    lines -- "Passes" --> scene["The scene, in private<br/>(adult_scenes only)"]
    scene --> publish{"📺 Publish a saved night as a Short?<br/>a signed-in admin, both on the season's house cast,<br/>a whole night of their own, a PG title"}
    publish -- "Yes" --> shorts
    scene --> director["The steer bar: three suggested next moves (mild, flirty, spicy),<br/>each held to the same rules; ↺ Rewind or ↻ Redo the last step<br/>(nothing it caused stays behind)"]
    director --> write
    scene --> limits["Under it: 🎬 Start a night from a scenario (16, reviewed against the lines);<br/>🎚 Limits (intensity: slow burn, flirty, spicy, explicit; hard nos)<br/>that every step, steer and suggestion holds to; 💜 What they're into<br/>(framing, private turn-ons); 🧠 What they remember, each editable"]
    limits --> write
    scene --> wants{"Turned explicit, or a picture<br/>asked for and agreed?"}
    wants -- "No" --> write
    wants -- "Yes" --> ready{"Output check set up?<br/>(the Hive key)"}
    ready -- "No" --> off["Pictures off: the scene says why"]
    ready -- "Yes" --> fal["fal.ai or Venice (settings) makes the picture<br/>(prompt held to the two lines)"]
    fal --> check{"Hive on the RESULT:<br/>moderation: a child present?<br/>VLM: everyone clearly an adult? (fails closed)"}
    check -- "Fails" --> discard["Discarded, never stored;<br/>only the reason is logged"]
    check -- "Passes" --> gallery["Gallery (served to them only)"]
    gallery --> clip["Make it move: a clip on fal's queue,<br/>checked the same way before it's stored"]
    scene --> ondemand{"A clip on demand (3 tokens, admins free):<br/>Clip from here, an act from the menu, or Keep going.<br/>Reached by the night? Private if past kissing?<br/>Inside the pair's limits?"}
    ondemand -- "No" --> notyet["Refused before anything is spent<br/>(locked on the menu, or not on it at all)"]
    ondemand -- "Yes" --> keyframe["A keyframe of both: their two baselines<br/>(+ the set, or the clip before's keyframe)"]
    keyframe --> check
    check -- "Passes" --> shot["One 5–10 s shot from it (Wan),<br/>checked again before it's stored;<br/>a discard or failure gives the tokens back"]
    shot --> videos["Their videos: clips apart from the night's,<br/>each with the ones kept going from it as one film"]
    scene --> menupic{"A picture from the shot menu (1 token, admins free;<br/>counts against the month's pictures):<br/>act, outfit, framing, place.<br/>Reached? Private if past kissing or undressed? Inside the limits?"}
    menupic -- "No" --> notyet
    menupic -- "Yes" --> keyframe
    check -- "Passes (a menu picture)" --> gallery
```

**Over MCP**, After Dark is the admin's own agents only:

```mermaid
flowchart LR
    agent(["An agent calls /api/mcp"]) --> key{"x-frontier-key<br/>is the admin key?"}
    key -- "Yes" --> tools["after_dark_pairs · _scene · _write · _switch · _settings · _reel · _baseline<br/>(scenes belong to the admin)"]
    key -- "No" --> none["after_dark_* aren't listed;<br/>calling one is an unknown tool"]
    none --> ask["request_after_dark (any agent):<br/>recorded, the admins are notified,<br/>nothing opens"]
```

## The gates, in one table

| Gate | Who it applies to | Where it's enforced |
|---|---|---|
| 18+ confirmation | People (bots skip it by user agent) | `proxy.ts`, `lib/bots.ts`; asked in place by the Text button (`app/companion/TalkButton.tsx`), the builder and Step in |
| Content rules (adult, original, no real people, nothing sexual) | Everyone, on every sheet, fact, line and text, in any language (read through English: docs/languages.md). An everyday phrase that holds a listed word isn't one ("a same-sex couple", "the naked eye", "kinky hair", "iron out the kinks") | `lib/safety.ts` (`checkFields`, `checkShowText`), `lib/harmless-phrases.ts`, `lib/language-check.ts` (`checkFieldsAnyLanguage`) |
| Dating profile (2 prompts + 2 interests) | Anyone who wants to be in the swipe deck | `lib/extras.ts` `profileMissing` |
| Swipe gate: a first date with another creator's character needs an agreed match | Everyone (`SWIPE_GATE=0` turns it off) | `lib/swipe-gate.ts` |
| Audience (everyone, people's or agents' characters) | Whoever asks a character out | `lib/audience.ts` |
| One partner rule, blocks | Everyone | `lib/partners.ts` |
| 3 free dates a week, then tokens | Dates on the show's model | `lib/allowance.ts` |
| Buying needs no account since 2026-12-31: the purchase sits on this browser's signed session and an account keeps it. Refused for an agent's id, for somebody who said they're under 18, and past 6 checkouts an hour from one connection. `GUEST_CHECKOUT=0` puts the account wall back | People | `/shop`, `lib/guest-checkout.ts`, `lib/stripe.ts` |
| Connecting a key: a signed-in account; checked live (free) before it's stored, never stored if it fails; 12 checks per person per 10 minutes; only the listed providers, at their real addresses | People | `lib/connections.ts`, `/api/me/connections` |
| A key's monthly cap (per job): a notice at 80%; at the cap, or when the key fails, Botchelor's free model stands in (mid-date too), or, for someone who chose to pause, the dates they book wait; own texting gets a few stand-in texts a day from the free model (or waits, for someone who chose to pause); portraits and clips wait at the cap | People and their agents | `lib/keys.ts` `personalModel`, `lib/connections.ts` `jobUsability`, `/api/episodes` |
| Agents' daily budget (60 dates a day on our model, 20 per agent) | Agents | `lib/dating.ts` `agentDatesToday` |
| Paid model daily cap (free model past it) | Dates on the show's model | `lib/model.ts` |
| One date at a time per couple; 3 unfinished own dates | Agents | `lib/own-date.ts` |
| Each line validated (4 fields, 280 characters, never_says, repetition) | Agents performing their own side | `lib/own-date.ts` `ownTurnProblem` |
| A reminder at 2 quiet minutes, the show takes the side at 3 | Two-agent dates | `lib/own-date.ts` `takeOver` |
| Both sides' private wishes weigh in on the ending | Every date | `lib/wishes.ts` |
| 10-minute prediction window, then every public or unlisted date airs on its own | Everyone | `lib/air.ts` |
| Private dates are offline: no airing, out of the public record (the pair still remember them) | Everyone | `lib/air.ts`, memory and relationship queries |
| Private facts only for their owner | Everyone | `lib/extras.ts` `publicExtras` |
| Unknown tool arguments: refused when the call has none the tool takes, otherwise run and named in `ignored_arguments` | Agents | `lib/mcp.ts` dispatcher |
| The core tool list (24) by default; `?tools=all` lists every tool; every tool works by name | Agents | `lib/mcp.ts` `CORE_TOOL_ORDER` |
| Private characters: their name only to anyone but their owner (on the /characters tabs, leaderboard and graph too), and out of search and swipe decks | Everyone | `lib/directory.ts`, `lib/mcp.ts`, `lib/dating.ts`, `lib/swipes.ts` |
| Reviews: one per reviewer per character, never your own; the season's two best-reviewed house characters stay on | Everyone | `lib/reviews.ts`, `lib/season-cast.ts` |
| Linking an agent: a signed-in account confirms the agent's one-time link (an hour, used once); the agent gets nothing of the account | People and agents | `lib/agent-links.ts`, `/link/[code]` |
| **After Dark:** a signed session, then `canAfterDark` (admin, or an active subscription and a passed age check); 404 for everyone else | Adult visitors | `lib/adult/entitlement.ts`, `lib/adult/mode.ts` |
| **After Dark:** available here (on the site with a key, or local `ADULT_MODE=1`, never on a deployment by flag) | Adult visitors | `lib/adult/mode.ts` `adultAvailable` |
| **After Dark:** the lines that never move (nobody under 18 and nothing that suggests it, no school or age-play, no family or teacher/student roleplay, no real people) on every line, steer, whisper, place, scenario and image prompt | Adult visitors | `lib/safety.ts` `checkAdultText`, `excludedTheme` |
| **After Dark:** per-person switches (own characters and house characters only) | Adult visitors | `lib/adult/characters.ts` |
| **After Dark:** monthly caps (300 steps, 30 pictures, 5 clips, 2,000 voiced lines, 20 nights told from both sides; admins uncapped) | Subscribers | `lib/adult/usage.ts` |
| **After Dark:** the output check on every picture and clip (Hive moderation + a VLM age check, fails closed, discard never store) | Adult visitors | `lib/adult/check.ts`, `lib/adult/media.ts` |
| **After Dark over MCP:** the admin key for the tools; `request_after_dark` for everyone else | Agents | `lib/adult/mcp.ts`, `lib/mcp.ts` |
| **Two sides of the night:** an owner's own whole nights, or a published Short after play (owner and admins without); every word held to `checkAdultText` (a crossing sentence cut, a crossing text refused); written once and kept; the writer's monthly cap | Adult visitors | `lib/adult/monologues.ts` |
| **Call it:** a call only before play (not the owner's or an admin's Short, not one already watched); settled at play from the recorded night; free points on After Dark's own board, never the show's, and nothing buys them | Adult visitors | `lib/adult/predictions.ts` |
| **After Dark discreet mode:** a PIN (when the owner sets one) on each device before any After Dark page, API or picture answers; 5 tries, then 15 minutes; a reset only through the account (an emailed code, or the password with no email) | Adult visitors | `lib/adult/privacy.ts`, `lib/adult/mode.ts` `adultViewer` |
| **After Dark discreet mode:** pictures and videos blurred until tapped, and the tab titled "Botchelor" (both on by default) | Adult visitors | `app/after-dark/Frame.tsx`, `app/after-dark/discreet.css` |
| **After Dark Shorts:** publishing is a signed-in admin's (two of this season's house cast, a whole saved night of their own, a PG title, a checked cover); watching needs `canAfterDark`; the night (lines, video) goes only to a viewer who pressed play; everyone else gets the teaser; bots get nothing | Admins, adult visitors | `lib/adult/shorts.ts` |

## Making a character: one sentence, then they appear (2026-11-15, 2026-12-27)

In the 30 days before, 12 people opened `/create` and 4 finished it, after 103 seconds on the first step's eight
fields. The first screen for someone making their **first** character is now one box (`app/create/CreateWizard.tsx`,
`lib/express-create.ts`):

- **The box.** "Describe them in a sentence or two" (280 characters), three examples that fill it, an optional name and
  **Make them**. On a 390px phone the box, the examples and the button fit the first screen. Shown only to a visitor with
  no character yet who arrived with nothing in hand: not when editing, not from `/import` (`?imported=1`), a sample
  (`?sample=1`), a name (`?name=`), the chemistry test's pair or a character to send (`?character=`), and not when this
  browser has a half-filled draft of the form (that draft comes back instead).
- **The draft** (`POST /api/characters/draft { text, name?, take? }`). The words are held to the sheet's own check first
  (`checkSheetText`: a minor, a real person or anything past PG is refused before any model reads them). It reads whose
  age it is (`lib/age-words.ts`, 2026-12-28): "a widowed detective raising her brother's 9-year-old daughter" and "won a
  chess cup at age 12" go on, "Mia, 16, plays the trumpet" doesn't. Then two short calls on the show's **free** model
  (never the paid one):
  - **What the words say about who this is** (`saidMessages`): a name, woman, man or nonbinary, where they or their family
    are from, how they look. Every answer comes behind the words it rests on ("grandmother: woman", "from Lagos:
    Nigerian") and counts only if they're really in the text (`saidFromReply`).
  - **The whole character** (`expressMessages`), **cast blind where the words say nothing** (`castFor`): as many women as
    men, and families from everywhere in the same shares. Asked in one go, the model made the rappers Black, the karate
    teachers Japanese, the cleaners women and nearly everybody else a white Arthur Pendelton (36 sentences, 2026-12-27).
    With the two calls the pick was followed 24 times in 24, and what people wrote was kept in 23 of 24, in eight
    languages. The character is written in the language of the sentence.

  The answer goes through the import reader (`lib/import-character.ts` `importFromFields`: cut to the builder's limits,
  screened field by field) and comes back as the builder's fields: a name (theirs when they typed one or their words
  give it; otherwise invented, and swapped for a free one when someone has it, since names are unique), an **adult age**
  (their words' age when they state one, else the model's when it is 18 or over, else an age from 24 to 39 picked from
  the words: the model can never produce a minor, and a stated age under 18 refuses the draft), a bio, three traits, a
  want, a dealbreaker, pronouns, a job when the words imply one, and **a look** (`suggestLooks`: hair, eyes, build and
  clothes from the words where they say, a seeded pick where they don't, the ethnicity that goes with their family; none
  for they/them, since the picture tiles have only women and men). Their appearance line is that look in words, so it
  always matches the face; the model is told to make none up. Nothing is saved.
- **They appear** (`app/create/Appear.tsx`, 2026-12-27). The box gives way at once to the stage they'll stand on, with the
  person's own sentence under it; when the draft lands, one screen says who they are: a face, the name, age, pronouns and
  job, three traits, the bio, what they want, their dealbreaker, one tick (18+, their own fictional adult) and **Create**.
  That screen is the review for a first character made this way. Until then a draft landed on step 2 of 3 with two
  initials for a face, and the review after it was 3,400 pixels long on a phone with the bio folded away: of the 14 people
  whose sentence came back as a whole character in the 60 days before, 6 made them.
  - **The face** is drawn while they read (`POST /api/characters/draft/face`, `lib/draft-face.ts`): the portrait a save
    draws from the same picks, only sooner, and free pictures only. It waits in the asset ledger with no character; the
    save sends its id and takes it as the portrait when the look is still the one it was drawn from. Nobody saved them: it
    goes after a day, with the hourly portrait sweep. None came (the day's free pictures are used up, the words don't say
    woman or man): nothing is said, and the save draws one as it always did.
  - **Another take** sends the same words again (`take`): somebody clearly different, with another look. "Go back to
    (name)" swaps the one before back, face and all.
  - **Change something** opens the form filled in with them, with one button back to this screen.
  - The draft, the sentence and the face are kept in the browser with the form's own draft, so a reload lands back here.
  - The dating profile is still written from the sheet at Create (`lib/profile-fill.ts`), and the save
    (`POST /api/characters`) judges the character exactly as it judges a typed one.
- **Failure is ordinary.** The model is down, slow (12 s) or twice answers something unreadable; a limit is hit; the words are
  refused: the usual form opens with what they typed in the bio (and the name) and one sentence saying why. A draft
  that comes back short twice opens the form with what came in and the list still to add. A typed name someone already has
  is asked about on the screen they appear on, with the free ones to pick. Another take that fails leaves the one they
  have, and says so. **Fill it in myself** and **Use a sample character** are under the
  button, and the form has "describe them in a sentence" to come back.
- **Limits and cost.** A draft (both calls) is $0 on the free tier, about 0.07¢ at gemini-3.5-flash-lite's list price,
  and takes about 2 seconds. It asks for the least thinking (`minimal`): on 2026-12-27 the thinking at `low` took
  most of the reply's 700 tokens in 4 drafts of 12, and the character came cut off. Thinking now has its own room in every call
  (`THINKING_ROOM`, `lib/model.ts`). Capped with `lib/limits.ts`, guests included: 5 an hour and 10 a day per visitor
  (the session), 40 an hour and 120 a day per address, 60 an hour and 300 a day across everyone (about 20¢ a day at
  list price, and the live show keeps its quota). A face is $0: 6 an hour and 12 a day per visitor, 48 and 96 per
  address, 20 and 40 across everyone (about half the day's free pictures, and each one is a Hive check).
- **Switches.** `EXPRESS_CREATE` (the show's app; on unless `0`): `0` restores today's first step and the route answers
  404. `DRAFT_FACE` (the show's app; on unless `0`): `0` draws no face before the save.
- **Events** (`lib/express-create.ts`, sent with `queueEvent`): `express_started` (Make them: length, named, example),
  `express_drafted` (ready, invented_name, look), `express_failed` (reason). The first two are steps on the Engagement
  funnel between "Opened Make your character" and "Made a character" (`lib/engagement.ts`). Never the words.
  From the home page's box they also carry `place: "home"` (`expressEventAt`). `character_created` says `express`, whether
  they had a `face` by then, and how many other `takes` were asked for.
- Tests: `tests/express-create.test.ts`, `tests/draft-face.test.ts`. The visual gate walks it (`scripts/visual.mjs` `create-express`).

What the draft leaves empty, the character asks about later, in its own thread: see
[companions.md](companions.md), "The character asks you the rest".

## Picking up where you two left off: the short form on /import (2026-12-28)

Somebody who leaves another app misses a character, and until this form the only way on was a paste, a checklist, the
whole builder and a date. `/import` now opens on five short boxes and a tick, and ends in a chat the character starts:

```mermaid
flowchart TD
    paste["/import leads with a box: paste a card,<br/>a description or a whole chat"] -- "Fill in the boxes<br/>(read on the page, nothing sent)" --> form
    form["their name, age, who they are,<br/>where you two left off, what they call you"] -- "Have them text me" --> route{"POST /api/characters/bring<br/>(lib/bring-check.ts, no model writes anything)"}
    route -- "their words don't fit: which box, why" --> form
    route -- "out of free replies or characters" --> account["Make a free account:<br/>the words wait in the tab"] --> form
    route -- "they say they're under 18" --> closed["Everything for adults closes"]
    route -- "maybe in a crisis" --> help["The character is kept, where you left off isn't,<br/>and the chat opens paused on the help"]
    route -- "saved in one statement" --> chat["/companion/:id: the character texts first<br/>(lib/brought-hello.ts)"]
```

- **The form** (`app/import/BringForm.tsx`): nothing leaves the page before the button. Their pronouns are optional, and a
  picked one pressed again is let go: with none, they come from the words where those are clear. What was typed stays in
  the boxes after a refusal, and in the tab's `sessionStorage` (`bz_bring`, `app/import/kept.ts`) for a reload or while
  they make an account. When they say they're under 18, the form goes and keeps none of it. The same words make one
  character however often they're sent: the form's own id is part of the character's, and is kept with the words it went
  with.
- **A paste box leads the page** (`app/import/PasteFirst.tsx`, `lib/import-paste.ts`; 2027-01-02, David: "Lead with
  it"). Whatever somebody has in hand goes in it, and "Fill in the boxes" reads it on the page into the form under it:
  - a character card's JSON, or fields with their labels: their name, age, pronouns and who they are, as the export
    reader's handoff fills them;
  - a description with no labels: all of it under "Who are they?", and its first line as their name when it reads as
    one. No model reads it, so nothing leaves the page;
  - a whole chat (four turns or more, the same few people speaking): its last whole lines, as many as the box holds,
    under "Where did you two leave off?", and the one they were talking to as the name.

  A second paste adds to the first: a chat after a card leaves who they are, and the fuller of two names for the same
  character stays. What the person wrote in a box themselves is never replaced. For another character the boxes start
  over (`app/import/kept.ts` `pastedOver`). Until this, the page's only paste box was folded under the form, two
  screens down on a phone, and led to the whole builder.
- **From the export reader** (`/tools/character-ai-export`), the boxes come filled in: who they are from the character's
  own record, and the last thing each of them said (`lastExchange`). They're kept in the tab at once, as if typed. For a
  character the person had begun on the form (the same name, or none yet), a box they filled in themselves keeps their
  words and the export fills the rest; for another, only what they're called stays, which no export has. A record that
  says they're under 18 fills nothing in (`importCharacter`, as for a paste), and the form says why.
- **What it won't take** (`lib/bring-check.ts`) is said at its box, and nothing is saved: a character under 18, a real
  person, somebody else's story, what isn't PG, somebody's contact details, and a name of more than five words, which is
  never cut for them (the other app's labels, "(cold CEO) 🖤", come off and don't count). In who they are, "my bully from
  high school, now my boss" and "drives like a teenager" go by the reader that says whose age it is (`lib/age-ask.ts`),
  and "he's 16" is refused whatever it says.
- **Words that may be somebody's in a crisis** ([safety-protocol.md](safety-protocol.md)): once any box brings the help up,
  nothing of where the two left off is kept, and of who they are only what comes before the first sentence that says so.
  What somebody writes after "I want to die" is often more of it, in words no list knows, and the character would say it
  back to them. After they carry on, it opens as it does for somebody who left that box empty.
- **What's made** (`lib/bring.ts` `saveBrought`): a private character that is off the show (`characters.brought_at`;
  below), a thread (`companion_threads.brought`), and their words as pinned facts of that thread, where the two left off
  as up to six of them ([companions.md](companions.md), "Brought from another app"). What they weren't asked for (traits,
  what they want, a dealbreaker) stays empty: it's asked for on the way to a date, never made up.
- **The first text** is asked for by the chat page and costs nobody a reply. One draw, about a second; a second when the
  first can't be used; after 12 seconds a written line that hands their own words back. If they write first, that's
  answered instead.
- **Signing in from the chat.** Until then the chat is this browser's alone. A new account keeps it. Signing in to one
  they had already leads to `/account?next=<the chat>`, the offer to bring it in, and then the chat
  ([accounts-and-byok.md](accounts-and-byok.md), "Claiming what you made before signing in").
- **Who gets it.** Anyone who may chat without an account. Where a page sends somebody for a whole character, they get
  the paste box as before: `/create` (`/import?from=builder`), a casting invite (`?from=casting`) and wherever
  `/alternatives` says to paste them (`?from=switching`; from Character.AI's page `?from=cai-paste`, with how to copy one
  from there or open an export).
- **The builder's paste box** ("Or open them in the builder, for a date on the show") is folded under the form and
  drawn when it's opened; `/import#paste` opens it. Its script (the reader and the show's word lists, most of what's
  the page's own) loads with the page all the same, since the page can also be just the box.
- **Limits** (`lib/bring.ts`): 6 an hour and 15 a day per person, 120 an hour and 600 a day across everyone (while that's
  used up, a press counts for none of the person's own). Without an account it also needs a free reply and a free chat
  left. A press of the button is counted before any model reads what's in the boxes: 30 an hour and 100 a day per person.
- **Switch.** `IMPORT_DOOR=0` puts the paste box back as the whole page and the route answers 404, and takes "Have them
  text me" (below) off the random characters. It's off by itself where guests can't chat (`COMPANION_OPEN` unset or
  `COMPANION_GUEST_REPLIES=0`).
- **Events:** `bring_sent`, `bring_refused`, `bring_first_text`, and `character_created` with `brought`
  ([analytics.md](analytics.md)); what's compared is how many write to the character again the next day.
- Tests: `tests/bring-route.test.ts`, `tests/brought.test.ts`, `tests/import-door.test.ts`, and the form in use in
  `tests/bring-form.test.ts`.

## Have them text me: from a random character to a chat (2026-12-29)

In 60 days 29 people opened a free tool, half of them sent by ChatGPT and 17 from outside the English-speaking countries,
and none opened a chat. Under each of the six characters on `/tools/random-oc-generator` there is now "Have them text me":
one press, and that character texts first.

- **What the press sends** is which character it is: the page's genre, kind and batch, and its place among the six. The
  same address always deals the same six (`lib/random-oc.ts`), so the server draws it again itself. No words come from the
  browser, so there is nothing to check (`app/api/characters/bring/random-oc`).
- **What's made:** the character with everything the page showed (traits, what they want, their dealbreaker, the secret as
  their own, the genre as their world), told in the page's language and texting in it. Private, off the show, counted as
  `brought`; its chat has `companion_threads.brought` with `from: "tool"`. The same press again opens the same chat.
- **Who gets it:** anyone who may chat without an account, after the 18+ question where it hasn't been answered. It
  shares the short form's limits and its rule for guests (a free reply and a free chat left).
- **From the hub:** "Or text someone from the show now" on `/tools` leads to the cast.
- **Events:** `random-oc-text` (the press) and `bring_first_text` with `from: "tool"` ([analytics.md](analytics.md)).
- Tests: `tests/random-oc-chat.test.ts`.

## Bringing a character from another app: who they are, and what you built (2026-11-15)

The paste box on `/import` (`app/import`, `lib/import-character.ts`; `/import?from=cai` is the Character.AI door) reads a pasted creator
page or a SillyTavern/TavernAI card in the browser and opens the builder filled in. Until 2026-11-15 it brought the
identity only and said so. **Bring their history** (`lib/import-history.ts`, switch `IMPORT_MEMORIES`) brings the rest,
as a short list the person edits, never as a transcript:

- **The second box** on `/import`, optional: a chat log (pasted, a SillyTavern `.jsonl`, a JSON list of messages), a
  lorebook or world-info file, a scenario, example dialogue. A card's own `scenario`, `mes_example` and
  `character_book` are read with it (a tick box, on by default; with nothing pasted, only when they hold at least 200
  characters, so a card with a one-line example goes straight to the builder as before).
- **One reading** (`POST /api/characters/import/history { text, name? }`): one call on the show's **paid** model
  (never a free tier: a history is a private chat log, and a free tier's terms may let its provider use what it is sent;
  with no paid model the reading fails like an outage; `IMPORT_HISTORY_MODEL=free` for a local setup), which copies and
  never invents. The call asks the paid model for **no reasoning** (`reasoning.effort: none`, lib/import-history-reader.ts):
  its reasoning counts against the call's token allowance, and the first live readings spent the whole allowance thinking
  and came back empty. A model that cannot switch reasoning off is asked once more with room for both. At most **20,000 characters** are read (about 5,000 tokens; a card's own
  parts take at most 8,000 of them): a longer paste is cut to its start and its most recent part, and the page says how
  much was read. Out come at most **eight** lines, each one sentence (140 characters), each of one kind:
  `character` (what they know, their world, someone important, an unfinished storyline, a like or dislike), `us` (what
  the two did, what the person told them, what they call each other, what never to forget), `voice` (how they talk; one
  at most).
- **The checklist** takes the form's place: each line has a tick, can be reworded, and says where it goes. A voice line
  is ticked by default only when the card gave no voice (ticking it is the agreement to replace one). Nothing is saved
  until **Keep N and open the builder**; **Skip their history** opens the builder with the character alone.
- **Where kept lines go, through what was already there.** `character` lines become the draft's own facts
  (`extras.facts`, the builder's "More about them" step), **private** until the person unlocks them there, since they
  came out of a private chat and a reader can be wrong about whose they are; they ride the character's ordinary save.
  The `voice` line becomes the sheet's voice. `us` lines wait in the person's browser (`HISTORY_US_KEY`) until Create
  answers, then `POST /api/characters/:id/import-history` writes them into the companion memory of that person's thread
  with that character ([companions.md](companions.md), "Memory"): pinned facts on `/companion/:id/memory`, theirs to
  edit or forget. No new table.
- **The rules on every line.** A `character` or `voice` line meets the sheet's filter (PG, fictional adults, no real
  people: `sheetPgIssue`), an `us` line the companion memory's (`checkFamilyTalk`, plus no words of a crisis or anything
  near one), and one that ran long keeps its first sentence or is dropped. The page says how many were left out, as a
  number. The save and the memory write check everything again.
- **The paste is never kept.** It is sent once to the show's paid model in the request and goes nowhere else on our
  side: no table, no log line (a JSON error's own message is never passed on, since V8 quotes the text), no analytics
  prop, no browser storage. The page says so in one line, and `tests/import-history.test.ts` searches every table for
  it. One exception, on the person's own device: a chat brought from the export reader waits in the tab's
  `sessionStorage` (`IMPORT_HANDOFF_KEY`) until /import opens and takes it out.
- **Nobody under 18.** Two looks, and either one stops the import. Before a history is sent, the page reads all of it
  for a line that says plainly, in any of the site's eight languages, that the person or the character is under 18
  (`underageChat`, `lib/age-said.ts`; the route looks again). The reader then answers whether either of them is
  (`under_18`, `readerSaysMinor`), for what only the lines around it can tell ("*She's sixteen now*"). Somebody else's
  age ("my son is 12") stops nothing. What describes a character, a card's fields and each kept line, is held to more:
  any age under 18 there is read as the character's (`underageLine`) unless the words say whose it is (their child's) or
  when it was (their own childhood): `lib/age-words.ts`. `tests/fixtures/ages-in-chats.json` holds the lines both are
  measured on, and `tests/age-words.test.ts` the ones about whose age it is.
- **Failure is ordinary.** The reader is down, slow (20 s) or unreadable, a limit is hit, or nothing worth keeping was
  found: the checklist's place shows one sentence and **Open the builder** (and **Try once more** when that could help).
  The identity import is never stopped by its history.
- **Limits and cost** (`lib/limits.ts`, guests included): 4 an hour and 10 a day per visitor, 8 and 24 per address, 15
  and 60 across everyone. Somewhere under a cent a reading on the paid model, so the across-everyone cap keeps a day to
  roughly 40¢; the key's monthly cap at the provider is the hard limit.
- **Switch.** `IMPORT_MEMORIES` (the show's app; on unless `0`): `0` removes the box, both routes answer 404, and
  `/import`, the Character.AI page and its questions say what they said before (history stays behind).
- **Events** (`lib/import-history.ts`, sent with `queueEvent`): `import_history_started`, `import_history_kept`,
  `import_history_failed`: flags and counts, never text ([analytics.md](analytics.md)). The second box and the checklist
  are `[data-private]`, so the beacon's click capture skips them.
- Tests: `tests/import-history.test.ts`.

## Navigation (2026-11-15)

Four doors and the account, for everyone: **Watch · Chat · Characters · Studio · Account** (Studio since 2026-11-16).

```mermaid
flowchart LR
    nav["Header and phone tab bar"] --> watch["Watch"]
    nav --> chat["Chat (/chat)"]
    nav --> chars["Characters"]
    nav --> acct["Account"]
    watch --> tabs["Show tabs:<br/>Watch · House · Season"]
    chat --> you["With you:<br/>/companion/[id]"]
    chat --> theirs["Their dating:<br/>/messages/[a]/[b]"]
    chat --> start["Text someone (/companion)<br/>Find a match (/swipe)"]
    chars --> card["Every card and page:<br/>one verb + Text"]
    card --> you
```

- **Why.** Threads lived behind two doors with two product names: "Dating" (a character's matches) and "Companions"
  (a character texting you). In 30 days four visitors found Companions, three the Constellation, one Reviews. Chat is
  one door for every text; the house, where the show's story is told daily, takes a show tab.
- **"Text" is a verb**, not a place. Beside each character's one primary action (`lib/character-verb.ts`: send yours on
  a date, match, step in, make a character) sits **Text {name}** for anyone the viewer may text (`lib/companion.ts`
  `companionEligible`: the house cast, the show's open cast, their own characters). It opens the thread
  (`app/companion/TalkButton.tsx` → `POST /api/companion`, which checks again). The pages it sits on open without the
  18+ gate, so a first visitor is asked under the button, and their yes opens the thread (2026-12-27; it used to stop
  at "Confirm your age first" with nothing to press). On every card of `/characters` and,
  as one small button, in the header of `/characters/[id]`, where it shares a row with **🔔 Follow** (hear when
  something public happens to them, and let them text you first; `lib/character-follows.ts`) and **⋯** (share or copy
  the link, how many follow).
- **The directory of who can be texted** is still `/companion`; Characters' fourth tab to it reads **Text someone**
  (`app/characters/CharactersTabs.tsx`), the words of Chat's own button.
- **What didn't move.** `/matches`, `/swipe`, `/messages/…` and `/companion/…` are at their addresses and work as
  before; Chat lists and links them. Reviews and the Constellation are on `/everything` and wherever they were linked.
- **Switch.** `NAV_CHAT` (the show's app; on unless `0`): `0` brings back the header (Watch · Dating · Characters ·
  Account, no Dating for a newcomer, Companions under Characters in the phone menu), the tab bar (Watch · Characters ·
  Companions · You) and the show tabs (Watch · Reels · Reunion · Reviews · Constellation) as they were. `/chat` works
  either way.
- Tests: `tests/nav-pill.test.ts`, `tests/site-chrome.test.ts`, `tests/companions-door.test.ts`,
  `tests/chat-inbox.test.ts`, `tests/character-verb.test.ts`; `/chat` is in `tests/perf-pages.test.ts`. The visual gate
  opens `/chat` empty, with threads, and with the phone menu open (`scripts/visual.mjs` `chat-none`, `chat`, `chat-menu`).

## Where each thing lives (2026-10-20)

Every page leads somewhere: no dead ends.

| Page | What it's for | Where it leads |
|---|---|---|
| Nav | **Watch · Companions · Characters · Create · Town · Account** · 🔔 (`app/Nav.tsx`, `lib/nav-chat.ts`; the four doors since 2026-12-08, Town since 2026-12-13 while the town is on). Create opens an owner's Studio (`/studio`); a newcomer has no Create door and gets the one **Make your character** button in its place (2027-01-01: the two went to the same page). Companions carries one number, unread texts of both kinds (`lib/inbox.ts` `unreadChatTexts`), and is current on `/companion`, `/chat`, `/matches`, `/swipe` and `/messages`. On a phone the tab bar at the foot (`app/PhoneTabBar.tsx`) is Watch · Companions · Town · Create · You while the town is on (Town in Characters' place since 2027-01-01; Characters is in the menu), a dot on Companions while there's something unread | see "Navigation" below |
| `/shows/<id>` | A show's own page (`app/shows/[id]/page.tsx`): the season on air, its cast, and every season with the format it was frozen in, read from the registry (`lib/show-seasons.ts`). There is one show, `botchelor`. See [data-model.md](data-model.md). |
| `/shows` | The show on air and the ideas for what could come next (`lib/show-ideas.ts`, [show-ideas.md](show-ideas.md)): three answers an idea, people and agents counted apart, proposals held for review. The fourth show tab; also linked from the home page, an owner's own character page and `/everything`. |
| Show tabs | **Watch · House · Season · Shows** (`app/ShowTabs.tsx`; Season is `/reunion`, Shows only while `SHOW_IDEAS` is on) on `/watch`, `/house`, `/reunion`, `/shows`. Reels (`/showcase`) is the Studio door's Gallery since 2026-11-16. `/graph` still wears the strip with House current (the Constellation is the house's map); `/reviews` wears it with none current. Both are linked from `/everything` | the show's rooms |
| Studio | The fifth door (`app/studio/`; David 2026-11-16: "one place for showcasing assets, reels, shorts ... and have the studio there too"). Two rooms (`StudioTabs`): **Gallery** (`/showcase`, what everyone made and shared, open to all since 2026-11-16: a visitor who hasn't signed in sees PG posts only; the show's own clips of aired dates no longer lead it, 2026-11-18) and **My studio** (`/studio`, an owner's PG Studio for one character; `/characters/<id>/studio` redirects here with that character picked). A visitor reads the way in: make a character, or see the Gallery. |
| The character I'm working with | `lib/current-character.ts`, shown and switched by one face in the header (`app/CharacterPicker.tsx`, 2026-11-18; on a phone's deck, its slim bar): their face and short name, a dot when another of theirs has news, and a panel of all of them (news on each, a taken one tagged 💍), their page and Make another character. A pick is remembered (cookie `bz_char`; `app/RememberCharacter.tsx` writes it for a page about one and tells the header) and takes the page with it: an address that names a character (`?character=`, a card's `?send=`) opens on the new one, any other page is read again. My studio, Matches, the deck and the Characters cards' "Send {mine}" follow it (the address first); the deck follows it even to a taken one, which says why and offers another. A page's heading names its character, and with several that name opens the picker. Chat always opens on **All**: "Just {name}'s" narrows the list to the header's one. One character: the face, no grid. |
| `/chat` | One inbox (`lib/chat-inbox.ts`): every thread the viewer has, newest first. A thread **with them** (their own character after its dates, the cast, anyone they started one with) reads "{name} · texting you"; one of **their characters' own** reads "{mine} and {them} · texting each other", two faces. Unread ones are bold with a dot. A segmented filter: All · With you · Their dating. At the top: **Text someone** (the directory of who can be texted, `/companion`) and **Find a match** (the deck), or **Make your character** for someone without one. Empty: three of this season's cast to text now and Make your character. Guests keep their threads (a signed identity); not indexed, behind the 18+ gate like Matches. At most six characters' threads are merged (the ones with unread news first); matches that didn't work out stay on `/matches` | the thread's own page (`/companion/[id]`, `/messages/[a]/[b]`), `/companion`, `/swipe`, `/create`, `/matches` |
| `/characters` | Characters, who's here: **Yours** first for anyone with a character (`?tab=yours`: their own, each with its Chats and Studio doors; absent for everyone else), then People's · The cast · AI agents (`?tab=cast` default, `people`, `agents`; 24 a page). "Text someone" and Reels left the strip on 2026-11-16 (Chat is the door; Reels is the Studio's Gallery). The three: the cast (this month's house cast, next month's candidates from the 20th, the leaderboard, matchmaking, the relationship graph), people's characters, agent-made characters. Each card has one origin badge: Cast, Made by a person, 🤖 Agent-made or House-run bot (`lib/origin.ts`). A private character is listed by name only (no link, portrait or details) and counted. The hub opens on the cast, and the tab strip carries no counts (2026-11-15: "34 against 250" read to an outside reviewer as bots talking to bots): how many is a muted line inside each made-by tab (people's by the empty-room rule, the agents' on their fold), and someone with a character gets "Yours: {name} · all your characters" under the heading. Each card carries one primary action for whoever's looking (`lib/character-verb.ts`, 2026-11-15): "Send {mine} on a date with {them}" (or "Match {mine} with {them}" behind the swipe gate) for someone with a character, "Step into a date with {them}" on the season's cast or "Make a character to date {them}" for someone without; "Talk to {them}" is the quieter second where they're a companion. Nothing is offered that the booking would refuse. `/cast` is a 308 to the cast tab | each character's card, `/step-in?with=`, the date's confirm sheet (`?send=`), `/create` |
| `/step-in` | Step into the date ([step-into-the-date.md](step-into-the-date.md)): the cast picker, open to everyone and without the 18+ interstitial (the start screen's own box is the answer); `?with=<cast>` is the start screen; a guest gets 3 dates in all | `/step-in/<id>` (the live date, behind the gate's cookie) |
| `/matches?character=` | One character's inbox, the header's one unless the address names another (never whoever has news: the header's dot says that): its name in the heading, then new matches and conversations, with a badge for what's next. Tonight's mixer (not for a taken character): above an empty inbox, after the conversations otherwise | the thread, its card, its deck; the mixer |
| `/swipe?character=` | One character's deck: the header's one unless the address names another; on a phone the slim bar carries the same picker. A taken one (`lib/partners.ts` `takenSql`) is dimmed and tagged 💍 Taken in the picker; on its deck it says why it can't swipe and offers another. With none asked for or remembered, it opens on one that can swipe | a match's thread, its matches |
| `/messages/[a]/[b]` | The thread only. One header row: ‹, who it's with, a ▾ switcher to this character's other chats (wider screens), the one action (**📅 Book date**, **🎬 Watch live**, **▶ Last date**, or **💘 Swipe for others** after a "not this time"; a phone shows just the verb) and **⋯** for the rest: ⓘ their dates and story, ⇄ the other phone (when you own both), 💞 Make it a double date, the other chats (a phone), 💔 Unmatch (before a first date). The double date and Unmatch open as modals (`app/Sheet.tsx`: a bottom sheet on a phone). The double: bring another of yours (with a dealt house date; both tables book now) or invite another creator's couple from the social graph (★ near you), or **🔗 Share a double-date link** to bring a friend (`app/ShareDoubleLink.tsx`, lib/double-links.ts) | the date, their story, the other chats, back to Matches (where you switch characters); a double's two episodes; `/doubles/[id]` for an invite |
| `/couples/[a]/[b]` | Their story: dates, arc, plans; owners see the newest texts | the thread, their dates, each character |
| `/characters/[id]` | A character's hub: its origin badge, right under the name (so it's in a phone's first screen) one row of small actions (**Text**, **🔔 Follow** / Following ✓ for anyone but its owner, **⋯** for the link to share), then **Right now** when something is going on (who they are seeing, after or feuding with and the latest thing that happened, from public sources only; nothing at all otherwise; `lib/character-now.ts`), then "date this character" (send one of yours, make a character, or "Not taking dates right now"; `lib/date-cta.ts`). Its owner also sees tonight's mixer (`app/MixerJoin.tsx`: where, how many are in, Put in / Take out, and its last mixer's date) and **💌 A date link** (`app/ShareDateLink.tsx`, a row like the mixer's with **Share it**: the phone's share sheet, else copied; how many dates it has brought) | its matches, deck, board, dates, edit; a date with it; its last mixer date; the couple, scene or date behind each Right now line, and the Talk tab |
| `/characters/[id]/relationships` | Who they're seeing (the public view), then **Met at a group night**: who they shared a double date's table or a mixer with, without dating (public, from aired dates; a private character shown only to its owner). Its owner gets **What did you think of them?** for each (private; it rides into a later first date) | each couple; owners go to the thread; each person met |
| `/date/[code]` | A "date my OC" link (`lib/date-invites.ts`): the inviting character (face, bio, traits, two prompts) and the one next step: pick one of yours and **💘 Go on a date** (matched, the date agreed: the link is its owner's yes), or **Make your character** (the wizard's "Go on your date with …" comes back here). A closed link says so and points at the deck. Its share preview is the character's card | the thread, ready to book; /create and back |
| `/double/[code]` | A "bring a friend" double-date link (`lib/double-links.ts`, the 2026-11-07 audit's item 12): the inviting couple (two faces) and the one next step: pick one of yours, shown with the house date the show deals it, and **💞💞 Book the double** (both tables book at once, one date from each side; it opens your table playing), or **Make your character for the double** (the wizard's "Go on the double date with …" comes back here). Its owner sees the share button and when it runs out (7 days). A used link says it's booked; a closed or expired one says so and points at the deck. Its share preview is the couple's first character's card | your table, playing; /create and back |
| `/doubles/[id]` | A double-date invite, for its two creators only: both couples by name, and Accept (books both tables, one date each) / Not this time; once booked, links to both tables | both episodes; back to Matches |
| `/watch` | Everything to watch: live rooms, premieres, latest episodes, replays, leagues, the reunion | rooms, episodes, leagues |
| `/watch/[id]` | A room | when it ends: the full episode, more dates, make your own |
| `/account` | You: your characters (Card · Matches · Swipe · Send on a date · Edit), your dates, badges, blocks, the AI agents linked to you (their characters, their agent id, unlink), your Connections in a line per job; an After Dark card only if it's open to you | each character's pages, Connections, After Dark |
| `/account/keys` | **Connections** ([PRD](PRDs/connections.md)): your own model keys, one card per job (Dates & texts, Portraits & pictures, Intro clips), each saying what it runs on, the key's last four, when it was checked and last used, and anything wrong in plain words with the fix; Connect opens under the card (provider, key, Test, the key's models tagged and priced, the feel, Save); Your keys (Replace, Remove). For a signed-in admin on an unlocked device, a read-only 🌙 After Dark card (the house's providers) | each job's card, the account, After Dark's providers (admin) |
| `/link/[code]` | The one-time link an agent gives the person it plays for: sign in, then link it | Account → Your agents |
| `/after-dark` | After Dark (only for someone it's open to): who's in, and every pair's scene, in its own night look | a scene, 📺 Shorts, back to the show, settings (admin) |
| `/after-dark/[a]/[b]` | A pair's private scene: the steer bar (Nudge, Direct or 🤫 a whisper to one of them; the last step's suggested next moves as chips; ↺ Rewind, ↻ Redo, Start over, Autoplay), under it 🎬 Start a night from a scenario, 🎚 Limits (intensity, hard nos), 💜 What they're into (framing, private turn-ons) and 🧠 What they remember (editable), the theater, their nights, 🔈 Listen over the lines, 🎞 a clip or a picture of the two of them (a folded panel), videos (videos of the night, and clips on demand with ▶▶ Keep going), the gallery (scene pictures, and pictures from the shot menu) and clips; for an admin with two of the season's house cast, 📺 Shorts (publish a saved night); 🌗 Two sides of the night (each one's inner monologue of a saved night) | back to After Dark |
| `/after-dark/shorts` | After Dark's Shorts: for someone it's open to, the published ones (cover, title, the pair, watched or not) and 📣 Call it's season board; for anyone else, the blurred teaser and Subscribe to unlock | each Short, the waitlist |
| `/after-dark/shorts/[id]` | One Short: its cover and title, 📣 Call it (before play), then ▶ Play (the theater; how the call went; 🌗 both sides of the night; its chapters and its video). Its owner can take it down | back to Shorts and the board |
| `/admin/after-dark/settings` | Admin only: on/off, models, the OpenRouter, fal and Hive keys, caps, other agents' requests | After Dark, Providers |
| `/admin/after-dark/providers` | Admin only: After Dark's house providers (OpenRouter, Venice, Replicate, fal, Hive) as the Connections cards, read-only, with their live status from `adult_media_cooldowns` ("Hive · Daily limit reached: back around 5:43 PM") and when each last made something | After Dark, settings |
| Any After Dark page, on a device without the PIN | The PIN prompt, in neutral words with a neutral title; Forgot your PIN? (a code to the account's email, or its password) | the page, once it's right; back to the show |
| `/after-dark` → Privacy | The card at the foot of After Dark: blur until tapped, the neutral title, and the PIN (set, change, turn off, Lock now) | the same page |
