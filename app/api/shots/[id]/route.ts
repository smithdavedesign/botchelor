import { AI_HEADERS, aiBody } from "@/lib/ai-mark";
import { cacheOf, mayOpen } from "@/lib/asset-gate";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { shotFile } from "@/lib/show-shots";

type Ctx = { params: Promise<{ id: string }> };

/**
 * One of the show kit's shots (lib/show-shots.ts): an expression or a moment, as WebP. The address ends in .webp so the
 * edge keeps it (Cloudflare caches by extension, app/Avatar.tsx sized). Only a ready shot is served, and a shot never
 * changes once it's ready, so it's cached for a year (for its owner alone while the character is off the show). PG-checked before it was kept; marked AI-generated.
 */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const file = await shotFile(await getDb(), decodeURIComponent(id).replace(/\.webp$/, ""), (keptFor) => mayOpen(req, keptFor));
  if (!file) return json({ error: "not_found" }, 404);
  return new Response(aiBody(file.bytes, file.mime), { status: 200, headers: { "content-type": file.mime, "cache-control": cacheOf(file.kept_for), ...AI_HEADERS } });
});
