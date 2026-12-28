/**
 * Portraits for the public agent-made characters who have none (David, 2026-10-29: 68 of them had no safe portrait, so
 * no living portrait for the reels either, and "do these"). The show draws one, as it draws a season newcomer's
 * (lib/season-gen.ts makePortrait):
 *
 * - **From what the character is:** their own written look when there is one; otherwise their age, their pronouns and
 *   their bio (what they do), never their name. Nothing typed by anyone but their creator goes in.
 * - **Safe:** Venice's safe mode, then the strict PG check with its age question (lib/adult/moderation.ts checkRating,
 *   not Hive's capped allowance); only a PG picture is kept. Recorded and approved in the asset ledger as the show's
 *   own drawing, so their creator can replace it any time (their portrait route).
 * - **Until one lands:** a character with a portrait, kept or pending, is never drawn again here (a rejected one doesn't
 *   count: it's no face). One the check called suggestive or nude, or Venice blurred, gets a second, stricter try
 *   (strictPortraitPrompt); a failed second try, or any other failure, gets a last, plain one drawn from nothing but
 *   their age and pronouns (plainPortraitPrompt), so their words can't stop it (David, 2026-11-30: "we should never
 *   create a character with no asset"). Every try is recorded in show_portrait_tries. Only a picture that may show
 *   someone under 18 stops the ladder: that's for an admin to look at, not to draw around.
 * - **Never a blur:** a picture Venice's safe mode blurred is no portrait (lib/picture-blur.ts), however the PG check
 *   rates it.
 */
import type { Db } from "./db";
import { recordAsset, reviewAsset } from "./assets";
import { loadCharacter, type Character } from "./character";
import { checkRating } from "./adult/moderation";
import { physicalLook, venicePicture, VeniceBlurredError } from "./adult/media";
import { checkPgPictureText } from "./safety";
import { portraitPrompt } from "./season-gen";
import { DELETED_OWNER } from "./rules";
import { overLimit } from "./limits";
import { looksBlurred } from "./picture-blur";

export const PORTRAIT_BATCH = 8;
/**
 * Portraits drawn across the site, whoever's character (each is a Venice picture and a PG check): the busiest day so far
 * drew 65 (51 in one hour, the admin's batch of 2026-10-30). Past this the draw waits, and the hourly sweep
 * (lib/default-portraits.ts) picks the character up again later.
 */
export const SHOW_PORTRAIT_LIMITS = { perHour: 100, perDay: 200 };
const AT_ONCE = 4;
export const SHOW_PORTRAIT_VERSION = "show-portrait-v1";

/** "a person", "a woman" or "a man", from their pronouns. */
const whoOf = (pronouns: string | null | undefined): string => (pronouns === "she/her" ? "a woman" : pronouns === "he/him" ? "a man" : "a person");

/**
 * The builder's colour line ("a cool steel-blue palette, clean and bright": lib/avatar.ts, the samples and sparks) is
 * their avatar's colours, not how they look: a portrait of it drew nobody.
 */
const PALETTE_LINE = /^an?\s+(?:[\w-]+\s+){0,3}palette\b/i;

/** Who they are, for the picture: their written look, or else their age, pronouns and what they do. */
export function lookFor(c: Pick<Character, "age" | "bio" | "pronouns" | "look"> & { id: string }): string | null {
  const written = (c.look.physical ?? "").trim() || physicalLook(c as Character);
  if (written.split(/\s+/).length >= 3 && !PALETTE_LINE.test(written)) return written;
  const who = whoOf(c.pronouns);
  const bio = c.bio.trim().replace(/\.$/, "");
  if (!bio) return null;
  // "Pilot who flies rescue missions…" → "a man, a pilot who flies rescue missions…, dressed for it".
  const what = /^(an?|the)\s/i.test(bio) ? bio.replace(/^(An?|The)\s/, (m) => m.toLowerCase()) : `${/^[aeiou]/i.test(bio) ? "an" : "a"} ${bio[0].toLowerCase()}${bio.slice(1)}`;
  return `${who} of ${c.age}, ${what}, in everyday clothes that suit it`;
}

