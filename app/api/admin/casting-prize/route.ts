import { z } from "zod";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { auditionSeasonId } from "@/lib/auditions";
import { castingPrize, confirmCastingPrize, markPrizePaid, prizeResult, prizeStandings } from "@/lib/casting-prize";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const SEASON = /^\d{4}-\d{2}-01$/;

/**
 * A season's casting prize for an admin's eye (lib/casting-prize.ts): what it is, every audition as the prize sees it
 * (the votes that count, all its votes and how many are guests', shortlisted, taped, posted, and so whether it can win),
 * and the result once it's decided, held until an admin confirms it. `?season=` names a
 * season by its first day; without it, the season auditions are open for now.
 */
export const GET = handle(async (req: Request) => {
  const db = await getDb();
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 401);
  const asked = new URL(req.url).searchParams.get("season");
  const season = asked && SEASON.test(asked) ? asked : auditionSeasonId();
  const [standings, result] = await Promise.all([prizeStandings(db, season), prizeResult(db, season)]);
  return json({ season_id: season, prize: castingPrize(season), standings, result });
});

const Input = z.discriminatedUnion("action", [
  z.object({ season: z.string().regex(SEASON), action: z.literal("confirm"), character_id: z.string().min(1).max(80).optional() }).strict(),
  z.object({ season: z.string().regex(SEASON), action: z.literal("paid") }).strict(),
]);

const CONFIRM_ERRORS = {
  not_decided: "That season's prize hasn't been decided yet: it is when the season's cast is picked.",
  already_confirmed: "That season's prize is already confirmed.",
  not_eligible: "That audition can't win: it has to be shortlisted, taped and posted, of a character still public and its owner's.",
} as const;

/**
 * `confirm`: releases a decided prize once an admin has looked at its votes, and tells the winner (`character_id` names
 * another audition that can win, when the votes for the decided one don't stand). `paid`: marks a confirmed prize paid,
 * once its winner has claimed it and been sent it.
 */
export const POST = handle(async (req: Request) => {
  const db = await getDb();
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 401);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  if (input.action === "confirm") {
    const r = await confirmCastingPrize(db, input.season, input.character_id ?? null);
    if (!r.ok) return json({ error: r.error, message: CONFIRM_ERRORS[r.error] }, 409);
    return json({ result: r.result });
  }
  if (!(await markPrizePaid(db, input.season))) return json({ error: "nothing_to_mark", message: "That season has no confirmed, unpaid prize." }, 409);
  return json({ result: await prizeResult(db, input.season) });
});
