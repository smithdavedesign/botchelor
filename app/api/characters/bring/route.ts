import { z } from "zod";
import { adultCookie, hasAdultCookie } from "@/lib/age";
import { ageReaders, calledMinor, lineSaysMinor, maySayMinor, noAgeReaders, whoseAge, type Whose } from "@/lib/age-ask";
import { BRING_ALL_LIMITS, BRING_LIMITS, BRING_TRY_LIMITS, bringOn, broughtBefore, saveBrought, type Brought } from "@/lib/bring";
import { bringProblem, type BringProblem } from "@/lib/bring-check";
import { problemWords, stopWords, type BringStop } from "@/lib/bring-words";
import { leftOffFacts, LEFT_OFF_MAX, sentences } from "@/lib/brought";
import { companionAllowed, followUpWriter, guestOpening } from "@/lib/companion";
import { companionAllowance } from "@/lib/companion-plan";
import { companionThreadHref } from "@/lib/companion-shared";
import { CRISIS_RESOURCES, crisisCheck, crisisField, crisisIntent, str, type CrisisResources } from "@/lib/crisis";
import { getDb, type Db } from "@/lib/db";
import { handle, json, readJson, session, type Session } from "@/lib/http";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";
import { cleanName } from "@/lib/import-character";
import { CALL_YOU_MAX, WHO_MAX, WHO_MIN } from "@/lib/import-paths";
import { detectLanguage } from "@/lib/language";
import { recordLanguage } from "@/lib/language-seen";
import { atLimit, countHit, overPersonLimit, visitorKey } from "@/lib/limits";
import { closeForMinor, declaredMinor } from "@/lib/minor-flags";
import { countCrisis, lineInCrisis, maybeCrisis } from "@/lib/step-in";
import { companionGuest } from "../../companion/access";

const line = (max: number) => z.string().max(max).transform((s) => s.replace(/\s+/g, " ").trim());

const Bring = z.object({
  /** The form's own id for these words: sent again, it's the same character (lib/bring.ts). */
  key: z.uuid(),
  name: z.string().max(80).refine((s) => cleanName(s).length > 0),
  age: z.number().int().min(18).max(1000),
  who: line(WHO_MAX).refine((s) => s.length >= WHO_MIN),
  pronouns: z.enum(["she/her", "he/him", "they/them"]).optional(),
  call_you: line(CALL_YOU_MAX).default(""),
  left_off: line(LEFT_OFF_MAX).default(""),
  /** One tick says both: they're the person's own fictional adult, and the person is 18 or older. */
  attest: z.literal(true),
  over_18: z.literal(true),
  /** The GET below answered this page, so its cookie should have come back with this request. */
  seen: z.boolean().default(false),
  from: z.enum(["cai", "file", "other"]).default("other"),
});

/** What isn't plainly a crisis is asked of the companions' writer. No answer by now counts as one: they get the help, and the chat waits. */
const CRISIS_MS = 8_000;

/** What's kept of a box by somebody who may be in a crisis: all but the sentences that say so, since it's in every message's prompt. */
function withoutCrisis(text: string): string {
  const says = (s: string) => crisisIntent(s) || maybeCrisis(s);

  if (!says(text)) return text;
  const rest = sentences(text).filter((s) => !says(s)).join(" ");

  return says(rest) ? "" : rest;
}

/**
 * Their pronouns when nobody picked any: a "he" or a "she" in who they are, or else two in where the two left off, with
 * none of the other. "Her", "him" and "his" are as often somebody else ("sworn to protect her"). Only in English, going
 * by the rest of the words: in Spanish "he" is "I have". What's too short to tell is in the page's language.
 */
function guessedPronouns(who: string, leftOff: string, locale: string): "she/her" | "he/him" | null {
  const HE_SHE = /\bs?he\b/gi;

  if ((detectLanguage(`${who} ${leftOff}`.replace(HE_SHE, "")) ?? locale) !== "en") return null;
  const said = (text: string) => text.toLowerCase().match(HE_SHE) ?? [];
  const inWho = said(who);
  const words = inWho.length ? inWho : said(leftOff);

  if (words.length < (inWho.length ? 1 : 2) || new Set(words).size > 1) return null;

  return words[0] === "she" ? "she/her" : "he/him";
}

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
 * Asked as somebody starts on the form: `stop`, why they couldn't finish it whatever they write, or null. It also gives a
 * new visitor the signed session their character will belong to, so a second press or an answer that got lost on the way
 * finds the character that was saved.
 */
export const GET = handle(async (req: Request) => {
  const sess = session(req);
  const db = await getDb();
  const t = await getMetaT();
  const open = bringOn() && (await mayChat(db, req, sess));
  const stop: BringStop | null = !open ? "closed" : (await declaredMinor(db, sess.userId)) ? "adults_only" : await ranOut(db, sess);

  return json({ stop: stop && { error: stop, message: stopWords(t, stop) } }, 200, sess);
});

