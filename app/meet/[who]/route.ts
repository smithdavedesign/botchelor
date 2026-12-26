import { handle } from "@/lib/http";
import { meetDoor } from "@/lib/meet-door";

export const dynamic = "force-dynamic";

/**
 * The address the daily clips end on (scripts/clips/text-link.mjs): botchelor.com/meet/teo, the same tail as
 * /text/teo. A new visitor is dealt one of the front-door test's two doors, kept for good (a cookie it shares with bare
 * /meet): the plain page, where /text/teo lands, or the street Teo is on, walking straight up to him. Someone nobody can
 * text or find in town, and every visit while the town is closed, goes where /text/<who> goes (lib/meet-door.ts).
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ who: string }> }) => meetDoor(req, (await ctx.params).who));
