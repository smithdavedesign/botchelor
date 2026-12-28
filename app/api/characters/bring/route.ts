import { z } from "zod";
import { adultCookie, hasAdultCookie } from "@/lib/age";
import { ageReaders, calledMinor, lineSaysMinor, maySayMinor, noAgeReaders, whoseAge, type Whose } from "@/lib/age-ask";
import { BRING_ALL_LIMITS, BRING_LIMITS, BRING_TRY_LIMITS, bringOn, broughtBefore, saveBrought, type Brought } from "@/lib/bring";
import { bringProblem, type AskWhose, type BringProblem, type BringWords } from "@/lib/bring-check";
import { problemWords, stopWords, type BringStop } from "@/lib/bring-words";
import { leftOffFacts, LEFT_OFF_MAX, sentences } from "@/lib/brought";
import { companionAllowed, followUpWriter, guestOpening } from "@/lib/companion";
import { companionAllowance } from "@/lib/companion-plan";
import { companionThreadHref } from "@/lib/companion-shared";
import { CRISIS_RESOURCES, crisisField, str, type CrisisResources } from "@/lib/crisis";
import { crisisStated, maybeCrisis } from "@/lib/crisis-words";
import { getDb, type Db } from "@/lib/db";
import { BIO_MAX } from "@/lib/field-limits";
import { handle, json, readJson, session, type Session } from "@/lib/http";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";
import { cleanName, cutTo, withNames } from "@/lib/import-character";
import { CALL_YOU_MAX, WHO_MAX, WHO_MIN } from "@/lib/import-paths";
import { detectLanguage } from "@/lib/language";
import { recordLanguage } from "@/lib/language-seen";
import { atLimit, countHit, overPersonLimit, visitorKey } from "@/lib/limits";
import { closeForMinor, declaredMinor } from "@/lib/minor-flags";
import { inFlight } from "@/lib/shared-cache";
import { countCrisis, lineInCrisis } from "@/lib/step-in";
import { companionGuest } from "../../companion/access";

/** As typed, on one line. A NUL or half an emoji, which no database takes, is left out. */
const line = (max: number) =>
  z
    .string()
    .max(max)
    .transform((s) => s.replace(/[^\P{Cc}\s]|\p{Cs}/gu, "").replace(/\s+/g, " ").trim());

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

/** Whether there's anything of a crisis in these words: said, or worth asking about. */
const hears = (text: string): boolean => crisisStated(text) || maybeCrisis(text);

/**
 * What's kept of a box by somebody in a crisis: what comes before the first sentence that says so. What comes after may be
 * more of it, in words no list knows ("The rope is in the garage"), and the character would say it back to them. What only
 * its English (`meant`) says can't be found in it, so none of that box is.
 */
