import { readCompanionStory } from "@/lib/companion-scene-reads";
import { getDb } from "@/lib/db";
import { handle, json, session } from "@/lib/http";
import { refusalBody } from "../../../refusal";
import { companionRefusal } from "../../access";

// One small call on the show's cheap path, per request, never cached.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

/**
 * Reads how far a scene's roleplay story has got (lib/companion-scene-reads.ts readCompanionStory, the same as Step
 * in's): asked for by the page once a reply has landed, at most one reading a reply. Free and never counted. The answer
 * is the story as it now stands (its goal, how many beats have played, whether an ending is offered), or null for a
 * scene with none. Open to the same people as sending (../../access.ts), and not found for someone else's thread.
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess, id);

  if (refused) return refused;
  const r = await readCompanionStory(db, sess.userId, id);
  if (!r.ok) return json(await refusalBody(r), r.status, sess);
  return json({ story: r.story }, 200, sess);
});
