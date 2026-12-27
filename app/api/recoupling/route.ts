import { z } from "zod";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { TOO_MANY_VOTES, voteLimited } from "@/lib/limits";
import { recouplingBoard, voteRecoupling } from "@/lib/recoupling";
import { SHOW_ID } from "@/lib/show-id";
import { liveShowRun, type ShowRun } from "@/lib/show-run";
import type { Db } from "@/lib/db";

const VoteInput = z.object({ pick: z.string().min(1).max(120), show: z.string().max(40).optional() });

const NO_NIGHT = { error: "no_recoupling", message: "No recoupling night is coming up." };

/** Botchelor's night (null) unless another show is named and running (Bot Island's: ?show=bot-island); false: it isn't. */
async function nightOf(db: Db, show: string | null | undefined): Promise<ShowRun | null | false> {
  if (!show || show === SHOW_ID) return null;
  return (await liveShowRun(db, show)) ?? false;
}

/** The recoupling night's vote and countdown (lib/recoupling.ts), as this viewer sees it: Botchelor's, or ?show='s. */
export const GET = handle(async (req) => {
  const sess = session(req);
  const db = await getDb();
  const run = await nightOf(db, new URL(req.url).searchParams.get("show"));
  const board = run === false ? null : await recouplingBoard(db, sess.isNew ? null : sess.userId, new Date(), run);
  if (!board) return json(NO_NIGHT, 404, sess);
  return json(board, 200, sess);
});

/** A vote (or a changed one) on the next recoupling night, Botchelor's or `show`'s: one a viewer, until the night runs. */
export const POST = handle(async (req) => {
  const sess = session(req);
  const input = parseBody(VoteInput, await readJson(req), "invalid_vote");
  const db = await getDb();
  if (await voteLimited(db, "recoupling_vote", req.headers)) return json(TOO_MANY_VOTES, 429, sess);
  const run = await nightOf(db, input.show);
  if (run === false) return json(NO_NIGHT, 404, sess);
  const result = await voteRecoupling(db, sess.userId, input.pick, new Date(), run);
  if (!result.ok) return json({ error: result.error, message: result.message }, result.status, sess);
  track("recoupling_vote", { show: run?.show.id ?? SHOW_ID });
  return json({ pick: result.pick }, 201, sess);
});
