/**
 * Dear Botchelor (2026-12-11, the expansion ideas doc, idea 1, kept small): a viewer sends a real dating dilemma ("he
 * left me on read for two days"), three of the house cast answer it in character from three chairs (the kind one, the
 * blunt one, the funny one), viewers pick the best take, and every take ends on "Text them".
 *
 *  - Asking needs no account and keeps no name, address or person id: only the words, checked like anything else a
 *    person types here (PG, no personal details, the crisis notice instead of a queue for anyone who needs real help).
 *  - Nothing is published by itself. The admin presses Answer (one call on the show's free model, under a tenth of a
 *    cent), reads it, and presses Publish. A few hand-picked pages a week, on purpose: Google's August 2026 spam
 *    update hit sites that publish AI-written pages at scale.
 *  - The cast have opinions; they never claim to be counsellors (the prompt says so, and a line that does is dropped).
 *  - A few questions from the crew (ADVICE_STARTERS, written by hand) keep the page from opening empty.
 *
 * Keep if (the ideas doc): 5 questions sent in during January.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "./db";
import { HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import { clientMsg } from "./i18n/translate";
import { needsTranslation } from "./language-check";
import { getModel, type Model } from "./model";
import { shortName } from "./names";
import { saysMinor } from "./age-said";
import { checkSheetText, checkShowText } from "./safety";
import { slugify } from "./social/places";

export const ADVICE_PATH = "/dear-botchelor";
export const ADVICE_QUESTION_MIN = 20;
export const ADVICE_QUESTION_MAX = 400;
/** Questions a day across everyone: past it the form says to come back tomorrow. */
export const ADVICE_PER_DAY = 40;
/** Questions from one connection. */
export const ADVICE_LIMITS = { perHour: 3, perDay: 6 };
const TAKE_MIN = 40;
const TAKE_MAX = 420;

export type AdviceChair = "kind" | "blunt" | "funny";
export const ADVICE_CHAIRS: readonly AdviceChair[] = ["kind", "blunt", "funny"];

/** Who can sit in which chair: authored from each one's voice (lib/house.ts), so the three takes never sound alike. */
const POOLS: Record<AdviceChair, readonly string[]> = {
  kind: ["house-teo", "house-imogen", "house-ines", "house-dex"],
  blunt: ["house-orin", "house-boaz", "house-perpetua", "house-juniper"],
  funny: ["house-sable", "house-marisol", "house-rafe"],
};

const house = (id: string): HouseCharacter | undefined => HOUSE_CHARACTERS.find((c) => c.id === id);

/** The chair a house character answers from, or null for one who doesn't answer. */
export const adviceChairOf = (id: string): AdviceChair | null => ADVICE_CHAIRS.find((chair) => POOLS[chair].includes(id)) ?? null;

/** A small, stable number from a string. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The three who answer a question (pure): one from each chair, by the question's id, moved on by one each time the
 * admin asks for another go. Whoever the asker named (askedFor) takes their own chair.
 */
export function adviceChairs(questionId: string, attempt = 0, askedFor: string | null = null): { chair: AdviceChair; who: HouseCharacter }[] {
  return ADVICE_CHAIRS.flatMap((chair) => {
    const pool = POOLS[chair].map(house).filter((c): c is HouseCharacter => Boolean(c));
    if (!pool.length) return [];
    const named = askedFor ? pool.find((c) => c.id === askedFor) : undefined;
    return [{ chair, who: named ?? pool[(hash(`${questionId}:${chair}`) + attempt) % pool.length] }];
  });
}

export type AdviceCheck = { ok: true; question: string } | { ok: false; message: string };

const CONTACT = /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+\.[\w.]+|(?:\+?\d[\s().-]?){9,}/i;

