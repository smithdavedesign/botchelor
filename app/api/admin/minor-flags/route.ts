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
const NOTHING_TO_DECIDE = { error: "nothing_to_decide", message: "That id has no open flag." };

/** Owner-only: the ids that said they're under 18, waiting for a decision (lib/minor-flags.ts), and `folded`, those past a few a day from one address. */
export const GET = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  const db = await getDb();

  return json({ ...(await listMinorFlags(db)), folded: await listMinorFlags(db, false) });
});

const Decide = z.object({ user_id: z.string().min(1).max(200), decision: z.enum(["confirm", "clear"]), plans_cancelled: z.boolean().optional() });

/**
 * Owner-only: confirm (the account and all its data are deleted) or clear (the flag was wrong). A confirm while a plan still
 * renews is a 409 that names the plans, as DELETE /api/me is for a person: the processor keeps charging an account that no
 * longer exists. Cancel and refund it first, then confirm again with plans_cancelled: true.
 */
export const POST = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Decide, await readJson(req), "invalid_decision");
  const db = await getDb();
  if (input.decision === "confirm") {
    const r = await confirmMinorFlag(db, input.user_id, { plansCancelled: input.plans_cancelled === true });
    if (r.done === "no_flag") return json(NOTHING_TO_DECIDE, 404);
    if (r.done === "plan_renews") {
      const plans = r.renewing.map((p) => `${p.what} (${p.provider}${p.subscription_id ? ` ${p.subscription_id}` : ""})`).join(" and ");
      return json(
        {
          error: "plan_renews",
          message: `Nothing was deleted. ${plans} still renews, and deleting the account doesn't stop the charges. Cancel it with the processor and refund what was paid first, then confirm again.`,
          renewing: r.renewing,
        },
        409,
      );
    }
    return json({ user_id: input.user_id, decision: input.decision });
  }
  if (!(await clearMinorFlag(db, input.user_id))) return json(NOTHING_TO_DECIDE, 404);
  return json({ user_id: input.user_id, decision: input.decision });
});
