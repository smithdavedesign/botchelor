import { z } from "zod";
import { adultCookie, clearAdultCookie, hasAdultCookie } from "@/lib/age";
import { saysMinor } from "@/lib/age-said";
import { BRING_ALL_LIMITS, BRING_LIMITS, bringOn, broughtBefore, saveBrought, type Brought } from "@/lib/bring";
import { bringProblem } from "@/lib/bring-check";
import { leftOffFacts, LEFT_OFF_MAX } from "@/lib/brought";
import { companionAllowed, declaredMinor, followUpWriter, guestOpening, saidUnder18, UNDER_18_MESSAGE } from "@/lib/companion";
import { companionAllowance } from "@/lib/companion-plan";
import { companionThreadHref } from "@/lib/companion-shared";
import { crisisCheck, crisisField, crisisIntent } from "@/lib/crisis";
import { getDb, type Db } from "@/lib/db";
import { handle, json, parseBody, readJson, session, type Session } from "@/lib/http";
import { cleanName, pronounsFrom } from "@/lib/import-character";
import { CALL_YOU_MAX, WHO_MAX, WHO_MIN } from "@/lib/import-paths";
import { recordLanguage } from "@/lib/language-seen";
import { atLimit, countHit, overPersonLimit } from "@/lib/limits";
import { countCrisis, lineInCrisis } from "@/lib/step-in";
import { companionGuest } from "../../companion/access";

const line = (max: number) => z.string().max(max).transform((s) => s.replace(/\s+/g, " ").trim());

const Bring = z.object({
  /** The form's own id for these words: sent again, it's the same character (lib/bring.ts). */
  key: z.uuid(),
  name: z.string().max(80).transform(cleanName).refine((s) => s.length > 0),
  age: z.number().int().min(18).max(1000),
  who: line(WHO_MAX).refine((s) => s.length >= WHO_MIN),
  call_you: line(CALL_YOU_MAX).default(""),
  left_off: line(LEFT_OFF_MAX).default(""),
  /** One tick says both: they're the person's own fictional adult, and the person is 18 or older. */
  attest: z.literal(true),
  over_18: z.literal(true),
  /** The GET below answered this page, so its cookie should have come back with this request. */
  seen: z.boolean().default(false),
  from: z.enum(["cai", "file", "other"]).default("other"),
});

/** What isn't plainly a crisis is asked of a model. No answer by now counts as one: they get the help, and the chat waits. */
const CRISIS_MS = 8_000;

/** Whether this person may have a chat here at all: someone with an account, or anybody the server can sign a session for. */
async function mayChat(db: Db, req: Request, sess: Session): Promise<boolean> {
  return sess.authenticated ? companionAllowed(db, sess) : companionGuest(req, sess);
}

/** What somebody without an account has run out of, so that they'd need one to bring anybody else. */
async function ranOut(db: Db, sess: Session): Promise<"replies" | "characters" | null> {
  if (sess.authenticated) return null;
  const { left } = await companionAllowance(db, sess.userId, new Date(), process.env, { guest: true });

  return (await guestOpening(db, sess.userId, "", left ?? 0)).out;
}

/**
 * Asked as somebody starts on the form: whether they can finish it, before they write anything. It also gives a new
 * visitor the signed session their character will belong to, so a second press or an answer that got lost on the way
 * finds the character that was saved.
 */
export const GET = handle(async (req: Request) => {
  const sess = session(req);
  const db = await getDb();
  const open = bringOn() && (await mayChat(db, req, sess)) && !(await declaredMinor(db, sess.userId));

  return json({ open, signed_in: sess.authenticated, ran_out: open ? await ranOut(db, sess) : null }, 200, sess);
});

/**
 * Saves a character its person brings from another app, private and theirs alone, with the chat it will text them in
 * (lib/bring.ts). No model writes any of it, and nobody waits for one: its first text is drawn when the chat opens
 * (lib/brought-hello.ts).
 *
 * 201 (200 when this form had saved it already) `{ character_id, thread_id, href }`. Otherwise `error` says why nothing
 * was: `refused` (with `field`, `reason` and the words, lib/bring-check.ts), `adults_only`, `sign_in` (`ran_out`),
 * `limited` (`scope`) or `no_cookies`.
 *
 * Words that may be somebody's in a crisis are never kept. The character is, and its chat opens paused, on the help
 * (app/companion/[id]/page.tsx); a refusal carries it as `crisis_resources`.
 */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  if (!bringOn()) return json({ error: "not_found", message: "Not found." }, 404, sess);
  const input = parseBody(Bring, await readJson(req), "invalid_bring");
  const { name, who, call_you, left_off } = input;
  const db = await getDb();
  const help = crisisCheck("bring", who, left_off);
  const no = (status: number, body: Record<string, unknown>) => json({ ...body, ...crisisField(help) }, status, sess);
  if (!(await mayChat(db, req, sess))) return no(401, { error: "sign_in", ran_out: null });
  // The session this page was given didn't come back. A character saved now would belong to nobody they could be again.
  if (sess.isNew && input.seen) return no(409, { error: "no_cookies" });

  const adultsOnly = () => {
    const res = no(403, { error: "adults_only", message: UNDER_18_MESSAGE });
    res.headers.append("set-cookie", clearAdultCookie());
    return res;
  };
  if (await declaredMinor(db, sess.userId)) return adultsOnly();
  if (saysMinor(left_off)) {
    await saidUnder18(db, sess.userId, "bring");
    return adultsOnly();
  }

  const saved = (b: Brought) => {
    const res = json({ character_id: b.characterId, thread_id: b.threadId, href: companionThreadHref(b.threadId) }, b.fresh ? 201 : 200, sess);
    // The tick is the 18+ answer, and the chat is behind that gate.
    if (!hasAdultCookie(req.headers.get("cookie"))) res.headers.append("set-cookie", adultCookie(new URL(req.url).protocol === "https:"));
    return res;
  };
  const before = await broughtBefore(db, sess.userId, input.key);
  if (before) return saved(before);

  const problem = await bringProblem({ name, who, call_you, left_off }, sess.userId);
  if (problem) return no(422, { error: "refused", ...problem });

  const out = await ranOut(db, sess);
  if (out) return no(401, { error: "sign_in", ran_out: out });
  const over = (await overPersonLimit(db, "bring", sess.userId, req.headers, BRING_LIMITS)) ?? ((await atLimit(db, "bring_all", "all", BRING_ALL_LIMITS)) ? "everyone" : null);
  if (over) return no(429, { error: "limited", scope: over });

  const near = !help && left_off !== "" && (await lineInCrisis(left_off, "bring", (await followUpWriter(db, CRISIS_MS)) ?? undefined)).crisis;
  if (near) await countCrisis(db, "bring");

  const b = await saveBrought(db, {
    userId: sess.userId,
    key: input.key,
    name,
    age: input.age,
    who,
    pronouns: pronounsFrom(undefined, who, 1) || pronounsFrom(undefined, `${who} ${left_off}`, 1) || null,
    from: input.from,
    left: near || crisisIntent(left_off) ? [] : leftOffFacts(left_off),
    about: call_you ? [{ kind: "name", text: `They go by ${call_you}.` }] : [],
    paused: near || help !== null,
  });
  if (b.fresh) {
    await countHit(db, "bring_all", "all");
    await recordLanguage(db, sess.userId, "web_create", [who, left_off]);
  }

  return saved(b);
});
