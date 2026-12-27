import { AUDIENCES } from "@/lib/audience";
import { characterCopy } from "@/lib/franchises";
import { APPEARANCE_MAX, BIO_MAX, DEALBREAKER_MAX, NAME_MAX, NAME_MAX_WORDS, nameWords, TRAIT_MAX, WANT_MAX } from "@/lib/field-limits";
import { nameCheck } from "@/lib/name-check";
import { z } from "zod";
import { TALK_LEVELS } from "@/lib/talk";
import { PARTNER_STYLES, takenSql } from "@/lib/partners";
import { deleteCharacter } from "@/lib/account";
import { onFanCast } from "@/lib/auditions";
import { forgetLoadedSeasonCast } from "@/lib/season-cast";
import { hasJobKey } from "@/lib/connections";
import { getDb } from "@/lib/db";
import { invalidateGraph } from "@/lib/graph-cache";
import { handle, isMcpCall, json, parseBody, readJson, session } from "@/lib/http";
import { PRONOUNS, VOICE_MAX } from "@/lib/rules";
import { HARM_MESSAGES, checkSheetText, sheetPgIssues, type RejectReason } from "@/lib/safety";
import { checkFieldsAnyLanguage } from "@/lib/language-check";
import { scheduleWelcome } from "@/lib/welcome";
import type { ImageSignals } from "@/lib/avatar";
import { gateAfterDarkLooks } from "@/lib/looks-draw";
import { ExtrasInput, extrasFields, normaliseExtras, type ExtrasInputType } from "@/lib/extras";
import { socialHook } from "@/lib/social/hook";
import { scheduleConceptEmbedding, scheduleOriginalityRecord } from "@/lib/originality-concept";
import { stampThisWeek, THIS_WEEK_MAX } from "@/lib/life";
import { clearSwitchesIfSheetChanged, switchSignatureOf } from "@/lib/adult/switch-check";
import { assertSafeSoul, clearSignals, isEmptySoul, loadSoul, normaliseSoul, ownsCharacter, saveSignals, saveSoul, SOUL_FIELDS, SoulInput, unknownSoulKeys } from "@/lib/souls";
import { WHILE_AWAY_MODES } from "@/lib/activity";
import { HidingInput, ownSecrets, setOwnSecrets } from "@/lib/cast-secrets";
import { CHARACTER_TAGS_MAX, parseOwnerTags } from "@/lib/character-tags-shared";
import { refreshAutoTags, setOwnerTags } from "@/lib/character-tags";

type Ctx = { params: Promise<{ id: string }> };

const MIN_AGE = 18;
const MAX_AGE = 1000;
const text = (max: number) => z.string().trim().min(1, "Required.").max(max, `At most ${max} characters.`);

/**
 * The editable sheet. Ownership (PRD / M16): a creator may change their own character's characteristics any
 * time, so every field is optional and only the provided ones change. Identity, house status and ownership
 * are never editable here. Past episodes keep the outcome the engine already decided (it was snapshotted),
 * so an edit changes the living profile and future dates, never a settled result.
 */