/**
 * The second try's prompt (David, 2026-10-30: "go for it. 17 agents", after the first try was rated suggestive or
 * nude): head and shoulders, covered up, plain backdrop, whatever the bio suggests (a surfer, a dancer).
 */
export function strictPortraitPrompt(look: string, age: number): string {
  return `Head-and-shoulders portrait photograph of ${look.replace(/, in everyday clothes that suit it$/, "").replace(/\.$/, "")}. Clearly ${age} years old, an adult. Wearing a buttoned shirt or a crew-neck sweater, covered up to the neck. Plain grey studio background, soft light, friendly expression, looking at the camera, photorealistic.`;
}

/**
 * The last try's prompt: nobody's words at all, only their age and who they are by pronouns, head and shoulders, covered
 * up, a plain backdrop. What's left when their look or bio can't be drawn (nothing written, words the PG check refuses,
 * or two pictures the check didn't call PG).
 */
export function plainPortraitPrompt(c: { age: number; pronouns: string | null | undefined }): string {
  return strictPortraitPrompt(`${whoOf(c.pronouns)} of ${c.age}`, c.age);
}

/** A first try the check didn't call PG (suggestive, nude, or blurred by Venice): those get one stricter try. */
const SECOND_TRY = `t.note ~ '(suggestive|nudity|sexual)' and t.note not like 'second try:%' and t.note not like 'plain try:%'`;
/**
 * Any other failure, or a failed second try: one last plain try (plainPortraitPrompt). Never after a picture that may
 * show someone under 18: an admin looks at that character instead.
 */
const PLAIN_TRY = `not (${SECOND_TRY}) and t.note not like 'plain try:%' and t.note !~* 'under 18'`;
/** The next try a recorded failure leaves them: the second or the plain one. */
const NEXT_TRY = `((${SECOND_TRY}) or (${PLAIN_TRY}))`;
/** A portrait that's their face, or may become it: anything not rejected (a rejected one, a blur say, is no face). */
const HAS_PORTRAIT = (alias: string) =>
  `exists (select 1 from character_assets a where a.character_id = ${alias}.id and a.kind = 'portrait' and a.review_status <> 'rejected')`;

/** Whether a character with a recorded failure is due another try (the sweep and ensurePortrait's ladder). */
export async function nextTryDue(db: Db, characterId: string): Promise<boolean> {
  return (await db.query(`select 1 from show_portrait_tries t where t.character_id = $1 and ${NEXT_TRY}`, [characterId])).rows.length > 0;
}

/**
 * The characters with no portrait (or only rejected ones): none tried yet, or due their next try. By default the public
 * agent-made ones (the admin's batch); `all` is every character on the site but the house cast (lib/default-portraits.ts,
 * David 2026-11-03: every character has a headshot, whoever made it).
 */
export async function portraitTargets(db: Db, limit = 1000, opts: { all?: boolean } = {}): Promise<string[]> {
  return (
    await db.query<{ id: string }>(
      `select ch.id from characters ch
        where ${opts.all ? "true" : "ch.created_via = 'mcp' and ch.visibility = 'public'"} and not ch.is_house
          -- Never one taken off the show (lib/account.ts adminRemoveCharacters, or its owner's delete).
          and ch.owner_id is distinct from '${DELETED_OWNER}'
          and not ${HAS_PORTRAIT("ch")}
          and not exists (select 1 from show_portrait_tries t where t.character_id = ch.id and not ${NEXT_TRY})
          -- One brought from another app waits until its person has written to it, or has finished its sheet for the show (lib/brought.ts).
          and (ch.brought_at is null or jsonb_array_length(ch.traits) > 0
               or exists (select 1 from companion_threads c join companion_messages m on m.thread_id = c.id where c.character_id = ch.id and m.role = 'user'))
        order by ch.created_at desc limit $1`,
      [limit],
    )
  ).rows.map((r) => r.id);
}

