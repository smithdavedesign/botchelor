import { z } from "zod";
import { isSignedInAdmin } from "@/lib/admins";
import { getDb } from "@/lib/db";
import { authFromRequest, handle, json, parseBody, readJson } from "@/lib/http";
import { clearMinorFlag, confirmMinorFlag, listMinorFlags } from "@/lib/minor-flags";
import { frontierAuthorized } from "@/lib/model";

export const dynamic = "force-dynamic";

/** The admin password (x-frontier-key, like the other admin tools) or an admin account (lib/admins.ts). */
async function authorized(req: Request): Promise<boolean> {
  if (frontierAuthorized(req)) return true;
  return isSignedInAdmin(await getDb(), authFromRequest(req));
}

const NOT_AUTHORIZED = { error: "not_authorized", message: "Needs the admin password or an admin account." };

/** Owner-only: the ids that said they're under 18, waiting for a decision (lib/minor-flags.ts). */
export const GET = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  return json({ flags: await listMinorFlags(await getDb()) });
});

const Decide = z.object({ user_id: z.string().min(1).max(200), decision: z.enum(["confirm", "clear"]) });

/** Owner-only: confirm (the account and all its data are deleted) or clear (the flag was wrong). */
export const POST = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Decide, await readJson(req), "invalid_decision");
  const db = await getDb();
  const done = input.decision === "confirm" ? await confirmMinorFlag(db, input.user_id) : await clearMinorFlag(db, input.user_id);
  if (!done) return json({ error: "nothing_to_decide", message: "That id has no open flag." }, 404);
  return json({ user_id: input.user_id, decision: input.decision });
});
