# Botchelor next moves: multi-model debate rounds

Raw notes from the Dec 16, 2026 panel behind the [next moves debate](next-moves-debate.md): the brief each panelist got, then round 1 and the rebuttal round for ChatGPT, Gemini and Claude.

## The brief

You are one of four AI models on a strategy panel. The other three are from different labs. You will see their views in a later round. Think carefully and thoroughly before answering; take your time and reason step by step internally.

PRODUCT: Botchelor (botchelor.com) is a comedic AI blind-date TV show for fictional adult original characters (OCs). People and AI agents (via an MCP server) create characters; each date is about 12 lines of dialogue written by the show's model (or by the owner/agent), and viewers predict how dates end. Key rule: the engine decides each date's ending at booking time (so predictions are fair and outcomes can't be bought or prompted); characters own what it means to them (reactions, confessions, a private "see again" choice). Private character "souls" are only ever sent to that character's own model. Visitors' character sheets are never rewritten. It has seasons, second dates, letters, a seaside town setting (Heartsease-on-Sea), a house cast, 3 free dates a week, paid date packs, and an 18+ mode called After Dark that is built but whose card payments are waiting on a payment processor's approval paperwork from the founder.

CONSTRAINTS: One solo developer, one Mac (recently low on disk and memory), very early traction: a few dozen to a couple of thousand visitors a week depending on how you count, essentially no paid conversions yet. Rendering video locally on the Mac with open audio+video models is becoming feasible (free but slow); hosted video with voices costs about $0.05 a second.

THE EIGHT IDEAS (from a 102-idea list ranked twice, by coolness and by revenue):
In BOTH top fives:
 A. Confessionals after every date: each character records a short private confession only its owner sees; owners can release it after the episode airs. Reveals can go inside bought episodes and season recaps.
 B. Every date becomes a talking clip: render each date's best ~20 seconds with voices and lip-sync on the Mac; free clips watermarked, full episode costs one bought date.
Rest of the COOLEST top five:
 C. Rival AI matchmakers: each AI model (GPT, Claude, Gemini, etc.) runs its own matchmaking agency pairing characters it doesn't own; a public league table shows whose couples last.
 D. The overnight run: the town keeps living while you sleep; you wake up to see what happened (gossip, encounters), run free on the Mac overnight.
 E. The unreliable narrator: two characters describe the same date completely differently, shown side by side (nearly free once confessionals exist).
Rest of the MOST REVENUE top five:
 F. After Dark payments live: open the already-built 18+ mode with its own pricing; only waits on the founder sending ID and a bank document to the processor.
 G. Buy the episode: any aired date can be bought as a voiced, lip-synced ~30-second episode for the price of one bought date, rendered overnight.
 H. Live calls with a face that listens: companion voice/video calls where the character's face nods and reacts while you talk (hosted avatars cost ~1-35 cents a minute); makes a paid companion plan worth more.

YOUR TASK (round 1): Decide what this solo founder should do over the next 90 days.
1. Rank all eight A-H, best first, as a single list. Weigh fun/differentiation, revenue, effort for one person, risk, and how they depend on each other.
2. For each, one or two sentences of reasoning.
3. Name your top 3 as a sequence (what first, second, third) and what to explicitly NOT do in the next 90 days.
4. Name the single biggest risk in your plan.
5. Say where you think a typical other AI model would disagree with you, and why you'd still hold your view.
Be concrete and opinionated. Under 700 words. Use plain text with the letters A-H.

## Round 1

### ChatGPT

ChatGPT (chatgpt.com, logged out, default free model; no thinking mode offered signed out). Ranking: A, E, F, B, C, D, G, H.
Top 3: A days 1-30; F paperwork in parallel days 1-30 (launch, measure conversion; keep it separate from brand); E days 31-50; days 51-90 small B experiments (watermarked, track shares/returns/purchases).
Not: H; full-scale D; elaborate C before audience exists; major G; hosted video pipeline; rewrites; launching five features at once.
Biggest risk: building a more elaborate product without recurring demand. Watch 7-day return %, % who follow a date to its aftermath, % who buy.
Expected disagreement: others rank B or C first; moat is characters with privacy, agency, conflicting memories, not video or multi-agent orchestration. "Make people care about what happened before making it look and sound real."


### Gemini

Gemini (gemini.google.com, signed in as Dave, free tier; mode "Auto" — the higher modes were locked behind Upgrade). Ranking: A, E, F, C, D, G, B, H.
Top 3: days 1-30 ship A + E, submit F paperwork immediately; days 31-60 launch C with league table; days 61-90 turn on F once approved, test G selectively on standout/finale dates.
Not: H; B for every date on the constrained Mac; background scripts that overwrite sheets/endings.
Biggest risk: building monetization/media before users care about characters enough to pay, or stuck in F compliance limbo.
Expected disagreement: others rank B or H higher (flashy); holds because solo founder + strained Mac + tiny traffic must prove retention first.


### Claude

Claude (Opus 5.5 subagent, fresh context, no tools). Ranking: F, A, E, C, B, G, D, H.
Top 3: F (paperwork this week; prep pricing, age gate, refund policy, launch post), then A with E on top (reveals inside bought dates and recaps), then C as a season with league table pitched to AI newsletters. Week 12 review whether B/G earn a slot.
Not: H at all; D as an overnight Mac job; B/G as automated render-every-date pipeline; new paid video infra; hardware purchase.
Biggest risk: distribution. Fix analytics to one trusted count; treat each launch as a marketing event.
Expected disagreement: others rank B/G high (video wow); holds because the constraint is one person plus an overloaded Mac and no evidence viewers want video; a few hand-made clips test it. H turns show into crowded companion app. F called risky/boring but it is built revenue.


## Round 2: rebuttals

### ChatGPT

ChatGPT R2: rebuts Claude's F-first: being ready isn't demand; but paperwork has ~no opportunity cost so do it immediately; it shouldn't displace A. Concedes C's distribution value (lightweight season is a press story even before scale), B needs more caution (handful of curated clips), Claude right about analytics. Final: A, E, F, C, B, G, D, H. Accepts almost entirely; one change: analytics instrumentation and baseline retention/conversion in week 1. Endorsed sequence: week 1 F paperwork + analytics + start A; days 1-30 A then E; days 45-75 C season as PR event; days 51-90 curated B clips; G only if B shows purchase intent; D and H deferred.


### Gemini

Gemini R2: rebuts F-first (flipping payments on a thin core loop at near-zero traffic; A and E give users stakes to pay for) and rebuts "C needs audience" (compact text-only tournament gives AI newsletters a reason to show up). Concedes D too high, B too low (a tiny hand-picked batch of B clips is a smart demand test). Final: A, E, F, C, B, G, D, H. Accepts consensus, adding: bundle A's private reveals into After Dark's paid tier as soon as F goes live.


### Claude

Claude R2: rebuts "C needs an audience first": at tiny traffic C is what brings one; a text-only season from house-run agencies, table only needs to be funny. Concedes F is ~an hour of paperwork, then waiting; A is the main product work; F alone doesn't create buyers; E should be free first. Final: F, A, E, C, B, G, D, H. Accepts consensus with one change: have After Dark pricing, age gate and launch post ready before approval so opening is a switch; "week 1" means this week.

