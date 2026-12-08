import { clipSeason, clipSource, cleanWho, resolveTextTarget, textLanding } from "@/lib/clip-text";
import { getDb } from "@/lib/db";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * The short address a clip ends on (lib/clip-text.ts): botchelor.com/text/teo goes to Teo's page, where Text comes
 * first, with the visit tagged utm_source=clip (or ?s=<channel>), so admin analytics can count what the clips bring.
 * Temporary (307): who a tail names can change between seasons. A tail that names nobody public goes to the cast.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ who: string }> }) => {
  const who = cleanWho((await ctx.params).who);
  const id = who ? await resolveTextTarget(await getDb(), who) : null;
  const source = clipSource(new URL(req.url).searchParams.get("s"));
  return new Response(null, { status: 307, headers: { location: textLanding(id, { who: id ? who : null, source, season: clipSeason() }), "cache-control": "no-store" } });
});