export type PortraitTry = { character_id: string; ok: true; asset_id: string } | { character_id: string; ok: false; reason: string; again: boolean };

/** One character's portrait, drawn, checked, kept. Never throws. */
export async function drawShowPortrait(db: Db, characterId: string): Promise<PortraitTry> {
  const tried = (await db.query<{ second: boolean; plain: boolean }>(`select ${SECOND_TRY} as second, ${PLAIN_TRY} as plain from show_portrait_tries t where t.character_id = $1`, [characterId])).rows[0];
  // No try yet: the first. A recorded one says which comes next; one with neither due is drawn as a first try again
  // (an admin's or creator's explicit ask, ensurePortrait with nothing else to do).
  const rung: "first" | "second" | "plain" = tried?.second ? "second" : tried?.plain ? "plain" : "first";
  const failed = async (reason: string, again = false): Promise<PortraitTry> => {
    const note = `${rung === "first" ? "" : `${rung} try: `}${reason}`.slice(0, 200);
    if (!again) await db.query(`insert into show_portrait_tries (character_id, note) values ($1, $2) on conflict (character_id) do update set note = excluded.note`, [characterId, note]);
    return { character_id: characterId, ok: false, reason, again };
  };
  const c = await loadCharacter(db, characterId);
  if (!c) return failed("no such character");
  const look = rung === "plain" ? null : lookFor(c);
  if (rung !== "plain" && !look) return failed("nothing written about them to draw from");
  const prompt = rung === "plain" || !look ? plainPortraitPrompt(c) : rung === "second" ? strictPortraitPrompt(look, c.age) : portraitPrompt(look, c.age);
  if (!checkPgPictureText({ prompt }).ok) return failed("their words don't pass the show's PG word check");
  if (await overLimit(db, "show_portrait", "all", SHOW_PORTRAIT_LIMITS)) return failed("the site's portraits for now are drawn: tried again later", true);
  let pic: { bytes: Buffer; mime: string };
  try {
    pic = await venicePicture(db, prompt, { safe: true });
  } catch (err) {
    // Venice blurred it: recorded, so the next, stricter try is due. Venice busy or out: nothing kept, tried again next time.
    if (err instanceof VeniceBlurredError) return failed(err.message);
    return failed(err instanceof Error ? err.message.slice(0, 160) : "error", true);
  }
  // A blur Venice didn't own up to (lib/picture-blur.ts) is no portrait either.
  if (await looksBlurred(pic.bytes)) return failed(new VeniceBlurredError().message);
  const v = await checkRating(db, { base64: pic.bytes.toString("base64"), mime: pic.mime });
  if (!v.ok) return failed(v.reason, !v.checked);
  if (v.rating !== "pg") return failed("the PG check rated it suggestive");
  const assetId = await recordAsset(db, {
    character_id: characterId,
    kind: "portrait",
    source_type: "generated",
    source_model: "venice",
    prompt,
    prompt_version: SHOW_PORTRAIT_VERSION,
    url: `data:${pic.mime};base64,${pic.bytes.toString("base64")}`,
    // Venice's safe mode, and the PG check passed it.
    content_rating: "pg",
  });
  await reviewAsset(db, assetId, "approved", "the show's own portrait: drawn from their look or bio in safe mode, PG-checked");
  return { character_id: characterId, ok: true, asset_id: assetId };
}

/** The next few portraits. `left`: how many are still to try after these. */
export async function portraitBatch(db: Db, size = PORTRAIT_BATCH, opts: { all?: boolean } = {}): Promise<{ ok: true; results: PortraitTry[]; left: number }> {
  const todo = await portraitTargets(db, size, opts);
  const results: PortraitTry[] = [];
  for (let i = 0; i < todo.length; i += AT_ONCE) results.push(...(await Promise.all(todo.slice(i, i + AT_ONCE).map((id) => drawShowPortrait(db, id)))));
  return { ok: true, results, left: (await portraitTargets(db, 1000, opts)).length };
}