/** Whether a question can be taken: long enough to answer, PG, nobody's contact details, and not from someone under 18. */
export function checkAdviceQuestion(raw: string): AdviceCheck {
  const question = raw.replace(/\s+/g, " ").trim();
  if (question.length < ADVICE_QUESTION_MIN) return { ok: false, message: `Tell us a little more: at least ${ADVICE_QUESTION_MIN} characters.` };
  if (question.length > ADVICE_QUESTION_MAX) return { ok: false, message: `Keep it to ${ADVICE_QUESTION_MAX} characters.` };
  if (saysMinor(question)) return { ok: false, message: clientMsg("Botchelor is for adults (18+), so we can't take this one.") };
  if (CONTACT.test(question)) return { ok: false, message: "Leave out links, email addresses and phone numbers." };
  if (!checkSheetText({ question }).ok || !checkShowText({ question }).ok) {
    return { ok: false, message: "We can't take that one as written. Keep it PG, and leave out anything that identifies a real person." };
  }
  return { ok: true, question };
}

export type AdviceStatus = "new" | "answered" | "published" | "declined";
type StoredTake = { who: string; chair: AdviceChair; text: string };
type Row = {
  id: string;
  slug: string | null;
  question: string;
  asked_for: string | null;
  status: AdviceStatus;
  answers: StoredTake[] | null;
  attempts: number;
  created_at: Date | string;
  published_at: Date | string | null;
};
const COLUMNS = "id, slug, question, asked_for, status, answers, attempts, created_at, published_at";
const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());

export type AskAdviceResult = { ok: true } | { ok: false; reason: "full" };

