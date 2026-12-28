import { z } from "zod";
import { track } from "@/lib/analytics";
import { getDb, type Db } from "@/lib/db";
import {
  bioRenamed,
  castFor,
  draftFromReading,
  expressCreateOn,
  expressFailureLine,
  expressMessages,
  EXPRESS_TEXT_MAX,
  EXPRESS_TEXT_MIN,
  EXPRESS_TIMEOUT_MS,
  fieldsFromReply,
  namedInWords,
  saidFromReply,
  saidMessages,
  screenExpressText,
  type DraftReading,
  type ExpressFailure,
} from "@/lib/express-create";
import { NAME_MAX } from "@/lib/field-limits";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { readyToDate, stillMissing } from "@/lib/import-character";
import { EXPRESS_DRAFT_ALL_LIMITS, EXPRESS_DRAFT_IP_LIMITS, EXPRESS_DRAFT_LIMITS, overLimit, visitorKey } from "@/lib/limits";
import { getModel, type ChatMessage } from "@/lib/model";
import { suggestFreeNames } from "@/lib/free-names";
import { nameCheck, namesInUse } from "@/lib/name-check";
import { soft } from "@/lib/soft";

const Body = z.object({
  text: z.string().trim().min(EXPRESS_TEXT_MIN, "Describe them in a sentence or two first.").max(EXPRESS_TEXT_MAX, `At most ${EXPRESS_TEXT_MAX} characters.`),
  name: z.string().trim().max(NAME_MAX).optional(),
  /** "Another take" on the same words, and which one: somebody else, with another face. */
  take: z.number().int().min(1).max(99).optional(),
});

/**
 * One answer from the show's FREE model (allowPaid false), as /import's reader: never the frontier model, whatever
 * FRONTIER_DEFAULT says. The least thinking there is: the draft's prompt set "low" off thinking for 1 to 2 s one time in three.
 */
const ask = (messages: ChatMessage[], temperature: number, maxTokens: number) => getModel("minimal", false).complete(messages, { temperature, maxTokens });

/**
 * The words read twice: what they say about who this is, then the whole character, cast blind wherever they say nothing
 * (lib/express-create.ts castFor). A draft nobody can read, or with a field missing (the model misspells one now and
 * then), is asked for once more. Null when nothing readable came.
 */
async function readWords(text: string, name: string, again: boolean): Promise<DraftReading | null> {
  const said = saidFromReply(await ask(saidMessages(text, name), 0, 200), text, name);
  const cast = said && castFor(Math.random(), said);
  let reading: DraftReading | null = null;
  for (let tries = 0; tries < 2 && !(reading?.personality && reading.wants && reading.dislikes); tries++) {
    reading = fieldsFromReply(await ask(expressMessages(text, cast, again), 0.8, 700)) ?? reading;
  }
  return reading && { ...reading, gender: cast?.who ?? reading.gender, ethnicity: cast?.ethnicity ?? reading.ethnicity, look: cast?.look };
}

