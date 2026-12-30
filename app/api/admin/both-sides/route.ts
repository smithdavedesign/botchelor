import { z } from "zod";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { track } from "@/lib/analytics";
import { bothSidesOn, dueSides, saveSides, SIDES_DATES_MAX, SIDES_MODEL_MAX } from "@/lib/both-sides";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const OFF = { error: "both_sides_off", message: "Both sides is switched off here (BOTH_SIDES=0)." };

/** The most sides one save may carry (two a date), and the upload's size: a telling as a model sent it, untidied. */
const SIDES_MAX = SIDES_DATES_MAX * 2;
const BODY_BYTES = 600 * 1024;

/**
 * Owner-only (lib/admin-auth.ts): the sides of aired dates still waiting to be told (lib/both-sides.ts dueSides), each
 * with the prompt that writes it, newest aired date first. `?dates=` how many dates (20, at most 60); `?house=1` only
 * dates between two of the show's own cast. scripts/both-sides/write-both-sides.mjs reads this on the owner's Mac and
 * runs the prompts on a local model; the site calls no model for it. A prompt holds its own character's private soul
 * and nobody else's, so it is handed to the owner alone and kept nowhere.
 */
export const GET = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);

  if (!bothSidesOn()) return json(OFF, 409);
  const query = new URL(req.url).searchParams;
  const dates = Number(query.get("dates"));
  const jobs = await dueSides(await getDb(), { dates: Number.isFinite(dates) && dates > 0 ? dates : undefined, house: query.get("house") === "1" });

  return json({ sides: jobs, dates: new Set(jobs.map((j) => j.episode_id)).size });
});

const Body = z.object({
  action: z.literal("save"),
  sides: z.array(z.object({ episode_id: z.string().trim().min(1).max(80), side: z.enum(["a", "b"]), text: z.string().max(8_000) })).min(1).max(SIDES_MAX),
  written_by: z.string().trim().max(SIDES_MODEL_MAX).optional(),
});

/**
 * `save` checks the written sides and keeps the ones that pass (lib/both-sides.ts saveSides); each one is answered with
 * whether it was kept and, when it wasn't, why, so the script can write that side again.
 */
export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);

  if (!bothSidesOn()) return json(OFF, 409);
  const input = parseBody(Body, await readJson(req, BODY_BYTES), "invalid_request");
  const saved = await saveSides(await getDb(), { sides: input.sides, written_by: input.written_by });
  const kept = saved.filter((s) => s.kept).length;
  track("both_sides_saved", { kept, refused: saved.length - kept, model: input.written_by ?? null });

  return json({ kept, refused: saved.filter((s) => !s.kept), sides: saved });
});
