import { z } from "zod";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { getThread, screenFact } from "@/lib/companion";
import { editFacts, FACT_MAX, listFacts } from "@/lib/companion-memory";
import { editLedger, listLedger } from "@/lib/companion-ledger";
import { companionRefusal, typedTooMuch } from "../../access";

type Ctx = { params: Promise<{ id: string }> };

const Edit = z.discriminatedUnion("op", [
  z.object({ op: z.literal("edit"), id: z.string().min(1).max(64), text: z.string().max(FACT_MAX * 2) }),
  z.object({ op: z.literal("add"), text: z.string().max(FACT_MAX * 2) }),
  z.object({ op: z.literal("pin"), id: z.string().min(1).max(64), pinned: z.boolean() }),
  z.object({ op: z.literal("delete"), id: z.string().min(1).max(64) }),
  z.object({ op: z.literal("forget_all") }),
  z.object({ op: z.literal("forget_sitting"), id: z.string().min(1).max(64) }),
  z.object({ op: z.literal("forget_self"), id: z.string().min(1).max(64) }),
  z.object({ op: z.literal("close_loop"), id: z.string().min(1).max(64) }),
]);

async function ownThreadOr404(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return { refused };
  const t = await getThread(db, sess.userId, id);
  if (!t.ok) return { refused: json({ error: t.error, message: t.message }, t.status, sess) };
  return { db, sess, id, view: t.view };
}

/** What the character knows about you (lib/companion-memory.ts): every fact, pinned first. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const o = await ownThreadOr404(req, ctx);
  if ("refused" in o) return o.refused!;
  return json({ character: o.view.character, facts: await listFacts(o.db, o.id), ledger: await listLedger(o.db, o.id) }, 200, o.sess);
});

/** One change to it: edit, add, pin, delete a fact, forget a night's notes or a line about itself, close a follow-up, or forget everything. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const o = await ownThreadOr404(req, ctx);
  if ("refused" in o) return o.refused!;
  const input = parseBody(Edit, await readJson(req), "invalid_request");
  if (input.op === "add" || input.op === "edit") {
    // It's read as a message is, so it counts as one. Past the limit no model is asked, and nothing is kept.
    const tooMuch = await typedTooMuch(o.db, req, o.sess);
    const refused = await screenFact(o.db, o.sess.userId, o.id, input.text, { mayAsk: !tooMuch });
    if (refused) {
      const { ok: _ok, status, ...body } = refused;
      return json(body, status, o.sess);
    }
    if (tooMuch) return tooMuch;
  }
  const problem =
    input.op === "forget_sitting" || input.op === "forget_self" || input.op === "close_loop"
      ? await editLedger(o.db, o.id, { op: input.op, id: input.id })
      : await editFacts(o.db, o.id, input);
  if (problem) return json({ error: "invalid_request", message: problem }, 400, o.sess);
  return json({ facts: await listFacts(o.db, o.id), ledger: await listLedger(o.db, o.id) }, 200, o.sess);
});
