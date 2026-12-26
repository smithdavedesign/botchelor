import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { addDays, dayDiff, isDay, isoDay } from "@/lib/chart";
import { getDb } from "@/lib/db";
import { loadFrontDoor } from "@/lib/front-door";
import { handle, json } from "@/lib/http";

export const dynamic = "force-dynamic";

const MAX_DAYS = 365;

/**
 * Owner-only: the /meet front-door test's readout for the analytics page's Engagement tab (lib/front-door.ts), per door.
 * ?from= and ?to= are UTC days (the last 30 by default, at most a year); ?include_ours=1 counts our own browsers too.
 * The admin password (x-frontier-key) or a signed-in admin account.
 */
export const GET = handle(async (req) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const p = new URL(req.url).searchParams;
  const today = isoDay(new Date());
  let to = isDay(p.get("to")) && p.get("to")! <= today ? p.get("to")! : today;
  let from = isDay(p.get("from")) ? p.get("from")! : addDays(to, -29);

  if (from > to) [from, to] = [to, from];

  if (dayDiff(from, to) + 1 > MAX_DAYS) from = addDays(to, -(MAX_DAYS - 1));

  return json(await loadFrontDoor(await getDb(), { from, to, includeOurs: p.get("include_ours") === "1" }));
});
