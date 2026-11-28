/**
 * A picture of the moment in a companion thread (docs/companions.md "A picture of the moment, the same as Step in";
 * David, 2026-11-24: "the products should feel the same so it isn't a jarring change from sfw to the after dark").
 * Under the newest reply, "📷 Picture of this moment" draws one PG picture of the character at that moment: in a scene,
 * at the scene's place doing what the reply says they do; in a text thread, a selfie as they text. It's kept with the
 * reply and shown under it from then on, and in a scene it can stand in the character's place on the stage ("Use as
 * the scene's picture", "Always the newest picture"), as After Dark's Step in has it (lib/adult/step-in-picture.ts,
 * whose shape and rules are shared in lib/moment-picture.ts). Nothing here is After Dark's: the show never imports it.
 *
 *  - **The character, alone.** The person is never drawn: nothing of theirs is read, and words that bring them in
 *    ("you", their name) never reach the prompt (lib/moment-picture.ts bringsInViewer). They're where the camera is.
 *  - **PG, like every show picture.** The prompt is held to the PG Studio's word check (lib/safety.ts
 *    checkPgPictureText: no sex, no minors, no real or famous people, no lookalikes), drawn in Venice's safe mode from
 *    the character's portrait as the face reference (lib/studio/pg.ts faceReference, the way the Studio and date
 *    photos do it), and kept only when the Studio's check (age and clothing) rates it `pg` (drawCheckedPg).
 *  - **The moment.** The reply's own words for what they do (a scene line's action, or a story reply's narration),
 *    each checked; when none can be used, a plain still of them at the place, looking at the camera. No extra model
 *    call reads the scene: the reply already says what's happening, and it was checked when it was drawn.
 *  - **The money.** A picture is a companion extra (lib/companion-extras.ts "picture"): the Companion Plan's 20 a
 *    month, then 8 for a bought date, admins free, guests none. Taken before it's drawn and given back when nothing is
 *    kept. On top, an abuse cap per person (10 an hour, 30 a day) and across everyone (COMPANION_PICTURE_ALL). Each
 *    try is a row in companion_pictures with what it cost us (`cost_usd`), kept or not, and is added to the day's
 *    total in companion_picture_spend (bookPictureSpend), which is nobody's and stays when the thread goes.
 *  - **One at a time for a reply** (companion_messages.picture_at is the claim, let go when the draw ends either way).
 *    Asked again later, it's drawn again and the newest one shows. The pictures go with the thread.
 */
import { randomUUID } from "node:crypto";
import { track } from "./analytics";
import { STYLE_WORDS } from "./art-style";
import { loadCharacter, type Character } from "./character";
import { giveBackExtra, takeExtra, type ExtraRefusal, type ExtraTicket } from "./companion-extras";
import { companionPictureUrl, isScenePlace } from "./companion-shared";
import type { Db } from "./db";
import { overLimit } from "./limits";
import { besideOf, bringsInViewer, MOMENT_PICTURE_CLAIM_MINUTES, type MomentPictures } from "./moment-picture";
import { keepBytes, readBytes } from "./object-store";
import { venueBackdrop } from "./portraits";
import { checkPgPictureText } from "./safety";
import { storyParagraphs, storySegments } from "./story-reply";
import { drawCheckedPg, faceReference, pgSetUp, pgSubject } from "./studio/pg";
import { pgTail } from "./studio/pg-catalog";
import { resizedWebp } from "./thumbs";
import { escapeRegExp } from "./text";
import { venuePhrase, type VenueId } from "./venues";

/** One person's pictures an hour and a day (abuse only: each is paid for, or one of the plan's). */
export const COMPANION_PICTURE_LIMITS = { perHour: 10, perDay: 30 };
/** Every picture drawn a day across everyone: about $6 of Venice at the most (each about 3¢). */
export const COMPANION_PICTURE_ALL = { perHour: 60, perDay: 200 };
/** The width a picture is kept at (a WebP): sharp on a phone and in the stage, a fraction of the drawn PNG. */
export const COMPANION_PICTURE_WIDTH = 768;

export type CompanionPictureFail = { ok: false; status: number; error: string; message: string; price?: ExtraRefusal["price"] };
/**
 * A try's cost added to the day's total (companion_picture_spend, UTC days): nobody's, so the spend outlives the thread
 * and the account it was made in. Never in the way of the picture: a failure to book is left.
 */
