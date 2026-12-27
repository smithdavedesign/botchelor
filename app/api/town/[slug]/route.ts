import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { isTownPhase, townOn, townPhase } from "@/lib/town-map";
import { sharedTownFacts, townWorld } from "@/lib/town-now";
import { townRoom } from "@/lib/town-room";
import { ROOM_IDS, buildRoom } from "@/lib/town-rooms";

export const dynamic = "force-dynamic";

/**
 * The walkable town as of now, arriving in one neighbourhood (lib/town-now.ts), at the visitor's time of day (?phase=). Read by the
 * street's page when the visitor's clock differs from the one it was drawn for; with ?room=, one of that street's rooms
 * (lib/town-room.ts). Public and the same for everyone: the facts are shared for a minute, and nothing about who asks is
 * read or kept.
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  if (!townOn()) return json({ error: "not_found", message: "Not found." }, 404);
  const { slug } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const asked = q.get("phase");
  const room = ROOM_IDS.find((id) => id === q.get("room") && buildRoom(id).slug === slug);
  const now = new Date();
  const facts = await sharedTownFacts(await getDb(), now);
  const phase = isTownPhase(asked) ? asked : townPhase(now.getUTCHours());
  const view = room ? townRoom(facts, room, phase) : townWorld(facts, slug, phase);
  if (!view) return json({ error: "not_found", message: "No such street in Heartsease." }, 404);
  const res = json(view);
  res.headers.set("cache-control", "public, max-age=60");
  return res;
});
