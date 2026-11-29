import { z } from "zod";
import { isSignedInAdmin } from "@/lib/admins";
import { auditionSeasonId } from "@/lib/auditions";
import { castingPrize, markPrizePaid, prizeResult, prizeStandings } from "@/lib/casting-prize";
import { getDb } from "@/lib/db";
import { authFromRequest, handle, json, parseBody, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const SEASON = /^\d{4}-\d{2}-01$/;

/**
 * A season's casting prize for an admin's eye (lib/casting-prize.ts): what it is, every audition as the prize sees it
 * (votes, shortlisted, taped, posted, and so whether it can win), and the result once it's decided. `?season=` names a
 * season by its first day; without it, the season auditions are open for now.
 */
export const GET = handle(async (req: Request) => {
  const db = await getDb();
  if (!(await isSignedInAdmin(db, authFromRequest(req)))) return json({ error: "not_found" }, 404);
  const asked = new URL(req.url).searchParams.get("season");
  const season = asked && SEASON.test(asked) ? asked : auditionSeasonId();
  const [standings, result] = await Promise.all([prizeStandings(db, season), prizeResult(db, season)]);
  return json({ season_id: season, prize: castingPrize(season), standings, result });
});

const Input = z.object({ season: z.string().regex(SEASON), action: z.literal("paid") }).strict();

/** Marks a decided prize paid, once its winner has claimed it and been sent it. */
export const POST = handle(async (req: Request) => {
  const db = await getDb();
  if (!(await isSignedInAdmin(db, authFromRequest(req)))) return json({ error: "not_found" }, 404);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  if (!(await markPrizePaid(db, input.season))) return json({ error: "nothing_to_mark", message: "That season has no decided, unpaid prize." }, 409);
  return json({ result: await prizeResult(db, input.season) });
});
