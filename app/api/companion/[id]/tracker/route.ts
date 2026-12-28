import { z } from "zod";
import { getCompanionTracker, saveCompanionTracker } from "@/lib/companion-scene-reads";
import { SHOW_SHEET_FIELDS } from "@/lib/companion-sheet";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { SHEET_FIELD_MAX } from "@/lib/scene-sheet";
import { companionRefusal, typedTooMuch } from "../../access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

/** One or more of the sheet's lines, each a person's correction (an empty one clears it). */
const Input = z.object(Object.fromEntries(SHOW_SHEET_FIELDS.map((f) => [f, z.string().max(SHEET_FIELD_MAX * 2).optional()]))).strict();

/**
 * A companion scene's continuity sheet, "Where things stand" (lib/companion-sheet.ts; lib/companion-scene-reads.ts):
 * GET the sheet as it holds now (read first for the newest reply when it hasn't been), PUT a line corrected. Open to
 * the same people as sending (../../access.ts), and not found for someone else's thread. Free, but a correction is read
 * as a message is, so it counts toward the limit on those (typedTooMuch).
 */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return refused;
  const r = await getCompanionTracker(db, sess.userId, id);
  if (!r.ok) {
    const { ok: _ok, status, ...body } = r;
    return json(body, status, sess);
  }
  return json({ tracker: r.tracker }, 200, sess);
});

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return refused;
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const tooMuch = await typedTooMuch(db, req, sess);
  if (tooMuch) return tooMuch;
  const r = await saveCompanionTracker(db, sess.userId, id, input);
  if (!r.ok) {
    const { ok: _ok, status, ...body } = r;
    return json(body, status, sess);
  }
  return json({ tracker: r.tracker }, 200, sess);
});
