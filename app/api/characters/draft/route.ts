import { z } from "zod";
import { track } from "@/lib/analytics";
import { getDb, type Db } from "@/lib/db";
import {
  draftFromReading,
  expressCreateOn,
  expressFailureLine,
  EXPRESS_PROMPT,
  EXPRESS_TEXT_MAX,
  EXPRESS_TEXT_MIN,
  EXPRESS_TIMEOUT_MS,
  fieldsFromReply,
  screenExpressText,
  type ExpressFailure,
} from "@/lib/express-create";
import { NAME_MAX } from "@/lib/field-limits";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { readyToDate, stillMissing, type SourceFields } from "@/lib/import-character";
import { EXPRESS_DRAFT_ALL_LIMITS, EXPRESS_DRAFT_IP_LIMITS, EXPRESS_DRAFT_LIMITS, overLimit, visitorKey } from "@/lib/limits";
import { getModel } from "@/lib/model";
import { suggestFreeNames } from "@/lib/free-names";
import { nameCheck, namesInUse } from "@/lib/name-check";

const Body = z.object({
  text: z.string().trim().min(EXPRESS_TEXT_MIN, "Describe them in a sentence or two first.").max(EXPRESS_TEXT_MAX, `At most ${EXPRESS_TEXT_MAX} characters.`),
  name: z.string().trim().max(NAME_MAX).optional(),
});

/**
 * The model's reading of the words, or "timeout" after EXPRESS_TIMEOUT_MS: its own timeout and retries can run to a
 * minute. A reply nobody can read is asked for once more inside the same wait (a whole draft takes about a second).
 */
async function ask(text: string): Promise<SourceFields | "timeout" | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"timeout">((done) => {
    timer = setTimeout(() => done("timeout"), EXPRESS_TIMEOUT_MS);
  });
  try {
    for (let tries = 0; tries < 2; tries++) {
      // The show's FREE model only (allowPaid false), as /import's reader: never the frontier model, whatever FRONTIER_DEFAULT
      // says. The least thinking there is: this prompt set "low" off thinking for 1 to 2 s one time in three.
      const call = getModel("minimal", false).complete(
        [
          { role: "system", content: EXPRESS_PROMPT },
          { role: "user", content: text },
        ],
        { temperature: 0.8, maxTokens: 700 },
      );
      // A call that fails after we stopped waiting must not become an unhandled rejection.
      call.catch(() => {});
      const raw = await Promise.race([call, late]);
      if (raw === "timeout") return raw;
      const reading = fieldsFromReply(raw);
      if (reading) return reading;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A name nobody on the show has (names are unique, #734/#737; lib/name-check.ts). The model's own when it's free; else
 * its first name with another surname, since the model picked it for this character; else, with no usable name at all, a
 * whole new one that leans the way their pronouns do. Never a house cast member's first name: those are the show's
 * regulars (2026-11-22 audit: a draft was called "Barnaby" beside Barnaby Thorne).
 */
async function freeName(db: Db, wanted: string, pronouns: string, seedText: string, asker: string): Promise<string> {
  if (!wanted) return suggestFreeNames("", await namesInUse(db, "", asker), { count: 1, pronouns, seed: seedText })[0] ?? "";
  const first = wanted.trim().split(/\s+/)[0].toLowerCase();
  const [{ twin, freeNames }, { rows: house }] = await Promise.all([
    nameCheck(db, wanted, { asker }),
    db.query(`select 1 from characters where is_house and split_part(lower(trim(name)), ' ', 1) = $1 limit 1`, [first]),
  ]);
  if (!twin && !house.length) return wanted;
  return (await freeNames({ count: 1, pronouns, keepFirst: !house.length }))[0] ?? "";
}

/**
 * One-sentence create (lib/express-create.ts): `{ text, name? }` in, a whole builder draft out, written by the show's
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
  const { text, name = "" } = parseBody(Body, await readJson(req), "invalid_draft");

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

  const reading = await ask(text);
  if (reading === "timeout") return refuse(503, "timeout");
  if (!reading) return refuse(503, "model");

  const drafted = draftFromReading(reading, text, name);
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
    draft.sheet.name = await freeName(db, draft.sheet.name, draft.pronouns, text, sess.userId);
    invented.name = Boolean(draft.sheet.name);
  }
  const missing = stillMissing(draft);
  const ready = readyToDate(draft) && !nameTaken;
  track("express_draft", { ok: true, ready, invented_name: invented.name, look: Boolean(draft.extras.looks?.gender) });
  return json({ draft, ready, missing, invented, dropped, ...(nameTaken ? { name_taken: true, free_names: freeNames } : {}) }, 200, sess);
});
