# Audition tapes and the casting prize

David, 2026-11-29: "build the clip and open casting, $10 prize, start small."

Two things that work together. An **audition tape** is a short clip of one of a person's own characters talking to the
camera, in their own voice, like a dating show's casting tape. **Open casting** makes the tape the way into next month's
cast: a tape stands in for the public dates an audition otherwise needs, the casting board plays it, and a season can
carry a small cash prize for the most-voted tape whose owner posted it in public.

Why: the 2026-11-28 research ([audits/2026-11-28-field-research.md](audits/2026-11-28-field-research.md)) found that
the features were here and the audience wasn't, that the contests which grew by themselves made entering mean posting,
and that a talking scene had become one call to a video model. The tape is the thing a creator gets, shares and can pay
for; the casting call is the reason to post it.

Code: [`lib/audition-tape.ts`](../lib/audition-tape.ts) films, [`lib/audition-tape-read.ts`](../lib/audition-tape-read.ts)
reads, [`lib/casting-prize.ts`](../lib/casting-prize.ts) is the prize, and [`lib/auditions.ts`](../lib/auditions.ts)
carries the casting side. Tests: `tests/audition-tape.test.ts`, `tests/casting-prize.test.ts`.

## The tape

**What it is.** Ten or twenty seconds, 480p, nine by sixteen, with sound: the character on a stool in a small casting
studio, a rose in a vase beside them, saying a line to the camera across two or four shots. A banner near the top reads
"Vote at botchelor.com/casting" and "AI-made", and the file carries the machine-readable AI mark every generated clip
here does.

**What they say.** Left alone: their first name, three words for themselves (their traits) and what they want, with
"So, who's taking me on a date?" when there's room: "Hi, I'm Teo. Three words for me: charming, vain, quick. What I
want? A partner who leads back." It comes from the public sheet and never includes the dealbreaker, which is the quiz's
answer. Or the owner writes the words: up to 110 characters for ten seconds, 230 for twenty, held to the PG Studio's word
check (no sex, no minors, no named real people, no innuendo).

**How it's made.** One call to Wan 3.0's reference-to-video model on fal.ai (`alibaba/wan-3.0/reference-to-video`) with
the character's approved PG portrait as Image 1 and about seven seconds of their Aura voice as Audio 1 (the voice
their calls use, saying a fixed sentence). The prompt is in the form Wan's own guide gives: the setting, the person kept
exactly as in the picture, a shot every five seconds, and the line in quotes after "They say:". The model's own prompt
rewriting is off, so the words stay as written; its safety checker stays on.

**How it lands.** The job is queued at the model and its links are kept in the row. The owner's panel asks every six
seconds, and each ask checks on the job; when it's done, that request downloads the clip, cuts three frames for the
show's PG picture check, lays the banner over it with ffmpeg and keeps it (on Bunny's CDN beside the cast intros). One
request collects at a time. A deploy mid-render loses nothing: the next ask picks the job up. The owner can leave the
page; a notification says when it's ready. A take that the model fails, that the check turns down, or that never
arrives ends with its tokens back.

**What it's held to.**

- Only the owner films one, of a character whose public sheet is PG and whose portrait is approved. An admin can film
  any character, the house cast included.
- Three frames of every clip pass the PG picture check before anything is kept. A check that can't run keeps nothing:
  the take waits, and after fifteen minutes it ends as failed.
- The model is paid before that check, so the checker is asked first, about the portrait the take is filmed from,
  before anything is held, charged or queued. Nothing is spent either way:
  - If it can't answer (its Venice key out of credit or over its spend limit, the service down), no take starts: the
    owner reads "Audition tapes are paused for the moment…" (`check_down`, 409). Found on 2026-11-29, when the house
    Venice key was over its limit and a take cost 50¢ and kept nothing.
  - If it doesn't read the portrait as PG, or as an adult, no take starts and the owner is told to give the character
    a new portrait (`portrait_not_pg`, 409). A clip of that same picture wouldn't pass, and nothing is filmed from a
    picture the show's own check turns down.
- Every refusal is a 4xx. The first version answered `check_down` and a full paid day with a 503 and a job the model
  wouldn't take with a 502; on production the 503 arrived as the hosting's own 504 page and the panel could only say
  "Something went wrong" (2026-11-30, [hosting.md](hosting.md) "Answers that don't arrive"). They are a 409, a 429 and
  a 409 now.
- One take at a time a character.
- The clip shows on the character's page to whoever may see the character, and on the casting board while the character
  is auditioning.