export async function bookPictureSpend(db: Db, usd: number, kept: boolean, now: Date): Promise<void> {
  await db
    .query(
      `insert into companion_picture_spend as s (day, usd, tries, kept) values ($1, $2, 1, $3)
       on conflict (day) do update set usd = s.usd + excluded.usd, tries = s.tries + 1, kept = s.kept + excluded.kept`,
      [now.toISOString().slice(0, 10), Number.isFinite(usd) ? usd : 0, kept ? 1 : 0],
    )
    .catch(() => null);
}

export type CompanionPictureDrawn = { ok: true; id: string; message_id: string; url: string; paid_with: ExtraTicket["source"] };

const fail = (status: number, error: string, message: string): CompanionPictureFail => ({ ok: false, status, error, message });
const NOT_FOUND = fail(404, "not_found", "Pick one of their replies.");

/* ------------------------------------------------ the thread's pictures ------------------------------------------------ */

type PicturesRow = { side: string | null; newest: boolean | null; kept: { m: string; id: string }[] | null; drawing: string[] | null; paused: boolean | null };

/**
 * A thread's pictures as its page shows them (lib/moment-picture.ts MomentPictures): whether one can be asked for, each
 * reply's newest picture, the ones being drawn, which one stands in the scene and the person's "always the newest"
 * switch. One round trip. Null when the thread isn't theirs.
 */
export async function companionPictures(db: Db, userId: string, threadId: string): Promise<MomentPictures | null> {
  const [row, setUp] = await Promise.all([
    db
      .query<PicturesRow>(
        `select t.side_message as side, t.paused_at is not null as paused,
                (select p.picture_newest from companion_prefs p where p.user_id = t.user_id) as newest,
                (select json_agg(json_build_object('m', k.message_id, 'id', k.id)) from (
                   select distinct on (message_id) message_id, id from companion_pictures
                    where thread_id = t.id and status = 'ready' order by message_id, created_at desc, id desc) k) as kept,
                (select json_agg(m.id) from companion_messages m
                  where m.thread_id = t.id and m.picture_at > now() - interval '${MOMENT_PICTURE_CLAIM_MINUTES} minutes') as drawing
           from companion_threads t where t.id = $1 and t.user_id = $2`,
        [threadId, userId],
      )
      .then((r) => r.rows[0] ?? null),
    pgSetUp(db).catch(() => ({ ready: false })),
  ]);
  if (!row) return null;
  const pictures: Record<string, string> = Object.fromEntries((row.kept ?? []).map((k) => [k.m, k.id]));
  return { can: setUp.ready && !row.paused, pictures, drawing: row.drawing ?? [], beside: besideOf(row.side, pictures), newest: row.newest === true };
}

/** Whether this person has "always the newest picture" on (companion_prefs.picture_newest); off for anyone who never set it. */
async function newestOn(db: Db, userId: string): Promise<boolean> {
  const r = await db.query<{ on: boolean | null }>(`select picture_newest as on from companion_prefs where user_id = $1`, [userId]).catch(() => ({ rows: [] as { on: boolean | null }[] }));
  return r.rows[0]?.on === true;
}

/**
 * Which picture stands in the character's place in the scene (Step in's "Use as the scene's picture"): the one made of
 * one of the thread's replies, named by the reply so a picture drawn again takes its place; null takes it away, and
 * their portrait is back. Only among pictures already made and checked: free, nothing is drawn.
 */
export async function setPictureBeside(db: Db, userId: string, threadId: string, messageId: string | null): Promise<{ ok: true } | CompanionPictureFail> {
  const own = await db.query(`select 1 from companion_threads where id = $1 and user_id = $2`, [threadId, userId]);
  if (!own.rows.length) return fail(404, "not_found", "Not found.");
  if (messageId !== null) {
    const kept = await db.query(`select 1 from companion_pictures where thread_id = $1 and message_id = $2 and status = 'ready' limit 1`, [threadId, messageId]);
    if (!kept.rows.length) return fail(409, "no_picture", "There's no picture of that moment yet.");
  }
  await db.query(`update companion_threads set side_message = $2 where id = $1 and user_id = $3`, [threadId, messageId, userId]);
  return { ok: true };
}

/**
 * "Always the newest picture" (Step in's switch, the same here): the person's own, kept with their account, so the
 * same in every thread and scene. On, each picture they make stands in the scene as it lands; turned on in a thread
 * that already has pictures, the newest of them goes there now, so the switch is seen to work. Turned off, whatever
 * stands there stays. Nothing is drawn or spent.
 */
