import { z } from "zod";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { SLIDING_DOOR_IDS } from "@/lib/rules";
import { slidingDoorsFor } from "@/lib/simulation";

const Input = z.object({ change: z.enum(SLIDING_DOOR_IDS) });

/**
 * Sliding Doors (PRD): replay the owner's own date with one thing changed, reusing the stored seed.
 * No model call — the engine recomputes deterministically — so it costs nothing. For the owner of either character
 * (#2635), on their own side; anyone else is told why (403), and a private date stays unknown to them (404).
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const r = await slidingDoorsFor(await getDb(), id, sess.userId, input.change);
  if (!r.ok) return json({ error: r.error, message: r.message }, r.status, sess);
  return json(r.result, 200, sess);
});