function beforeCrisis(text: string, meant: string): string {
  if (!hears(text)) return hears(meant) ? "" : text;
  let before = "";

  for (const sentence of sentences(text)) {
    const more = `${before} ${sentence}`.trim();

    if (hears(sentence) || hears(more)) return before;
    before = more;
  }

  return "";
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
 * Words that may be somebody's in a crisis are never kept, nor anything of where the two left off beside them. The
 * character is, and its chat opens paused, on the help (app/companion/[id]/page.tsx); every refusal carries it as
 * `crisis_resources`.
 */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  const t = await getMetaT();
  const body = await readJson(req);
  const db = await getDb();
  // A press can cost model calls, and the help it shows is counted for the year, so it's counted before either.
  const mayAsk = (await overPersonLimit(db, "bring_try", sess.userId, req.headers, BRING_TRY_LIMITS)) === null;

  // SAFETY: it's null until listen() sets it, which TypeScript can't see from here.
  let help = null as CrisisResources | null;
  /** With nobody to ask, a maybe is one. */
  const inCrisis = async (words: string, ask: boolean) => (await lineInCrisis(db, sess.userId, words, "bring", ask ? await followUpWriter(db, CRISIS_MS) : null)).crisis;

  /** Hears a crisis in these words, so that whatever this answers carries the help. */
  const listen = async (words: string, ask = mayAsk) => {
    if (help || !(await inCrisis(words, ask))) return;
    help = CRISIS_RESOURCES;

    if (mayAsk) await countCrisis(db, "bring");
  };

  const stopped = (status: number, stop: BringStop) => json({ error: stop, message: stopWords(t, stop), ...crisisField(help) }, status, sess);
  const refused = (p: BringProblem) => json({ error: "refused", field: p.field, reason: p.reason, message: problemWords(t, p), ...crisisField(help) }, 422, sess);

  /** Turned away whatever they wrote: it's all still heard, and nobody is asked. */
  const early = async (status: number, stop: BringStop) => {
    await listen(Object.values(body ?? {}).map(str).join("\n"), false);

    return stopped(status, stop);
  };

  if (!bringOn()) return early(404, "closed");
  const read = Bring.safeParse(body);

  if (!read.success) return early(422, "invalid_bring");
  const name = cleanName(read.data.name);
  // From a card pasted as it is. Who they are may be on the show one day, so nobody's own name goes in that.
  const call_you = withNames(read.data.call_you, name, "").trim();
  const who = cutTo(withNames(read.data.who, name), BIO_MAX);
  const left_off = withNames(read.data.left_off, name, call_you || undefined);
  const input = { ...read.data, who, call_you, left_off };

  if (!(await mayChat(db, req, sess))) return early(404, "closed");

  // The session this page was given didn't come back. A character saved now would belong to nobody they could be again.
  if (sess.isNew && input.seen) return early(409, "no_cookies");

  if (await declaredMinor(db, sess.userId)) return early(403, "adults_only");

  const saved = (b: Brought) => {
    const res = json({ character_id: b.characterId, thread_id: b.threadId, href: companionThreadHref(b.threadId) }, b.fresh ? 201 : 200, sess);

    // The tick is the 18+ answer, and the chat is behind that gate.
    if (!hasAdultCookie(req.headers.get("cookie"))) res.headers.append("set-cookie", adultCookie(new URL(req.url).protocol === "https:"));

    return res;
  };

  const before = await broughtBefore(db, sess.userId, input.key);

  if (before) return saved(before);

  // Past the count nobody is asked: the plain statements and the lists decide, and nothing is saved.
  const readers = mayAsk ? () => ageReaders(db, sess.userId) : noAgeReaders;

  const close = async () => {
    await closeForMinor(db, sess.userId, "bring", new Date(), visitorKey(req.headers));

    return stopped(403, "adults_only");
  };

  // Asked once a box. Only the writer's own age closes their chats: the character's is refused below.
  const asked = new Map<Parameters<AskWhose>[0], Promise<Whose | null>>();

  const whose: AskWhose = (box) => {
    const answer = asked.get(box) ?? whoseAge(readers, box, input[box], name);
    asked.set(box, answer);

    return answer;
  };

  /** Whether they say they're under 18 themselves, in any of these. */
  const tooYoung = async (words: Omit<BringWords, "name">): Promise<boolean> => {
    const heard = await Promise.all([lineSaysMinor(readers, words.left_off), calledMinor(words.call_you, () => whose("call_you")), maySayMinor(words.who) && whose("who").then((it) => it === "writer")]);

    return heard.includes(true);
  };

  // A box a line, as its reader is told (lib/step-in.ts CRISIS_CHECK_FORM). A name that says it goes with who they are.
  const typed = [hears(input.name) ? `${input.name}. ${who}` : who, call_you, left_off].join("\n");
  const [young] = await Promise.all([tooYoung(input), listen(typed)]);

  if (young) return close();

  if (!mayAsk) return stopped(429, "limited");

  // A box can lose those words and a name can't, so it's asked for again.
  if (help && hears(name)) return refused({ field: "name", reason: "other" });

  const locale = await getMetaLocale();
  const { problem, english: meant } = await bringProblem({ name: input.name, who, call_you, left_off }, { person: sess.userId, writer: await followUpWriter(db), locale, whose });

  // The lists know more words in English than in the rest. Words somebody has read as they were typed aren't read again.
  if (!hears(typed)) await listen([meant.who, meant.call_you, meant.left_off].join("\n"));

  // In a language lib/age-ask.ts has no words of, there was nothing to ask about until it was in English.
  const unasked = (box: "who" | "call_you" | "left_off") => (maySayMinor(input[box]) ? "" : meant[box]);

  if (await tooYoung({ who: unasked("who"), call_you: unasked("call_you"), left_off: unasked("left_off") })) return close();

  if (problem?.reason === "minor" && (problem.field === "who" || problem.field === "left_off") && (await whose(problem.field)) === "writer") return close();

  if (problem) return refused(problem);

  const kept = (box: "who" | "call_you") => (help ? beforeCrisis(input[box], meant[box]) : input[box]);
  // A dark word in who they are, beside what somebody says of themselves in another box, is asked about by itself.
  const theirsAlone = help && hears(meant.who) && [input.name, meant.call_you, meant.left_off].some(hears) && !(await inCrisis(meant.who, true));
  const bio = theirsAlone ? who : kept("who");

  if (bio.length < WHO_MIN) return refused({ field: "who", reason: "other" });

  const calls = kept("call_you");

  const keep = async (): Promise<Brought | BringStop> => {
    // Another press of this form may have saved it by now, and used up what was left.
    const already = await broughtBefore(db, sess.userId, input.key);

    if (already) return already;
    const out = await ranOut(db, sess);

    if (out) return out;

    // Everybody's is only looked at, so it comes first: a press that saves nothing uses up none of the person's own.
    if ((await atLimit(db, "bring_all", "all", BRING_ALL_LIMITS)) || (await overPersonLimit(db, "bring", sess.userId, req.headers, BRING_LIMITS))) return "limited";

    const b = await saveBrought(db, {
      userId: sess.userId,
      key: input.key,
      name,
      age: input.age,
      who: bio,
      pronouns: input.pronouns ?? guessedPronouns(who, left_off, locale),
      from: input.from,
      // The reader's yes may be about any line of it, and the character's first text is drawn from the whole.
      left: help ? [] : leftOffFacts(left_off),
      about: calls ? [{ kind: "name", text: t("They go by {name}.", { name: calls }) }] : [],
      paused: help !== null,
    });

    if (b.fresh) {
      await countHit(db, "bring_all", "all");
      await recordLanguage(db, sess.userId, "web_create", [who, left_off]);
    }

    return b;
  };

  // Two presses at the same moment are one: the second gets what the first got.
  const done = await inFlight(db, `bring:${sess.userId}:${input.key}`, keep);

  if (typeof done === "string") return stopped(done === "limited" ? 429 : 401, done);

  return saved(done);
});