/** readWords, or "timeout" after EXPRESS_TIMEOUT_MS: the model's own timeout and retries can run to a minute. */
async function readInTime(...words: Parameters<typeof readWords>): Promise<DraftReading | "timeout" | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"timeout">((done) => {
    timer = setTimeout(() => done("timeout"), EXPRESS_TIMEOUT_MS);
  });
  try {
    // One that fails after we stopped waiting is caught here too, so it's never an unhandled rejection.
    return await Promise.race([readWords(...words).catch(soft("one-sentence draft", null)), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A name nobody on the show has (names are unique, #734/#737; lib/name-check.ts). The model's own when it's free; else
 * its first name with another surname, since the model picked it for this character; else, with no usable name at all, a
 * whole new one that leans the way their pronouns do. Never a house cast member's first name: those are the show's
 * regulars (2026-11-22 audit: a draft was called "Barnaby" beside Barnaby Thorne), unless their own words gave it.
 */
async function freeName(db: Db, wanted: string, pronouns: string, text: string, asker: string): Promise<string> {
  if (!wanted) return suggestFreeNames("", await namesInUse(db, "", asker), { count: 1, pronouns, seed: text })[0] ?? "";
  const first = wanted.trim().split(/\s+/)[0].toLowerCase();
  const [{ twin, freeNames }, { rows: house }] = await Promise.all([
    nameCheck(db, wanted, { asker }),
    db.query(`select 1 from characters where is_house and split_part(lower(trim(name)), ' ', 1) = $1 limit 1`, [first]),
  ]);
  const keepFirst = !house.length || namedInWords(text, wanted);
  if (!twin && keepFirst) return wanted;
  return (await freeNames({ count: 1, pronouns, keepFirst }))[0] ?? "";
}

/**
 * One-sentence create (lib/express-create.ts): `{ text, name?, take? }` in, a whole builder draft out, written by the show's
 * free model through the import reader's mapping and screen. 200 `{ draft, ready, missing, invented, dropped,
 * name_taken?, free_names? }`. Every refusal carries `reason` and the one sentence the builder shows when it opens its
 * usual form instead: 422 (the words are refused by the show's rules, before any model reads them, or the draft was),
 * 429 (the caps in lib/limits.ts: per visitor, per address, across everyone), 503 (the model is down, slow or answered
 * something unreadable), 404 when EXPRESS_CREATE=0. Nothing is saved: the builder's own steps and POST /api/characters
 * judge the character, and the person still ticks the box.
 */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  // `past_pg`: refused for going past PG (lib/adult/past-pg.ts), so the builder may offer After Dark instead of a dead end.
  const refuse = (status: number, reason: ExpressFailure, message?: string | null, pastPg = false) => {
    track("express_draft", { ok: false, reason });
    return json({ error: reason, reason, message: expressFailureLine(reason, message), ...(pastPg ? { past_pg: true } : {}) }, status, sess);
  };
  if (!expressCreateOn()) return refuse(404, "off");
  const { text, name = "", take = 0 } = parseBody(Body, await readJson(req), "invalid_draft");

  // Refused before any model reads it, by the check the bio would meet at the save.
  const screened = screenExpressText(text, name);
  if (!screened.ok) return refuse(422, screened.reason, screened.message, screened.pastPg === true);

  const db = await getDb();
  const visitor = visitorKey(req.headers);
  const limited =
    (await overLimit(db, "express_draft_user", sess.userId, EXPRESS_DRAFT_LIMITS)) ||
    (visitor !== null && (await overLimit(db, "express_draft", visitor, EXPRESS_DRAFT_IP_LIMITS))) ||
    (await overLimit(db, "express_draft_all", "all", EXPRESS_DRAFT_ALL_LIMITS));
  if (limited) return refuse(429, "limited");

  const reading = await readInTime(text, name, take > 0);
  if (reading === "timeout") return refuse(503, "timeout");
  if (!reading) return refuse(503, "model");

  const drafted = draftFromReading(reading, text, name, take);
  if (!drafted.ok) return refuse(422, drafted.reason, drafted.message);
  const { draft, invented, dropped } = drafted;

  // The name they typed stays theirs: when someone has it, the builder opens on Identity with the free ones to pick.
  // An invented one is swapped for a free one here, so the draft is never stopped by a name they didn't choose.
  let nameTaken = false;
  let freeNames: string[] = [];
  if (name.trim() && draft.sheet.name) {
    const check = await nameCheck(db, draft.sheet.name, { asker: sess.userId });
    if (check.twin) {
      nameTaken = true;
      freeNames = await check.freeNames({ keepFirst: true, pronouns: draft.pronouns });
    }
  } else {
    const wanted = draft.sheet.name;
    draft.sheet.name = await freeName(db, wanted, draft.pronouns, text, sess.userId);
    draft.sheet.bio = bioRenamed(draft.sheet.bio, wanted, draft.sheet.name);
    invented.name ||= draft.sheet.name !== wanted;
  }
  const missing = stillMissing(draft);
  const ready = readyToDate(draft) && !nameTaken;
  track("express_draft", { ok: true, ready, invented_name: invented.name, look: Boolean(draft.extras.looks?.gender) });
  return json({ draft, ready, missing, invented, dropped, ...(nameTaken ? { name_taken: true, free_names: freeNames } : {}) }, 200, sess);
});
