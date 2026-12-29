import { z } from "zod";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { overLimit, visitorKey } from "@/lib/limits";
import { COMPANION_GUEST_OPEN_IP_LIMITS, COMPANION_OPEN_LIMITS, guestOpening, listCompanions, openThread } from "@/lib/companion";
import { companionAllowance } from "@/lib/companion-plan";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";
import { companionRefusal } from "./access";
import { TOWN_PHASES } from "@/lib/town-map";
import { refusalBody } from "../refusal";

/** Your companion threads, and who else you could talk with (lib/companion.ts listCompanions). */
export const GET = handle(async (req: Request) => {
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return refused;
  const guest = !sess.authenticated;
  return json({ ...(await listCompanions(db, sess.userId)), allowance: await companionAllowance(db, sess.userId, new Date(), process.env, { guest }) }, 200, sess);
});

// `met`: walked up to in the town (lib/town-meet.ts): the place they're standing at, the visitor's time of day, and the
// character of their own they're walking as. Checked against where the character really is; a wrong one is ignored.
const Open = z.object({
  character_id: z.string().min(1).max(64),
  met: z.object({ place: z.string().min(1).max(40), phase: z.enum(TOWN_PHASES).optional(), as: z.string().min(1).max(64).optional() }).optional(),
});

/** Starts a thread with a character (or finds the one you have): its id, to open its page. */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);
  if (refused) return refused;
  const input = parseBody(Open, await readJson(req), "invalid_request");
  const t = await getMetaT();

  if (await overLimit(db, "companion_open", sess.userId, COMPANION_OPEN_LIMITS)) {
    return json({ error: "rate_limited", message: t("That's a lot of new conversations for now. Come back in a bit.") }, 429, sess);
  }
  // A guest (no account, ./access.ts): a few conversations at most, never once their free replies are gone, and not
  // many new ones from one address (a new cookie costs nothing). Going back to one they have is always fine.
  if (!sess.authenticated) {
    const allowance = await companionAllowance(db, sess.userId, new Date(), process.env, { guest: true });
    const opening = await guestOpening(db, sess.userId, input.character_id, allowance.left ?? 0);
    if (opening.block) return json({ error: "sign_in", message: opening.block, allowance }, 401, sess);
    const visitor = opening.fresh ? visitorKey(req.headers) : null;
    if (visitor && (await overLimit(db, "companion_guest_open", visitor, COMPANION_GUEST_OPEN_IP_LIMITS))) {
      return json({ error: "rate_limited", message: t("That's a lot of new conversations from here. A free account lifts the limit.") }, 429, sess);
    }
  }
  const r = await openThread(db, sess.userId, input.character_id, new Date(), { met: input.met ?? null, lang: await getMetaLocale() });
  if (!r.ok) return json(await refusalBody(r), r.status, sess);
  return json({ thread_id: r.thread_id, resumed: r.resumed }, r.resumed ? 200 : 201, sess);
});
