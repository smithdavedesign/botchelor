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
 *    each checked; when none can be used, a plain still of them at the place, looking at the camera.
 *  - **The pose and the face** (2026-11-28: the pictures copied the portrait's stance, whatever the reply said;
 *    2026-12-28: and its expression). In a scene the edit draws on the place's backdrop, with the portrait only for who
 *    they are, and one short read of the reply (readPicture, the show's cheap path, as Step in's brief does for After
 *    Dark) says how they're posed, the look on their face and, for a text, where they are. Its words are held to the
 *    same rules as the reply's.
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
import { knownThreadSql } from "./brought";
import { loadCharacter, type Character } from "./character";
import { giveBackExtra, takeExtra, type ExtraRefusal, type ExtraTicket } from "./companion-extras";
import { companionReaderForTests } from "./companion-reader";
import { companionPictureUrl, isScenePlace } from "./companion-shared";
import type { Db } from "./db";
import { overLimit } from "./limits";
import { withoutExpression } from "./looks";
import { getModel, type Model } from "./model";
import { besideOf, bringsInViewer, MOMENT_PICTURE_CLAIM_MINUTES, type MomentPictures } from "./moment-picture";
import { calledNames, shortName } from "./names";
import { keepBytes, readBytes } from "./object-store";
import { venueBackdrop } from "./portraits";
import { checkPgPictureText } from "./safety";
import { soft } from "./soft";
import { storyParagraphs, storySegments } from "./story-reply";
import { drawCheckedPg, faceReference, pgSetUp, pgSubject } from "./studio/pg";
import { pgTail } from "./studio/pg-catalog";
import { resizedWebp } from "./thumbs";
import { escapeRegExp } from "./text";
import { faceFor, feelingsText, TEMPERAMENT_MID, temperamentOf, type Feelings, type Temperament } from "./feelings";
import { msg, type Told } from "./i18n/translate";
import { venuePhrase, type VenueId } from "./venues";

/** One person's pictures an hour and a day (abuse only: each is paid for, or one of the plan's). */
export const COMPANION_PICTURE_LIMITS = { perHour: 10, perDay: 30 };
/** Every picture drawn a day across everyone: about $6 of Venice at the most (each about 3¢). */
export const COMPANION_PICTURE_ALL = { perHour: 60, perDay: 200 };
/** The width a picture is kept at (a WebP): sharp on a phone and in the stage, a fraction of the drawn PNG. */
export const COMPANION_PICTURE_WIDTH = 768;

