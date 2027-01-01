# After dark: the adult season (admin only)

> **Status (checked against the code, 2027-01-01):** mostly shipped. What this plan calls built is in the code, much
> of it changed since, and so are the subscription gate, the age check, billing for three card processors and its own
> host (`lib/adult/`).
> Not on or not built: no card processor's settings are in `.do/show.yaml` or `.do/app.yaml`, so nobody can pay yet; the
> public door and the free taste default to admins only (`lib/adult/rollout.ts`); Hive's CSAM classifier is not added
> (`lib/adult/check.ts`).
>
> This PRD is the plan as written on 2026-10-18, kept below with a dated note where the code has since moved. What is
> true now:
> - **Who may use it** (`lib/adult/entitlement.ts` `canAfterDark`): an admin, or a signed-in account with an active
>   subscription (or a cancelled one with paid time left) and a passed age check. Passes go through the same check: a
>   processor's reviewer, an invited beta month (`lib/adult/invites.ts`) and a free 48-hour taste of scenes only
>   (`lib/adult/taste.ts`). Somebody who has said they're under 18 is refused first, an admin too (#3041).
> - **Who is in the scenes** (`lib/adult/characters.ts`): every house character (#1974, 2026-11-21; this season's only
>   before), the show's own agent cast once its checks pass, and the characters a person has switched on themselves.
>   Never another person's character. Any art style since 2026-11-30 (#2351); anime and 2.5D were kept out before.
> - **The scene model** defaults to `deepseek/deepseek-chat-v3.1` (`lib/adult/settings.ts` `DEFAULT_TEXT_MODEL`), and an
>   admin can change it on `/admin/after-dark/settings`.
> - **It is served on its own host**, `ad.botchelor.com`: a second DigitalOcean app of the same code with
>   `AFTER_DARK_ONLY=1` (`lib/after-dark-host.ts`, `.do/app.yaml`, [after-dark-hosting.md](../after-dark-hosting.md)).
> - **Payments:** a subscription and token packs on CCBill, Segpay or Verotel (`lib/adult/billing.ts`,
>   `app/api/after-dark/billing/<processor>`), never Stripe. A processor is on only when all its settings are set
>   (`configuredProcessors`), and none of `CCBILL_*`, `SEGPAY_*` or `VEROTEL_*` is in either spec.
> - **Regions** (`lib/jurisdiction.ts` `afterDarkAccess`): blocked, text only or open by the place a visitor connects
>   from, read from Cloudflare's headers (`GEO_HEADERS=cloudflare` in `.do/show.yaml`, `lib/place.ts`). A passed Didit
>   age check (`lib/adult/age-check.ts`; its three settings are in both specs) opens the UK, Australia and Brazil
>   (`VERIFY_OPENS`).
> - **What crosses to the show:** one PG note for a pair ("they spent the night together", `lib/adult/memory.ts`
>   `rememberAfterDark`). After Dark's own memory is a walled room for each viewer (`lib/adult/episodes.ts`, #2455).
> - **Built since 2026-11-17:** Step in (`lib/adult/step-in.ts`, behind the `companion` rollout piece), a roleplay
>   that runs the whole night (#2429), a night as one film (#2432) and a simpler theater (#2869), among others in
>   [ROADMAP.md](../../ROADMAP.md).
> - **Not read for this check:** the rollout pieces' live values. They are in the database (`adult_settings.rollout`),
>   not in the code or a spec.
>
> The current detail is in [docs/after-dark.md](../after-dark.md).

David's call (2026-10-18). This season's house cast, played without the show's content limits, in private. It is for
the admin's own use, and it might become a paid season one day. Nobody's own characters take part.

## The lines that never move

- **Nobody under 18.** No minors, no "young-looking", no ages under 18 mentioned in passing, and no steer that makes
  someone younger (`checkAdultText` in `lib/safety.ts`, which is stricter on age than the show).
- **No real, identifiable people**, in text or in images.
- **No family or step-family, no teacher and student, no school settings, no age-play** (David, 2026-10-22), in any
  steer, whisper, line, place or scenario (`checkAdultText`'s `excludedTheme` in `lib/safety.ts`). Everything between
  them is consensual: either can stop, and the viewer's hard nos are never crossed (`lib/adult/limits.ts`).

Everything else between the fictional adults is allowed. Every line the model writes and every steer goes through
the check. A line that fails is dropped, and the admin is told how many.

## Where it runs (built)

**Two ways in.** Either way it's for a signed, signed-in admin session only. An old unsigned `bz_uid` cookie never
opens it, and everyone else gets a 404, so the pages don't reveal that they exist.
- **On the site (M2):** an admin turns it on at `/admin/after-dark/settings` and saves an OpenRouter key.
  - Text runs on OpenRouter (default `mistralai/mistral-large`, changeable).
  - Pictures and clips run on fal.ai (`fal-ai/flux/dev`, `fal-ai/wan-i2v` by default) with fal's own safety checker
    off. Our two lines still apply to every prompt.
  - Keys are sealed like BYOK keys (`sealSecret` in `lib/keys.ts`) and only their last four are shown again. Set a
    spend limit with each provider when you create the key.
- **Locally:** run with `ADULT_MODE=1`. With no OpenRouter key saved, text runs on Ollama on your Mac
  (`dolphin-mistral`, or `ADULT_LLM_BASE_URL` / `ADULT_LLM_MODEL`). This mode never switches on through the flag on
  Vercel.
- _Checked 2027-01-01:_ it opens for whoever `canAfterDark` lets in, not only an admin (the status above). The text
  default is `deepseek/deepseek-chat-v3.1` and the fal picture default is `fal-ai/lora` (`lib/adult/settings.ts`). The
  local mode switches on through the flag on no deployment, Vercel or not (`lib/adult/mode.ts`).

**Who's in:**
- this season's house cast, always;
- any of the admin's own characters they switch on, and the house characters those characters date;
- never another person's character (`lib/adult/characters.ts`).
- _Checked 2027-01-01:_ every house character is always in (#1974), so is the show's own agent cast once its checks
  pass (`lib/adult/agent-cast.ts`), and each person switches on their own characters.

**Kept apart:** `adult_scenes`, `adult_images` (bytes served only by `/api/admin/after-dark/media/[id]`, `private,
no-store`), `adult_characters`, `adult_settings` and `adult_access_requests`. Nothing is written to episodes, texts,
memory, the graph, the feed, search or the sitemap. A test checks this.
_Checked 2027-01-01:_ one thing does cross now: a PG note for the pair goes into the show's memory
(`lib/adult/memory.ts` `rememberAfterDark`; [cross-mode-memory.md](cross-mode-memory.md), #2189). New pictures and
clips are kept in Bunny's storage while the `MEDIA_BUNNY_*` settings are there, as they are in both specs
(`lib/object-store.ts`, [after-dark-hosting.md](../after-dark-hosting.md)).

**MCP:**
- **The admin's own agents:** send `x-frontier-key` and they get `after_dark_pairs`, `after_dark_scene`,
  `after_dark_write` and `after_dark_switch`.
- **Every other agent:** those tools aren't listed, and calling one returns "unknown tool". The only after-dark tool
  they see is `request_after_dark`. It records the request, notifies every admin and lists it on the settings page.
  Nothing opens for that agent.
- _Checked 2027-01-01:_ the admin's tools have grown (`lib/adult/mcp.ts`: `after_dark_set_scene`,
  `after_dark_picture`, `after_dark_settings`, `after_dark_baseline` and `after_dark_reel` as well), and
  `request_after_dark` left the public list in MCP 2.1.0 (`lib/mcp/changelog.ts`): it is still callable by name.

**Run it locally:**
1. `ollama serve`
2. `ADULT_MODE=1 npm run dev`
3. Sign in, claim admin on `/admin`, and open `/admin/after-dark`.

## How a scene works (built)

1. Pick two of the characters who are in.
2. The scene picks up from their latest date, or starts as they meet.
3. **Write the next lines** writes 6 lines at a time in each character's voice. You can steer it, or **Start over**.
4. Each reply also says whether the scene has turned explicit, and whether a picture was asked for and agreed to.

**Pace and place (David, 2026-10-18: "they jump straight into sexual action", "at a cafe… not the right scenario").**
- Each scene keeps where the two of them are now (`place`) and how far it's gone (`stage`). The stages are talking and flirting, tension, kissing, undressing, then sex (`lib/adult/stages.ts`).
- Unless steered, a stage lasts at least 12 lines (two steps), and then the prompt tells the model to move it on one stage. The server enforces this (`stage_from`), so a model that rushes ahead doesn't move the stage on. A steer can jump. The scene opens where the date ended, and they don't leave in the first lines.
- In a public place they flirt and at most kiss. Going further means they leave for somewhere private, and the lines show it.
- The page shows "Now: <place>. So far: <stage>."
- Why the last picture didn't come stays on the scene and shows in the gallery until a picture comes through.

## Pictures and clips (built, on fal.ai)

- **One baseline explicit picture per character**, made the first time a scene turns explicit, and reused after that.
- **A new picture only when the story asks:** one character asks the other for one and the other agrees, in the lines
  just written.
- **A gallery per pair.** "Make it move" turns a picture into a clip on fal's queue; the page polls until it's ready.
- Picture prompts are built from the characters' own sheets. They always say the people are adults, and they go
  through the two lines before anything is generated.

**What fal can't promise:** the check runs on our prompts, not on fal's output. Nothing in our prompts can ask for
anyone under 18, and the characters are adults on their sheets. Checking the output image itself would be an extra
step later. (Built: "The output check" below, `lib/adult/check.ts`.)

**Where explicit pictures are made (2026-10-19).** fal's acceptable use policy bans sexually explicit output, and its
request checker refuses it (422 `content_policy_violation`), so the setting `image_provider` sends pictures to Venice.
- **The call:** Venice's `/image/generate` with `safe_mode: false` and the model `lustify-v8`, a photoreal SDXL fine-tune that Venice tags as its most uncensored, at $0.01 a picture.
- **The check:** Venice returns the bytes rather than a link. Hive checks those bytes (`media_base64`, plus a data URI for the vision model) before anything is stored.
- **Clips:** they stay on fal, from fal pictures only. _Checked 2027-01-01:_ a night's video is made on Venice from a
  keyframe of both of them, with Replicate as the backup (`lib/adult/reels.ts`, `lib/adult/replicate.ts`).
- **Open question:** Venice's API docs offer adult images to every API user, but its terms of service hedge on this. Confirm with Venice before anyone but the admin uses it.

## The output check (built, Hive)

No picture or clip is stored or served until the file fal returned passes Hive's checks (`lib/adult/check.ts`), on
one V3 secret key from Hive's Service API Keys page. A fail is discarded, never stored, and only its reason is logged
in `adult_rejections`.
1. **`hive/visual-moderation`** ($3 per 1,000 images): refuse if `yes_child_present` scores 0.05 or more on any frame.
2. **`hive/vision-language-model`**, on pictures: asked whether everyone shown is clearly 18 or older; anything but
   a plain `ADULTS` (`MINOR`, `UNSURE`, nobody visible, an unreadable answer) is a refusal. Hive's face-age
   (Demographics) model is Enterprise only on the V3 portal, so the VLM stands in for it. A clip is made from a
   picture that already passed both, and its frames go through moderation again.

It fails closed: a missing key, a Hive error or an unreadable reply all count as a refusal. Pictures stay off until
the Hive key is saved in settings.

_Checked 2027-01-01:_ a picture can be sent to a configured alternative to Hive instead (`lib/adult/moderation.ts`); a
video is always checked by Hive.

## Who it opens for (built)

- **`canAfterDark`** (`lib/adult/entitlement.ts`) is checked on every page, route and generation.
  - An admin always gets in.
  - Anyone else needs a signed-in account with an active subscription and a passed age check (`adult_entitlements`).
  - A lapsed subscription, or a period that has ended, closes it again.
  - Nothing writes those rows yet, so today it's admin-only. _Checked 2027-01-01:_ three things write them now: a
    processor's postback (`lib/adult/billing.ts` `applyBillingEvent`), an invited beta month (`lib/adult/invites.ts`)
    and the free taste (`lib/adult/taste.ts`). No processor's settings are in either spec, so nobody can subscribe yet.
- **Switches are per person** (`adult_switches`). Each person switches in their own characters and the house
  characters they bring along, never anyone else's. One person's switches never change another person's after dark.
- **Margin guard** (`adult_usage`): monthly caps on scene steps, pictures and clips per person. The defaults are 300,
  30 and 5, stored in `adult_settings`. Admins aren't capped. _Checked 2027-01-01:_ the defaults are 300, 60 and 5
  now, with caps for voiced lines, Step in and the Studio beside them (`lib/adult/usage.ts` `DEFAULT_CAPS`).
- **The mode:** the pages live at `/after-dark` with their own night look and a 🌙 badge. A 🌙 After Dark link appears
  in the nav and an After Dark card in Account, only for someone it's open to. Settings stay at
  `/admin/after-dark/settings`, admin only.

## Before anyone but the admin uses it

The full reasoning is in `docs/after-dark.md`. Everything below is needed, and everything except the last item needs
David to sign up, pay or decide.

1. **An adult payment processor** (CCBill or Segpay, never Stripe). Its webhook writes `adult_entitlements`
   (status and period end). Then add the "Subscribe to unlock" row in Account.
2. **An age-verification provider** (Yoti, Persona or Veriff) in the subscribe flow. It writes `age_verified_at`
   only; the ID is never stored.
3. **Hive's CSAM classifier** (built with Thorn), Enterprise only, as a third check on every image, alongside the two
   self-serve checks. Demographics (face age) is Enterprise too, and is worth adding then as well.
4. **Hosting:** confirm with Vercel (registration@vercel.com) and move explicit image storage to adult-permissive
   storage. Right now it's bytes in Neon, served through Vercel to the admin only.
5. **Model terms:** confirm the text provider (Venice, for `dolphin-mistral-24b-venice-edition`) and the image and
   clip models allow adult content. Swap `fal-ai/flux/dev`, which is Stability-based and doesn't allow it.
6. **Legal:** counsel on the state-by-state age-verification rules, plus terms and a privacy update for the adult tier.
7. **Product, which we can build:** the subscribe flow and processor webhook, the "Subscribe to unlock" row, an
   age-check expiry, per-subscriber cost reporting, and moderation and reporting for subscribers' scenes.

_Checked 2027-01-01, item by item:_

1. Built, not live. Billing is written for CCBill, Segpay and Verotel (`lib/adult/billing-ccbill.ts`,
   `billing-segpay.ts`, `billing-verotel.ts`; postbacks at `app/api/after-dark/billing/<processor>`), with the
   subscribe page (`app/after-dark/subscribe`) and a link to it in Account (`app/account/page.tsx`). No processor's
   settings are in either spec.
2. Built with Didit, not Yoti, Persona or Veriff (`lib/adult/age-check.ts`): it keeps passed or not, the method, when
   and the country, never an ID. Its settings are in both specs. A pass opens the UK, Australia and Brazil; everywhere
   else that is open, subscribing records an 18+ self-declaration (`lib/adult/billing.ts` `recordSelfDeclaration`).
3. Not built: `lib/adult/check.ts` still says Hive's CSAM classifier is to be added.
4. Done. After Dark has its own DigitalOcean app (`.do/app.yaml`), and its media is in Bunny's storage
   (`lib/object-store.ts`, [after-dark-hosting.md](../after-dark-hosting.md)).
5. `fal-ai/flux/dev` is swapped: fal's default is `fal-ai/lora`, and the `image_provider` setting can send pictures
   to Venice instead (`lib/adult/settings.ts`). What each provider's terms say is in
   [after-dark-legal-review.md](../after-dark-legal-review.md).
6. The rules by place are in the code (`lib/jurisdiction.ts`), and the review is
   [after-dark-legal-review.md](../after-dark-legal-review.md). Whether counsel has signed it off is not something
   the code shows.
7. Built: the subscribe flow and the postbacks, an age pass that ends after 365 days (`AGE_PASS_DAYS`), and a report
   link on a night and a Short (`app/after-dark/ReportLink.tsx`). Per-subscriber cost reporting was not found.

## If it ever becomes a paid public season

This is a separate project:
- age verification that actually checks (UK Online Safety Act, several US states);
- an adult-friendly payment processor, not Stripe;
- moderation and reporting;
- terms;
- probably its own domain and brand, so botchelor.com's search standing and payments stay safe.

_Checked 2027-01-01:_ this became the work in the list above. It has its own host, `ad.botchelor.com`, under the same
name (`lib/after-dark-host.ts`).
