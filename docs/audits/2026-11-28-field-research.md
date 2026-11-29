# The field, late 2026: companions, shows, adult roleplay, data and media tech

Research date: 2026-11-28. David: "Do research, what do other companion apps, dating shows, social data sold, and NSFW
companion and role play. What do they do better? better tech, experience? what other ideas beyond these are interesting
and we should consider in the future? Is the video and AI content creation getting better, are we missing any new tech?"

Five research passes ran side by side, one per area: mainstream companions, adult companion and roleplay, shows and
formats, data licensing, and media tech. Public sources only: vendors' own pages, pricing pages, docs, filings and
named press. No account was made, nothing was bought, no age gate was passed and nothing explicit was opened. Every
fact carries its source and a mark: **[own]** the vendor's or regulator's own page, **[press]** a named outlet,
**[2nd]** a blog, review or aggregator, **[?]** inferred or uncertain. The last section lists what couldn't be
verified. Earlier teardowns this builds on and does not repeat:
[2026-11-22-companion-field.md](2026-11-22-companion-field.md) (Candy and the field: calls, prices, table stakes),
[2026-11-23-scenes-and-side-pictures.md](2026-11-23-scenes-and-side-pictures.md) (Chub scenes),
[2026-11-20-joi-teardown.md](2026-11-20-joi-teardown.md), and the live-face vendor and lip-sync bake-off in
[PRDs/digital-human.md](../PRDs/digital-human.md).