/**
 * Saves a character its person brings from another app, private and theirs alone, with the chat it will text them in
 * (lib/bring.ts). No model writes any of it, and nobody waits for one: its first text is drawn when the chat opens
 * (lib/brought-hello.ts).
 *
 * 201 (200 when this form had saved it already) `{ character_id, thread_id, href }`. Otherwise `error` says why nothing
 * was, and `message` says it to them in their language: `refused` is about their words (`field`, `reason`:
 * lib/bring-check.ts), and the rest are lib/bring-words.ts BringStop.
 *
 * Words that may be somebody's in a crisis are never kept. The character is, and its chat opens paused, on the help
 * (app/companion/[id]/page.tsx); a refusal carries it as `crisis_resources`.
 */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  const t = await getMetaT();
  let help: CrisisResources | null = null;
  const no = (status: number, body: { error: string; message: string } & Record<string, unknown>) => json({ ...body, ...crisisField(help) }, status, sess);
  const stopped = (status: number, stop: BringStop) => no(status, { error: stop, message: stopWords(t, stop) });

  if (!bringOn()) return stopped(404, "closed");
  const body = await readJson(req);
  help = crisisCheck("bring", ...Object.values(body ?? {}).map(str));
  const read = Bring.safeParse(body);
  if (!read.success) return stopped(422, "invalid_bring");
  const input = read.data;
  const { who, call_you, left_off } = input;
  const name = cleanName(input.name);
  const db = await getDb();
  if (!(await mayChat(db, req, sess))) return stopped(404, "closed");
  // The session this page was given didn't come back. A character saved now would belong to nobody they could be again.
  if (sess.isNew && input.seen) return stopped(409, "no_cookies");

  /** Hears a crisis put less plainly, so that whatever this answers carries the help. When nobody may be asked, a maybe is one. */
  const listen = async (mayAsk: boolean) => {
    if (help || !(await lineInCrisis(db, sess.userId, [who, call_you, left_off].join("\n"), "bring", mayAsk ? await followUpWriter(db, CRISIS_MS) : null)).crisis) return;
    await countCrisis(db, "bring");
    help = CRISIS_RESOURCES;
  };

  if (await declaredMinor(db, sess.userId)) {
    await listen(false);
    return stopped(403, "adults_only");
  }

  const saved = (b: Brought) => {
    const res = json({ character_id: b.characterId, thread_id: b.threadId, href: companionThreadHref(b.threadId) }, b.fresh ? 201 : 200, sess);
    // The tick is the 18+ answer, and the chat is behind that gate.
    if (!hasAdultCookie(req.headers.get("cookie"))) res.headers.append("set-cookie", adultCookie(new URL(req.url).protocol === "https:"));
    return res;
  };
  const before = await broughtBefore(db, sess.userId, input.key);
  if (before) return saved(before);

  // From here a press can cost model calls, so it's counted first. Past the count nobody is asked: the plain statements
  // and the lists decide, and nothing is saved.
  const mayAsk = (await overPersonLimit(db, "bring_try", sess.userId, req.headers, BRING_TRY_LIMITS)) === null;
  const readers = mayAsk ? () => ageReaders(db, sess.userId) : noAgeReaders;

  const close = async () => {
    await closeForMinor(db, sess.userId, "bring", new Date(), visitorKey(req.headers));

    return stopped(403, "adults_only");
  };

  // Asked once a press. Only the writer's own age closes their chats: the character's is refused below.
  let asked: Promise<Whose | null> | null = null;
  const whoIsIt = () => (asked ??= whoseAge(readers, "who", who, name));
  const [said, called, whose] = await Promise.all([lineSaysMinor(readers, left_off), calledMinor(readers, call_you), maySayMinor(who) ? whoIsIt() : null, listen(mayAsk)]);

  if (said || called || whose === "writer") return close();

  if (!mayAsk) return stopped(429, "limited");

  const locale = await getMetaLocale();

  // A box can lose those words and a name can't, so it's asked for again.
  const problem: BringProblem | null = crisisIntent(name)
    ? { field: "name", reason: "other" }
    : await bringProblem({ name: input.name, who, call_you, left_off }, { person: sess.userId, writer: await followUpWriter(db), locale });

  if (problem?.field === "who" && problem.reason === "minor" && (await whoIsIt()) === "writer") return close();
  if (problem) return no(422, { error: "refused", field: problem.field, reason: problem.reason, message: problemWords(t, problem) });

  const out = await ranOut(db, sess);
  if (out) return stopped(401, out);
  if ((await overPersonLimit(db, "bring", sess.userId, req.headers, BRING_LIMITS)) ?? (await atLimit(db, "bring_all", "all", BRING_ALL_LIMITS))) return stopped(429, "limited");

  const kept = (text: string) => (help ? withoutCrisis(text) : text);
  const calls = kept(call_you);

  const b = await saveBrought(db, {
    userId: sess.userId,
    key: input.key,
    name,
    age: input.age,
    who: kept(who),
    pronouns: input.pronouns ?? guessedPronouns(who, left_off, locale),
    from: input.from,
    left: leftOffFacts(kept(left_off)),
    about: calls ? [{ kind: "name", text: `They go by ${calls}.` }] : [],
    paused: help !== null,
  });
  if (b.fresh) {
    await countHit(db, "bring_all", "all");
    await recordLanguage(db, sess.userId, "web_create", [who, left_off]);
  }

  return saved(b);
});