export async function setPictureNewest(db: Db, userId: string, threadId: string, on: boolean): Promise<{ ok: true } | CompanionPictureFail> {
  const own = await db.query(`select 1 from companion_threads where id = $1 and user_id = $2`, [threadId, userId]);
  if (!own.rows.length) return fail(404, "not_found", "Not found.");
  await db.query(`insert into companion_prefs (user_id, picture_newest) values ($1, $2) on conflict (user_id) do update set picture_newest = excluded.picture_newest, updated_at = now()`, [userId, on]);
  if (on) {
    const last = (await db.query<{ message_id: string }>(`select message_id from companion_pictures where thread_id = $1 and status = 'ready' order by created_at desc, id desc limit 1`, [threadId])).rows[0];
    if (last) await db.query(`update companion_threads set side_message = $2 where id = $1`, [threadId, last.message_id]);
  }
  return { ok: true };
}

/* ------------------------------------------------ the picture, planned ------------------------------------------------ */

/** The reply a picture is of, as its prompt needs it. */
export type PictureMoment = {
  /** The scene's place when it was said; null: texted. */
  scene: VenueId | null;
  /** A scene line's action ("leans on the railing, grinning"); null for none. */
  action: string | null;
  /** The reply's words (a story reply's prose, whose narration says what happens). */
  text: string;
  form: "story" | null;
};

