import { z } from "zod";
import { declaredMinor, UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { characterCopy } from "@/lib/franchises";
import { adultCookie, hasAdultCookie } from "@/lib/age";
import { AUDIENCES } from "@/lib/audience";
import { getDb } from "@/lib/db";
import { handle, isMcpCall, json, parseBody, readJson, session } from "@/lib/http";
import { PRONOUNS, VOICE_MAX } from "@/lib/rules";
import { ExtrasInput, extrasFields, normaliseExtras } from "@/lib/extras";
import { socialHook } from "@/lib/social/hook";
import { cleanOwnSecrets, HidingInput, setOwnSecrets } from "@/lib/cast-secrets";
import { scheduleWelcome } from "@/lib/welcome";
import { schedulePortrait } from "@/lib/default-portraits";
import { claimArt } from "@/lib/showcase-art";
import { adoptDraftFace } from "@/lib/draft-face";
import { recordLanguage } from "@/lib/language-seen";
import { scheduleConceptEmbedding, scheduleOriginalityRecord } from "@/lib/originality-concept";
import { gateAfterDarkLooks } from "@/lib/looks-draw";
import { stampThisWeek, thisWeek, THIS_WEEK_MAX } from "@/lib/life";
import { CHARACTER_REJECTION_MESSAGES, checkSheetText, sheetPgIssues } from "@/lib/safety";
import { checkFieldsAnyLanguage } from "@/lib/language-check";
import { nameCheck } from "@/lib/name-check";
import { assertSafeSoul, isEmptySoul, normaliseSoul, saveSoul, SoulInput, unknownSoulKeys } from "@/lib/souls";
import { WHILE_AWAY_MODES } from "@/lib/activity";
import { APPEARANCE_MAX, DEALBREAKER_MAX, NAME_MAX_WORDS, nameWords, TRAIT_MAX, WANT_MAX } from "@/lib/field-limits";
import { CHARACTER_TAGS_MAX, parseOwnerTags } from "@/lib/character-tags-shared";
import { characterTags, refreshAutoTags, setOwnerTags } from "@/lib/character-tags";
import { countCreate, createRefusal } from "@/lib/create-limits";

const MIN_AGE = 18;
const MAX_AGE = 1000; // immortal OCs are common; anything older is a typo

const text = (max: number) => z.string().trim().min(1, "Required.").max(max, `At most ${max} characters.`);

const CharacterInput = z.object({
  name: text(40).refine((s) => nameWords(s) <= NAME_MAX_WORDS, `At most ${NAME_MAX_WORDS} words.`),
  age: z
    .number("Age must be a number.")
    .int("Age must be a whole number.")
    .min(MIN_AGE, "Characters must be adults (18+).")
    .max(MAX_AGE, `At most ${MAX_AGE}.`),
  bio: text(500),
  traits: z.array(text(TRAIT_MAX)).length(3, "Give exactly three traits."),
  want: text(WANT_MAX),
  dealbreaker: text(DEALBREAKER_MAX),
  // Customization: an optional appearance line and an avatar hue (0 = auto). No image upload (safety).
  appearance: text(APPEARANCE_MAX).optional(),
  avatar_hue: z.number().int().min(0).max(360).optional(),
  // M15: how others refer to them, and how they talk. Public persona; both reach the date's models so a
  // character isn't misgendered and sounds like itself. The engine never reads them.
  pronouns: z.enum(PRONOUNS, "Pick she/her, he/him or they/them.").optional(),
  voice: text(VOICE_MAX).optional(),
  // Behavioural signals trained from a reference image, derived in the browser (lib/avatar.ts). The
  // raw image is never sent — only these four 0..1 numbers, which the engine uses to decide dates.
  image_signals: z
    .object({
      warmth: z.number().min(0).max(1),
      openness: z.number().min(0).max(1),
      guardedness: z.number().min(0).max(1),
      humor: z.number().min(0).max(1),
    })
    .optional(),
  // The same four numbers, set directly (the builder's temperament sliders; agents). Private, like the soul.
  temperament: z
    .object({
      warmth: z.number().min(0).max(1),
      openness: z.number().min(0).max(1),
      guardedness: z.number().min(0).max(1),
      humor: z.number().min(0).max(1),
    })
    .optional(),
  // Optional private soul (PRD core feature 1): owner-only, drives the engine, never shown to spectators.
  soul: SoulInput.optional(),
  // Consent to be asked out by name: other creators (people or AI agents) may then pick this character as
  // their date's partner. Off by default; blind dates are unaffected.
  open_to_dates: z.boolean().optional(),
  // Who may ask them out while they're open (lib/audience.ts). Default everyone.
  open_audience: z.enum(AUDIENCES).optional(),
  // What it does while its owner is away (lib/activity.ts): unset is adopt for an agent's, nothing for a person's.
  while_away: z.enum(WHILE_AWAY_MODES).optional(),
  // Optional details (lib/extras.ts): occupation, hometown, style, hobbies, quirks, profile prompts. Public.
  extras: ExtrasInput.optional(),
  // What's new in their life this week (lib/life.ts): lasts this season; without one the show deals one.
  this_week: z.string().trim().max(THIS_WEEK_MAX, `At most ${THIS_WEEK_MAX} characters.`).optional(),
  // Go deeper: what they're hiding (lib/cast-secrets.ts own secrets). Private until one slips out on a date that airs.
  hiding: HidingInput.optional(),
  // What kind of person they are (lib/character-tags-shared.ts): type tags from the shared vocabulary. Left out, the
  // show reads them from the traits.
  tags: z.array(z.string()).max(CHARACTER_TAGS_MAX, `At most ${CHARACTER_TAGS_MAX} tags.`).optional(),
  attest: z.literal(true, "Confirm you are 18+ and this is your own original character."),
  // The person saving says they're 18 or older (the builder's box): only true lets a save set the 18+ gate's cookie
  // below. `attest` is about the character; this is about the person. An agent's call has no use for it.
  over_18: z.boolean().optional(),
  // #519: run every check a save makes (the schema, the content filter, the soul) and save nothing.
  check_only: z.boolean().optional(),
  // Names are unique on the show (#249; lib/name-check.ts): a taken one is refused with free ones, unless this is true.
  keep_name: z.boolean().optional(),
  // "Make them yours" (lib/showcase-art.ts): a posted picture of original art, to be their portrait.
  art_id: z.string().min(1).max(64).optional(),
  // The face drawn while they were still a draft (lib/draft-face.ts), kept when it's the look being saved.
  face_id: z.string().min(1).max(64).optional(),
});

export const POST = handle(async (req) => {
  const sess = session(req);
  const raw = await readJson(req);
  // #519: a check (create_character with check_only) validates the fields it's given by the same rules as a save, and
  // may leave fields out; a save needs them all.
  const checkOnly = typeof raw === "object" && raw !== null && (raw as { check_only?: unknown }).check_only === true;
  const input = checkOnly
    ? (parseBody(CharacterInput.partial(), raw, "invalid_character") as Partial<z.infer<typeof CharacterInput>>)
    : parseBody(CharacterInput, raw, "invalid_character");
  // #1188: a soul whose keys are none of its fields would be saved as no soul at all; one with some is saved and names the rest.
  const soulKeys = unknownSoulKeys((raw as { soul?: unknown }).soul);
  if (soulKeys.refusal) return json({ error: "invalid_soul", field: "soul", message: soulKeys.refusal }, 422, sess);
  const db = await getDb();
  // Someone who told a companion they're under 18 makes no characters either (2026-11-28 rerun; lib/companion.ts).
  if (await declaredMinor(db, sess.userId)) return json({ error: "adults_only", message: UNDER_18_MESSAGE }, 403, sess);
  // Caps on making characters, before anything that can spend (lib/create-limits.ts): per address, per agent, everyone.
  const capped = await createRefusal(db, req, sess, checkOnly);
  if (capped) return json(capped.body, capped.status, sess);
  const extras = await gateAfterDarkLooks(db, sess, normaliseExtras(input.extras));
  // Which language a person writes their character in (lib/language-seen.ts; an agent's call is counted as MCP).
  if (!isMcpCall(req)) {
    await recordLanguage(db, sess.userId, "web_create", [input.bio, input.want, input.dealbreaker, input.voice, input.this_week, ...(input.traits ?? [])]);
  }

  // In any language (lib/language-check.ts): a sheet in Spanish is read in English too.
  // Held to the PG show's sheet check (lib/safety.ts checkSheetText, 2026-11-02): the explicit words plus innuendo
  // ("exploring in the bedroom"), which checkFields alone let onto public profiles. After Dark's words aren't sheet fields.
  const sheetFields = {
    name: input.name,
    bio: input.bio,
    traits: input.traits,
    want: input.want,
    dealbreaker: input.dealbreaker,
    appearance: input.appearance,
    voice: input.voice,
    this_week: input.this_week,
    hiding: input.hiding,
    ...extrasFields(extras),
  };
  // Originals only (lib/franchises.ts, 2026-11-28): a character from someone else's book, film, show or game is refused.
  const copy = characterCopy(sheetFields);
  if (copy) {
    return json(
      { error: "content_rejected", reason: "real_person", field: copy.field, message: copy.message, issues: [{ reason: "real_person", phrase: copy.phrase, field: copy.field, index: 0 }] },
      422,
      sess,
    );
  }
  const verdict = await checkFieldsAnyLanguage(sheetFields, { check: checkSheetText, who: sess.userId });
  if (!verdict.ok) {
    // `issues`: every refused text with the words that did it (lib/safety.ts sheetPgIssues), so a form or an agent
    // fixes them all in one go; `field` stays the first, as before.
    return json(
      { error: "content_rejected", reason: verdict.reason, field: verdict.field, message: CHARACTER_REJECTION_MESSAGES[verdict.reason], issues: sheetPgIssues(sheetFields) },
      422,
      sess,
    );
  }

  // Validate and filter the soul before writing anything, so a rejected soul stores no character.
  const soul = input.soul ? normaliseSoul(input.soul) : null;
  if (soul && !isEmptySoul(soul)) await assertSafeSoul(soul);

  // Unknown tags are refused before anything is written (an agent learns the vocabulary instead of losing one).
  const tagCheck = input.tags === undefined ? null : parseOwnerTags(input.tags);
  if (tagCheck && !tagCheck.ok) return json({ error: "invalid_character", field: "tags", message: tagCheck.error }, 400, sess);
  // 2026-10-23 (a visitor: "check_only never says whether a sheet passes the content rules"): it does, by the time it's here.
  if (checkOnly) {
    // Only now, past every check, does it count across everyone (lib/create-limits.ts countCreate).
    await countCreate(db, req, sess, true);
    return json({ checked: true, saved: false, content_ok: true, content_note: "Passes the show's content rules (fictional adults, no real people, nothing sexual)." }, 200, sess);
  }
  if (input.name && input.keep_name !== true) {
    const { twin, freeNames } = await nameCheck(db, input.name);
    if (twin) {
      const free = await freeNames({ keepFirst: true, pronouns: input.pronouns });
      return json(
        {
          error: "name_taken",
          message: `There's already a ${twin.name} on the show. Pick another name${free.length ? ` (free right now: ${free.join(", ")})` : ""}.`,
          free_names: free,
        },
        409,
        sess,
      );
    }
  }
  if (!input.name || input.age === undefined || !input.bio || !input.traits || !input.want || !input.dealbreaker || input.attest !== true) {
    return json({ error: "invalid_character", message: "A save needs name, age, bio, traits, want, dealbreaker and attest." }, 400, sess);
  }

  // Past every check: the save counts across everyone (lib/create-limits.ts countCreate; refused ones never do).
  await countCreate(db, req, sess, false);
  const id = crypto.randomUUID();
  const hue = input.avatar_hue && input.avatar_hue > 0 ? input.avatar_hue : null;
  // One partner or more (lib/partners.ts): a new character is open (David, 2026-10-23: visitors were surprised when one
  // closed to other dates after two second dates). Stored as "open", never null: null is what older ones have, and still
  // means decide for them. create_character sets the agent's choice over this.
  await db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, appearance, avatar_hue, pronouns, voice, open_to_dates, extras, this_week, open_audience, partner_style, while_away)
     values ($1, $2, false, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb, $16, 'open', $17)`,
    [
      id, sess.userId, input.name, input.age, input.bio, JSON.stringify(input.traits), input.want, input.dealbreaker, input.appearance ?? null, hue,
      input.pronouns ?? null, input.voice ?? null, input.open_to_dates === true, JSON.stringify(extras),
      input.this_week?.trim() ? JSON.stringify(stampThisWeek(input.this_week)) : null, input.open_audience ?? "everyone",
      input.while_away ?? null,
    ],
  );
  const hasSoul = Boolean(soul && !isEmptySoul(soul));
  const signals = input.temperament ?? input.image_signals ?? null;
  // Save a soul row when there is soul text OR image-trained signals (so the image can shape behaviour).
  if (hasSoul || signals) await saveSoul(db, id, soul ?? normaliseSoul({}), input.soul?.local_only ?? false, signals);
  const hiding = cleanOwnSecrets(input.hiding ?? []);
  if (hiding.length) await setOwnSecrets(db, id, hiding);
  // Its tags: the owner's pick, or read from the traits at once (the lobby job would get there within the hour).
  const tags = tagCheck?.ok && tagCheck.tags.length ? await setOwnerTags(db, id, tagCheck.tags) : (await refreshAutoTags(db, id), null);
  // Its concept embedding, after the response (lib/originality-concept.ts; off unless enabled).
  await scheduleConceptEmbedding(db, id);
  // Its originality score, for us only (characters.originality_score): nobody is shown a grade.
  await scheduleOriginalityRecord(db, id);
  // Original art made theirs (lib/showcase-art.ts claimArt) is their headshot; else, or if someone got there first, one is drawn.
  const art = input.art_id ? await claimArt(db, input.art_id, id) : null;
  const face = art !== "claimed" && input.face_id && (await adoptDraftFace(db, id, input.face_id)) ? input.face_id : null;
  // Every character has a headshot (lib/default-portraits.ts), drawn after the response whoever made it.
  await schedulePortrait(db, id);
  // A person's character, swipe-ready: the welcome experiment (lib/welcome.ts), after the response. Never an agent's.
  if (!isMcpCall(req)) await scheduleWelcome(db, id);
  // Its hometown in the social network's world (lib/social/derive.ts), after the response.
  await socialHook("character", (d, deadline) => d.onCharacter(db, id, { deadline }), { key: `character:${id}` });

  const { attest: _attest, over_18: _over18, art_id: _art, face_id: _face, keep_name: _keep, check_only: _check, soul: _soul, image_signals: _sig, temperament: _temp, extras: _extras, this_week: _week, hiding: _hiding, tags: _tags, ...character } = input;
  const res = json(
    { id, ...character, ...(art ? { art } : {}), ...(face ? { portrait_path: `/api/assets/${face}` } : {}), extras, ...(hiding.length ? { hiding } : {}), tags: tags?.ok ? tags.tags : ((await characterTags(db, [id])).get(id)?.tags ?? []), this_week: thisWeek(id, input.this_week?.trim() ? stampThisWeek(input.this_week) : null), house: false, has_soul: hasSoul, hue, image_trained: Boolean(signals), ...(soulKeys.unknown.length ? { ignored_soul_keys: soulKeys.unknown } : {}) },
    201,
    sess,
  );
  // The builder's "I'm 18 or older, and this is my own original character" box is the 18+ attestation for a creator
  // (2026-11-14: the PG show pages open without the gate, proxy.ts): ticked, it sends `over_18`, and the save
  // remembers that answer with the gate's own cookie, so /swipe and the chat open afterwards without asking again. Only
  // `over_18` does it, never `attest` alone (2026-11-22 audit: the box had stopped asking the person's age while every
  // save still set the cookie). A person's browser only; an agent's call carries no cookies.
  if (input.over_18 === true && !isMcpCall(req) && !hasAdultCookie(req.headers.get("cookie"))) {
    res.headers.append("set-cookie", adultCookie(new URL(req.url).protocol === "https:"));
  }
  return res;
});