export type CompanionPictureFail = Told & { ok: false; status: number; error: string; price?: ExtraRefusal["price"] };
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
const NOT_FOUND = fail(404, "not_found", msg("Pick one of their replies."));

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
           from companion_threads t where t.id = $1 and t.user_id = $2 and ${knownThreadSql("t")}`,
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
  const own = await db.query(`select 1 from companion_threads t where id = $1 and user_id = $2 and ${knownThreadSql("t")}`, [threadId, userId]);
  if (!own.rows.length) return fail(404, "not_found", msg("Not found."));
  if (messageId !== null) {
    const kept = await db.query(`select 1 from companion_pictures where thread_id = $1 and message_id = $2 and status = 'ready' limit 1`, [threadId, messageId]);
    if (!kept.rows.length) return fail(409, "no_picture", msg("There's no picture of that moment yet."));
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
  const own = await db.query(`select 1 from companion_threads t where id = $1 and user_id = $2 and ${knownThreadSql("t")}`, [threadId, userId]);
  if (!own.rows.length) return fail(404, "not_found", msg("Not found."));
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
  /** How they felt with that reply (companion_messages.feelings, lib/feelings.ts): the face the picture puts on. */
  feelings?: Feelings | null;
};

const noStop = (s: string) => s.trim().replace(/[.\s]+$/, "");

/** Words about the moment, when they may reach the picture: PG, nobody but the character, and without their name (a name in a prompt is drawn as lettering, or read as someone real). */
function usable(words: string | null | undefined, c: Pick<Character, "name">, viewerNames: readonly string[], noun = "person", max = 220): string {
  const w = (words ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  if (!w || bringsInViewer(w, viewerNames)) return "";
  const named = new RegExp(`(?<![\\p{L}])(?:${calledNames(c.name).filter((n) => n.length >= 2).map(escapeRegExp).join("|")})(?:['’]s)?(?![\\p{L}])`, "giu");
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

/**
 * A text's picture: a selfie, said without a phone. The phone takes it, so it can't be in it, and with the word in the
 * prompt five of the first seven had one in their hand (live, 2026-12-29).
 */
const SELFIE_ARM = "one arm stretched out toward the camera, that hand out of the frame";
const SELFIE = "A casual selfie, seen through the camera at the end of their own outstretched arm, that hand out of the frame";

/** A selfie's pose without the phone they hold, when the read names it anyway: its words become the arm that takes the picture. */
function withoutPhone(pose: string): string {
  let armed = false;
  let kept = "";
  const parts = pose.split(/([;,.]\s+)/);
  for (let i = 0; i < parts.length; i += 2) {
    let part = parts[i];
    if (/\bphone\b/i.test(part)) {
      const rest = part.match(/^(.*?)\s+with\s+(?:(?:the|their|her|his|a)\s+)?phone\b/i)?.[1];
      part = [rest, armed ? "" : SELFIE_ARM].filter(Boolean).join(", ");
      armed = true;
    }
    if (part) kept += (kept ? (parts[i - 1] ?? "") : "") + part;
  }
  return kept;
}

/** Where a text's picture was taken, as its prompt says it: written by companionPicturePrompt, read back for the next one (whereOf). */
const WHERE = "Where they are: ";
const SHOWN = ", shown around them.";
export const whereOf = (prompt: string | null | undefined): string | null => {
  const from = (prompt ?? "").split(WHERE)[1] ?? "";
  return from.includes(SHOWN) ? from.split(SHOWN)[0] : null;
};

/** A scene line's action as a sentence with them in it: "pulls out a chair" → "the man pulls out a chair". */
function withSubject(doing: string, noun: string): string {
  const w = doing.trim();
  if (/^(the|a|an|he|she|they|his|her|their|it)\b/i.test(w)) return w;
  return `the ${noun} ${w.charAt(0).toLowerCase()}${w.slice(1)}`;
}

/**
 * The picture's prompt: the character alone, at the moment, seen by the one they're with. Pure.
 *
 *  - `hasPlace`: the scene's place is the FIRST reference picture, the one the edit draws on, and their portrait the
 *    second, only for who they are. Their portrait as the picture drawn on kept its pose and framing whatever the words
 *    said (the first live picture, 2026-11-28: Barnaby standing straight at the camera as in his portrait, a chair
 *    beside him, while the reply had him pulling it out). With the place to draw on, they're put into it, posed anew.
 *  - `hasFace` without the place: their portrait is the only reference picture (a text's selfie, a place with no
 *    backdrop); without a face, a new picture from words.
 *  - `pose`: how they're posed at that moment, concrete (their body and hands), from the read (readPicture),
 *    held here to the same rules as the moment's own words. The reply's words say what they do
 *    ("pulls out a chair, gesturing to the view"); the pose read says how that looks, which is what the picture model
 *    follows (a picture drawn from the place and those words alone kept the portrait's stance: hand on a stool, facing
 *    the camera; with the pose said, he pulled out the chair and swept his other arm toward the skyline).
 *  - `face`: the look on their face, from the same read, on a line of its own. Said at the end of the pose, it lost to
 *    the portrait (live, 2026-12-29: "a playful, slightly nervous grin" came out as the portrait's frown), and so did
 *    any mood against the one in their look line, which is why that goes (withoutExpression).
 */
export function companionPicturePrompt(
  c: Character,
  m: PictureMoment,
  o: { hasFace: boolean; hasPlace: boolean; viewerNames?: readonly string[]; pose?: string | null; face?: string | null; where?: string | null; temperament?: Temperament },
): string {
  const s = pgSubject(c);
  const style = s.style ?? "realistic";
  const look = withoutExpression(s.look);
  const who = `a ${s.age}-year-old ${s.noun}${look ? `, ${look}` : ""}`;
  const medium = aMedium(STYLE_WORDS[style].noun);
  const names = o.viewerNames ?? [];
  // Their face at that moment (David, 2026-12-28: the pictures gave back the portrait, "not tailored to the mood, emotions
  // or action"): the moment read's, else the one their feelings put on (lib/feelings.ts faceFor), held to the same rules.
  const face = usable(o.face, c, names, s.noun, POSE_MAX) || faceFor(m.feelings ?? null, o.temperament ?? TEMPERAMENT_MID);
  const faceLine = face ? `Their face: ${face}. The expression is the point: it shows how they feel right now, never the portrait's own expression.` : "";
  if (!m.scene) {
    // Texted: a selfie they'd send with this text, where they are as they send it, with the face of how they feel.
    const where = usable(o.where, c, names, s.noun, POSE_MAX);
    const pose = withoutPhone(usable(o.pose, c, names, s.noun, POSE_MAX));
    if (!where && !pose && !face) {
      const lead = o.hasFace ? `${medium} of the person in the first reference picture (${who}): keep their face, hair and clothes exactly, but not that picture's pose, angle or framing.` : `${medium} of ${who}.`;
      return [lead, `${SELFIE}, as if they have just sent a text: relaxed, a natural smile, looking into the camera, somewhere everyday of their own.`, "Only them in the picture.", pgTail(style)].join(" ");
    }
    const lead = o.hasFace
      ? `${medium} of the person in the first reference picture (${who}): keep their face and hair exactly, and their clothes unless where they are calls for other everyday clothes (always fully dressed), but never that picture's pose, angle, expression or framing.`
      : `${medium} of ${who}.`;
    return [
      lead,
      `${SELFIE}, just taken to send with a text: caught in the moment, not posed for a portrait.`,
      where ? `${WHERE}${where}${SHOWN}` : "Somewhere everyday of their own.",
      pose ? `How they are posed: ${pose}.` : "",
      faceLine,
      "Only them in the picture.",
      pgTail(style),
    ]
      .filter(Boolean)
      .join(" ");
  }
  const place = venuePhrase(m.scene);
  const placed = o.hasPlace && o.hasFace;
  const lead = placed
    ? `${medium}. The first reference picture is the place: ${place}. Put one person into it: the person in the second reference picture (${who}), with exactly their face, hair and clothes, in a pose and with an expression of their own for this moment, never that picture's pose, angle, expression or framing.`
    : o.hasFace
      ? `${medium} of the person in the first reference picture (${who}): keep their face, hair and clothes exactly, but not that picture's pose, angle, expression or framing.`
      : `${medium} of ${who}.`;
  const where = placed ? "" : `At ${place}.`;
  const found = m.form === "story" ? storyMoment(m.text, c, names, s.noun) : usable(m.action, c, names, s.noun);
  const pose = usable(o.pose, c, names, s.noun, POSE_MAX);
  const view = "Seen from where the person they are with is, at eye level, close and natural. Only them in the picture: nobody else, not even a hand.";
  if (!found && !pose) return [lead, where, face ? "The moment: turned toward the camera, looking straight into it." : "The moment: turned toward the camera, at ease, looking straight into it.", faceLine, view, pgTail(style)].filter(Boolean).join(" ");
  return [
    lead,
    found ? `The moment, and the point of the picture: ${withSubject(found, s.noun)}.` : "",
    pose ? `How they are posed: ${pose}. Both hands exactly as described, each doing its own thing.` : "",
    faceLine,
    "Caught in the middle of doing it: their body, hands and gaze are posed for that action, not standing still for a portrait, framed from about the waist up (wider only when what they do needs it), so what their hands do and the look on their face both read at a glance.",
    where,
    view,
    pgTail(style),
  ]
    .filter(Boolean)
    .join(" ");
}

/* ------------------------------------------------ the moment, read ------------------------------------------------ */

/** The longest a pose, a face or a place may be in the prompt: a sentence or two. */
export const POSE_MAX = 400;
/** The read gives up after this long, and the picture is drawn from the reply's words alone. */
export const POSE_TIMEOUT_MS = 12_000;
const POSE_REPLY_TOKENS = 260;

const clip = (x: string, n: number) => x.replace(/\s+/g, " ").trim().slice(0, n);

/**
 * How a face is said, in both reads. A strong feeling needs plain words: asked only for "as strongly as the numbers say",
 * sad 8/10 came back as "a soft, sad smile" and was drawn as no expression at all (2026-12-29).
 */
const FACE_RULE =
  "concrete (brows, eyes, mouth) and big enough to read in a small picture. Match the feelings given: 7 or more shows plainly on the whole face and never as soft, slight, small or faint (sad 8: mouth turned down, brows pinched up in the middle, eyes wet; annoyed 8: a scowl, jaw set, eyes narrowed; happy 8: a wide open grin, eyes crinkled shut), 4 to 6 is easy to see, 3 or less is a hint.";

/** What the read gives a picture: how they're posed, the look on their face and, for a text, where they are. */
export type PictureRead = { where: string | null; pose: string | null; face: string | null };

/**
 * The scene read's two messages (pure): the rules, then the reply itself, after their own lines just before it (what
 * they hold and where they sit was often said there: a microphone handed over a line earlier was missing from his hand,
 * live, 2026-12-29). Nothing the person wrote is read (they're where the camera is), and their scene name is kept out
 * afterwards (usable). Step in's brief (lib/adult/step-in-picture.ts) asks the same of a scene's moment ("happening":
 * how they're posed, where their hands are, the look on their face and where they're looking); this is the show's own,
 * PG, of one reply.
 */
export function sceneMomentMessages(input: {
  name: string;
  pronouns: string | null;
  place: string;
  action: string | null;
  text: string;
  earlier?: readonly string[];
  /** How they felt with that reply (lib/feelings.ts), so the face reads it. */
  feelings?: Feelings | null;
}): { role: "system" | "user"; content: string }[] {
  const name = shortName(input.name);
  const words = clip(input.text, 1200);
  const before = (input.earlier ?? []).filter(Boolean);
  const feeling = input.feelings && Object.keys(input.feelings).length ? `How ${name} feels at this moment (each 1-10): ${feelingsText(input.feelings)}.` : null;
  return [
    {
      role: "system",
      content: [
        `You read one line of a friendly, everyday scene and describe, for an illustrator, how ${name} is posed at that moment, so a single picture of ${name} alone can show it.`,
        `"pose", in this shape, each part short, concrete and physical: "<what ${name}'s body is doing and which way they're turned>. Left hand: <where it is and what it holds, touches or points at>. Right hand: <the same>." Show the action in the middle of happening, and keep what they hold, point at or look at as the line has it (the view, a menu, a glass). When the line has two things they do (pulls out a chair, gesturing to the view), show both: one to each hand, or a nod or a glance in the face. Make each gesture big enough to read in a still picture: an arm stretched out toward what they show, not a small movement of a hand.`,
        `"face": the look on their face, ${FACE_RULE} And where they're looking: at what they nod at, reach for or are busy with, else toward the camera.`,
        `Only what the line says or plainly implies: add no new act, no other person and nothing that isn't everyday and safe for work. ${name}'s lines just before are only for what carries on: what they still hold, where they sit or stand. Never "likely" or "maybe".`,
        `The other person in the scene is where the camera is and is never in the picture: never describe them or anything of theirs, never name them and never write "you". Only where ${name} reaches for or looks at them, say "toward the camera".`,
        `Never write ${name}'s name: say ${input.pronouns?.startsWith("she") ? '"she"' : input.pronouns?.startsWith("he") ? '"he"' : '"they"'}.`,
        'Reply with JSON only: {"pose": "...", "face": "..."}',
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `Where: ${input.place}.`,
        ...(before.length ? [`${name}'s lines just before:`, ...before.map((e) => `- ${clip(e, 300)}`)] : []),
        `${name}'s line, the moment:`,
        ...(input.action?.trim() ? [`What ${name} does: ${input.action.trim()}`] : []),
        `${input.action?.trim() ? "What they say" : "The line"}: ${words || "(nothing said)"}`,
        ...(feeling ? [feeling] : []),
      ].join("\n"),
    },
  ];
}

/**
 * The read for a texted reply (pure): the selfie they'd send with it. Only their own messages: the one pictured and the
 * few before it (what they're up to often came earlier), how they feel (lib/feelings.ts), where their last picture was
 * taken (`place`: without it they were in a parked car and, half a minute later, at their desk) and a line of who they
 * are, so "somewhere everyday" is theirs. Nothing the person wrote is read.
 */
export function textMomentMessages(input: { name: string; pronouns: string | null; text: string; earlier?: readonly string[]; feelings?: Feelings | null; about?: string | null; place?: string | null }): { role: "system" | "user"; content: string }[] {
  const name = shortName(input.name);
  const they = input.pronouns?.startsWith("she") ? '"she"' : input.pronouns?.startsWith("he") ? '"he"' : '"they"';
  const feeling = input.feelings && Object.keys(input.feelings).length ? `How ${name} feels right now (each 1-10): ${feelingsText(input.feelings)}.` : null;
  return [
    {
      role: "system",
      content: [
        `You read the text messages ${name} just sent and describe, for an illustrator, the selfie ${name} would take right now to send with the last one, so the picture shows the mood and the moment, not a portrait.`,
        `"other": where the person they're texting is, if ${name}'s messages touch on it, else null. ${name} is answering what that person just said, so a place ${name} asks about, jokes about or gives advice on is that person's, even when it isn't said whose it is ("Stuck on a train, though. Where are you headed?", "Night shifts, the enemy of soup. Did you eat?"). ${name} isn't there.`,
        `"where": where ${name} is as they send it, as ${name} says of themselves or plainly implies ("I'm still in bed", "my kitchen's a mess"), in this message or one before it, and never the place in "other", with every detail of it the messages give (a colour, the weather, a thing that went wrong), since that's what the picture is about; when they don't say, somewhere everyday that fits who they are and what they're talking about, with one or two concrete details of the place. If their last picture's place is given, they're still there unless a message says or implies they've moved: name the same place, with another detail of it.`,
        `"pose": what their body is doing and what their free hand is doing (holding a mug, pushing back their hair, pointing at something behind them). The other arm is stretched out toward the camera to take the picture. Never mention the phone: it's the camera.`,
        `"face": the look on their face: the feeling of the message (teasing, sulking, giddy, embarrassed, tired), ${FACE_RULE}`,
        'Only what the messages say or plainly imply, everyday and safe for work: no other person, nothing explicit. Never "likely" or "maybe".',
        `The person they're texting is never in the picture: never describe them or anything of theirs, never name them and never write "you". Never write ${name}'s name: say ${they}.`,
        'Reply with JSON only: {"other": "..." or null, "where": "...", "pose": "...", "face": "..."}',
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        ...(input.about?.trim() ? [`Who ${name} is: ${clip(input.about, 240)}`] : []),
        ...(input.place?.trim() ? [`${name}'s last picture, a little earlier, was taken here: ${clip(input.place, 300)}`] : []),
        ...((input.earlier ?? []).filter(Boolean).length ? [`${name}'s messages just before:`, ...(input.earlier ?? []).filter(Boolean).map((e) => `- ${clip(e, 300)}`)] : []),
        `${name}'s message, the moment: ${clip(input.text, 1000) || "(nothing said)"}`,
        ...(feeling ? [feeling] : []),
      ].join("\n"),
    },
  ];
}

/** The read's answer, or null when it isn't the JSON asked for. A face said at the end of the pose is taken out of it. Pure. */
export function parsePictureRead(raw: string): PictureRead | null {
  try {
    const o = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Record<string, unknown>;
    const field = (k: string) => (typeof o[k] === "string" ? (o[k] as string).replace(/\s+/g, " ").trim() : "");
    const [pose, faceInPose = ""] = field("pose").split(/\s*\bFace: */);
    const read = { where: field("where") || null, pose: pose.length >= 6 ? pose : null, face: field("face") || faceInPose || null };
    return read.where || read.pose || read.face ? read : null;
  } catch {
    return null;
  }
}

/**
 * How the moment looks, in the words the picture is drawn from (sceneMomentMessages, textMomentMessages): one short call
 * on the show's cheap path (the companions' writer on a short leash, else the show's free model, never After Dark's: the
 * readers lib/companion-scene-reads.ts uses), and what it cost. Null when it can't be read (reads off, a timeout, an
 * error, an answer it can't use): the picture is drawn from the reply's own words, as before. Its words still pass
 * through the prompt's rules (usable). Never throws.
 */
export async function readPicture(db: Db, messages: { role: "system" | "user"; content: string }[]): Promise<{ read: PictureRead | null; usd: number }> {
  let usd = 0;
  try {
    const scripted = companionReaderForTests();
    let model: Model | null;
    if (scripted !== undefined) model = scripted;
    else {
      // Loaded here: lib/companion.ts imports this module (companionPictures).
      const { companionWriter } = await import("./companion");
      const writer = await companionWriter(db, process.env, { timeoutMs: POSE_TIMEOUT_MS, retryDelaysMs: [] }).catch(() => null);
      model = writer ?? getModel(undefined, false, POSE_TIMEOUT_MS);
    }
    if (!model) return { read: null, usd };
    const raw = await model.complete(messages, { temperature: 0.2, maxTokens: POSE_REPLY_TOKENS, onUsage: (u) => void (usd += typeof u.cost === "number" ? u.cost : 0) });
    return { read: parsePictureRead(raw), usd };
  } catch (err) {
    console.warn(`[companion] a picture's moment couldn't be read: ${err instanceof Error ? err.message.slice(0, 160) : "error"}`);
    return { read: null, usd };
  }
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
  feelings: Feelings | null;
  painful: boolean;
};

/** How many of their own replies before the pictured one are read ("you've caught me in the car home" was four back, live, 2026-12-29). */
const REPLIES_BEFORE = 5;

/** Their own replies just before this one, oldest first, texted or in the same scene as it was: what they were up to. */
async function repliesBefore(db: Db, threadId: string, m: Pick<ReplyRow, "id">): Promise<{ text: string; action: string | null }[]> {
  const { rows } = await db
    .query<{ text: string; action: string | null }>(
      `select r.text, r.action from companion_messages r join companion_messages m on m.id = $2 and m.thread_id = r.thread_id
        where r.thread_id = $1 and r.role = 'character' and r.replaced_by is null and r.via <> 'photo' and not r.painful and r.id <> m.id and r.created_at <= m.created_at and r.scene is not distinct from m.scene
        order by r.created_at desc, r.id desc limit ${REPLIES_BEFORE}`,
      [threadId, m.id],
    )
    .catch(soft("companion picture: replies before", { rows: [] }));
  return rows.reverse();
}

/** How long after a texted picture the next one is still taken in the same place. */
const SAME_PLACE_HOURS = 2;

/** Where their last texted picture was taken, when it was of a reply sent shortly before this one; null for none. */
async function lastPlace(db: Db, threadId: string, m: Pick<ReplyRow, "id">): Promise<string | null> {
  const { rows } = await db
    .query<{ prompt: string | null }>(
      `select p.prompt from companion_pictures p join companion_messages r on r.id = p.message_id join companion_messages m on m.id = $2
        where p.thread_id = $1 and p.status = 'ready' and r.scene is null and r.id <> m.id and r.created_at between m.created_at - interval '${SAME_PLACE_HOURS} hours' and m.created_at
        order by r.created_at desc, p.created_at desc limit 1`,
      [threadId, m.id],
    )
    .catch(soft("companion picture: last place", { rows: [] }));
  return whereOf(rows[0]?.prompt);
}

/**
 * Draws a picture of the moment a reply describes and keeps it with the reply (the module's header has the rules).
 * `buy`: the button showed the price, so a bought date may buy a bundle when nothing else pays for this one.
 */
export async function drawCompanionPicture(db: Db, userId: string, threadId: string, messageId: string, baseUrl: string, opts: { buy?: boolean; now?: Date } = {}): Promise<CompanionPictureDrawn | CompanionPictureFail> {
  const now = opts.now ?? new Date();
  const m = (
    await db.query<ReplyRow>(
      `select m.id, m.role, m.text, m.replaced_by, m.via, m.scene, m.action, m.form, m.painful, t.character_id, t.paused_at,
              coalesce(m.feelings, (select d.feelings from companion_messages d where d.id = m.draw)) as feelings
         from companion_messages m join companion_threads t on t.id = m.thread_id
        where m.id = $1 and t.id = $2 and t.user_id = $3 and ${knownThreadSql("t")}`,
      [messageId, threadId, userId],
    )
  ).rows[0];
  // A reply standing in the thread: never their own line, a draw set aside, a photo from a date, a line of the house's, or
  // an answer to somebody who was hurt (lib/hurt.ts).
  if (!m || m.role !== "character" || m.replaced_by || m.via === "photo" || m.painful) return NOT_FOUND;
  if (m.paused_at) return fail(409, "paused", msg("This conversation is paused. Carry on when you're ready."));
  const setUp = await pgSetUp(db);
  if (!setUp.ready) return fail(503, "not_set_up", msg("Pictures aren't available right now."));
  const character = await loadCharacter(db, m.character_id);
  if (!character) return NOT_FOUND;
  // What the person goes by in scenes, only to keep it out of the picture's words: nothing else of theirs is read.
  const persona = (await db.query<{ name: string | null }>(`select name from personas where user_id = $1`, [userId]).catch(() => ({ rows: [] as { name: string | null }[] }))).rows[0];
  const viewerNames = (persona?.name ?? "").split(/\s+/).filter((w) => w.length >= 2);
  const scene = isScenePlace(m.scene) ? m.scene : null;
  const [face, backdropPath] = [await faceReference(db, character, baseUrl), scene ? venueBackdrop(scene) : null];
  // The place only with a face to keep (without one it's a new picture from words), and then FIRST: the picture the
  // edit draws on, with them put into it, posed anew (companionPicturePrompt has why).
  const backdrop = face && backdropPath ? new URL(backdropPath, baseUrl).toString() : null;
  const moment: PictureMoment = { scene, action: m.action, text: m.text, form: m.form === "story" ? "story" : null, feelings: m.feelings };
  const shape = { hasFace: Boolean(face), hasPlace: Boolean(backdrop), viewerNames, temperament: temperamentOf(character) };
  let prompt = companionPicturePrompt(character, moment, shape);
  // The show's PG word check before anything is claimed, counted or spent.
  if (!checkPgPictureText({ prompt }).ok) return fail(422, "refused", msg("That moment can't be pictured here: the show keeps its pictures for everyone."));
  if (await overLimit(db, "companion_picture", userId, COMPANION_PICTURE_LIMITS, now)) return fail(429, "rate_limited", msg("That's a lot of pictures for now. Come back in a bit."));
  if (await overLimit(db, "companion_picture_all", "all", COMPANION_PICTURE_ALL, now)) return fail(503, "busy", msg("Pictures are busy right now. Try again later: nothing was taken."));
  // One at a time for a reply: claimed in one statement, let go when the draw ends either way.
  const claimed = await db.query(
    `update companion_messages set picture_at = now() where id = $1 and thread_id = $2 and (picture_at is null or picture_at <= now() - interval '${MOMENT_PICTURE_CLAIM_MINUTES} minutes') returning id`,
    [messageId, threadId],
  );
  if (!claimed.rows.length) return fail(409, "drawing", msg("That picture is already being taken. It shows here as soon as it's ready."));
  const started = Date.now();
  try {
    const ticket = await takeExtra(db, userId, "picture", { buy: opts.buy, now });
    if (!ticket.ok) return { ok: false, status: ticket.status, error: ticket.error, message: ticket.message, price: ticket.price };
    const id = randomUUID();
    // How they're posed at that moment, the look on their face and, texted, where they are: one short read, only for a
    // try that's paid for. Words the PG check won't have leave the prompt as it was.
    const [before, place] = await Promise.all([repliesBefore(db, threadId, m), scene ? null : lastPlace(db, threadId, m)]);
    const them = { name: character.name, pronouns: character.pronouns ?? null, text: m.text, feelings: m.feelings };
    const { read, usd: readUsd } = await readPicture(
      db,
      scene
        ? sceneMomentMessages({ ...them, place: venuePhrase(scene), action: m.action, earlier: before.map((r) => [r.action, r.text].filter(Boolean).join(". ")) })
        : textMomentMessages({ ...them, earlier: before.map((r) => r.text), about: character.bio ?? null, place }),
    );
    const posed = read ? companionPicturePrompt(character, moment, { ...shape, ...read }) : prompt;
    if (checkPgPictureText({ prompt: posed }).ok) prompt = posed;
    const drawn = await drawCheckedPg(db, { prompt, images: [backdrop, face].filter((x): x is string => Boolean(x)), ratio: "3:4" });
    drawn.usd += readUsd;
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
      where p.id = $1 and t.id = $2 and t.user_id = $3 and p.status = 'ready' and ${knownThreadSql("t")}`,
    [pictureId, threadId, userId],
  );
  return rows[0] ?? null;
}

/** The bytes of a picture kept in Postgres, or from the store when it's there (the route redirects instead). */
export const companionPictureBytes = (f: { data: Buffer | null; object_key: string | null }) => readBytes(f);