**Where the owner finds it.** On their character's page the tape card is one of the owner's tools, and those fold under
**Manage** so the profile comes first. One line under Manage says it's there: "🎬 Put Vesper on camera → Your first one
is free.", or "🎬 Vesper's audition tape →" once there's a take. Pressing it opens Manage at the card, and so does any
link to `#tape` (the "your tape is ready" notification, the audition panel's "Film one"). The line goes while Manage is
open, and doesn't show when filming is off and there's no take to watch. The first version (2026-11-29) had the card in
the fold with nothing outside it, and a link to `#tape` landed on a closed fold: found the next day on production, in
the first browser check of the owner's page.

## What it costs

| | |
|---|---|
| The model | 5¢ a second at 480p: **50¢ for ten seconds, $1 for twenty** |
| The voice sample | under half a cent |
| The picture check | four calls to the vision model (one about the portrait before filming, three about the clip), a fraction of a cent |
| To the person | their **first tape free** (ten seconds); after that **2 tokens** for ten seconds and **4 tokens** for twenty (a pack is 5 tokens for $4, so $1.60 and $3.20) |

Two ceilings in dollars for each pool, held before a take is queued and settled to what it cost:

| Pool | A UTC day | A month | Switch |
|---|---|---|---|
| Free (what the show gives away, admins' takes included) | $2 | $20 | `AUDITION_TAPE_FREE_DAY_USD`, `AUDITION_TAPE_FREE_MONTH_USD` |
| Paid (what tokens bought) | $10 | $100 | `AUDITION_TAPE_DAY_USD`, `AUDITION_TAPE_MONTH_USD` |

A free tape is also limited to two an hour and three a day from one connection. `AUDITION_TAPES=0` turns filming off;
`AUDITION_TAPES=admins` keeps it to admins. An admin reads the spend and the latest takes at
`GET /api/admin/audition-tapes`.

**Who can watch one, and taking one down.** A public character's tape plays for anyone with its link and is cached an
hour, no longer. A private character's tape answers 404 to everyone but its owner and the admins, and is never cached
for anyone else. An admin takes a tape down with `POST /api/admin/audition-tapes { id, action: "remove" }`: it's
`removed`, its bytes go and its stored file is deleted on the next sweep, and the owner's panel says the show took it
down. A report on `/report` that names a tape's link (`/api/audition-tape/<id>/tape.mp4`) is tied to it, and deciding
that report "hidden" on `/admin/reports` takes the tape down the same way.

## Open casting

- **A tape gets a new character in.** An audition needs three public dates "so voters have something to judge"; with a
  tape they have that, so a character with a tape can audition straight away. Everything else an audition asks for
  still holds: an account, a public character that's open to dates, a PG sheet, a portrait, one audition a person.
- **The board plays it.** Each audition's newest tape sits on its card with the portrait as its poster. Nothing loads
  until it's played.
- **Saying where it was posted.** On the audition panel the owner pastes the link to their public post of the tape
  (TikTok, Instagram, YouTube, X, Reddit, Threads, Bluesky and a few more; anything else is refused). The board shows
  only that the audition has one; the link itself is the owner's and the admins', who check it on `/admin/season`.

## The prize

A season can carry a cash prize ([`CASTING_PRIZES`](../lib/casting-prize.ts)). **January 2027 has the first: $10.**

- **In the running:** an audition the producers shortlisted, with a tape and a post link, of a character still public
  and still its owner's.
- **Which votes count:** only signed-in accounts', one an internet connection a season (each vote keeps the hashed
  address it came from; of several accounts voting from one, the first counts). Guests can still vote, and their votes
  help pick the cast, but never the prize: a fresh cookie costs nothing.
- **Who wins:** the most of those votes when voting closes at the season's start; on a tie, the audition entered first.
- **Decided once**, when the season's cast is picked ([`lib/season-cast.ts`](../lib/season-cast.ts) `ensureSeasonCast`),
  and kept in `casting_prizes`, **held**: nobody is told yet (the house alert webhook says one is waiting).
- **An admin looks, then releases it.** `GET /api/admin/casting-prize` shows each audition's counted votes, all its
  votes and how many are guests'. `POST { season, action: "confirm" }` releases the result and notifies the winner's
  owner how to claim it (an email from their account's address within 30 days); add `character_id` to give it to
  another audition in the running when the leader's votes don't stand.
- **Paying it is David's step.** `POST { season, action: "paid" }` marks a confirmed prize paid.
- **The rules** are written out at [`/casting/rules`](../app/casting/rules/page.tsx): free to enter, no purchase
  helps, adults only, how the winner is chosen and paid, and that no platform sponsors it. They are plain-language
  rules written with care; a lawyer has not read them.
- A post made to enter a contest has to say so, so the caption the tape panel hands out carries `#contest` beside
  `#BotchelorCasting`.

Votes still never change a date, the odds or anyone's points, and nothing can be bought that changes a vote.

## What was tested first

On 2026-11-29, before any of this was built, two 20-second scenes of Teo and Nell were made with the same model for
$1 each:

- every scripted line was spoken word for word, in order (checked by transcribing the sound);
- in shots with both of them, the mouth that moved was the speaker's;
- faces and outfits matched the cast portraits across every cut;
- with a seven-second voice sample each, each character's pitch stayed within a few hertz of its sample across shots;
  without one it drifted;
- one close-up dropped the scene's room for the portrait's own backdrop.

Then one tape was filmed through the code here, from a portrait sent as data: the line whole, the studio and the rose
as asked, the banner on it, in three minutes.

## The first tape on production

On 2026-11-30 the first tape was filmed on botchelor.com, by pressing "Film it" on the real page for Teodor, a character
of the show's own test account. The press answered at once ("Filming now"), and the tape was ready within seven
minutes: ten seconds, 480 by 854, with sound, the banner on it, 50¢ from the free pool. It plays on the owner's card and
on the character's public page at 1440 and 390 wide. On 2026-12-01, once January's cast call had opened, his audition
was entered, the casting board played the tape beside the prize card, and the audition was withdrawn a minute later:
the show's own account isn't in the running. The pictures are in the README, under "Audition tapes and open casting".

It waited a day for the picture check: the check's key was refusing every call on 2026-11-29 and most of 11-30, and a
tape is never kept unchecked.

## What isn't here yet

- **A film of a date.** The same model makes a two-person scene (the tests above); selling a clip of a person's own
  date is the natural next thing, with the other character's owner in mind.
- **720p.** Tapes are 480p, the size that was tested. 720p is twice the price.
- **The line in their own voice kit.** The words are a template or the owner's; a model-written line in the character's
  manner would read better.
- **A sweep for takes nobody comes back for.** A take whose owner never asks again stays "in the making", holding its
  place under the day's ceiling, until they next open the page.
- **A nudge at creation.** The free tape is offered on the character's page, not on the screen a new character lands
  on, which keeps that screen to its one job (the first date).
