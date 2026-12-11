import { z } from "zod";
import { isSignedInAdmin } from "@/lib/admins";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { decideGuestRequest, listGuestRequests } from "@/lib/guest-requests";
import { authFromRequest, handle, json, parseBody, readJson } from "@/lib/http";
import { frontierAuthorized } from "@/lib/model";

export const dynamic = "force-dynamic";

/** The admin password (x-frontier-key) or an admin account, as /api/admin/casting-invites. */
async function authorized(req: Request): Promise<boolean> {
  if (frontierAuthorized(req)) return true;
  return isSignedInAdmin(await getDb(), authFromRequest(req));
}
const NOT_AUTHORIZED = { error: "not_authorized", message: "Needs the admin password or an admin account." };

/** Every ask for a guest spot (lib/guest-requests.ts): the waiting ones first. */
export const GET = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  return json({ requests: await listGuestRequests(await getDb()) });
});

const DecideInput = z.object({ id: z.string().min(1).max(64), action: z.enum(["invite", "decline"]) });

/** Answers one ask: "invite" makes its casting invite and emails the link; "decline" marks it and sends nothing. */
export const POST = handle(async (req: Request) => {
  if (!(await authorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(DecideInput, await readJson(req), "invalid_request");
  const result = await decideGuestRequest(await getDb(), input.id, input.action);
  if (!result.ok) {
    const status = result.reason === "not_found" ? 404 : 409;
    const message = { not_found: "No such ask.", already_decided: "That ask was already answered.", invites_closed: "Creator invites are switched off (CASTING_INVITES=0)." }[result.reason];
    return json({ error: result.reason, message }, status);
  }
  track("guest_request_decided", { action: input.action, emailed: result.request.emailed });
  return json({ request: result.request });
});
