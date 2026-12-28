import { AI_HEADERS, aiBody } from "@/lib/ai-mark";
import { cacheOf, mayOpen } from "@/lib/asset-gate";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { libraryClipFile } from "@/lib/live-face/ditto-clips";

type Ctx = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

/**
 * One clip of a character's Ditto library (lib/live-face/ditto-clips.ts): their idle or a reaction, an MP4 rendered
 * once from the kit's PG-checked portrait. Only a ready clip is served; a clip never changes once it is, so it's
 * cached for a year (a new portrait means new rows), or for its owner alone while the character is off the show. Marked
 * AI-generated like every picture a model drew here.
 */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const file = await libraryClipFile(await getDb(), id, (keptFor) => mayOpen(req, keptFor));
  if (!file) return json({ error: "not_found" }, 404);
  return new Response(aiBody(file.bytes, file.mime), { status: 200, headers: { "content-type": file.mime, "cache-control": cacheOf(file.kept_for), ...AI_HEADERS } });
});