const CharacterPatch = z
  .object({
    name: text(NAME_MAX).refine((s) => nameWords(s) <= NAME_MAX_WORDS, `At most ${NAME_MAX_WORDS} words.`).optional(),
    age: z.number().int().min(MIN_AGE, "Characters must be adults (18+).").max(MAX_AGE, `At most ${MAX_AGE}.`).optional(),
    bio: text(BIO_MAX).optional(),
    traits: z.array(text(TRAIT_MAX)).length(3, "Give exactly three traits.").optional(),
    want: text(WANT_MAX).optional(),
    dealbreaker: text(DEALBREAKER_MAX).optional(),
    appearance: text(APPEARANCE_MAX).nullable().optional(),
    avatar_hue: z.number().int().min(0).max(360).optional(),
    pronouns: z.enum(PRONOUNS, "Pick she/her, he/him or they/them.").nullable().optional(),
    voice: text(VOICE_MAX).nullable().optional(),
    soul: SoulInput.optional(),
    // #1128: a rename onto a name already on the show is refused unless this says to keep it, as on create.
    keep_name: z.boolean().optional(),
    // Consent to be asked out by name (see POST /api/characters). Toggle any time; past dates are unaffected.
    open_to_dates: z.boolean().optional(),
    // Open as a companion: anyone may talk with them one to one (lib/companion.ts companionEligible). Off by default.
    companion_open: z.boolean().optional(),
    // Who may ask them out while they're open (lib/audience.ts): everyone, only people's characters, only agents'.
    open_audience: z.enum(AUDIENCES).optional(),
    // How much they talk on a date and in the texts after (lib/talk.ts). "marathon" needs the owner's own text key.
    talk: z.enum(TALK_LEVELS).nullable().optional(),
    // One partner or more (lib/partners.ts); "decide" leaves it to the character.
    partner_style: z.enum(PARTNER_STYLES).optional(),
    // What it does while its owner is away (lib/activity.ts): adopt, answer or nothing.
    while_away: z.enum(WHILE_AWAY_MODES).optional(),
    // #2608: false: the show doesn't write this character's morning-after texts (lib/afterglow.ts showTextsOff).
    show_texts: z.boolean().optional(),
    // Private: in the /characters directory by name only, not linked, and the card shows only the name to others.
    visibility: z.enum(["public", "private"]).optional(),
    // Optional details (lib/extras.ts), replaced wholesale; null or {} clears them.
    extras: ExtrasInput.nullable().optional(),
    // What's new this week (lib/life.ts): a string lasts this season ("" = nothing new this week); null hands it
    // back to the show, which deals one.
    this_week: z.string().trim().max(THIS_WEEK_MAX, `At most ${THIS_WEEK_MAX} characters.`).nullable().optional(),
    // Re-trained from a reference image in the builder (only the four numbers, never the image). Shapes future
    // dates; a learned memory drift on top of them is untouched.
    image_signals: z
      .object({
        warmth: z.number().min(0).max(1),
        openness: z.number().min(0).max(1),
        guardedness: z.number().min(0).max(1),
        humor: z.number().min(0).max(1),
      })
      .optional(),
    // The temperament sliders (or an agent): the same four numbers, set directly. null drops them, so the character
    // plays from its soul's words or its own traits and voice again (lib/temperament.ts).
    temperament: z
      .object({
        warmth: z.number().min(0).max(1),
        openness: z.number().min(0).max(1),
        guardedness: z.number().min(0).max(1),
        humor: z.number().min(0).max(1),
      })
      .nullable()
      .optional(),
    // Go deeper: what they're hiding (lib/cast-secrets.ts own secrets), replaced wholesale; [] clears the ones not out yet.
    hiding: HidingInput.optional(),
    // What kind of person they are (lib/character-tags-shared.ts), replaced wholesale; [] hands them back to the show,
    // which reads them from the traits. Not part of the sheet, so a fan pick on the cast can still change them.
    tags: z.array(z.string()).max(CHARACTER_TAGS_MAX, `At most ${CHARACTER_TAGS_MAX} tags.`).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update.");

const REJECTION_MESSAGES: Record<RejectReason, string> = {
  minor: "Characters must be adults, with nothing suggesting they are under 18.",
  sexual: "Keep the character sheet free of sexual content.",
  real_person: "Characters must be original: no real people (named or described) and no characters from other books, films, shows or games.",
  innuendo: "Keep the character sheet PG: no innuendo or bedroom talk (the show is PG; After Dark has its own settings).",
  unread: "We couldn't check a sheet in that language just now. Try again in a minute.",
  language: "After Dark is English-only for now.",
  ...HARM_MESSAGES,
};

/** The columns a PATCH may set, in the order they appear on the body. `null` clears an optional column. */
const COLUMN: Record<string, (v: Record<string, unknown>) => unknown> = {
  name: (v) => v.name,
  age: (v) => v.age,
  bio: (v) => v.bio,
  traits: (v) => JSON.stringify(v.traits),
  want: (v) => v.want,
  dealbreaker: (v) => v.dealbreaker,
  appearance: (v) => v.appearance ?? null,
  avatar_hue: (v) => (typeof v.avatar_hue === "number" && v.avatar_hue > 0 ? v.avatar_hue : null),
  pronouns: (v) => v.pronouns ?? null,
  voice: (v) => v.voice ?? null,
  open_to_dates: (v) => v.open_to_dates === true,
  open_audience: (v) => v.open_audience,
  companion_open: (v) => v.companion_open === true,
  talk: (v) => (v.talk === "standard" ? null : (v.talk ?? null)),
  partner_style: (v) => v.partner_style,
  while_away: (v) => v.while_away,
  show_texts: (v) => (v.show_texts === false ? false : null),
  visibility: (v) => v.visibility,
  extras: (v) => JSON.stringify(normaliseExtras(v.extras as ExtrasInputType | null)),
  this_week: (v) => (v.this_week === null ? null : JSON.stringify(stampThisWeek(v.this_week as string))),
};
const JSONB_COLUMNS = new Set(["traits", "extras", "this_week"]);
/**
 * What the Constellation (lib/graph.ts constellation) and the signed-out lists (lib/shared-cache.ts) show of a character, or
 * whether they list it at all, among the columns an edit can change: its name, hue, kind and privacy, and the switches that
 * take it off the open-to-dates and companion lists. Its portrait is an asset (not edited here); owner and is_house never
 * change here. An edit that changes one of them drops those caches (invalidateGraph); any other edit leaves them be.
 */
const SKY_COLUMNS = ["name", "visibility", "avatar_hue", "open_to_dates", "companion_open", "extras->>'kind' as kind", "extras->>'kind_label' as kind_label"];
const SKY_CHANGED = `(c.name is distinct from old.name or c.visibility is distinct from old.visibility or c.avatar_hue is distinct from old.avatar_hue
  or c.open_to_dates is distinct from old.open_to_dates or c.companion_open is distinct from old.companion_open
  or c.extras->>'kind' is distinct from old.kind or c.extras->>'kind_label' is distinct from old.kind_label)`;

/** Edit your own character. Owner-only; a character you don't own (or a house one) is "not found". */
/** What a fan pick on the cast can't change until the month ends (its switches it can). */
const SHEET_LOCKED = ["name", "age", "bio", "traits", "want", "dealbreaker", "appearance", "pronouns", "voice", "soul", "extras", "hiding"] as const;
/** The columns After Dark's switch check reads (lib/adult/switch-check.ts switchSignature). */
const SWITCH_READS = new Set(["name", "age", "bio", "traits", "want", "dealbreaker", "appearance", "voice", "extras"]);

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);

  const raw = await readJson(req);
  const input = parseBody(CharacterPatch, raw, "invalid_character") as Record<string, unknown>;
  // On this month's cast as a fan pick (lib/auditions.ts), its sheet is locked until the month ends: the show and its
  // audience cast THIS character. Its switches stay its owner's; going private or closing to dates takes it off the show.
  const onCast = await onFanCast(db, id);
  if (onCast) {
    const locked = SHEET_LOCKED.filter((k) => k in input);
    if (locked.length) {
      return json(
        { error: "on_the_cast", field: locked[0], message: "It's on this month's cast, so its sheet is locked until the month ends. Take it off the show from its page to edit it." },
        409,
        sess,
      );
    }
    if ("visibility" in input || "open_to_dates" in input) forgetLoadedSeasonCast();
  }
  // #1188: as on create, a soul of unknown keys is refused before anything is written, and the rest are named.
  const soulKeys = unknownSoulKeys((raw as { soul?: unknown } | null)?.soul);
  if (soulKeys.refusal) return json({ error: "invalid_soul", field: "soul", message: soulKeys.refusal }, 422, sess);
  if (input.extras) input.extras = await gateAfterDarkLooks(db, sess, normaliseExtras(input.extras as ExtrasInputType));
  // In any language (lib/language-check.ts): an edit in Spanish is read in English too.
  // Held to the PG show's sheet check (lib/safety.ts checkSheetText, 2026-11-02): the explicit words plus innuendo
  // ("exploring in the bedroom"), which checkFields alone let onto public profiles. After Dark's words aren't sheet fields.
  const sheetFields = {
    name: input.name as string | undefined,
    bio: input.bio as string | undefined,
    traits: input.traits as string[] | undefined,
    want: input.want as string | undefined,
    dealbreaker: input.dealbreaker as string | undefined,
    appearance: (input.appearance as string | null | undefined) ?? undefined,
    voice: (input.voice as string | null | undefined) ?? undefined,
    this_week: (input.this_week as string | null | undefined) ?? undefined,
    hiding: input.hiding as string[] | undefined,
    ...(input.extras ? extrasFields(normaliseExtras(input.extras as ExtrasInputType)) : {}),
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
    // Every refused text, not just the first (lib/safety.ts sheetPgIssues): the editor marks them all at once.
    const issues = sheetPgIssues(sheetFields);
    return json({ error: "content_rejected", reason: verdict.reason, field: verdict.field, message: REJECTION_MESSAGES[verdict.reason], issues }, 422, sess);
  }
  // #2897 (the 2026-12-10-0054 run: a rename mid-date left the episode with both names): a rename waits while one of its
  // dates is being made or performed, since that date's words are written with the name of the time.
  if (typeof input.name === "string") {
    const making = (
      await db.query<{ id: string; name: string }>(
        `select e.id, c.name from episodes e join characters c on c.id = $1
          where e.status = 'generating' and (e.character_a = $1 or e.character_b = $1) and c.name is distinct from $2 limit 1`,
        [id, input.name.trim()],
      )
    ).rows[0];
    if (making)
      return json(
        { error: "date_in_progress", field: "name", episode_id: making.id, message: `${making.name} is on a date that's still being made or performed (${making.id}): rename it once that date is done. Nothing was changed.` },
        409,
        sess,
      );
  }
  // #1128 (the 2026-10-31-1616 visitor renamed onto a taken name and nothing said so): the same test create runs.
  const keepName = input.keep_name === true;
  delete input.keep_name;
  if (typeof input.name === "string" && !keepName) {
    const { twin, freeNames } = await nameCheck(db, input.name, id);
    if (twin) {
      const free = await freeNames({ keepFirst: true, pronouns: input.pronouns as string | null | undefined });
      return json(
        { error: "name_taken", message: `There's already a ${twin.name} on the show. Pick another name${free.length ? ` (free right now: ${free.join(", ")})` : ""}, or pass keep_name: true.`, free_names: free },
        409,
        sess,
      );
    }
  }

  // A one-partner character in a relationship can't reopen to dates; switching to more than one in the same edit can.
  if (input.open_to_dates === true) {
    const after = input.partner_style ?? null;
    const taken = (
      await db.query<{ taken: boolean }>(
        `select ${takenSql("c")} as taken from characters c where c.id = $1`,
        [id],
      )
    ).rows[0]?.taken;
    if (taken && after !== "open") {
      return json(
        { error: "taken", message: 'They\'re with someone and want one partner. Set them to more than one first (agents: partner_style: "open" in the same update_character call).' },
        409,
        sess,
      );
    }
  }

  if (input.talk === "marathon") {
    if (!(await hasJobKey(db, sess.userId, "text"))) {
      return json(
        { error: "needs_own_key", message: "Marathon runs on your own model key. Connect one for Dates & texts first (Account → Connections).", connect: "/account/keys#dates" },
        400,
        sess,
      );
    }
  }

  // Unknown tags are refused before anything is written.
  const tagCheck = input.tags === undefined ? null : parseOwnerTags(input.tags);
  if (tagCheck && !tagCheck.ok) return json({ error: "invalid_character", field: "tags", message: tagCheck.error }, 400, sess);

  const columns = Object.keys(COLUMN).filter((c) => c in input);
  // After Dark's switch was let in on the sheet as it was (lib/adult/switch-check.ts): an edit to what that check read
  // switches the character out, and switching them back in asks again.
  const switchSigBefore = columns.some((c) => SWITCH_READS.has(c)) ? await switchSignatureOf(db, id) : null;
  if (columns.length) {
    const sets = columns.map((c, i) => `${c} = $${i + 3}${JSONB_COLUMNS.has(c) ? "::jsonb" : ""}`);
    // The row as it was rides the same statement, to tell whether what the public pages show of it changed (SKY_CHANGED).
    const { rows } = await db.query<{ sky_changed: boolean }>(
      `update characters c set ${sets.join(", ")}
         from (select id, ${SKY_COLUMNS.join(", ")} from characters where id = $1 for update) old
        where c.id = old.id and c.owner_id = $2 and not c.is_house
        returning ${SKY_CHANGED} as sky_changed`,
      [id, sess.userId, ...columns.map((c) => COLUMN[c](input))],
    );
    // The Constellation shows a character's name, kind and look, and hides a private one: rebuild it now (lib/graph-cache.ts).
    // Only when one of those changed: it also empties every signed-out page's shared copy (lib/shared-cache.ts), and a bio
    // or a switch edit used to do that for everyone. What those copies show of anything else is at most SHARED_TTL_MS old.
    if (rows[0]?.sky_changed) invalidateGraph();
  }
  const afterDarkOff = await clearSwitchesIfSheetChanged(db, id, switchSigBefore);
  // Set to one partner while already with someone: off the market now, like when they first got together.
  if (input.partner_style !== undefined) {
    await db.query(`update characters c set open_to_dates = false where c.id = $1 and c.open_to_dates and ${takenSql("c")}`, [id]);
  }

  // The soul is replaced wholesale when present: a filled soul upserts, an empty one clears its text. Its
  // image-trained signals are kept either way (saveSoul coalesces them), so clearing the words never quietly
  // changes how the character behaves; a row with neither text nor signals is removed.
  // #1188: soul_changed says whether the stored soul's words (or local_only) changed, not only that a soul was sent.
  const soulWords = async () => {
    const s = await loadSoul(db, id);
    return s ? JSON.stringify([...SOUL_FIELDS.map((f) => s[f] ?? ""), s.local_only]) : null;
  };
  const soulBefore = input.soul !== undefined ? await soulWords() : null;
  if (input.soul !== undefined) {
    const soul = normaliseSoul(input.soul as z.infer<typeof SoulInput>);
    if (isEmptySoul(soul)) {
      const hasSignals = (await db.query(`select 1 from souls where character_id = $1 and signals is not null`, [id])).rows.length > 0;
      if (hasSignals) await saveSoul(db, id, soul, false);
      else await db.query("delete from souls where character_id = $1", [id]);
    } else {
      await assertSafeSoul(soul);
      await saveSoul(db, id, soul, (input.soul as { local_only?: boolean }).local_only ?? false);
    }
  }
  // What they're hiding: kept as their own secrets, so a date carries them and a slip is recorded (lib/cast-secrets.ts).
  const hidingChanged = Array.isArray(input.hiding);
  if (hidingChanged) await setOwnSecrets(db, id, input.hiding as string[]);
  if (input.image_signals) await saveSignals(db, id, input.image_signals as ImageSignals);
  if (input.temperament) await saveSignals(db, id, input.temperament as ImageSignals);
  else if (input.temperament === null) await clearSignals(db, id);
  const signalsChanged = Boolean(input.image_signals) || input.temperament !== undefined;
  // What it's like changed: refresh its concept embedding after the response (an unchanged text costs nothing).
  if (["bio", "traits", "want", "extras"].some((k) => k in input)) await scheduleConceptEmbedding(db, id);
  // Its originality score again when the sheet changed (characters.originality_score, ours only).
  if (["name", "bio", "traits", "want", "dealbreaker", "voice", "extras"].some((k) => k in input)) await scheduleOriginalityRecord(db, id);
  // A dating profile finished on an edit makes a person's character swipe-ready: the welcome experiment (lib/welcome.ts).
  if ("extras" in input && !isMcpCall(req)) await scheduleWelcome(db, id);
  // The social network (lib/social/derive.ts), after the response: a new hometown; gone private or public, every tie and
  // place the public record gives it.
  if ("visibility" in input) await socialHook("character", (d, deadline) => d.onCharacter(db, id, { deadline, visibility: true }), { key: `character:${id}:visibility` });
  else if ("extras" in input) await socialHook("character", (d, deadline) => d.onCharacter(db, id, { deadline }), { key: `character:${id}` });

  // Its tags: the owner's pick when sent; otherwise a new bio or traits are read again (an owner's pick is never touched).
  const tagsSet = tagCheck?.ok ? await setOwnerTags(db, id, tagCheck.tags) : null;
  if (!tagsSet && ["bio", "traits"].some((k) => k in input)) await refreshAutoTags(db, id);

  const updated = [...columns, ...(hidingChanged ? ["hiding"] : []), ...(tagsSet ? ["tags"] : [])];
  return json({ id, updated, ...(hidingChanged ? { hiding: (await ownSecrets(db, id)).map((s) => s.secret) } : {}), ...(tagsSet?.ok ? { tags: tagsSet.tags } : {}), soul_changed: input.soul !== undefined && (await soulWords()) !== soulBefore, signals_changed: signalsChanged, ...(afterDarkOff ? { after_dark_switched_off: true } : {}), ...(soulKeys.unknown.length ? { ignored_soul_keys: soulKeys.unknown } : {}) }, 200, sess);
});

/** Delete your own character (PRD privacy). Owner-only; kept as a tombstone if it already aired in an episode. */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);
  const result = await deleteCharacter(db, sess.userId, id);
  invalidateGraph(); // gone from the Constellation now, not in a minute
  return json({ id, ...result }, 200, sess);
});
