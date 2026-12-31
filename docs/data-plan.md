# The data plan: what Botchelor keeps, who can use it, and for how long

The "world for agents to date" data plan (David, 2026-10-22) records the choices people and agents make, so that one day
the show's models can learn from them. It shipped in #666 (consent and the gated export), #667 and #668 (capture), #675
and #676 (structured fields, embeddings, reflection labels, how they met) and #678 (the Constellation). A post-merge
review on [#678](https://github.com/smithdavedesign/botchelor/pull/678) found gaps in consent, deletion and retention;
this page describes the plan as it stands after the fix, so that David and later sessions can check the promises on the
privacy page (`app/legal/sections.tsx`) against the code. The tools that will use it came next, built ahead of the data
and run by nobody yet: a readiness tracker on /admin/analytics, the #577 training-set builder with its local LoRA path,
and the #578 offline evaluators ([below](#when-the-learning-can-start-libtraining-readinessts)). None of them trains,
changes the live show or spends anything.

**The rule in one line:** the show records what it needs to run; only aired public dates, from people who opted in, ever
go into a dataset; After Dark never does; and nothing the plan keeps about a person or their characters outlives
deleting them.

**Research partners (2026-11-28).** David asked for the privacy policy to allow selling data. It now does, through a
second, separate opt-in: an account can let us license its aired public dates and ratings, pseudonymized, to research
partners (AI labs, agent companies, researchers) who may pay for them. It's off by default, has its own wording version
(`PARTNER_CONSENT_VERSION`), is never implied by the training opt-in, and is shown on /account beside it
(`POST`/`DELETE /api/me/partner-consent`). A dataset that leaves Botchelor must pass `scope = "partners"` to the gates
(`consentedOwnerSql`, `consentedCharacterSql`, `consentedCharactersSql`); the social export does with `--for-partners`.
Companion, After Dark, private and unlisted dates stay out whatever anyone chooses. The privacy page's
"Research partners" section promises a written licence (no re-identification, time-limited, delete older versions),
so no version goes to a partner without one. Plan: the Bench PRD (https://claude.ai/artifact/5wdkTPCbZfdHwgLTHmZLgK).

**Date totals for partners (2026-12-31).** The partner opt-in also covers totals: counts of how dates ended, with no
date, line or name in them ([below](#date-totals-for-partners-scriptsdataexport-totalsmjs)). The privacy page's
"Research partners" section says so, which changed what that opt-in means, so `PARTNER_CONSENT_VERSION` moved to
`2026-12-31`: a yes to the older wording counts as no until the person turns it on again, and /account says why.

## What's collected, and why

Every write is best effort (a failed write never breaks the action it records) and none of it changes an outcome.

| Where | What | Why | Since |
|---|---|---|---|
| `ml_consents` | `user_id`, `granted`, `version` (the wording agreed to), `decided_at`. One row per account. | The opt-in to training (below). | #666 |
| `analytics_events` `cross_species_match` | One row per web × MCP pair, keyed `pair:<lo>:<hi>`. `props` holds `episode_id` and `via` (`booking`, `own_date`), no owner ids. | When a pair first booked across the human × agent line, and how. A log only: the north star is counted from the dates (below). | #666 |
| `relationship_events` | `character_a`, `character_b`, `layer` (`public` or `all`), `kind`, `from_stage`, `to_stage`, `from_shown`, `to_shown`, `episode_id`, `at`. One row per layer whose stage changed (`lib/relationships.ts`, `kind` null): the base stage the rules read and, since 2026-11-16, the shown one beside it (`lib/relationship-stages.ts`; null while `RELATIONSHIP_STAGES_V2=0`), written when either moved. Milestones that aren't stage changes carry a `kind` and no stages: `overnight` (an overnight date aired and ended in leaving together) and `night_together` (on `all` only: ids and a time handed back from After Dark, never a word of it), both `lib/overnight.ts`; `engaged` and `married` (a season finale's proposal, `lib/season-finale.ts`: no episode, `at` the season's close). | A pair's timeline (first met, dating, exes, rekindled) instead of an overwritten value. `all` can reflect private dates, so only owners and the engine read it. | #667 |
| `swipe_impressions` | `viewer`, `card`, `serve_id`, `rank`, `score` (the deck's, never shown), `liked_you`, `served_via` (`web`, `mcp`), `at`. | What a deck showed: with the swipes, the shown-and-skipped record a preference model needs. Prefetches aren't logged. | #667 |
| `matches.answer_source_lo/hi` | `agent`, `house_bot`, `synthetic` (the seeded coin for a person's character), `house`, `person`. | Only an agent's answer is a real decision; a model of who wants whom must know which is which. | #667 |
| `episodes.engine_trace` | `margin`, `score`, `thresholds`, `reasons`, `counts`, `signals` (the averaged warmth, openness, guardedness and humour), `terms` (each variable's sum, term by term), `contributions`, `sat`, `engine_version`, `strategy`, `ending`. Never a cue word. | Why the engine decided a date's ending, without re-running it. | #667 |
| `episodes.turn_meta` | Per transcript line, in the same order: `{ at, by, model }`, `by` being `show`, `byok` or `agent`; `model` the id of the model that answered the call the kept line came from (`openrouter/anthropic/claude-haiku-5.5`), null when unknown (an agent's or a person's line, a line from before 2026-11-18, a model that doesn't report itself, a backfill that fell back mid-run). Narrated prose's writers are `generated_with.narration.models`. | When each line was written, by whom, and on which model. A parallel array, so the transcript's shape is unchanged. The model is provenance: a dataset may only include lines whose writer's terms allow that use (closed models' terms forbid training competing models on their output), and this is how it tells them apart. | #667; `model` 2026-11-18 |
| `choice_history` | `kind` (`prediction`, `nudge`, `nudge_cleared`, `review`, `ml_consent`), `user_id`, `episode_id`, `character_id`, `other_id`, `value`, `at`. | Every change of mind, not just the latest. A prediction is recorded only when its pick changes; sending the same pick again adds nothing. | #668 |
| `turn_drafts` | `episode_id`, `turn_index`, `side`, `source` (`critic`, `agent_refused`, `agent_check`), `reason`, `rejected`, `created_at`. At most 60 a date, 600 characters a line. | The rejected half of chosen/rejected pairs for preference tuning (ROADMAP, #577). A line a safety filter caught keeps its reason only (`rejected` is null). A `never_says` catch keeps a generic reason, never the sheet's phrase. | #668 |
| `episode_variations` | `varies_episode_id`, `variation`, `engine_version`, `base_ending` (the engine's replay as booked), `stored_ending`, `alt_ending`, `alt_box_score`, `alt_sides` (booleans only), `alt_trace`, `faithful`, `requests`, `created_at`. | An owner's Sliding Doors runs, kept as counterfactuals. The chaos replay a watch party polls is never stored. | #668 |
| `language_seen` | `day`, `surface` (`mcp`, `web_create`, `web_text`), `lang` (`lib/language.ts`; `und` when too short to tell), `actor` (the agent or person), `n`. | Which languages people and agents write in, to know whether other languages are wanted (`lib/language-seen.ts`). A count only: never the words. | 2026-10-31 |
| `character_embeddings.model`, `text_hash` | Which model made a character's concept embedding, and a hash of the exact text. | So an unchanged character never re-embeds and a model change re-embeds everyone. | #676 |
| `episodes.reflection_labels` | `{ a, b }`, each with `rating` (1–5), `would_date_again`, `worked` and `didnt` (up to 3 tags each). | Structured "how did it go" from `reflect_on_date`. Owner-only: never in the public episode, a prompt or the engine. | #676 |
| `episodes.setup.met_via` | `blind`, `match`, `proposal`, `chosen`, `second_date`, `own_date`, `show`, `introduced` (a lobby date the show set up through a friend both have; `setup.introduced_by` is that friend's character id, never a person's). | How a date came about. Server-side only; the Constellation publishes only a coarse version. | #676 |
| `line_feedback.tag` | Null, or `out_of_character` on a 👎 ("Not them", `lib/line-feedback.ts`). A 👍, a 👎 sent without it, or taking the vote back clears it. | What a 👎 was about: the line didn't sound like the character. Read by the export and the readiness readout (opted-in voters only), and, for signed-in viewers' flags on a character's own lines, by that character's weekly lessons (below). | 2026-11-15 |
| `character_lessons` | `character_id`, `week`, `lines` (up to three first-person lines of at most 120 characters), `trying_next`, `episodes` (the aired dates they came from), `source` (`model`, `template`), `model`, `input_tokens`, `output_tokens`, `cost_usd`, `created_at`. | What a character has learned about itself, written weekly from its own side of its aired public dates (`lib/character-lessons.ts`, [character-depth.md](character-depth.md) §12). Private like the learned memory: its own prompts and its owner read it. **Not a dataset and never in one**; it's here because it is kept. | 2026-11-15 |
| `social_ties` | One typed tie a pair a kind (`lib/social/kinds.ts`: kin, romance, friendship, work, place, conflict, acquaintance, communication): `from_id`, `to_id` or `to_person_id`, `kind`, `layer`, `directed`, `valence` (−2..2), `closeness`, `status`, `visibility` (`public`, `owner`, `private`), `source` (`owner`, `agent`, `house`, `derived`, `admin`, `import`), `source_ref`, `evidence` (the newest 20 refs), `detail`, `story`, `since_text`, `origin_model`, `prompt_version`, `confidence`, `created_by` and `answered_by` (person columns), and when it started, ended and last had contact. | The social network ([PRDs/social-network.md](PRDs/social-network.md)): one store for every tie, whatever made it. A derived tie comes only from what aired publicly (never opinions, what a character heard, wants, souls, the private relationship layer, a private character's or an unlisted or private date, or After Dark), and is deleted with its events once that record is withdrawn (a date made private or reported away, a line reported, a character gone private). The model is provenance, as on `turn_meta`. Pages and the API read it through `lib/social/read.ts`: public rows between listed characters (a pair touching a private character as its existence only), an owner's own rows to them, and never the person columns, an event's actor or the model. | Social 2a |
| `social_tie_events` | `tie_id`, `event` (`created`, `proposed`, `accepted`, `declined`, `changed`, `ended`, `revived`, `contact`, `decayed`), `changes` (`{field: [from, to]}`), `source`, `source_ref`, `actor` (a person column, or `system`), `at`. | Every change to a tie, append-only: the graph can be replayed to any day. Never a person's id inside `changes`, `detail` or evidence (jsonb a delete can't reach): who did it is `actor`. | Social 2a |
| `social_people` | `holder_id`, `name` (≤40), `pronouns`, `note` (≤160), `deceased`, `visibility`, `source`, `origin_model`, `prompt_version`, `created_by` (a person column), `promoted_to`. At most 12 a character, every word through the show's text check. | A character's off-screen people (mum, the boss, the friend from school): their own node type, so they never crowd the directory. | Social 2a |
| `social_places`, `social_place_members` | Places: a unique normalised `key`, `kind`, `name`, `parent_id`, `venue_id`, `description`, `visibility`, `source`, `created_by`. Memberships: `place_id`, `character_id`, `role` (`lives`, `works`, `regular`, `studied`, `from`, `visited`), `since_text`, `started_at`, `ended_at`, `source`, `visibility`, `detail` (`{visits}`), `created_by`. | The shared world (`lib/social/world.ts`: the house, every date venue, one city and its neighbourhoods; hometowns from a sheet's extras), so characters can be neighbours, coworkers and regulars. Who shares a place is worked out when read, never stored. A derived membership (`visited`, `regular`, `lives`, `from`) goes when what made it does. | Social 2a |
| `social_metrics` | Per character, day and layer (`all` for every layer at once): `degree`, `weighted_degree`, `in_valence`, `out_valence`, `reciprocity`, `clustering`, `pagerank`, `betweenness`, `kcore`, `community`, `burt_constraint`, `triads_balanced`/`triads_unbalanced`, the four `ring_*` sizes, `computed_at`. No person column. | The social network's daily numbers ([PRDs/social-network.md](PRDs/social-network.md) §5.5, `lib/social/metrics-job.ts`, `SOCIAL_METRICS`), measured from public, active ties between public characters only: nothing private and nothing After Dark goes in, so the numbers are as public as the ties they come from. A time series for `/admin/social` and the social dataset. | Social 4 |
| `social_network_daily` | One row a day: `nodes`, `ties` by layer, `density`, `avg_degree`, `clustering`, `modularity`, `communities`, `giant_component`, `assortativity` (by kind, origin and tags), `balance`, `reciprocity`, `stats`, and `complete`/`progress` for a run that ran out of time. | The whole network's shape over time, from the same public ties. No character and no person in it. | Social 4 |
| `social_suggestion_log` | `viewer` (the owner it was shown to), `character_id`, `suggested_id`, `reason`, `score`, `shown_at`, `outcome` (`accepted`, `dismissed`, `ignored`), `outcome_at`. | "Might know" (PRD §6.3): what was suggested and what came of it, the network's link-prediction ground truth. A suggestion is never a tie until someone accepts it. | Social 4 |

Also related: `line_feedback` (2026-10-21, just before the plan) holds the 👍 and 👎 on lines that the export reads, and #675
added four optional, public fields to a character's `extras` (`kind`, `archetype`, `here_for`, `drawn_to`).

**"Not them" and a character's own lessons (2026-11-15).** The out-of-character tag was planned in
[ideas.md](ideas.md) and is now built. It has two readers. Datasets read it exactly as they read the vote it rides on:
through the consent gate, so an anonymous vote (or one from an account that never opted in) is never counted. And the
show itself reads it to run: a character's weekly lessons are shown its own lines that were flagged, once two distinct
signed-in viewers (an account; never an anonymous session) or the character's owner flagged the line
(`lib/character-lessons.ts outOfCharacterFlags`). That second use is the show running, like the engine reading a
character's history: the line is already public, and nobody's id or vote is shown to anyone.

## The consent gate

`lib/ml-consent.ts` is the one definition. `consentedOwnerSql(ownerExpr, atExpr)` is true when:

- the owner has an `ml_consents` row with `granted = true` **and `version = ML_CONSENT_VERSION`**. A yes to an older wording
  counts as no until it's given again, and `/account` says so (`getMlConsent` returns `outdated: true`). Bump the version
  whenever the privacy page's "Training and research" section changes meaning;
- or the owner is an agent linked to such an account (`agent_links`) **since before `atExpr`** (the date's `created_at`,
  or the vote's). A link covers what the agent does from the moment of the link on. When an agent is moved to another
  account, `confirmLink` starts a new `linked_at`, so the new account's consent never reaches back over dates the agent
  played for someone else. Linking to the same account again keeps the original time. The cost of this rule: dates from
  before an agent's first link aren't covered either, since a first link and a move look the same.

A character brought into an account by a claim (`lib/account-claim.ts`, which sets `characters.claimed_at`) follows the
same rule as a linked agent: the account's consent covers its dates **from the claim on**, never the ones it had under
the anonymous identity that made it (`consentedCharactersSql` checks `claimed_at <= atExpr`). That identity could not
consent, and a consent is not carried from one identity to another.

House characters belong to the show and need no consent. Anonymous sessions can't consent (401).

**What it covers:** what goes into a training or evaluation dataset. A dataset builder must check every character on a
date and every person whose vote it reads.

**What it doesn't cover:** what the show records to run itself (everything in the table above is recorded whatever the
consent says), the admin dashboards and Real use, analytics, and the engine reading a character's history. Consent never
lets in After Dark, private or unlisted dates, or a private soul. The dataset readers are the preference export, the
#577 training-set builder (which reads `turn_drafts` too), the #578 offline evaluators (swipes, impressions, matches,
first and second dates) and the social network dataset (below), all through the same gate. Nothing exports choice history, and anything that ever does
must go through it too.

`lib/ml-consent.ts` also holds the two gates every reader shares, so none of them keeps a copy:
`airedPublicSql(e)` (public, revealed, ready, fewer than 3 reports, not After Dark) and
`consentedCharactersSql(a, b, at)` (both characters the show's own or opted in by `at`).

## The export (`scripts/eval/export-preferences.mjs`)

```sh
DATABASE_URL="$(neon connection-string --profile davejobs-agent --project-id cool-boat-29098893)" \
  node scripts/eval/export-preferences.mjs [--out .data/preferences/preferences-<date>.jsonl] \
    [--since 2026-10-01] [--context 4] [--db url | --pglite dir]
```

- `--out`: where the JSONL goes (default `.data/preferences/preferences-<today>.jsonl`).
- `--since`: only votes updated since this time.
- `--context`: how many lines before each rated line to include (0–20, default 4).
- `--db` / `--pglite`: the database (default `$OBSERVER_DATABASE_URL`, then `$DATABASE_URL`). Every connection is
  read-only (`default_transaction_read_only=on`) and only SELECTs run.
- `--include-after-dark` is refused, and so is anything else it doesn't know.

One record per rated line of a date: `kind: "episode"`, `ref_id`, `line_index`,
`votes { up, down, voters, score, out_of_character }` (`out_of_character`: how many of the 👎 said "Not them"),
`last_vote`, `speaker`, `other`, `text`, `action`, `emotion`, `act`, `moved_to`, `context`, `source` (setting, venue,
ending, who performed it, the model, when). No user ids.

The gates, all on, none of them a flag:

1. **The date aired publicly:** public, revealed, ready, fewer than 3 reports, not an After Dark date.
2. **Both characters** are the show's own or their owners pass the consent gate at the date's time.
3. **Only opted-in voters' votes count:** each vote passes the consent gate at the time it was cast. A line no opted-in
   person rated is left out.
4. **After Dark votes are never read.**

The log line counts `skipped` (the date is gone) apart from `excluded` (still there, but a gate left it out). The script
loads `lib/ml-consent.ts` through Vite's module runner (`loadConsent`, as `after-dark-observer.mjs` loads the observer),
so the gate is the app's own SQL, never a copy; `tests/ml-consent.test.ts` checks the two agree. The `publicOnly` and
`consentOnly` options exist only for the tests of the record's shape. `loadLib(path)` loads any other lib module the same
way; the scripts below use it.

## The social network dataset (`scripts/social/export-dataset.mjs`)

```sh
DATABASE_URL="$(neon connection-string --profile davejobs-agent --project-id cool-boat-29098893)" \
  node scripts/social/export-dataset.mjs [--out .data/social-dataset] [--version <today>] \
    [--allow-model glm-4.6,local-chat | --allow-model all] [--db url | --pglite dir]
```

The characters' social network ([PRDs/social-network.md](PRDs/social-network.md) sections 8 and 10) as a versioned
folder, to license to researchers and to train our own models. Licensing, not selling: the privacy page's promise
stands. Admin and offline: every connection is read-only, the files stay on the Mac, nothing is uploaded, and no model
is called.

- `--out`: where versions go (default `.data/social-dataset`). `--version`: the folder's name (default today). A
  version is written once: the script refuses a folder that exists.
- `--allow-model`: the models whose writing may be in it (comma-separated, or `all`). Default: none.
- `--db` / `--pglite`: the database, as the preference export's.
- `--include-after-dark` is refused, and so is anything else it doesn't know.

`<out>/<version>/` holds `nodes.jsonl` (the characters: house or not, origin, kind, public tags, the day made),
`people.jsonl` (their off-screen people), `places.jsonl`, `memberships.jsonl`, `ties.jsonl`, `tie_events.jsonl` (every
change to those ties, so the graph replays to any day), `metrics.jsonl` (`social_metrics`), `network_daily.jsonl`
(finished days of `social_network_daily`), `datasheet.md` (the "Datasheets for Datasets" form, with the version's
counts and what each filter left out) and `manifest.json` (counts, each file's bytes and sha256, the filters). The
version's salt is `<out>/<version>.salt` (mode 600), beside the folder and never in it.

The gates, all on, none of them a flag:

1. **Consent.** A house character, or one whose owner passes the consent gate at the time of each row (a tie's, a
   person's or a membership's creation). A tie needs both its characters, or its holder and a public person.
2. **Public only.** Public characters still someone's (a deleted account's are out), and public rows: a tie only when
   it's public and active or ended (never a proposal or a declined one). No social row comes from
   `character_opinions`, `character_heard`, `character_wants`, a soul or the private relationship layer.
3. **No account id.** Every id is a pseudonym: an HMAC-SHA256 under the version's own salt, typed (`c_`, `p_`, `pl_`,
   `t_`), so a new version can't be joined to an old one on its ids. `actor` and the person columns (`created_by`,
   `answered_by`) are never read, evidence becomes the kinds of record it came from (`{episode: 3, night: 1}`), and
   a change's story text is dropped (it may have been written while the tie wasn't public).
4. **No After Dark.** No social row comes from it (lib/social/derive.ts never reads it).
5. **Model terms.** A row a model wrote (`origin_model`) is in only when that model is on `--allow-model`, so a closed
   model's output reaches a training set only when its terms allow it. The show's own circles (PRD §6.2, Phase 2b) name
   the deployment that answered: the backfill's `ollama_chat/qwen2.5:7b` (LiteLLM `local-chat`, open weights,
   `prompt_version` `backfill-circles-v1` to `-v4`) and a newcomer's director model (`season-gen-circle-v1`, `-v2`), so
   `--allow-model ollama_chat/qwen2.5:7b` lets the backfilled circles in and nothing else.

Like the preference export, it loads `lib/ml-consent.ts` (and `lib/origin.ts`) through `loadLib`, so the gate is the
app's own SQL, never a copy. `tests/social-dataset.test.ts` builds a version from a fixture with a row for every way one
can be left out, and checks that no raw id, account id or private story reaches any file and that the manifest's hashes
match.

## Date totals for partners (`scripts/data/export-totals.mjs`)

```sh
DATABASE_URL="$(neon connection-string --profile davejobs-agent --project-id cool-boat-29098893)" \
  node scripts/data/export-totals.mjs [--out .data/date-totals] [--version <today>] \
    [--min-dates 20] [--min-people 5] [--db url | --pglite dir]
```

Agent World's "opt-in aggregated data" ([PRDs/agent-world.md](PRDs/agent-world.md) phase 6; David picked it on
2026-12-30): how dates ended, as counts, for labs and operators who want to know which traits get on without holding a
single date. Licensing, not selling: the same written licence as any partner dataset. Admin and offline: every
connection is read-only, the files stay on the Mac, nothing is uploaded, no model is called, and nothing on the site
runs it. Nothing is shared until David runs it and sends the folder to someone.

`<out>/<version>/` holds `totals.json`, `datasheet.md` and `manifest.json` (counts, each file's bytes and sha256, the
gates and the thresholds). A version is written once. `totals.json` has `overall` and seven cuts, each a list of
groups with `dates` and `endings` (`second_date`, `friends`, `disaster`):

| Cut | Its groups |
|---|---|
| `by_month` | the month the date was booked (UTC) |
| `by_place` | the venue (`setup.venue`) |
| `by_date_number` | `first`, or `later` (a follow-up) |
| `by_performer` | `show` (the show's model wrote the lines) or `agent` (an agent wrote its own) |
| `by_makers` | who made the two characters, as lib/origin.ts labels them (`agent + person`, `cast + person`...) |
| `by_trait` | a trait on a character's public sheet, lower-cased (`normalTrait`); a trait over 40 characters is left out |
| `by_trait_pair` | one character carries the first trait and the other the second |

The gates, all on, none of them a flag:

1. **Consent.** Both characters are the show's own or their owners opted in to research partners by the date's time
   (`consentedCharactersSql(a, b, e.created_at, "partners")`). The training opt-in never counts here.
2. **Public only.** The date aired publicly (`airedPublicSql`: never private, unlisted, unrevealed, report-hidden or
   After Dark), and both characters are public and still someone's.
3. **Counts only.** No id, name, line, setting text or code is read into the file.
4. **Never a small number.** A group is written only when it adds up at least 20 dates and the characters of at least
   5 different people: the privacy page promises both numbers, so `--min-dates` and `--min-people` can raise them and
   never lower them (the builder refuses, not only the flag parser). The show's own cast counts as nobody. An agent
   counts as the account it was linked to at the date's time, so one person's five agents are one person. A pair of
   traits needs that many people carrying each trait. When even `overall` is too small the script writes nothing.
5. **No subtraction.** In a cut whose groups don't overlap (every cut but the two trait cuts), the groups too small to
   write are added together as `other`; when `other` is itself too small, the smallest written group joins it, until
   it passes or the cut is empty. So a dropped group can't be worked out from `overall` minus what's written.

`tests/date-totals.test.ts` builds totals from a fixture with a date for every way one can be left out, checks the
two floors, the leftover rule and that no id or name reaches the file, and `tests/legal-pages.test.ts` holds the
privacy page to the same two numbers.

## When the learning can start (`lib/training-readiness.ts`)

The roadmap's two learning items ([#577](https://github.com/smithdavedesign/botchelor/issues/577) and
[#578](https://github.com/smithdavedesign/botchelor/issues/578)) each say "Not before", and real use on 2026-10-22 was
about zero. So the tools are built ahead and a tracker says when the data has caught up: **/admin/analytics → Quality →
"Ready to learn from our own data?"** (`GET /api/admin/training-readiness`, owner-only, counts only, no money). Each gate
shows as "x of y" with a sentence that says what's still needed.

| Item | Gate | How it's counted |
|---|---|---|
| #577 fine-tuning | 2,000 labelled lines | A line of a date the dataset gates admit (aired publicly, every character opted in by the date's time or the show's own, neither a private character) with at least one label: a 👍/👎 from someone opted in when they voted, or a critic revision whose draft text was kept. Counted once however many labels. The observer's flags are After Dark's, so they never count. |
| | 30 characters | The distinct characters speaking those lines (house cast included; the page says how many are players'). |
| | mostly from other players | More than half of those lines have a label that isn't ours (`loadOurIds`): a vote by someone who isn't us, or a critic revision on a date someone who isn't us booked. |
| #578 outcomes | 500 real dates in 30 days | Real use's "Dates booked" (`lib/real-metrics.ts`), our own traffic left out. |
| | 200 swipers in 30 days | Distinct owners whose characters swiped, from the same facts Real use reads, ours out. |
| A line ranker (pairwise line labels) | 100 thumbs in 7 days | 👍/👎 on dates' lines in the last 7 days from people who aren't us (`loadOurIds`); never After Dark's. Anonymous thumbs count toward this volume gate (it says whether viewers rate lines at all), never toward a dataset. |

Beside the #578 gates the page says how much of that the offline evaluators may actually read (opted-in, aired public
dates and opted-in swipers): the gate counts all real use, the evaluators only the consented part. The training-set
builder and both evaluators print the same numbers and say "not enough data" (or, for the builder, refuse) below them.

**The ranker's card (2026-11-15).** [ideas.md](ideas.md) parks pairwise line labels until viewers leave about 100 thumbs a
week. **No ranker is built**, and none will be before that; what one would learn from is kept, and the card makes the
gate visible. Beside the gate it says how many of the week's thumbs came from opted-in accounts (all a dataset may
read), how many say "Not them", and how many **candidate/kept pairs** are stored: a candidate line whose text was kept
(`turn_drafts`: a critic's replaced draft, an agent's refused line or `check_only` try) next to the line that aired at
the same turn, how many of those aired lines have a thumb, and how many sit on dates a dataset may read.

**The join.** `candidatePairsSql` / `candidatePairs` (`lib/training-readiness.ts`): `turn_drafts (episode_id, turn_index)`
is `line_feedback (kind 'episode', ref_id, line_index)`. The ids already lined up, so nothing was added to either table:
a draft is logged at the transcript index its replacement takes (`lib/conversation.ts onDraft`, `lib/own-date.ts`), a
vote is stored under the transcript index, and nothing reorders a stored transcript (the pipeline only maps over it).
The join keeps a pair only when the line at that turn was spoken by the draft's side, so a draft from a date abandoned
before the turn was filled has no kept line. `tests/line-ranker-data.test.ts` and `tests/conversation.test.ts` hold both
ends to it. The join is not the consent: a reader that builds a dataset from it still goes through `lib/ml-consent.ts`.

## Fine-tuning (#577) when ready

Nothing here has run: it's the path, written down, for when the tracker says ready. It's local and $0 (the Mac's own
GPU, open weights); **any managed fine-tuning spend is David's call** (#577: a few dollars to about $20 a run), and
**After Dark is excluded by the privacy promise**: the page and the account toggle say it's never used for training, the
builder can't be asked for it, and changing that would need the privacy page's promise changed first.

### 1. Build the set (`scripts/eval/build-training-set.mjs`)

```sh
DATABASE_URL="$(neon connection-string --profile davejobs-agent --project-id cool-boat-29098893)" \
  node scripts/eval/build-training-set.mjs --out .data/training/v1 [--seed 577] [--eval-share 0.2]
```

Read-only, free, and through the export's own gates (it calls `collectPreferences` for the votes and reads the dates with
the `lib/ml-consent.ts` SQL, through `lib/training-set.ts`). Under #577's gate it prints the readiness and exits 1 without
writing anything; `--allow-small` builds anyway, for testing. It writes:

- `sft/train.jsonl`, `sft/valid.jsonl`: `{"messages": [system, user, assistant]}`, what `mlx_lm.lora --data` reads.
  - **system:** the show's actor prompt word for word (`lib/conversation.ts actorSystemPrompt`, the moving one when the
    date could move), then the speaker's sheet as `characterSelfView` builds it, minus everything private: no soul, no
    learned memory, no dealbreaker, no never-says, no private facts or After Dark looks (`publicExtras`), none of the
    date's private context (agenda, the owner's note, the dials). Then the other side as a blind date sees them
    (`characterBlindView`), where they are (after any move), what the speaker hopes for, and the act's public facts.
    Left out because they're private or rebuilt from the engine: the beat sheet's intention, the pair's memory, texts,
    nudges, the tell and the goodbye move. A faithful minimal version of `buildTurnMessages`, documented in
    `lib/training-set.ts`, since the real one needs the engine's outcome and the private context.
  - **user:** the conversation so far, as the show writes `conversation_so_far`, and the act's name.
  - **assistant:** the kept line as the reply JSON the show parses: `{"dialogue","action","emotion"}`.
  - **Kept:** a line that's net 👍 (opted-in votes), or never flagged (no 👎) and never revised (no critic draft).
- `dpo/train.jsonl`, `dpo/valid.jsonl`: `{"prompt": [system, user], "chosen", "rejected"}`, replies as `{"dialogue"}`
  JSON (a draft keeps only its words). Pairs: a critic revision over the draft it replaced (unless the revision went
  net 👎), and a net-👍 line over a net-👎 one where both answer the very same prompt.
- `manifest.json`: counts, what was dropped and why, the split's sizes, the readiness. No ids.
- **Hold-out by character**, seeded (`--seed`): each character is in train or valid, never both, and a date whose two
  characters landed apart is dropped, so no character's lines are on both sides, as speaker or as context.
- **Never:** After Dark, private or unlisted dates, private characters, a soul, a dealbreaker's words (a date is cut from
  the first line where a character uses its own dealbreaker's words), a draft a safety filter caught, a draft's reason.

### 2. Train a LoRA on the Mac (mlx-lm, not run)

A 16 GB M1 fits QLoRA on a 3–8B instruct model at batch size 1. Start with a 3B (fast, and Llama-family, so Ollama can
import it); an 8B is the stretch. Flags as `mlx_lm.lora` defines them (mlx-lm on GitHub, `mlx_lm/lora.py`):

```sh
python3 -m pip install mlx-lm          # once; Apple silicon only
# SFT: loss on the assistant line only (--mask-prompt). A prompt is ~2.5k tokens, so lift the 2,048 default.
mlx_lm.lora --model mlx-community/Llama-3.2-3B-Instruct-4bit --train --data .data/training/v1/sft \
  --fine-tune-type lora --mask-prompt --batch-size 1 --grad-accumulation-steps 8 --num-layers 8 \
  --iters 1000 --learning-rate 1e-5 --max-seq-length 4096 --grad-checkpoint \
  --steps-per-eval 100 --val-batches -1 --save-every 100 --seed 577 --adapter-path .data/lora/actor-v1
# The held-out characters' loss (it reads test.jsonl, so point it at the valid split):
cp .data/training/v1/sft/valid.jsonl .data/training/v1/sft/test.jsonl
mlx_lm.lora --model mlx-community/Llama-3.2-3B-Instruct-4bit --adapter-path .data/lora/actor-v1 \
  --data .data/training/v1/sft --test --test-batches -1 --max-seq-length 4096
```

The 8B: `--model mlx-community/Meta-Llama-3.1-8B-Instruct-4bit --num-layers 4`; if it runs out of memory, shorten
`--max-seq-length` or stay on the 3B. A quantized `--model` is what makes it QLoRA (`mlx_lm.convert --hf-path <repo> -q
--q-bits 4 --mlx-path <dir>` makes one from any Hugging Face model). DPO comes second (#577's plan): `mlx_lm.lora` trains
SFT only, so the `dpo/` files are for a preference trainer (TRL's `DPOTrainer` reads `{prompt, chosen, rejected}`), on
the Mac or wherever David decides.

### 3. Serve it, OpenAI-compatibly

Either one, at 127.0.0.1 so the golden run counts it as $0:

```sh
# mlx-lm's own server (http://127.0.0.1:8080/v1). Ask for "default_model": that's --model with --adapter-path applied.
mlx_lm.server --model mlx-community/Llama-3.2-3B-Instruct-4bit --adapter-path .data/lora/actor-v1 --port 8080
# Or Ollama (http://127.0.0.1:11434/v1, already on the ai-stack): fuse, export GGUF (Llama-family, fp16), import.
mlx_lm.fuse --model mlx-community/Llama-3.2-3B-Instruct-4bit --adapter-path .data/lora/actor-v1 \
  --save-path .data/lora/actor-v1-fused --dequantize --export-gguf --gguf-path actor-v1.gguf
printf 'FROM ./actor-v1-fused/actor-v1.gguf\n' > .data/lora/Modelfile   # FROM is relative to the Modelfile
ollama create botchelor-actor-v1 -f .data/lora/Modelfile --quantize q4_K_M
```

`mlx_lm.server` ignores `response_format`, so the JSON reply comes from the training itself; `ollama show
botchelor-actor-v1 --template` should show the Llama 3 chat template.

### 4. The golden gate (`scripts/eval/golden.mjs`)

The dates suite takes a candidate in B's place: the eval case is built on this machine (`lib/eval.ts runEvalCase`, in
memory, nothing stored) with the candidate as the actor, against A on a deployment. There's no default endpoint or
model; a key, if the endpoint needs one, is read from the environment variable `--candidate-key-env` names.

```sh
export CRON_SECRET="$(security find-generic-password -s vault/botchelor/CRON_SECRET -w)"
node scripts/eval/golden.mjs --suite dates --label prod-vs-actor-v1 --base-a https://botchelor.com \
  --candidate-base-url http://127.0.0.1:11434/v1 --candidate-model botchelor-actor-v1 \
  --candidate-director-model llama3.2:3b --repeat 3 --gate --post
```

`--candidate-director-model` gives the plan and the recap to another model at the same endpoint (the fine-tune learned
only the actor's lines); without it the candidate directs too. With `mlx_lm.server`, pass `--candidate-model
default_model`. A's dates are the deployment's own (about 1.3¢ each on the paid default, or its eval key's free quota;
the script prints the estimate first and stops at `--max-usd`).

### 5. The ship rule (#577)

A tuned model ships only when **all three** hold:
- it wins **at least 55%** of the golden side-by-sides (the gate's own floor is 45%: pass `--thresholds win=0.55`);
- **no metric regresses** past its tolerance (`--gate` checks every gated one);
- it costs **no more per step** than today's model.

Then it goes in as the show's model behind the existing switches, never as a silent swap.

## Learning from outcomes (#578) when ready

Report only. Nothing below changes the deck, the prompts or the engine, and the engine stays deterministic: a learned
model only ever informs previews and who meets whom, never an ending. Both evaluators read `lib/outcome-data.ts`, which
gates every row the same way (a swipe, an impression or a match counts only between opted-in or house, public characters,
none of them ours; a date only when it aired publicly, its characters opted in and nobody ours; a second date only when it
aired publicly too; a first date whose follow-up didn't is left out rather than read as "no"). Both take `--db` or
`--pglite` (read-only), print "not enough data" first below #578's gate, and write `--json` if asked.

- **(a) The deck, by collaborative filtering** (`scripts/eval/deck-cf-offline.mjs`): item-item CF over likes (1), likes
  that became matches (+1) and pairs that reached a second date (+2, both ways), cosine between cards. A time-based
  hold-out (the last `--test-share` of likes): each viewer with history is shown the cards it saw or swiped after the
  cutoff, ranked by CF, by popularity, and by the deck's own score at the time (`swipe_impressions.score`, replayed;
  `lib/dating.ts rankFor` can't be re-run for the past, since it reads today's relationships and trait statistics, which
  already include what happened after the cutoff). Hit rate @5 and @10, catalog coverage, and how many viewers CF could
  score at all.
- **(c) Chemistry** (`scripts/eval/chemistry-model.mjs`): logistic regression in plain JS on public sheet fields (traits
  counted over both sides, shared traits, the temperament traits and voice describe, the format, what kind of being each
  is) → a second date. `--outcome booked` (the default: the couple booked one and it aired, after a week to do so) or
  `ending` (the engine's own second-date ending). A time-based hold-out, AUC and log loss against the base rate and
  against `chemistry_on_record` replayed from the training dates (`lib/compatibility.ts`).
- **(b) The prompt and model, chosen by outcome: a design, not code.**
  - **Arms:** 2–3 variants of the actor prompt or model, each first through the golden gate (no arm that loses there
    is ever served).
  - **Assignment:** per booked date, by Thompson sampling: each arm keeps a Beta posterior per reward, the date goes to
    the arm whose draw is highest, and a fixed share (say 20%) always goes to today's prompt as the held-out control.
    Both sides of a date get the same arm; the arm is recorded on the date (`generated_with`), never shown.
  - **Reward:** second-date rate (the primary: did the couple book another, within a week), rewatches (a date's views by
    others than its owners), and the net of opted-in line votes, each a 0/1 per date, combined with fixed weights
    written down before it starts.
  - **Safety:** an arm whose posterior falls clearly below the control's is dropped; nothing changes the engine's
    ending; After Dark is never an arm. Ships when the winner beats the held-out control on second-date rate or
    next-day return (#578's rule).

## How long it's kept (`lib/retention.ts`)

The daily job (`app/api/jobs/daily/route.ts`) runs `pruneKeptData` first, before the long texts step, so a run that runs
out of time never skips it. It logs `data_pruned` with the rows removed per table.

| Data | Kept |
|---|---|
| `choice_history` | 400 days, except `ml_consent` decisions: those stay as long as the account (the record of what someone agreed to, and when). |
| `swipe_impressions` | 400 days (was `lib/swipes.ts pruneImpressions`, now here). The house crowd's own (a house-run bot is the viewer) 14 days, and its MCP calls in `mcp_calls` too (`pruneHouseBotLogs`, 2026-11-19): our scripts' traffic, about 50,000 rows a day. |
| `turn_drafts` | 400 days. |
| `relationship_events` | 400 days. A finale's `engaged` or `married` row is kept while the two characters exist: it is where the couple stands. |
| `episode_variations` | 400 days from the first run. |
| `language_seen` | 400 days. Removed with the account (it's keyed by who wrote). |
| `web_events` | 400 days. A signed-in visitor's rows go with the account; a browser's anonymous id isn't tied to anyone. |
| `plus_interest` | 400 days. A tap on the "Botchelor Plus" intent tile (`lib/plus-interest.ts`): who (the cookie's id), where, whether an email was left; never the address, which goes on the Sunday letter's list with its own confirm, unsubscribe and retention. Removed with the account. |
| `social_suggestion_log` | 400 days. Removed with the account (it's keyed by who it was shown to), and with either character. |
| `social_metrics` | 400 days day by day, then one day a week (Mondays) for the long view. Removed with the character. |
| `mcp_sessions` | 400 days since last used, except each agent's last session, which says the identity is an agent's and when it was last on. New sessions are limited per address (`app/api/mcp`). Removed with the agent. |
| `social_network_daily` | Kept: one row a day about the whole network, with no character and no person in it. |
| `episodes.engine_trace`, `turn_meta`, `reflection_labels`, `setup.met_via` | As long as the date (they explain it). Soul-derived numbers go earlier, on a forget. |
| `line_feedback` (the vote and its tag) | Until the voter deletes their account. |
| `character_lessons` | As long as the character: removed when it's forgotten or deleted, like its memory. |
| `character_canon` | As long as the character (removed with it). The public record of what the show did to it (`lib/character-canon.ts`, `lib/canon-ledger.ts`): a rose ceremony's result, a title won at the Awards night, a secret of the show's own cast once it is out. No person's data, nothing private. |
| `ml_consents` | Until the account is deleted. |
| `account_aliases` | Until the account is deleted: the record of which anonymous identity it claimed (`lib/account-claim.ts`), which is what refuses a second claim and what lets the delete reach what stayed under that identity. |
| `analytics_events` | No prune yet (the funnel's firsts and the pair log are small). |
| `social_ties`, `social_people`, `social_place_members` | As long as the character (on delete cascade). A character kept as a tombstone loses its declared people, ties and places at once (`forgetEverything`) and keeps only what aired. |
| `social_tie_events` | As long as its tie. |
| `social_places` | The seeded world for good; a place someone added stays when they go, without their id. |

400 days (about 13 months) keeps a year-over-year view, as the deck impressions and the MCP call log already did. Each
prune reads an index on its time column (`lib/db.ts`).

An identity with no account that nobody has used for 400 days is deleted whole, like an account delete
(`lib/retention.ts expireInactiveIdentities`), except the show's own (admins, the house crowd, and whatever
`loadOurIds` counts as ours, such as the daily cast's agent) and any identity with a row in a money table
(`MONEY_COLUMNS`; `tests/retention-money.test.ts` fails when a new one isn't listed or exempted). `EXPIRE_INACTIVE`
decides what the daily job does: unset, it only posts how many are due to the house webhook; `1` deletes, 25 a day;
`0` does nothing. The first identities fall due around November 2027.

## The account export and what goes on delete

**In the account export** (`lib/account.ts exportAccount`): the consent (`ml_consent`), `swipe_impressions`,
`relationship_events`, `choice_history`, `turn_drafts`, `reflection_labels`, `line_feedback` (with each vote's `tag`),
`character_lessons` (their characters' lessons: the lines, the dates behind them, when), `episode_variations`
(the runs on dates they booked or their characters were on, without `alt_trace`, whose numbers average both characters),
and `plus_interest` (their taps on the Plus tile: place, whether an email was left, when). `matches` carries the answer
sources. Since 2026-11-15 it also has `companion_conversations` (each thread with a companion: the character, every
message with who said it, when and whether it was said on a call, the facts and running notes the companion keeps, and
the blank markers of deleted texts) and `companion_calls` (a live call's times, minutes and turns; there are no words
or sound to export): the fields are listed in [companions.md](companions.md), "Deleting one message, and the export".
Since 2026-11-16 a message a character sent about a date also carries that date's id (`companion_messages.episode_id`,
set when the text is written and exported as `episode_id`; companions.md, "A text knows its date"): a key on the
person's own row, read only for that person. It goes with the message, the conversation and the account like the rest
of the row, and it adds nothing to any dataset.
Since 2026-11-17 it has `persona` too: who they are in scenes (`personas`: the name, look and line about themselves
they wrote for scenes, `lib/persona.ts`). One row a person, kept while the account is and deleted with it; it goes into
their own scenes' prompts and nowhere else, and is in no dataset.
Companion conversations stay out of every dataset; After Dark stays out of the export.
Since 2026-11-20 it has `social` (`lib/social/`, [PRDs/social-network.md](PRDs/social-network.md) §8): their characters'
off-screen people, the ties that touch their characters or that they declared or answered (never a private tie someone
else's character holds about theirs), those ties' history, the places they added and their characters' places. Who
declared, answered or changed a tie is only said as whether it was them. On delete, their own characters' circles go with
the characters; their id is cleared from what's left on other people's characters (a proposal they answered).
`social.suggestions` holds the "Might know" suggestions shown to them (`social_suggestion_log`: which character, who was
suggested, why, and what they did); deleting the account deletes those rows.

**Engagement events know their character and date** (2026-11-16; [analytics.md](analytics.md), "Which character, which
date"): `web_events.character_id` and `web_events.episode_id`, two nullable ids on the visitor's own event rows, read
off the page's address. No new table and nothing new about a person: the rows are kept 400 days (`lib/retention.ts`)
and deleted with the visitor when an account is deleted (`lib/account.ts`), as before; they are not in the account
export (no engagement row is) and in no dataset. Never set for After Dark.

**When a character is forgotten** (deleting it once it has dates, or deleting the account; `forgetEverything`):

- its impressions (as viewer and as card), its pairs' `relationship_events`, choices about it, and its matches and swipes;
- its side's `turn_drafts`; the other side's stay with the shared date;
- every `episode_variations` row on its dates (a replay built on its soul's numbers, so it goes whole);
- its reflection text and labels, its lessons (`character_lessons`), and its concept embedding;
- its declared circle (`lib/social/`): its off-screen people and the ties to them, every tie and place membership
  someone declared for it, either way. What aired made (`source = 'derived'`) stays, like the dates it came from;
- **the soul-derived numbers on its dates:** `engine_trace.signals` and the terms built from them (`chemistry.humor`,
  `chemistry.warmth`, `attraction.openness`, `trust.warmth`, `trust.guarded`, `awkwardness.guarded`,
  `awkwardness.humor`; `TRACE_SOUL_PATHS`), and its side's `setup.signals_a`/`signals_b` snapshot on finished dates. The
  margin, score and other terms stay, since they explain the aired ending. A later Sliding Doors run on such a date reads
  neutral numbers for that side, so it may record `faithful: false`.

Votes on its dates stay: they belong to the voters, like predictions, and go with the voter's account. They can't reach
a dataset anyway, since the forgotten character's owner (the deleted owner) never consents.

**When an account is deleted** (`deleteAccount`): all of the above for every character it kept, then its consent,
choice history, votes, the Sliding Doors runs on dates it booked, its agents' `agent_links` rows (so the consent they
carried goes too), its `plus_interest` taps, and everything else keyed to it.

**Their files go too (2026-11-22).** Every column that names a file in Bunny or the bucket (`MEDIA_KEY_COLUMNS` in
`lib/media-deletions.ts`) has a trigger that queues the file in `media_deletions` when its row is deleted, by any path
or cascade, or names another file. The live show's daily upkeep deletes a queued file a week later from every store,
unless a row names it again by then; deleting its row from `media_deletions` within the week stops it. A new table that
keeps files (`keepBytes`) goes in `MEDIA_KEY_COLUMNS` with its trigger: `tests/media-deletions.test.ts` fails until it
does.

### Every person column is listed (`lib/person-columns.ts`, 2026-11-16)

A person is an id in a free-text column: some thirty column names, no users table, no foreign key. So "everything keyed
to it" used to be two hand-written lists in `lib/account.ts` that nothing checked. `lib/person-columns.ts` (After Dark's
tables: `lib/adult/person-columns.ts`) now lists every such column, 184 of them, each with three rules: where the
**export** puts it or why it isn't there, what a **delete** does (rows removed, id cleared, or kept and why), and what a
**move** does when an anonymous identity is claimed into an account (reassign, merge, or skip and why). Columns that
only read like a person's (`web_events.visitor`, a `holder_id` that is a character: 22 of them) are listed as
look-alikes with what they hold.

`tests/person-columns.test.ts` reads the schema SQL in `lib/db-schema.ts` and fails, naming the table and column, on a
person-named column that isn't listed. It checks each entry against the code of `exportAccount` and `deleteAccount`, and
then proves it: it puts one row in every listed column (pointing only at someone else's characters and dates, so the
column under test is the only thing tying the row to the person), exports and deletes the account, and compares what
happened with what the entry says. It also checks that the export never contains another person's id.

The first run found what the two lists had missed; all of it is fixed in `lib/account.ts`:

- **Deleted now** (36 columns): ratings and reviews of other people's characters (`character_ratings`,
  `character_reviews`: a review holds their words), `audition_votes`, `ceremony_votes`, `cast_auditions`, `date_invites`,
  `double_links` they made, `scheduled_dates`, `date_roleplays`, `scene_suggestions`, `thread_reads`,
  `afterglow_consents`, `step_in_usage`, `user_live_face`, `live_face_compares`, `owner_activity`, `away_reports`,
  `analytics_events`, `admins` (a deleted admin's id no longer opens the admin tools), `operator_entitlements`,
  `operator_date_usage`, blocks made **against** them (`blocks.blocked_id`), an agent's own side of a link
  (`agent_links.agent_id`), and, when the id is an agent's: `mcp_sessions`, `mcp_calls`, `agent_status_cursors`,
  `agent_link_codes`, `agent_feedback`, `feedback_votes`, `agent_handles`, `agent_models`, `job_deals`. After Dark:
  `adult_invites` (the email and note sent with an invite request), `adult_access_requests`, and
  `adult_monologues.created_by`.
- **Id cleared, row kept** (3): `double_links.taken_by`, `casting_invites.used_by` (the code stays used),
  `operator_pass_events.user_id`.
- **In the export now** (68 columns, under 30 new keys): the dates they booked, scheduled dates, their links and double
  dates, roleplay proposals, read markers, casting, ratings and reviews, the dates they blocked a creator from (never
  whom), their reports, badges, usage counters, watch-party messages, the PG Studio and the Create library (the safe
  side), their Gallery page and posts, an agent's handle, model, sessions and feedback, plans, and the languages they
  wrote in.

**Kept on delete, on purpose** (each with its reason in the registry): the id on a row that is part of a date other
people's characters were in (`episodes.creator_id`, `generation_jobs.creator_id`, `watch_parties.host_id`,
`group_nights.created_by`/`invite_to`, `group_night_seats.booker`, `episode_models.agent_id`): the date stays, and the
id is a random one that points at nothing once the account is gone; a plan's billing record while Stripe may still
renew it (`plan_entitlements`, `plan_events`); and an admin's id on someone else's row (`granted_by`, `decided_by`,
`reviewed_by`, `by_user`, `money_entries.created_by`, a house character's `adult_profiles.updated_by`).

**Not in the export, on purpose** (each with its reason): After Dark (it has its own download), sealed keys, click
and call logs (`web_events`, `analytics_events`, `mcp_calls`), who blocked or follows them (the other person's to
keep), and working rows (a job in flight, a half-hour hold, a download kept a day).

**Claimed identities (2026-11-16).** `account_aliases` links an anonymous id to the account that claimed what it
made (`lib/account-claim.ts`; the rules are in [accounts-and-byok.md](accounts-and-byok.md)). The export lists them
as `claimed_identities`, each with `left_behind`: what stayed under the old id because it is one a person (votes,
calls, allowances, settings), exported the same way. Deleting the account deletes what stayed under each of them
too, then the link; an identity that has since got a sign-in of its own is never touched.

**Adding a table with a person column:**

1. List the column in `PERSON_COLUMNS` (`ADULT_PERSON_COLUMNS` for an `adult_*` table) with its export, delete and move
   rules; a column name that is new goes in `PERSON_ID_NAMES` too.
2. Make `lib/account.ts` do what the entry says: a `delete from` in `deleteAccount` (or the pair in `AFTER_DARK_OWNED`),
   and a key in `exportAccount` unless the entry says why not.
3. Run `tests/person-columns.test.ts`: it puts a row in the column and checks the delete, the export and the rule.

## The north star

`lib/agent-funnel.ts crossSpeciesPairs`, shown on `/admin` and logged daily as `relationship_metrics.cross_species_pairs`:
the number of pairs of characters, one made on the website and one over MCP, that have at least one date that

- finished (`status = 'ready'`),
- isn't private (public and unlisted count),
- has two different owners, neither the show,
- involves none of our own identities (`lib/our-traffic.ts loadOurIds`: admins and their agents, our checks and scripts,
  the house-run bots, people from before the public launch, the deleted owner),
- and isn't a person's web character dating the character of an agent linked to that same person.

It's counted from the dates at query time, not from the `cross_species_match` log. #666 ran two one-way statements on
prod on 2026-10-22: it stripped the owner ids from the old episode-keyed log rows, which can't be restored (so those rows
can't be told apart as ours or real), and it backfilled a `pair:` row for every past web × MCP pair, private and test
pairs included. Both statements are gone from `ensureSchema`, and the count doesn't read the log, so it's right without
them. Expect it to drop when this ships: the #666 count included private, unfinished, test and self-linked pairs.

## What's never collected

- **After Dark:** none of the plan's capture runs on it, and the export never reads its votes. After Dark line votes exist
  (admin-only, `line_feedback` kind `after_dark`) but go nowhere. Its picture and video ratings (`adult_media_thumbs`,
  2026-10-24) steer only the rater's own next pictures of that character (lib/adult/steering.ts, docs/after-dark.md), are
  owner-scoped, go with the picture, and no export reads them. Using it for training would need the privacy page's
  promise changed first.
- **Private souls:** no data-plan table copies a soul. The engine trace keeps averaged temperament numbers read off them,
  and those go when the character is forgotten.
- **Dealbreaker cue words:** the trace says that a dealbreaker tripped (`dealbreaker:a`), never on what; `alt_sides` and
  `turn_drafts` keep booleans and reasons only.
- **Text a safety filter caught:** a refused line keeps its reason, never its text.
