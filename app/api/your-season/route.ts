import { z } from "zod";
import { getDb, type Db } from "@/lib/db";
import { handle, json, parseBody, readJson, session, type Session } from "@/lib/http";
import { getT } from "@/lib/i18n/server";
import { declaredMinor, UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { PERSONA_ABOUT_MAX, PERSONA_NAME_MAX, type StepInWho } from "@/lib/step-in";
import { holdSeasonCeremony, leaveYourSeason, SEASON_INTO, SEASON_SUITORS, seasonAllowance, startSeasonDate, startYourSeason, yourSeason } from "@/lib/your-season";
import { yourSeasonOpen } from "@/lib/your-season-switch";
import { AGE_REFUSAL, passedAgeGate, stepInWho } from "../step-in/access";

export const dynamic = "force-dynamic";

const Input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    into: z.enum(SEASON_INTO),
    persona: z.object({ name: z.string().max(PERSONA_NAME_MAX * 2), pronouns: z.string().max(40), age: z.number().int(), about: z.string().max(PERSONA_ABOUT_MAX * 2) }),
  }),
  z.object({ action: z.literal("date"), with: z.string().min(1).max(64) }),
  z.object({ action: z.literal("ceremony"), roses: z.array(z.string().min(1).max(64)).max(SEASON_SUITORS) }),
  z.object({ action: z.literal("leave") }),
]);

const NEEDS_ACCOUNT = {
  error: "sign_in",
  message: "Your season needs a free account, so it's still yours tomorrow.",
  next: [{ href: "/account?next=%2Fyour-season", label: "Make a free account", track: "your-season-signup" }],
};

/**
 * Who may play (lib/your-season.ts): an account that step-in is open to, past the 18+ gate, that hasn't said it's under
 * 18. Closed (YOUR_SEASON=0, or step-in closed to them) reads as not found.
 */
type Door = { refused: Response } | { sess: Session; db: Db; who: StepInWho };
async function door(req: Request): Promise<Door> {
  const sess = session(req);
  if (!yourSeasonOpen()) return { refused: json({ error: "not_found", message: "Not found." }, 404, sess) };
  const db = await getDb();
  const access = await stepInWho(db, req, sess);
  if ("refused" in access) return { refused: access.refused };
  if (!sess.authenticated || access.who.guest) return { refused: json(NEEDS_ACCOUNT, 401, sess) };
  if (!passedAgeGate(req)) return { refused: json(AGE_REFUSAL, 403, sess) };
  if (await declaredMinor(db, sess.userId)) return { refused: json({ error: "adults_only", message: UNDER_18_MESSAGE }, 403, sess) };
  return { sess, db, who: access.who };
}

/** GET /api/your-season: the person's season as its page shows it (null: none yet), and whether they may start one. */
export const GET = handle(async (req: Request) => {
  const d = await door(req);
  if ("refused" in d) return d.refused;
  return json({ season: await yourSeason(d.db, d.sess.userId, await getT()), allowance: await seasonAllowance(d.db, d.sess.userId) }, 200, d.sess);
});

/**
 * POST /api/your-season: `start` (who you are and who you're into), `date` (a step-in date with a suitor still in it:
 * answers with the date's page), `ceremony` (who gets a rose) or `leave`.
 */
export const POST = handle(async (req: Request) => {
  const d = await door(req);
  if ("refused" in d) return d.refused;
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const { db, sess } = d;
  if (input.action === "date") {
    const r = await startSeasonDate(db, sess.userId, input.with, new Date(), d.who);
    if (!r.ok) {
      const { ok: _ok, status, ...body } = r;
      return json(body, status, sess);
    }
    return json({ episode_id: r.episode_id, path: `/step-in/${r.episode_id}` }, 200, sess);
  }
  if (input.action === "leave") {
    const r = await leaveYourSeason(db, sess.userId);
    if (!r.ok) return json({ error: r.error, message: r.message }, r.status, sess);
    return json({ ok: true, season: null, allowance: await seasonAllowance(db, sess.userId) }, 200, sess);
  }
  const t = await getT();
  const r = input.action === "start" ? await startYourSeason(db, sess.userId, { into: input.into, persona: input.persona }, new Date(), t) : await holdSeasonCeremony(db, sess.userId, input.roses, new Date(), t);
  if (!r.ok) {
    const { ok: _ok, status, ...body } = r;
    return json(body, status, sess);
  }
  return json({ season: r.view, allowance: await seasonAllowance(db, sess.userId) }, input.action === "start" ? 201 : 200, sess);
});