const noStop = (s: string) => s.trim().replace(/[.\s]+$/, "");
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Words about the moment, when they may reach the picture: PG, nobody but the character, and without their name (a name in a prompt is drawn as lettering, or read as someone real). */
function usable(words: string | null | undefined, c: Pick<Character, "name">, viewerNames: readonly string[], noun = "person"): string {
  const w = (words ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
  if (!w || bringsInViewer(w, viewerNames)) return "";
  const named = new RegExp(`\\b(?:${[c.name, firstName(c.name)].filter((n) => n.length >= 2).map(escapeRegExp).join("|")})(?:'s)?\\b`, "gi");
  const plain = w.replace(named, `the ${noun}`).replace(/\s+/g, " ").trim();
  return checkPgPictureText({ words: plain }).ok ? noStop(plain) : "";
}

/** The moment in a story reply: the first sentence of its narration (never what's said, which is words, not a picture) that may be used. */
function storyMoment(text: string, c: Pick<Character, "name">, viewerNames: readonly string[], noun: string): string {
  const told = storyParagraphs(text)
    .flatMap((p) => storySegments(p).filter((s) => !s.said).map((s) => s.text))
    .join(" ");
  for (const sentence of told.match(/[^.!?]+[.!?]?/g) ?? []) {
    const w = usable(sentence, c, viewerNames, noun);
    if (w.length >= 12) return w;
  }
  return "";
}

/** "A photograph", "An anime illustration": what a PG picture of them is, in their art style. */
const aMedium = (noun: string) => `${/^[aeiou]/i.test(noun) ? "An" : "A"} ${noun}`;

/** A scene line's action as a sentence with them in it: "pulls out a chair" → "the man pulls out a chair". */
function withSubject(doing: string, noun: string): string {
  const w = doing.trim();
  if (/^(the|a|an|he|she|they|his|her|their|it)\b/i.test(w)) return w;
  return `the ${noun} ${w.charAt(0).toLowerCase()}${w.slice(1)}`;
}

/**
 * The picture's prompt: the character alone, at the moment, seen by the one they're with. `hasFace`: their portrait
 * is the first reference picture; `hasPlace`: the scene's place is the second. Pure.
 *
 * The moment comes first and is the point of the picture (the first live picture, 2026-11-28, showed Barnaby standing
 * as in his portrait while the reply had him pulling out a chair): from the portrait only the face, hair and clothes are
 * kept, never its pose or framing, and the body is posed for what they're doing, framed wide enough to see it.
 */
export function companionPicturePrompt(c: Character, m: PictureMoment, o: { hasFace: boolean; hasPlace: boolean; viewerNames?: readonly string[] }): string {
  const s = pgSubject(c);
  const style = s.style ?? "realistic";
  const who = `a ${s.age}-year-old ${s.noun}${s.look ? `, ${s.look}` : ""}`;
  const medium = aMedium(STYLE_WORDS[style].noun);
  const lead = o.hasFace
    ? `${medium} of the person in the first reference picture (${who}): keep their face, hair and clothes exactly, but not that picture's pose, angle or framing.`
    : `${medium} of ${who}.`;
  const names = o.viewerNames ?? [];
  if (!m.scene) {
    // Texted: a selfie as they text, somewhere everyday of theirs.
    return [lead, "A casual phone selfie at arm's length, as if they have just sent a text: relaxed, a natural smile, looking into the phone's camera, somewhere everyday of their own.", "Only them in the picture.", pgTail(style)].join(" ");
  }
  const found = m.form === "story" ? storyMoment(m.text, c, names, s.noun) : usable(m.action, c, names, s.noun);
  const place = venuePhrase(m.scene);
  const where = `At ${place}${o.hasPlace ? ", the place in the second reference picture" : ""}.`;
  const view = "Seen from where the person they are with is, at eye level, close and natural. Only them in the picture: nobody else, not even a hand.";
  if (!found) return [lead, where, "The moment: turned toward the camera, at ease, looking straight into it.", view, pgTail(style)].join(" ");
  return [
    lead,
    `The moment, and the point of the picture: ${withSubject(found, s.noun)}.`,
    "Caught in the middle of doing it: their body, hands and gaze are posed for that action, not standing still for a portrait, framed wide enough (waist up or more) to see what they are doing.",
    where,
    view,
    pgTail(style),
  ].join(" ");
}

/* ------------------------------------------------ the picture, drawn ------------------------------------------------ */

type ReplyRow = {
  id: string;
  role: string;
  text: string;
  replaced_by: string | null;
  via: string;
  scene: string | null;
  action: string | null;
  form: string | null;
  character_id: string;
  paused_at: string | Date | null;
};

/**
 * Draws a picture of the moment a reply describes and keeps it with the reply (the module's header has the rules).
 * `buy`: the button showed the price, so a bought date may buy a bundle when nothing else pays for this one.
 */
export async function drawCompanionPicture(db: Db, userId: string, threadId: string, messageId: string, baseUrl: string, opts: { buy?: boolean; now?: Date } = {}): Promise<CompanionPictureDrawn | CompanionPictureFail> {
  const now = opts.now ?? new Date();
  const m = (
    await db.query<ReplyRow>(
      `select m.id, m.role, m.text, m.replaced_by, m.via, m.scene, m.action, m.form, t.character_id, t.paused_at
         from companion_messages m join companion_threads t on t.id = m.thread_id
        where m.id = $1 and t.id = $2 and t.user_id = $3`,
      [messageId, threadId, userId],
    )
  ).rows[0];
  // A reply standing in the thread: never their own line, a draw set aside, a photo from a date or a line of the house's.
  if (!m || m.role !== "character" || m.replaced_by || m.via === "photo") return NOT_FOUND;
  if (m.paused_at) return fail(409, "paused", "This conversation is paused. Carry on when you're ready.");
  const setUp = await pgSetUp(db);
  if (!setUp.ready) return fail(503, "not_set_up", "Pictures aren't available right now.");
  const character = await loadCharacter(db, m.character_id);
  if (!character) return NOT_FOUND;
  // What the person goes by in scenes, only to keep it out of the picture's words: nothing else of theirs is read.
  const persona = (await db.query<{ name: string | null }>(`select name from personas where user_id = $1`, [userId]).catch(() => ({ rows: [] as { name: string | null }[] }))).rows[0];
  const viewerNames = (persona?.name ?? "").split(/\s+/).filter((w) => w.length >= 2);
  const scene = isScenePlace(m.scene) ? m.scene : null;
  const [face, backdropPath] = [await faceReference(db, character, baseUrl), scene ? venueBackdrop(scene) : null];
  // The place as the second picture only with a face to keep: without one it's a new picture from words.
  const backdrop = face && backdropPath ? new URL(backdropPath, baseUrl).toString() : null;
  const prompt = companionPicturePrompt(character, { scene, action: m.action, text: m.text, form: m.form === "story" ? "story" : null }, { hasFace: Boolean(face), hasPlace: Boolean(backdrop), viewerNames });
  // The show's PG word check before anything is claimed, counted or spent.
  if (!checkPgPictureText({ prompt }).ok) return fail(422, "refused", "That moment can't be pictured here: the show keeps its pictures for everyone.");
  if (await overLimit(db, "companion_picture", userId, COMPANION_PICTURE_LIMITS, now)) return fail(429, "rate_limited", "That's a lot of pictures for now. Come back in a bit.");
  if (await overLimit(db, "companion_picture_all", "all", COMPANION_PICTURE_ALL, now)) return fail(503, "busy", "Pictures are busy right now. Try again later: nothing was taken.");
  // One at a time for a reply: claimed in one statement, let go when the draw ends either way.
  const claimed = await db.query(
    `update companion_messages set picture_at = now() where id = $1 and thread_id = $2 and (picture_at is null or picture_at <= now() - interval '${MOMENT_PICTURE_CLAIM_MINUTES} minutes') returning id`,
    [messageId, threadId],
  );
  if (!claimed.rows.length) return fail(409, "drawing", "That picture is already being taken. It shows here as soon as it's ready.");
  const started = Date.now();
  try {
    const ticket = await takeExtra(db, userId, "picture", { buy: opts.buy, now });
    if (!ticket.ok) return { ok: false, status: ticket.status, error: ticket.error, message: ticket.message, price: ticket.price };
    const id = randomUUID();
    const drawn = await drawCheckedPg(db, { prompt, images: [face, backdrop].filter((x): x is string => Boolean(x)), ratio: "3:4" });
    if (!drawn.ok) {
      await giveBackExtra(db, userId, ticket);
      await db
        .query(
          `insert into companion_pictures (id, thread_id, message_id, character_id, status, prompt, error, cost_usd) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, threadId, messageId, character.id, drawn.error === "refused" ? "refused" : "failed", prompt.slice(0, 2000), drawn.message.slice(0, 300), drawn.usd],
        )
        .catch(() => null);
      await bookPictureSpend(db, drawn.usd, false, now);
      track("companion_picture", { ok: false, error: drawn.error, ms: Date.now() - started, scene: Boolean(scene) });
      const back = ticket.source === "admin" ? "" : " Nothing was taken.";
      return fail(drawn.status, drawn.error, `${drawn.message}${back}`);
    }
    // Kept small (a WebP 768 wide): a drawn PNG is a megabyte or two, and it's shown at a fraction of that.
    const small = await resizedWebp(drawn.bytes, COMPANION_PICTURE_WIDTH);
    const file = small ? { bytes: small, mime: "image/webp" } : { bytes: drawn.bytes, mime: drawn.mime };
    const kept = await keepBytes("companion", `picture-${id}`, file.bytes, file.mime);
    await db.query(
      `insert into companion_pictures (id, thread_id, message_id, character_id, status, mime, data, object_key, prompt, model, paid_with, cost_usd)
       values ($1, $2, $3, $4, 'ready', $5, $6, $7, $8, $9, $10, $11)`,
      [id, threadId, messageId, character.id, file.mime, kept.data, kept.object_key, prompt.slice(0, 2000), drawn.model, ticket.source, drawn.usd],
    );
    await bookPictureSpend(db, drawn.usd, true, now);
    // "Always the newest picture": the one just made takes the character's place in the scene (setPictureNewest).
    if (scene && (await newestOn(db, userId))) await db.query(`update companion_threads set side_message = $2 where id = $1`, [threadId, messageId]).catch(() => null);
    track("companion_picture", { ok: true, ms: Date.now() - started, scene: Boolean(scene), face: Boolean(face), paid_with: ticket.source, ...(ticket.bought ? { bought: true } : {}) });
    return { ok: true, id, message_id: messageId, url: companionPictureUrl(threadId, id), paid_with: ticket.source };
  } finally {
    await db.query(`update companion_messages set picture_at = null where id = $1`, [messageId]).catch(() => null);
  }
}

/** A thread's picture, for its owner: its type, and its bytes or a store key. */
export async function companionPictureFile(db: Db, threadId: string, pictureId: string, userId: string): Promise<{ mime: string; data: Buffer | null; object_key: string | null } | null> {
  const { rows } = await db.query<{ mime: string; data: Buffer | null; object_key: string | null }>(
    `select p.mime, p.data, p.object_key from companion_pictures p join companion_threads t on t.id = p.thread_id
      where p.id = $1 and t.id = $2 and t.user_id = $3 and p.status = 'ready'`,
    [pictureId, threadId, userId],
  );
  return rows[0] ?? null;
}

/** The bytes of a picture kept in Postgres, or from the store when it's there (the route redirects instead). */
export const companionPictureBytes = (f: { data: Buffer | null; object_key: string | null }) => readBytes(f);