Two cautions before reading. Model names and prices dated after mid-2026 (GLM 5.3, DeepSeek V4.1, Gemini 3.8, Kling
4.0, Wan 3.0's storyboard mode and others) were read off pricing pages and leaderboards that day and should be
re-checked before anything is built on them. And two of the five passes ran out of search budget, so music and sound
effects, TikTok's and Meta's labelling rules, and creator payout terms were not covered.

## The short version

1. **The gaps are in distribution and packaging, not features.** Votes, dares, predictions with streaks, backing a
   cast member, secrets, twists, the recoupling night, confessionals, the weekly recap, one-click chat, memory, calls
   and the chat that only knows what has aired are all built here. What the field does better is put one story in
   front of people every day and charge at the right moment.
2. **AI dating shows get an audience in the feed, not on a site.** The one hit of the genre ran on TikTok with several
   episodes a day and a viewer vote. Every AI show found that lived on its own site had almost no audience.
3. **The paywall sits on the cliffhanger.** Microdrama apps give about nine episodes free; Candy's new Shorts give two;
   Character.AI's microdramas gave eight of ten. Candy's shorts don't carry into chat. Ours can.
4. **Free chat loses money even at 12 million users.** Character.AI's bankruptcy filing reportedly shows more compute
   than revenue per user, and ads earning about 21¢ a user a month. Kindroid ended its free plan.
5. **Raw data at our volume is worth close to nothing, and LLM-written dialogue is worth less.** What labs pay for is
   live evaluation. No commercial companion or adult model arena was found.
6. **Video is better and cheaper.** A 30-second multi-shot scene with spoken dialogue is now one call on the model the
   night videos already use shot by shot. Models that take up to ten reference pictures are the lever for the outfit
   and room problem. Real-time talking faces are still at least 5¢ a minute, so the looping portrait stands.
7. **Compliance is tightening on two fronts.** Segpay's rules for AI sites bar user uploads and a list of words that
   covers titles and tags. California's SB 1119 is read as requiring real age assurance from mid-2027.

## What Botchelor does with it

| # | What the field does | Botchelor today | Call |
| --- | --- | --- | --- |
| 1 | One storyline, several short feed episodes a day, a vote that changes the next one (Fruit Love Island, Love Island) | The loop chosen on 2026-11-14 ([ideas.md](../ideas.md), "The core"): the same couple all week, the vote decides their next episode, a fixed air hour. One home clip a day, the day's video, the weekly recap. | The cadence and the single thread across clips are the gap. Logged as an idea. |
| 2 | Paywall on the cliffhanger (microdramas, Candy Shorts, Character.AI Series) | The show is free; money is asked at dates, step-ins, media and plans. | Test once there is an audience to test on. Charging to watch is not buying the outcome. |
| 3 | Chat with the cast that only knows what has aired (Character.AI Series) | Built: the companion's knowledge of the show comes from the aired record (`lib/companion-prompt.ts`, `lib/memory.ts`); "Step in with {name}" sits on Episodes. | Done. The step from an episode's end to the chat could be louder. |
| 4 | Prediction and fantasy games (Kalshi, Bracketology, The Traitors) | Built: ending and drama picks, streaks, the board, friend leagues, backing a cast member. Points only. | Done. Keep it points only. |
| 5 | Memory that tidies itself overnight (Tolan) and that the person can read (Kindroid, Nomi) | Built in part: the daily consolidation job (`lib/character-memories.ts`) and visible, editable memory in Step in. | Check contradiction handling and whether a memory keeps how the moment felt. |
| 6 | Messages the character starts, tied to events (Replika, Pi, Friend) | A character texts its owner after a date (`lib/after-date-text.ts`). Proactive messages in companion threads are still open from the 2026-11-22 audit. | Logged as an idea: trigger on show events, not timers. |
| 7 | A free tier that ends (Kindroid: 50 replies, then read-only) | Step in has its own reply cap; the show is free. | Revisit with the first subscribers. |
| 8 | Group scenes (SpicyChat, up to four, speaker not controllable) | Built: doubles, mixers as one room, group dates. | A "who speaks next" control would be ahead of the field. Logged. |
| 9 | Forkable public chats and shared canon (JanitorAI) | ↻ Again…, Fix and Keep going change a person's own date; the relationship graph is the shared canon. No public fork. | Logged as an idea. |
| 10 | A cheaper, newer uncensored writer (Venice's GLM 5.3 Flash and DeepSeek V4.1 Flash variants) | After Dark writes on GLM-4.6 and DeepSeek v3.1. | A/B on the existing quality sim before any switch. |
| 11 | One-call multi-shot video with spoken dialogue (Wan 3.0 storyboard) | Night videos: four 10-second image-to-video shots on Wan 3.0, lip-sync on Wan 2.2 S2V, stitched. | Test on one night. Adult acceptance is unverified. |
| 12 | Pictures from up to ten references | A reference portrait plus both-in-frame stills; outfits locked per night. | Test on one scene for outfit and room continuity. |
| 13 | A current cheap voice | Kokoro for clips, Aura-2 for calls. | Test one clip. Kokoro now ranks far below the leaders. |
| 14 | Real-time talking faces | Off since 2026-11-23; the loop is the face. | No change: nothing found under about 5¢ a minute. |
| 15 | Processor word rules for AI content (Segpay) | The application says no user uploads and every picture checked; After Dark has its own content filter and word lists (`lib/scene-card-check.ts`, `lib/adult/moderation.ts`). Whether they cover Segpay's list (family words, alcohol and drug references, in titles and tags too) was not compared. | Compare the two lists before a processor reviews the site. |
| 16 | Age assurance that is more than a declaration (SB 1119, Ofcom, Apple) | An age check gates After Dark (`adult_entitlements.age_verified_at`). | Confirm the method will count; duties are read as starting 2027-07-01. |
| 17 | Evaluation as the data product (Arena, Design Arena, Vals) | The arena is parked with its gate; the model league is live. | No change to the gate; the evidence is stronger. |
| 18 | A place a small seller can list a dataset (Mozilla Data Collective) | The research opt-in is parked at 50 accounts; lines carry the model that wrote them (#1808). | Later, and only opt-in, open-weight-written lines. |

## 1. Shows and formats

**AI-made shows.**

- **Fruit Love Island** (TikTok, from about 2026-03-13) is the closest hit: each of the first 21 episodes passed 10
  million views, and viewers chose what happened next through an online form. About half the videos were removed, and
  the creator quit on 2026-03-28 saying the bans had ended the income; copycats carried on. **[press]**
  ([The Decoder](https://the-decoder.com/ai-generated-dating-show-pulls-10-million-views-per-episode-on-tiktok/),
  [Gizmodo](https://gizmodo.com/whatever-just-happened-with-fruit-love-island-nobody-won-2000739498))
- **Neuro-sama** became Twitch's most-subscribed channel (126,273 subs in one Hype Train on 2026-01-05). One
  persistent character, live, with running lore. **[press]**
  ([Tubefilter](https://tubefilter.com/2026/01/05/neuro-sama-vedal987-most-subscribed-hype-train-record))
- **Turing Games** (language models playing Mafia on Twitch and YouTube) has "millions of views"; fans make tier
  lists, lore and fan art. **[press]**
  ([Tubefilter](https://www.tubefilter.com/2026/03/02/turing-games-generative-ai-llm-social-deduction-mafia/))
- **Showrunner** (Fable): Amazon's Alexa Fund invested in July 2025 after a 10,000-user alpha; the founder said "maybe
  nobody wants this". No 2026 usage figures found. **[press]**
  ([TheWrap](https://www.thewrap.com/amazon-invests-fable-ai-company-showrunner-streaming/))
- **Non-Player Combat**, a fully AI reality series, drew about 3,200 YouTube views on its first day. **[press]**
  ([Drop Media](https://www.dropmedia.co.uk/aimations-ai-reality-show-non-player-combat-generates-huge-buzz-but-day-one-digital-first-viewership-is-modest/))
- **Love at First Byte** ("AI agents date each other and you watch", about March 2026): 23 agents, 200+ dates, one
  Product Hunt follower. **[2nd]** ([Product Hunt](https://www.producthunt.com/p/love-at-first-byte))
- **Sora** is gone: the app was discontinued on 2026-03-24 after installs fell, and the API shut on 2026-09-24.
  **[press]** ([Axios](https://www.axios.com/2026/03/24/openai-discontinue-sora-video-app))

**Real dating shows.**

- **Love Island USA** season 7: 1 million app votes in six minutes. Season 8: app users up 175% at the premiere, about
  30% of viewing on mobile. Near-daily episodes, short vote windows, the result on the next episode. **[press] [own]**
  ([Rolling Stone](https://www.rollingstone.com/tv-movies/tv-movie-news/love-island-usa-7-biggest-season-peacock-original-record-1235394279/),
  [NBCUniversal](https://www.nbcuniversal.com/article/love-island-usa-season-8-becomes-peacocks-1-most-streamed-original-season-debut))
- **Prediction markets:** Kalshi's Love Island season 8 markets passed $20M in two weeks. A pretaped Survivor season's
  market favoured the winner months early, so outcomes written in advance leak. **[press]**
  ([The Week](https://theweek.com/uk/culture-life/prediction-markets-love-island-usa-women))
- **Fantasy:** Bracketology reached 1.2 million players with no marketing budget and was bought in July 2026. **[own]**
  ([Fortune press release](https://fortune.com/press-releases/lucra-bracketology-gamification-rewards-reality-tv-2026-07-09/))
- **The Traitors:** an in-app prediction game, an official podcast, watch parties; 80,000 applied for the civilian
  version. **[own]**
  ([NBCUniversal](https://www.nbcuniversal.com/article/traitors-expands-across-nbcuniversal-new-blood-nbc-and-three-more-seasons-peacock))

**Microdramas.**

- In-app revenue was about $750M in the first quarter of 2026; DramaBox and ReelShort about $140M each. **[2nd]**
  ([Sensor Tower](https://sensortower.com/blog/state-of-short-drama-apps-2026-report))
- Structure: episodes of one to two minutes, 60–90 a series, about nine free, the paywall on a twist. ReelShort
  charges 60 coins an episode (500 coins = $4.99), about $28 to finish a series. **[2nd]**
  ([Geek Vibes Nation](https://geekvibesnation.com/cost-to-finish-short-drama/))
- AI-made: one company quotes about $20K an hour against $150K for live action; TheWrap made four one-minute episodes
  for about $150 and found the acting wooden; Holywater says its AI app converts at 23.6% against 23.9% for live
  action (company claim). **[press]**
  ([TheWrap](https://www.thewrap.com/media-platforms/tv/ai-generated-microdramas-could-be-the-future-of-mobile-entertainment/),
  [TheWrap test](https://www.thewrap.com/industry-news/tech/off-campus-ai-microdrama-see-the-results-storeel/))

**Play-along formats and dating apps.**

- **Tinder Swipe Night:** 20 million users; matches up 26% on event Sundays. A fixed live window. **[press]**
  ([TechCrunch](https://techcrunch.com/2021/08/11/tinders-interactive-swipe-night-stories-return-after-a-20-million-user-turnout/))
- **Rival Peak** (AI contestants steered by the audience, 2020–21): 100 million minutes watched (company claim).
  **[own]** ([Genvid](https://genvid.com/?p=4224))
- **Dating apps with AI:** Bumble's paying users fell 21% in the quarter it announced its AI matchmaker; Tinder's and
  Grindr's AI features are still tests. The startups with traction sell real dates (Amata: about 2,000 first dates a
  month at $20 a date). **[press]** ([Axios](https://axios.com/2026/05/14/ai-matchmaker-online-dating-tech))
- **Agents as entertainment:** Meta bought Moltbook in March 2026, reportedly for the team; a researcher claimed to
  have registered a million fake agents. **[press]**
  ([Bloomberg](https://www.bloomberg.com/news/articles/2026-03-10/meta-to-acquire-moltbook-viral-social-network-for-ai-agents))

**Reading.** **[?]** The demand is for the show as feed content people take part in. A site where you cast your own
character is unproven as a destination. The mechanics that carry over cheaply are a short vote window with a visible
result, one storyline, a fixed premiere, and one cast member people follow across seasons. Stay clear of a real show's
dialogue and branding: takedowns ended the biggest hit in two weeks.

## 2. Mainstream companions

**What changed, June to November 2026.**

- **Character.AI is in Chapter 11** (filed 2026-10-12; auction 12-01, sale hearing 12-03/04). Disney is the stalking
  horse at $20M for a non-exclusive licence, and the platform "will be wound down" if no operating buyer appears.
  **[own] [press]** ([Character.AI](https://blog.character.ai/chapter-11-update-and-transaction-notice/),
  [TechCrunch](https://techcrunch.com/2026/10/13/just-5-years-in-interactive-chatbot-platform-character-ai-files-for-bankruptcy/))
- **Its numbers**, from the first-day declaration as one outlet summarises it (the filing itself was not opened):
  about 12 million monthly users at about 120 minutes a day; August revenue $5.3M ($2.8M subscriptions, $2.5M ads);
  compute $56.1M for January to August. Per user a month that is about $0.58 of compute against $0.44 of revenue, of
  which ads $0.21. **[press]**
  ([PPC Land](https://ppc.land/character-ai-loses-8m-a-month-despite-2-5m-in-monthly-ad-sales/))
- **42 attorneys general object** to the sale of user chats. **[press]**
  ([Gizmodo](https://gizmodo.com/character-ai-wants-to-sell-millions-of-user-chats-to-the-highest-bidder-2000845664))
- **Character.AI Series** (July): three studio-made microdramas, ten episodes each, eight free and two paid, with
  adults able to chat with the cast afterwards, each chat knowing only what has aired. **[press]**
  ([Digital Trends](https://www.digitaltrends.com/movies/character-ai-now-lets-you-watch-ai-microdrama-and-even-talk-to-the-cast/))
- **Apple rates romantic companions 18+** from 2026-11-16; declarations are due 2027-01-12. **[own]**
  ([Apple](https://developer.apple.com/news/))
- **Kindroid** ended its free Lite plan on 2026-10-01: 50 replies on the flagship model, then read-only. Its V2 lets
  the AI write its own memory notes; paid conversion of new users rose 25% in the week V2 became the default.
  **[2nd, quoting the official log]**
  ([WeavAI](https://weavai.app/blog/en/2026/08/29/kindroid-lite-ends-oct-1-only-50-free-trials/))
- **Tolan** raised $30M with 250,000+ active users; about 70% of them are women. **[press]**
  ([TechCrunch](https://techcrunch.com/2026/10/19/tolan-snags-30m-for-its-ai-companion-that-helps-users-navigate-life))
- **Chai** claims $100M of yearly revenue with about 15 staff (company-reported). **[2nd]**
  ([Dealroom](https://dealroom.co/news/160910-chai-ai-passes-100m-arr-with-a-team-of-around-15/))
- **ChatGPT's adult mode has not shipped**; a16z calls it "indefinitely paused". **[press] [own]**
  ([TechCrunch](https://techcrunch.com/2026/03/07/openai-delays-chatgpts-adult-mode-again/),
  [a16z](https://a16z.com/100-gen-ai-apps-7/))
- **Others:** Nomi shipped video generation and custom avatars **[own]** ([Nomi](https://nomi.ai/updates/)); Replika
  describes a full rebuild with new memory and video calls **[own]** ([Replika](https://replika.com/llms.txt)); xAI is
  reported to have retired Grok's 3D companions around 2026-09-01 **[2nd]**
  ([RoboRhythms](https://www.roborhythms.com/grok-companions-discontinued/)); Talkie is reported pulled from the App
  Store on a single source **[press]**.

**What they do better.**

| Capability | Who | How it works | Cost for a tiny team |
| --- | --- | --- | --- |
| Long-term memory | Tolan | Rebuilds the context every turn from a recent summary, a persona card, retrieved memories and tone guidance; memories keep how the moment felt; a nightly job compresses, de-duplicates and resolves contradictions. Claims 30% fewer recall misses and 20% better next-day retention. **[own]** ([OpenAI case study](https://openai.com/index/tolan/)) | Low |
| Memory the AI writes and the person can see | Kindroid, Nomi | Kindroid's AI takes its own notes; Nomi shows a map of memory links. **[2nd] [own]** | Low to medium |
| Characters that start the talk in a room | Shapes | AI characters sit in group chats and decide whom to message and when. **[own]** ([press release](https://finance.yahoo.com/sectors/technology/articles/ai-enters-group-chat-startup-130000607.html)) | Medium, with a cost cap |
| Audience as the score | Status | You make a persona and earn followers as the story moves. **[press]** ([TechCrunch](https://techcrunch.com/2026/05/19/gamified-social-media-network-status-announces-17m-funding-to-help-usher-in-new-era-of-social-networking/)) | Low to medium |
| Voice | Sesame | Its own speech model. **[2nd]** | High to match; rent instead |
| A free tier that ends | Kindroid | 50 replies, then read-only. **[2nd]** | Trivial |

**Retention and money.** RevenueCat (August 2026, AI apps in general): 6.1% of monthly subscriptions last a year
against 9.5% for other apps; weekly plans 3.1% or less; the median first-year value of a payer is $30.16; the apps
that keep people lean towards subscription only, a 7-day trial and lower prices. **[own]**
([RevenueCat](https://www.revenuecat.com/blog/growth/ai-app-retention-study)) Appfigures counts $162.8M of mobile
spend on romance and adult companion apps in the first half of 2026, web-only sites excluded. **[press]**
([Decrypt](https://decrypt.co/373395/this-is-how-much-your-boyfriend-is-spending-on-ai-girlfriends))

## 3. Adult companion and roleplay

- **Candy Shorts is the closest thing to an adult show.** 179 series and 998 episodes by 2026-10-31, up from 114
  series a month earlier. Episodes one and two are free with no account; later ones cost 12 tokens (30 on creator
  series). Shorts do not carry into chat. **[2nd]** ([Roborhythms](https://www.roborhythms.com/candy-ai-shorts/))
- **Licensed twins.** Candy Creators opened in August with 3 performers and listed 14 by October; pay terms are
  unpublished. OhChat sells chat, pictures, video, voice and live calls with a named performer's AI copy. **[2nd]
  [press]**
  ([IBTimes](https://www.ibtimes.co.uk/lily-phillips-ai-sex-twin-personalised-adult-content-1828977))
- **JanitorAI** shipped a mobile app, shared canon between bots (Project Multiverse) and public chats that can be
  published, reacted to and forked. It ran 35.6 billion tokens on OpenRouter's roleplay list against SillyTavern's
  13.7 billion. **[2nd] [own]**
  ([Pillitteri](https://pasqualepillitteri.it/en/news/1050/janitor-ai-what-it-is-why-viral-2026),
  [OpenRouter](https://openrouter.ai/apps/category/entertainment/roleplay))
- **SpicyChat** claims 100 million users and added group chats of up to four characters, where turn order is decided
  by the model and "not fully controllable", plus lorebooks and 12 languages. **[own] [2nd]**
  ([release](https://newswire.ca/news-releases/spicychat-announces-the-launch-of-its-multilingual-mode-867109749.html),
  [Roborhythms](https://www.roborhythms.com/spicychat-ai-multilingual-2026/))
- **Lorebooks** (SillyTavern, Janitor Scripts): entries fire on keywords in recent messages, with a token budget,
  recursion, and sticky and cooldown timers. **[own]**
  ([SillyTavern docs](https://docs.sillytavern.app/usage/core-concepts/worldinfo/))
- **a16z now leaves adult-first products off its list**; they "would have composed more than 20%" of it. **[own]**
  ([a16z](https://a16z.com/100-gen-ai-apps-7/))
- **Fanvue** runs above $200M a year; AI creators are estimated at about 15% of revenue. **[2nd]**
  ([Sacra](https://sacra.com/c/fanvue/))

**Models and hosts.**

| Job | Options | Adult output | Price | Source |
| --- | --- | --- | --- | --- |
| Chat, by usage | DeepSeek V4.1 Flash, GLM 5.3 Flash and others | Depends on the host | GLM 5.3 Flash $0.15 in / $0.50 out per million tokens | **[own]** [OpenRouter](https://openrouter.ai/collections/roleplay) |
| Chat, uncensored hosts | Venice: GLM 5.3 Flash Uncensored, DeepSeek V4.1 Flash Uncensored | Labelled uncensored | $0.165 / $0.55 and $0.33 / $1.32; GLM-4.6 is $0.43 / $1.75 | **[own]** [Venice](https://docs.venice.ai/overview/pricing) |
| Chat, flat price | NanoGPT, ArliAI, Infermatic | Sold as uncensored, no logs | $9–49 a month | **[own]** [NanoGPT](https://nano-gpt.com/pricing), [ArliAI](https://www.arliai.com/pricing), [Infermatic](https://infermatic.ai/pricing/) |
| Pictures | Illustrious (most used in a Civitai sample); Venice's Lustify SDXL and Qwen Edit Uncensored | Yes on Venice | $0.01 a picture, $0.04 an edit | **[2nd]** [CivArchive](https://civarchive.com/articles/37827/what-civitai-publishes-vs-what-people-actually-use); **[own]** Venice |
| Video | Wan 3.0 hosted; Wan 2.2 is the last open-weight Wan | fal lists "sexually explicit content" as prohibited; Replicate's and Runware's policies are silent beyond illegal content | See section 6 | **[own]** [fal](https://fal.ai/legal/acceptable-use-policy), [Replicate](https://replicate.com/acceptable-use-policy), [Hugging Face](https://huggingface.co/Wan-AI) |
| Voice | Kokoro on Venice; ElevenLabs | ElevenLabs bans listed categories, not all adult content | Kokoro $3.50 per million characters | **[own]** [ElevenLabs](https://elevenlabs.io/use-policy) |

## 4. Payments and regulation

1. **Segpay:** "User uploads are prohibited on AI sites." Its prohibited-content rules cover "AI-generated and
   computer content", including titles and tags: family words (daddy, mommy), non-consent words (asleep, drugged), any
   alcohol or drug reference, weapons, and "teen" without 18+. **[own]**
   ([user content](https://gethelp.segpay.com/docs/Content/ComplianceDocs/UserGeneratedContent.htm),
   [prohibited content](https://gethelp.segpay.com/docs/Content/ComplianceDocs/ProhibitedContent.htm))
2. **CCBill's acceptable use policy (July 2026)** has no AI clause. It requires 2257 compliance and bans incest,
   bestiality and extreme-violence wording. **[own]**
   ([CCBill](https://ccbill.com/cs/client/policies/ccbill/acceptable_use.html))
3. **Stripe** prohibits "any artificial-intelligence generated content" that meets its adult criteria. **[own]**
   ([Stripe](https://stripe.com/legal/restricted-businesses))
4. **Visa:** AI-generated adult content belongs under merchant code 5967; miscoded merchants face enforcement.
   **[2nd]**
   ([LegitScript](https://www.legitscript.com/regulatory-and-card-brand-compliance/adult-escort-and-dating-merchants-are-your-practices-in-line-with-virp-updates/))
5. **California SB 243** is in force with a private right of action. **SB 1119**, signed 2026-09-10, takes effect
   2027-01-01 with most duties from 07-01; one law firm reads it as requiring real age assurance even from operators
   that exclude minors, with self-declaration not expected to qualify. **[2nd]**
   ([ZwillGen](https://www.zwillgen.com/artificial-intelligence/adams-law-california-raises-the-bar-for-child-chatbot-protections/))
6. **GUARD Act** (S.3062) cleared Senate Judiciary on 2026-04-30; it would require age verification on every AI
   companion account. No floor vote found. **[2nd]**
   ([Covington](https://www.globalpolicywatch.com/2026/05/senate-judiciary-committee-advances-guard-act-regulating-minor-use-of-ai/))
7. **States:** 26 have adult-site age-verification laws, usually triggered when a third of the content qualifies.
   **[2nd]**
   ([MultiState](https://multistate.us/insider/2026/4/30/state-childrens-online-safety-laws-expand-beyond-social-media-in-2026))
8. **UK:** Ofcom opened a case on Joi.com in January and closed it in July with no fine once age assurance was added.
   **[own, read through a search summary]**
9. **TAKE IT DOWN Act:** the FTC has enforced it since 2026-05-19: removal within 48 hours. **[own]**
   ([FTC](https://www.ftc.gov/news-events/news/press-releases/2026/05/ftc-begins-enforcing-take-it-down-act))
10. **EU AI Act, Article 50** has applied since 2026-08-02: chatbots must say they are AI and synthetic media must be
    machine-marked; disclosure is lighter for evidently fictional work. **[2nd]**
    ([Article 50](https://artificialintelligenceact.eu/article/50/)) YouTube exempts animated or unrealistic content
    from its disclosure rule. **[own]** ([YouTube](https://support.google.com/youtube/answer/14328491))

This is research, not legal advice. Items 5 to 7 need a lawyer's reading before anything is decided on them.

## 5. Data licensing

**The market.**

- **Reddit's** "other revenue", mostly licensing, was $39M, $43M and $48M in the first three quarters of 2026, about
  5% of revenue. Its two main contracts are reported to be near the end of their terms. **[press] [2nd]**
  ([TNW](https://thenextweb.com/news/reddit-q1-2026-earnings))
- **Unit prices** reported in 2024–25 (no 2026 refresh found): pictures $1–2 each or 2–4¢ in bulk, video $1–4 a
  minute, text about a tenth of a cent a word. **[press]**
  ([The Decoder](https://the-decoder.com/tech-giants-are-on-a-billion-dollar-shopping-spree-for-ai-training-data/))
- **The money moved in 2026** to workplace archives and expert-made data. Brokers pay live companies $100K–$2M; a dead
  startup's archive fetched about $15–25K. **[press]**
  ([MIT Technology Review](https://www.technologyreview.com/2026/10/13/1145755/))

**Where a small seller can list.**

- **Mozilla Data Collective** has taken paid datasets since July 2026: the seller sets the price and keeps all of it;
  the buyer pays 5% on top. **[press]**
  ([HPCwire](https://www.hpcwire.com/off-the-wire/mozilla-data-collective-introduces-compensated-datasets-for-ai-training-data/))
- **Protege** and the others are built for enterprises; terms are unpublished. **Human Native** was bought by
  Cloudflare in January 2026, with no small-seller market found since. **Cloudflare's pay-per-crawl** covers public
  pages only and has no payout data. **[press] [own]**
- **The competition** is made-to-order data with clean rights (Mercor, Surge), with entry contracts around $50–60K.
  **[2nd]**

**What buyers want.**

- **Crowd preference data as a product failed.** Yupp raised $33M, gathered millions of preferences a month, sold to
  labs, and shut on 2026-03-31. **[press]**
  ([TechCrunch](https://techcrunch.com/2026/03/31/yupp-ai-shuts-down-33m-a16z-crypto-chris-dixon))
- **Evaluation as a live service sells.** Arena raised at $1.7B and reports about $100M a year; Vals raised $40M and
  labs pay to be tested; Design Arena (blind votes on visual output) claims $60M a year. **[press]**
  ([TechCrunch](https://techcrunch.com/2026/01/06/lmarena-lands-1-7b-valuation-four-months-after-launching-its-product),
  [TNW](https://thenextweb.com/news/arena-ai-leaderboard-100-million-revenue-evaluation),
  [TechCrunch](https://techcrunch.com/2026/08/03/designarena-creators-raise-7-9-million-to-bring-taste-to-ai-models/))
- **No commercial companion or adult model arena was found.** One public roleplay benchmark reports that model judges
  disagree with real users about half the time, which is the gap human picks would fill. **[2nd] [?]**
  ([RP-Bench](https://github.com/LeviTheWeasel/rp-benchmark))
- **Synthetic roleplay dialogue is worth about nothing:** it is free on Hugging Face and labs can make their own.
  **[?]**

**Legal limits.**

- **Closed models' terms bar training competitors on their output.** Anthropic: may not "access the Services to build
  a competing product or service, including to train competing AI models". OpenAI: may not "use Output to develop
  artificial intelligence models that compete". Gemini API: "You may not use the Services to develop models that
  compete with the Services". **[own]** ([Anthropic](https://www.anthropic.com/legal/commercial-terms),
  [OpenAI](https://openai.com/policies/services-agreement/), [Google](https://aistudio.google.com/docs/terms))
- **Open weights are freer:** Qwen3 is Apache-2.0; DeepSeek-V3 and GLM-4.6 are MIT (model cards not opened); Llama
  allows training on outputs with conditions. **[2nd] [own]** ([Llama](https://www.llama.com/faq/))
- **Copyright:** the US Copyright Office says prompts alone do not make the user an author, and the Supreme Court
  declined the Thaler case in March 2026. A licence over LLM-written dialogue rests on contract and access, not
  ownership. **[own] [?]** ([Copyright Office](https://www.copyright.gov/newsnet/2025/1060.html))
- **California:** "sell" means transfer for "monetary or other valuable consideration"; sensitive information includes
  "sex life or sexual orientation". **[own]**
  ([Civil Code §1798.140](https://california.public.law/codes/civil_code_section_1798.140)) The FTC treats quiet,
  retroactive changes to terms as potentially deceptive, so any sharing must be prospective, explicit and separate.
  **[own]** ([FTC](https://www.ftc.gov/node/82597))

**Cautionary cases.** Replika's €5M Italian fine; Muah.ai's leak of 1.9 million emails with sexual prompts, followed
by extortion; two companion apps exposing 43 million messages; "anonymized" chatbot transcripts sold with names and
medical record numbers in them. **[own] [2nd] [press]**
([EDPB](https://www.edpb.europa.eu/news/ai-the-italian-supervisory-authority-fines-company-behind-chatbot-replika_en),
[Have I Been Pwned](https://haveibeenpwned.com/Breach/Muah),
[Malwarebytes](https://www.malwarebytes.com/blog/news/2025/10/millions-of-very-private-chats-exposed-by-two-ai-companion-apps),
[The Register](https://www.theregister.com/2026/03/03/chatbot_data_harvesting_personal_info/))

**Realistic routes, in order.** **[?]** The dollar figures are estimates, not sourced.

1. Use the data here: pick models per character and rank replies from picks and edits. No new consent needed.
2. A public roleplay and dating benchmark from model-tagged lines, outcomes and blind human picks. Mostly traffic and
   credibility; perhaps low five figures from sponsored or private runs.
3. A live preference arena for companion and adult models. Worth nothing until there are many human voters.
4. An opt-in dataset of open-weight-written lines on Mozilla Data Collective. Hundreds to low thousands of dollars.
5. A clean, consented, model-tagged corpus as an asset in a sale of the company.

Never sell raw adult chat logs.

## 6. Media tech

**Video.** Wan 3.0, which the night videos already use, is first on Artificial Analysis's text-to-video board and
fifteenth on image-to-video. **[2nd]**
([text-to-video](https://artificialanalysis.ai/video/leaderboard/text-to-video),
[image-to-video](https://artificialanalysis.ai/video/leaderboard/image-to-video))

| Model | Longest clip | Price a second | Open weights | Note |
| --- | --- | --- | --- | --- |
| Wan 3.0 | 30 s | fal $0.05 / $0.10 / $0.20 at 480p / 720p / 1080p; Venice $0.065–0.26 | No (open Wan stops at 2.2) | Up to 10 picture, 5 video and 5 audio references. **[own]** ([fal](https://fal.ai/wan-3), [Venice](https://docs.venice.ai/welcome/pricing)) |
| Seedance 2.5 | 30 s | about $0.47 at 720p | No | Second on image-to-video. **[own]** ([fal](https://fal.ai/learn/devs/seedance-2-5-vs-seedance-2-0)) |
| Kling 4.0 | 30 s | $0.157 at 720p; Flash $0.094 | No | **[own]** ([Kling](https://kling.ai/document-api/pricing/base/video.md)) |
| MiniMax H3 | 15 s | $0.08 direct; a Venice variant at $0.035–0.048 | Yes, with a licence that excludes the US unless you apply | **[own] [press]** ([model card](https://huggingface.co/MiniMaxAI/MiniMax-H3), [The Batch](https://www.deeplearning.ai/the-batch/minimaxs-state-of-the-art-video-model-is-only-minimally-open)) |
| Pika H3 Flex | 15 s | about $0.035 | Yes | One place above Wan 3.0 on image-to-video. **[2nd]** |
| Grok Imagine Video 1.5 Lite | not stated | $0.02 | No | **[own]** ([xAI](https://docs.x.ai/developers/models/grok-imagine-video-1.5-lite)) |
| LTX-2.5 | 20 s | $0.09–0.12 | Yes, free under $10M of revenue | Ranks in the thirties. **[press]** ([VentureBeat](https://venturebeat.com/ai/ltx-2-5-can-generate-a-10-second-ai-video-from-an-image-in-just-6-8-seconds-on-nvidia-superchips-and-its-open-weights/)) |
| Veo 3.1 | 8 s | $0.05–0.40 | No | Now thirtieth; no Veo 4 found. |

- **One call now makes a 30-second scene.** Wan 3.0 takes a multi-shot storyboard (4–6 seconds a shot, timestamped)
  with spoken dialogue, ambience and music, and reference audio to set a character's voice. Lines are assigned to
  speakers in the prompt text; no independent test of two-speaker accuracy was found. A 30-second scene is $1.50 at
  480p or $3.00 at 720p on fal. **[own]**
  ([Alibaba's guide](https://help.aliyun.com/en/model-studio/wan3-video-generation-guide))
- **Adult video:** Venice's guide says default variants may refuse a request, and names Wan 2.7 Enhanced
  ($0.13–0.20 a second) as the variant meant for uncensored output. **[own]**
  ([Venice](https://docs.venice.ai/guides/media/video-generation))

**Pictures that stay consistent.** Each of these takes up to ten reference pictures. None publishes a consistency
measure, so it needs our own test.

| Model | Price a picture | Open weights | Adult |
| --- | --- | --- | --- |
| Nano Banana 2.1 | $0.034 | No | No **[?]** |
| Seedream 5.5 edit | $0.03 plus $0.012 per input picture | No | Safety checker off only with account authorization **[own]** ([fal](https://fal.ai/models/bytedance/seedream/v5.5/edit/llms.txt)) |
| FLUX 3 Image Klein | $0.009 | Yes, free commercial use under $5M of revenue | Unknown **[press]** |
| Qwen-Image-2.1 / Qwen Edit Uncensored on Venice | $0.02–0.04 | Yes (research licence; check commercial terms) | The Venice variant is labelled uncensored **[own]** |

Cloudflare Workers AI hosts flux-2-klein, priced in its free daily allowance. **[own]**
([Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/))

**Real-time faces.** Nothing is near 3¢ a minute: LemonSlice advertises "as low as $0.048" with $0.22 overage on its
starter plan; HeyGen's cheapest tier is about $0.10; Decart's real-time video is $1.20 a minute. Runpod's serverless
prices rose three times since September. World models have no API. **[own] [2nd]**
([LemonSlice](https://lemonslice.com/pricing))

**Voice.** On Artificial Analysis's speech board Kokoro sits far below the leaders. Cheap current options: Speechify
Simba 3.5 at $6.58 per million characters, and Gemini's Flash-Lite speech at roughly 1¢ a minute. Aura-2 is listed at
$30 per million characters. **[2nd] [own]**
([speech board](https://artificialanalysis.ai/text-to-speech/leaderboard),
[Gemini pricing](https://aistudio.google.com/docs/pricing))

**Writing.** Open-weight models at $0.05–0.15 in and about $0.50 out per million tokens (GLM 5.3 Flash, DeepSeek V4.1
Flash, Qwen3.8 Flash) matter twice: for cost, and because lines they write can be licensed later. Gemini's pricing
page showed its newest Flash doubling in price on 2027-01-01; re-check before relying on it. **[own]**
([OpenRouter](https://openrouter.ai/api/v1/models))

**What we're missing, ranked.**

| # | Upgrade | Replaces | Gain | Price | Adult | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Wan 3.0 one-call scene with picture and voice references | Four shots, a lip-sync pass and stitching | Lip-sync and continuity across cuts in one pass | Same per-second rate | Unverified | Medium |
| 2 | GLM 5.3 Flash Uncensored on Venice | GLM-4.6 | A newer generation at about a third of the price | $0.165 / $0.55 | Yes (labelled) | Low; rerun the quality sim |
| 3 | A ten-reference edit model for scene stills | Portrait plus both-in-frame | Outfit and room carried as references | 1–5¢ | Venice Qwen Edit yes; others no or unknown | Medium |
| 4 | A cheap clip tier (Grok 1.5 Lite, Pika H3 Flex) | Wan 3.0 for daily social cuts | Two to five times cheaper, with sound | $0.02–0.05 a second | Unknown | Low |
| 5 | Simba 3.5 or Gemini Flash-Lite speech | Kokoro for clips | A large jump in ranking | $6.58 per million characters, or about 1¢ a minute | Unknown / no | Low |
| 6 | Wan 2.7 Enhanced on Venice | Adult video that gets refused | The vendor's named uncensored path | $0.13–0.20 a second | Yes | Low |
| 7 | flux-2-klein on Workers AI with references | The free show-scene model | Reference editing at no cost | Free allowance | No **[?]** | Low |

**Not worth it yet:** Seedance 2.5 and Kling 4.0 at two to nine times Wan's price; Veo 3.1; every real-time face;
self-hosting H3 or LTX-2.5; ElevenLabs v4 at $40–80 per million characters; world models.

## What could not be verified

- **Shows:** Showrunner's 2026 usage; Fruit Love Island's total views (about 300 million is secondary reporting) and
  earnings; Neuro-sama's revenue; usage of Tinder's and Meta's AI features. AI-microdrama cost and retention figures
  are company claims.
- **Companions:** Kindroid's official log returned 404, so its items are second-hand. The Talkie removal and the Grok
  companion retirement each rest on one weak source. The New York attorney general says Character.AI has "over 20
  million" monthly users, against 12 million in the filing summary. No companion-specific day-30 retention or
  conversion benchmarks were found, and no SB 243 enforcement.
- **Adult:** nothing found for CrushOn, Xoul, Dopple, FlowGPT, Sakura, Muah, Nectar, Kupid, Soulkyn, Lovescape, DreamGF
  or GirlfriendGPT in this window. Traffic figures are weak secondary numbers. Not found anywhere: creator payout
  terms, which processors named sites use, the crypto share, a Mastercard rule specific to AI, and Venice's adult
  policy for Wan 3.0.
- **Data:** Reddit's filing wording and the Google figure are secondary. No 2026 price index, no lab request or price
  for roleplay or companion data, and no terms for Defined.ai, Datarade, Protege, Kaggle or Hugging Face.
- **Media:** adult policy for Wan 3.0's storyboard mode, H3, Pika H3 Flex, Grok Lite and FLUX 3 Klein; two-speaker
  lip-sync accuracy on any model; roleplay quality of the cheap writers; the status of Runway, Luma, Midjourney and
  Hunyuan; music, sound effects and upscalers; TikTok's and Meta's labelling rules; California SB 942's dates.
- Forbes, Quartz, Axios, 404 Media, congress.gov and several vendor pages refused automated reading.