/** Takes a checked question (checkAdviceQuestion first). "full" only when the day's questions are used up. */
export async function askAdvice(db: Db, ask: { question: string; askedFor?: string | null }, now: Date = new Date()): Promise<AskAdviceResult> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from advice_questions where created_at > $1`, [since]);
  if ((rows[0]?.n ?? 0) >= ADVICE_PER_DAY) return { ok: false, reason: "full" };
  const askedFor = ask.askedFor && adviceChairOf(ask.askedFor) ? ask.askedFor : null;
  await db.query(`insert into advice_questions (id, question, asked_for, created_at) values ($1, $2, $3, $4)`, [randomUUID(), ask.question, askedFor, now.toISOString()]);
  return { ok: true };
}

/* ---------------------------------------------------- the answers ---------------------------------------------------- */

const SYSTEM =
  "You write 'Dear Botchelor', the advice column of Botchelor, an AI reality-dating show. A viewer sent a dating dilemma. Three cast members each answer it, " +
  "in first person, in their own voice, speaking to the viewer as 'you': two to four short spoken sentences, and each one gives a real opinion on what to do. " +
  "Each has a chair. KIND: warm, on the viewer's side. BLUNT: says the hard thing plainly, never cruel about the viewer. FUNNY: a joke first, then one real piece of advice. " +
  "They are fictional characters with opinions, not counsellors: no diagnoses, no therapy talk, no medical or legal advice, and nobody claims to be qualified. " +
  "PG, adults, no real people or brands, no hashtags or emoji. Don't repeat the question back, and don't invent facts about the viewer or the person they're asking about. " +
  'Reply with JSON only: {"answers": [{"who": "<id>", "text": "..."}]}';
const Written = z.object({ answers: z.array(z.object({ who: z.string(), text: z.string() })) });
const CODE_FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;
const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/^["“]+|["”]+$/g, "").trim();
/** A take that claims a qualification: the cast have opinions, never credentials. */
const CLAIMS_QUALIFIED = /\b(?:as|i'?m|i am|speaking as)\s+(?:a|an|your)\s+(?:licensed |trained |certified |professional )?(?:therapist|counsell?or|psychologist|psychiatrist|doctor|lawyer)\b/i;

/** Whether one written take can go on the page (pure). */
export const adviceTakeOk = (text: string): boolean =>
  text.length >= TAKE_MIN && text.length <= TAKE_MAX && !CLAIMS_QUALIFIED.test(text) && checkSheetText({ text }).ok && checkShowText({ text }).ok && !needsTranslation(text);

// On in production; the shared test harness has no model, and tests/advice.test.ts passes one of its own.
let voiceEnabled = true;
export function setAdviceVoiceEnabledForTests(on: boolean): void {
  voiceEnabled = on;
}

export type AnswerAdviceResult = { ok: true; takes: number } | { ok: false; error: "not_found" | "published" | "no_model" | "try_again"; message: string };

/**
 * The admin's Answer: one call on the show's free model writes the three takes. All three must pass the show's checks,
 * or nothing is kept and the admin can press again (each press moves the chairs on by one). Never on a published one.
 */
export async function answerAdvice(db: Db, id: string, o: { model?: Model; now?: Date } = {}): Promise<AnswerAdviceResult> {
  const row = (await db.query<Row>(`select ${COLUMNS} from advice_questions where id = $1`, [id])).rows[0];
  if (!row) return { ok: false, error: "not_found", message: "No such question." };
  if (row.status === "published") return { ok: false, error: "published", message: "It's published. Take it down before answering it again." };
  const model = o.model ?? (voiceEnabled ? getModel(undefined, false) : null);
  if (!model) return { ok: false, error: "no_model", message: "No model is set up to answer with." };
  const chairs = adviceChairs(row.id, row.attempts, row.asked_for);
  await db.query(`update advice_questions set attempts = attempts + 1 where id = $1`, [id]);
  const cast = chairs.map(({ chair, who }) => `${who.id} = ${who.name}, ${who.archetype.toLowerCase()}. Chair: ${chair.toUpperCase()}. Voice: ${who.voice} About them: ${who.bio}`).join("\n\n");
  let written: Map<string, string>;
  try {
    const raw = (await model.complete([{ role: "system", content: SYSTEM }, { role: "user", content: `The viewer wrote: "${row.question}"\n\n${cast}` }], { temperature: 0.9, maxTokens: 1200 })).trim();
    const { answers } = Written.parse(JSON.parse(CODE_FENCE.exec(raw)?.[1] ?? raw));
    written = new Map(answers.map((a) => [a.who, clean(a.text)]));
  } catch (err) {
    console.error("[advice] the answers weren't written:", err instanceof Error ? err.message : "unknown");
    return { ok: false, error: "try_again", message: "The model didn't answer in a shape we can use. Press Answer again." };
  }
  const takes: StoredTake[] = chairs.flatMap(({ chair, who }) => {
    const text = written.get(who.id);
    return text && adviceTakeOk(text) ? [{ who: who.id, chair, text }] : [];
  });
  if (takes.length < chairs.length) return { ok: false, error: "try_again", message: "A take didn't pass the show's checks. Press Answer again for another go." };
  await db.query(`update advice_questions set answers = $2::jsonb, status = 'answered', answered_at = $3 where id = $1 and status <> 'published'`, [id, JSON.stringify(takes), (o.now ?? new Date()).toISOString()]);
  return { ok: true, takes: takes.length };
}

export type DecideAdviceResult = { ok: true; slug: string | null } | { ok: false; error: "not_found" | "not_answered" | "invalid_question"; message: string };

/** A slug for a question's page: its first words and a few characters of its id, so two alike never clash. */
export const adviceSlug = (question: string, id: string): string => `${slugify(question.split(/\s+/).slice(0, 8).join(" ")) || "question"}-${id.replace(/[^a-z0-9]/gi, "").slice(0, 6).toLowerCase()}`;

/**
 * The admin's other buttons. publish: an answered question gets its page. unpublish: the page comes down, the answers
 * stay. decline: never shown. edit: the admin trims the question (a name, a typo); it is checked again and loses any
 * answers written for the old words.
 */
export async function decideAdvice(db: Db, id: string, action: "publish" | "unpublish" | "decline" | "edit", o: { question?: string; now?: Date } = {}): Promise<DecideAdviceResult> {
  const row = (await db.query<Row>(`select ${COLUMNS} from advice_questions where id = $1`, [id])).rows[0];
  if (!row) return { ok: false, error: "not_found", message: "No such question." };
  const now = (o.now ?? new Date()).toISOString();
  if (action === "publish") {
    if (!row.answers?.length || (row.status !== "answered" && row.status !== "published")) return { ok: false, error: "not_answered", message: "Answer it first." };
    const slug = row.slug ?? adviceSlug(row.question, row.id);
    await db.query(`update advice_questions set status = 'published', slug = $2, published_at = coalesce(published_at, $3) where id = $1`, [id, slug, now]);
    return { ok: true, slug };
  }
  if (action === "unpublish") {
    await db.query(`update advice_questions set status = $2 where id = $1 and status = 'published'`, [id, row.answers?.length ? "answered" : "new"]);
    return { ok: true, slug: row.slug };
  }
  if (action === "decline") {
    await db.query(`update advice_questions set status = 'declined' where id = $1`, [id]);
    return { ok: true, slug: null };
  }
  const checked = checkAdviceQuestion(o.question ?? "");
  if (!checked.ok) return { ok: false, error: "invalid_question", message: checked.message };
  await db.query(`update advice_questions set question = $2, answers = null, status = 'new', slug = null, published_at = null where id = $1`, [id, checked.question]);
  return { ok: true, slug: null };
}

/* ------------------------------------------------------ reading ------------------------------------------------------ */

export type AdviceTake = { who: string; name: string; first: string; archetype: string; hue: number; chair: AdviceChair; text: string; votes: number };
export type AdviceQuestion = {
  id: string;
  slug: string;
  question: string;
  /** A viewer's, or one the crew wrote to open the column. */
  from: "viewer" | "crew";
  published_at: string;
  takes: AdviceTake[];
  /** Votes across its takes. */
  votes: number;
  my_pick: string | null;
};

type Starter = { id: string; slug: string; question: string; published_at: string; answers: StoredTake[] };

/**
 * The column's opening questions, written by the crew by hand (no model) and labelled as the crew's on the page: an
 * advice page with no advice on it gets no questions. Each one's takes are in the cast's own voices (lib/house.ts).
 */
export const ADVICE_STARTERS: readonly Starter[] = [
  {
    id: "starter-left-on-read",
    slug: "left-on-read-for-two-days",
    question: "We had a great third date. Then I texted him and he left me on read for two days. Do I text again or let it go?",
    published_at: "2026-12-11T00:00:00.000Z",
    answers: [
      { who: "house-teo", chair: "kind", text: "Two days is a long time to hold a pose, and you've held it beautifully. Send one light line, no question mark, then go and have a wonderful week. If he's any kind of partner, he'll step back in on the beat. If he isn't, you've lost nothing but a text." },
      { who: "house-orin", chair: "blunt", text: "He read it. That is a fact, with a timestamp. Two days of silence after a third date is also an answer, and it is about 0.9 of a no. Send nothing. If I'm wrong, he knows where your phone is." },
      { who: "house-sable", chair: "funny", text: "TWO DAYS? I've planned and thrown a surprise party for a stranger in less! Okay. One text, something that isn't about him at all, and then you go out and do the thing you'd have done with him anyway. You get one follow-up. You do not get a third." },
    ],
  },
  {
    id: "starter-still-on-the-apps",
    slug: "still-on-the-apps-after-two-months",
    question: "We've been seeing each other for two months and I just found out she's still on the apps. We never said we were exclusive. Am I allowed to be upset?",
    published_at: "2026-12-10T00:00:00.000Z",
    answers: [
      { who: "house-imogen", chair: "kind", text: "Of course you're allowed, love. You don't need a signed agreement to have a feeling. Have you eaten? Good. Now tell her plainly what you'd like the two of you to be, this week, before the feeling goes sour in the fridge." },
      { who: "house-boaz", chair: "blunt", text: "You never set the rules, so nobody broke them. That's a scoreless draw, not a loss. Upset is fine. Punishing her for a rule you didn't say out loud is not. Say what you want, by Friday, and see if she matches it." },
      { who: "house-marisol", chair: "funny", text: "Two months is exactly long enough to be hurt and exactly too short to say so, which is why everyone your age is tired. Ask her. The worst case is a short, honest conversation, and I've written kinder endings about worse people." },
    ],
  },
  {
    id: "starter-friend-or-more",
    slug: "tell-my-best-friend-i-like-them",
    question: "I think I'm falling for my best friend of six years. If I say it and it goes badly, I lose the friendship too. Do I say something?",
    published_at: "2026-12-09T00:00:00.000Z",
    answers: [
      { who: "house-ines", chair: "kind", text: "Say it! Six years is a tree with real roots, and one honest sentence doesn't pull a tree up. Tell them it's okay if the answer is no and that you'd like to stay friends either way. And mean that part, because they'll be able to tell." },
      { who: "house-perpetua", chair: "blunt", text: "Darling. You have already lost the friendship you had. The one where you felt nothing more went quietly some time ago. What remains is a secret. Tell them, in daylight, sober, and brace for either ending." },
      { who: "house-rafe", chair: "funny", text: "You've had this in the oven for six years and you're asking me if it's done? It's done! Take it out before it burns. Say it somewhere with good food, so that whatever the answer is, at least one thing on the table is perfect." },
    ],
  },
];

async function tallies(db: Db, ids: readonly string[]): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  if (!ids.length) return out;
  const { rows } = await db.query<{ question_id: string; pick: string; n: number }>(`select question_id, pick, count(*)::int as n from advice_votes where question_id = any($1) group by question_id, pick`, [ids]);
  for (const r of rows) out.set(r.question_id, (out.get(r.question_id) ?? new Map<string, number>()).set(r.pick, r.n));
  return out;
}

function shape(q: { id: string; slug: string; question: string; from: "viewer" | "crew"; published_at: string; answers: readonly StoredTake[] }, counts: Map<string, number> | undefined, myPick: string | null): AdviceQuestion | null {
  const takes = q.answers.flatMap((a): AdviceTake[] => {
    const c = house(a.who);
    return c ? [{ who: c.id, name: c.name, first: shortName(c.name) || c.name, archetype: c.archetype, hue: c.hue, chair: a.chair, text: a.text, votes: counts?.get(c.id) ?? 0 }] : [];
  });
  if (takes.length < 2) return null;
  return { id: q.id, slug: q.slug, question: q.question, from: q.from, published_at: q.published_at, takes, votes: takes.reduce((n, x) => n + x.votes, 0), my_pick: myPick && takes.some((x) => x.who === myPick) ? myPick : null };
}

const starterShape = (s: Starter) => ({ ...s, from: "crew" as const });
const rowShape = (r: Row) => ({ id: r.id, slug: r.slug!, question: r.question, from: "viewer" as const, published_at: iso(r.published_at) ?? iso(r.created_at)!, answers: r.answers ?? [] });

/** What's published, newest first: viewers' questions, then the crew's starters. `by` keeps the ones a character answered. */
export async function publishedAdvice(db: Db, o: { by?: string | null; limit?: number } = {}): Promise<AdviceQuestion[]> {
  const { rows } = await db.query<Row>(`select ${COLUMNS} from advice_questions where status = 'published' and slug is not null and answers is not null order by published_at desc limit $1`, [o.limit ?? 60]);
  const all = [...rows.map(rowShape), ...ADVICE_STARTERS.map(starterShape)].filter((q) => !o.by || q.answers.some((a) => a.who === o.by));
  const counts = await tallies(db, all.map((q) => q.id));
  return all.flatMap((q) => shape(q, counts.get(q.id), null) ?? []);
}

/** One published question by its page's slug, with the counts and this viewer's pick. */
export async function adviceBySlug(db: Db, slug: string, viewerId: string | null = null): Promise<AdviceQuestion | null> {
  const starter = ADVICE_STARTERS.find((s) => s.slug === slug);
  const row = starter ? null : (await db.query<Row>(`select ${COLUMNS} from advice_questions where slug = $1 and status = 'published' and answers is not null`, [slug])).rows[0];
  const q = starter ? starterShape(starter) : row ? rowShape(row) : null;
  if (!q) return null;
  const [counts, mine] = await Promise.all([
    tallies(db, [q.id]),
    viewerId ? db.query<{ pick: string }>(`select pick from advice_votes where question_id = $1 and user_id = $2`, [q.id, viewerId]) : Promise.resolve({ rows: [] as { pick: string }[] }),
  ]);
  return shape(q, counts.get(q.id), mine.rows[0]?.pick ?? null);
}

/** The published pages for the sitemap: path and when it went up. */
export async function adviceSitemap(db: Db): Promise<{ path: string; at: string }[]> {
  return (await publishedAdvice(db, { limit: 500 })).map((q) => ({ path: `${ADVICE_PATH}/${q.slug}`, at: q.published_at }));
}

export type AdviceVoteResult = { ok: true; counts: Record<string, number> } | { ok: false; status: number; error: string; message: string };

/** A vote (or a changed one) for the best take on a published question: one a person a question. */
export async function voteAdvice(db: Db, userId: string, v: { slug: string; pick: string }): Promise<AdviceVoteResult> {
  const q = await adviceBySlug(db, v.slug);
  if (!q) return { ok: false, status: 404, error: "no_question", message: "That question isn't up." };
  if (!q.takes.some((x) => x.who === v.pick)) return { ok: false, status: 400, error: "not_a_take", message: "They didn't answer this one." };
  await db.query(
    `insert into advice_votes (question_id, user_id, pick) values ($1, $2, $3)
       on conflict (question_id, user_id) do update set pick = excluded.pick, updated_at = now()`,
    [q.id, userId, v.pick],
  );
  const counts = (await tallies(db, [q.id])).get(q.id) ?? new Map<string, number>();
  return { ok: true, counts: Object.fromEntries(q.takes.map((x) => [x.who, counts.get(x.who) ?? 0])) };
}

/* ------------------------------------------------------- admin ------------------------------------------------------- */

export type AdviceQueueItem = { id: string; question: string; asked_for: string | null; status: AdviceStatus; attempts: number; created_at: string; path: string | null; takes: { who: string; name: string; chair: AdviceChair; text: string }[] };

/** The admin's list: what's waiting first, then the rest, newest first. */
export async function adviceQueue(db: Db, limit = 100): Promise<AdviceQueueItem[]> {
  const { rows } = await db.query<Row>(
    `select ${COLUMNS} from advice_questions order by case status when 'new' then 0 when 'answered' then 1 when 'published' then 2 else 3 end, created_at desc limit $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    asked_for: r.asked_for,
    status: r.status,
    attempts: r.attempts,
    created_at: iso(r.created_at)!,
    path: r.status === "published" && r.slug ? `${ADVICE_PATH}/${r.slug}` : null,
    takes: (r.answers ?? []).map((a) => ({ who: a.who, name: house(a.who)?.name ?? a.who, chair: a.chair, text: a.text })),
  }));
}

/* ------------------------------------------------------- links ------------------------------------------------------- */

/** "Liked their take? Text them": the character's page with texting open, tagged so the admin can count it. */
export const adviceTextHref = (characterId: string): string => `/characters/${encodeURIComponent(characterId)}?utm_source=advice&utm_medium=tool&text=1`;
/** A take's own link: the question's page, opened on that take, with that take's card as its preview. */
export const adviceTakeHref = (slug: string, who: string): string => `${ADVICE_PATH}/${slug}?take=${encodeURIComponent(who)}`;
/** The share card of a question (its leading take, or the one named). */
export const adviceCardPath = (slug: string, who?: string | null): string => `/api/og/advice/${slug}${who ? `?who=${encodeURIComponent(who)}` : ""}`;
/** The take a page leads with: the one named in the link, else the one with the most votes, else the first chair. */
export function leadingTake(q: AdviceQuestion, named?: string | null): AdviceTake {
  return q.takes.find((x) => x.who === named) ?? [...q.takes].sort((a, b) => b.votes - a.votes)[0];
}
