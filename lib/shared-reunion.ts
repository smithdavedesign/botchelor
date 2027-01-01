/**
 * The shared reunion (the Heartsease world PRD, phase 3: "one night at the end of January where Botchelor's and Bot
 * Island's casts face each other. Viewers pick the questions, as the Tell All does today"; David, 2026-12-31, asked
 * which piece to build next: "Both").
 *
 * When another of the house's shows with a villa (the island format) is three days from its season's end, the hourly job
 * opens a reunion with it: each of Botchelor's cast that month sits across from one islander, in billing order.
 * Viewers pick what each pair is asked until the other show's season ends; then it airs, both of them answer, and it
 * stays up at /shows/reunion.
 *
 *  - Who sits says nothing about either show: every cast member has a seat, whoever is still in. Nobody is asked how
 *    anything ended, and an answer that says so is never kept (REUNION_SPOILERS): "the show should remain unspoiled"
 *    (lib/show-spoilers.ts).
 *  - One vote a pair a viewer, changeable; nobody voted, the ballot's first question.
 *  - The answers: written lines dealt by who is asked, kept as soon as it airs, then one call on the show's free model,
 *    whose lines replace them when they pass the show's checks and give away no hidden secret. $0, no paid media.
 *  - Colour only: it never reaches the engine, the odds or anyone's points.
 *
 * SHARED_REUNION=0 turns it off. With no second show on the site (BOT_ISLAND unset) there is nothing to open.
 */
import { z } from "zod";
import { portraitPathSql } from "./assets";
import { hiddenCastSecrets, slipped } from "./cast-secrets";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { english } from "./i18n/translate";
import { needsTranslation } from "./language-check";
import { getModel, type Model } from "./model";
import { shortName } from "./names";
import { listedCharacterSql } from "./public-cast";
import { checkSheetText, checkShowText } from "./safety";
import { seasonIdOf } from "./season-window";
import { isReunionQuestion, REUNION_QUESTIONS, reunionQuestionWords, sharedReunionOn, type ReunionBoard, type ReunionFace, type ReunionPair, type ReunionQuestion } from "./shared-reunion-shared";
import { SHOW_ID } from "./show-seasons";
import { soft } from "./soft";
import { unfenced } from "./text";

type Env = Record<string, string | undefined>;

const DAY_MS = 86_400_000;
const LINE_MAX = 320;
/** How long the vote is open before the other show's season ends. */
export const REUNION_VOTE_DAYS = 3;
/** How long after it airs the shows' pages still point at it. */
export const REUNION_LINK_DAYS = 14;
/** The most pairs on the night: the villa's eight. */
export const REUNION_PAIRS = 8;
/** The format whose show the reunion is with: the questions are about a villa and its recouplings. */
const WITH_FORMAT = "island";

export const REUNION_PATH = "/shows/reunion";

/** Words that say how a date or either show went. No answer may carry one (pure, tested against every written line). */
export const REUNION_SPOILERS = /\b(won|winner|winners|sent home|went home|dumped|eliminated|final rose|runner[- ]up|second date|just friends|parted as friends)\b/i;

type Sat = { id: string; name: string };
type Pair = { key: string; botchelor: Sat; island: Sat };
type Answer = { pair: string; question: ReunionQuestion; botchelor: string; island: string };
type Row = { season_id: string; opens_at: string | Date; airs_at: string | Date; pairs: Pair[]; answers: Answer[] | null };

/** When a reunion's vote opens and when it airs, from the other show's season's end (pure). */
export const reunionWindow = (seasonEnds: Date): { opens: Date; airs: Date } => ({ opens: new Date(seasonEnds.getTime() - REUNION_VOTE_DAYS * DAY_MS), airs: seasonEnds });

/** Who faces whom (pure): billing order on both sides, nobody twice, as many pairs as the shorter side has. */
export function reunionPairs(botchelor: readonly Sat[], island: readonly Sat[]): Pair[] {
  const villa = new Set(island.map((i) => i.id));
  // Someone on both casts (a crossover who walked into the villa) sits with the villa.
  const home = botchelor.filter((b) => !villa.has(b.id));
  return home.slice(0, Math.min(home.length, island.length, REUNION_PAIRS)).map((b, i) => ({ key: String(i + 1), botchelor: { id: b.id, name: b.name }, island: { id: island[i].id, name: island[i].name } }));
}

/** What each side says with no model: two written lines a question a side. In-world English, like the show's scenes. */
const LINES: Record<ReunionQuestion, { botchelor: readonly [string, string]; island: readonly [string, string] }> = {
  swap: {
    botchelor: [
      "A week in the villa? I'd last until somebody asked me to share a bathroom. So, Tuesday.",
      "I'd do fine. I've stood on a pier in December waiting to hear my name. A sun lounger doesn't scare me.",
    ],
    island: [
      "A week on Botchelor? I'd be fine until the first formal dinner. I own one shirt with buttons.",
      "I'd last. I'd just need somebody to explain why everyone dresses up to stand very still.",
    ],
  },
  harder: {
    botchelor: [
      "A rose ceremony. You stand in a line, in good shoes, and you're not allowed to say a word.",
      "The ceremony, every time. At a recoupling you at least get to walk across the room yourself.",
    ],
    island: [
      "A recoupling. You have to say it out loud, to their face, with everyone you live with watching.",
      "Ours. You stand up and say a name, and then you have breakfast with all of them the next morning.",
    ],
  },
  advice: {
    botchelor: [
      "Don't trust anyone who says the pier is romantic in January. Bring a coat and ask a second question.",
      "Pier Pressure prints it by morning, so say the thing you'd be happy to read back.",
    ],
    island: [
      "Say what you mean on the first day. In the villa there's nowhere to keep it anyway.",
      "Eat before the date. Everybody in this town books the place with the tiny plates.",
    ],
  },
};
/** Every written line, for the test that none of them says how anything ended. */
export const REUNION_LINES: readonly string[] = REUNION_QUESTIONS.flatMap((q) => [...LINES[q].botchelor, ...LINES[q].island]);

/** A pair's answers with no model (pure): dealt by who is asked, so two pairs on one question don't read alike. */
export function templateReunionAnswer(question: ReunionQuestion, pair: Pair): { botchelor: string; island: string } {
  return {
    botchelor: LINES[question].botchelor[seedFrom("shared-reunion", question, pair.botchelor.id) % 2],
    island: LINES[question].island[seedFrom("shared-reunion", question, pair.island.id) % 2],
  };
}

/** The question a pair is asked (pure): the most votes, the ballot's order on a tie, its first when nobody voted. */
export function askedOf(tally: ReadonlyMap<string, number>): ReunionQuestion {
  let best: ReunionQuestion = REUNION_QUESTIONS[0];
  for (const q of REUNION_QUESTIONS) if ((tally.get(q) ?? 0) > (tally.get(best) ?? 0)) best = q;
  return best;
}

// On in production; the shared test harness turns it off. tests/shared-reunion.test.ts passes a model of its own.
let voiceEnabled = true;
export function setReunionVoiceEnabledForTests(on: boolean): void {
  voiceEnabled = on;
}

const rowOf = async (db: Db, seasonId: string): Promise<Row | null> => (await db.query<Row>(`select season_id, opens_at, airs_at, pairs, answers from shared_reunions where season_id = $1`, [seasonId])).rows[0] ?? null;
const latestRow = async (db: Db): Promise<Row | null> => (await db.query<Row>(`select season_id, opens_at, airs_at, pairs, answers from shared_reunions order by airs_at desc limit 1`)).rows[0] ?? null;

/**
 * A season's cast as it is listed now, in billing order: public and on the show. Someone their creator took off the cast
 * is left out. A suitor a rose ceremony sent home is marked as off the cast too (lib/ceremony.ts), and still sits: they
 * have a badge from that ceremony, and leaving them out would say who is still in.
 */
const castOf = async (db: Db, seasonId: string): Promise<Sat[]> =>
  (
    await db.query<Sat>(
      `select c.id, c.name from season_casts sc join characters c on c.id = sc.character_id
        where sc.season_id = $1 and c.visibility = 'public' and ${listedCharacterSql("c")}
          and (sc.withdrawn_at is null or exists (select 1 from suitor_badges b where b.season_id = sc.season_id and b.character_id = sc.character_id))
        order by sc.slot, c.id`,
      [seasonId],
    )
  ).rows;

export type ReunionRun = { opened: string; pairs: number } | { aired: string; by: "model" | "template" } | null;

/** The job's part: air a reunion whose hour has come, else open one with a villa's season three days from its end. */
export async function runDueSharedReunion(db: Db, now: Date = new Date(), o: { env?: Env; model?: Model } = {}): Promise<ReunionRun> {
  if (!sharedReunionOn(o.env)) return null;
  const due = (await db.query<Row>(`select season_id, opens_at, airs_at, pairs, answers from shared_reunions where answered_at is null and airs_at <= $1 order by airs_at limit 1`, [now.toISOString()])).rows[0];
  if (due) return { aired: due.season_id, by: await air(db, due, now, o.model) };
  // One of the house's own shows (no producer), on air, with a villa, inside the last days of its season.
  const season = (
    await db.query<{ id: string; ends_at: string | Date }>(
      `select s.id, s.ends_at from show_seasons s join shows w on w.id = s.show_id
        where s.show_id <> $1 and w.producer_id is null and w.status = 'on_air' and s.format = $2
          and s.ends_at > $3 and s.ends_at <= $4
          and not exists (select 1 from shared_reunions x where x.season_id = s.id)
        order by s.ends_at limit 1`,
      [SHOW_ID, WITH_FORMAT, now.toISOString(), new Date(now.getTime() + REUNION_VOTE_DAYS * DAY_MS).toISOString()],
    )
  ).rows[0];
  if (!season) return null;
  const [home, villa] = await Promise.all([castOf(db, seasonIdOf(now)), castOf(db, season.id)]);
  const pairs = reunionPairs(home, villa);
  if (!pairs.length) return null;
  const mine = await db.query(`insert into shared_reunions (season_id, opens_at, airs_at, pairs) values ($1, $2, $3, $4::jsonb) on conflict do nothing returning season_id`, [
    season.id,
    now.toISOString(),
    reunionWindow(new Date(season.ends_at)).airs.toISOString(),
    JSON.stringify(pairs),
  ]);
  return mine.rows.length ? { opened: season.id, pairs: pairs.length } : null;
}

async function air(db: Db, row: Row, now: Date, given?: Model): Promise<"model" | "template"> {
  const votes = await db.query<{ pair: string; pick: string; n: number }>(`select pair, pick, count(*)::int as n from shared_reunion_votes where season_id = $1 group by pair, pick`, [row.season_id]);
  const answers: Answer[] = row.pairs.map((p) => {
    const question = askedOf(new Map(votes.rows.filter((v) => v.pair === p.key).map((v) => [v.pick, v.n])));
    return { pair: p.key, question, ...templateReunionAnswer(question, p) };
  });
  // Kept first (and claimed): a model call that dies still leaves a reunion, and a second pass writes nothing.
  const mine = await db.query(`update shared_reunions set answers = $2::jsonb, answered_at = $3 where season_id = $1 and answered_at is null returning season_id`, [row.season_id, JSON.stringify(answers), now.toISOString()]);
  const model = given ?? (voiceEnabled ? getModel(undefined, false) : null);
  if (!mine.rows.length || !model) return "template";
  const ids = row.pairs.flatMap((p) => [p.botchelor.id, p.island.id]);
  const [bios, hidden] = await Promise.all([
    db.query<{ id: string; bio: string }>(`select c.id, c.bio from characters c where c.id = any($1) and c.visibility = 'public' and ${listedCharacterSql("c")}`, [ids]),
    Promise.all(ids.map((id) => hiddenCastSecrets(db, id, now))),
  ]);
  const bioOf = new Map(bios.rows.map((r) => [r.id, r.bio]));
  const secrets = hidden.flat();
  // Only a pair whose two are both still listed is written for; anyone else keeps the written line.
  const asked = row.pairs.filter((p) => bioOf.has(p.botchelor.id) && bioOf.has(p.island.id));
  const written = await write(
    model,
    asked.map((p) => {
      const a = answers.find((x) => x.pair === p.key)!;
      return {
        pair: p.key,
        prompt:
          `Pair ${p.key}. From Botchelor: ${shortName(p.botchelor.name)}. Bio: ${bioOf.get(p.botchelor.id)!.slice(0, 160)}\n` +
          `From the villa: ${shortName(p.island.name)}. Bio: ${bioOf.get(p.island.id)!.slice(0, 160)}\nAsked: "${reunionQuestionWords(english, a.question)}"`,
      };
    }),
  ).catch(soft("shared-reunion:write", new Map<string, { botchelor: string; island: string }>()));
  const ok = (line: string) =>
    line.length >= 12 && line.length <= LINE_MAX && checkSheetText({ line }).ok && checkShowText({ line }).ok && !needsTranslation(line) && !REUNION_SPOILERS.test(line) && !secrets.some((s) => slipped(line, s));
  let used = 0;
  for (const a of answers) {
    const w = written.get(a.pair);
    // Both or neither: one side in its own voice beside a stock line reads as a mistake.
    if (!w || !ok(w.botchelor) || !ok(w.island)) continue;
    a.botchelor = w.botchelor;
    a.island = w.island;
    used += 1;
  }
  if (!used) return "template";
  await db.query(`update shared_reunions set answers = $2::jsonb where season_id = $1`, [row.season_id, JSON.stringify(answers)]);
  return "model";
}

const SYSTEM =
  "You write the reunion night of two AI reality-dating shows set in the seaside town of Heartsease: Botchelor (roses, a pier, rose ceremonies) and a villa show (islanders, recouplings). " +
  "Two people sit across from each other, one from each show, and each answers the same audience question in first person, in their own voice: one or two short spoken sentences, specific, funny or a little raw, never cruel. " +
  "PG, adults, no real people or brands, no hashtags or emoji. Use ONLY the facts given: never invent a date, a kiss or a fight, never say who won, who went home, who is with whom or how any date or either show ended, and never reveal a secret. " +
  'Reply with JSON only: {"answers": [{"pair": "<pair>", "botchelor": "...", "island": "..."}]}';
const Written = z.object({ answers: z.array(z.object({ pair: z.string(), botchelor: z.string(), island: z.string() })) });
const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/^["“]+|["”]+$/g, "").trim();

async function write(model: Model, pairs: readonly { pair: string; prompt: string }[]): Promise<Map<string, { botchelor: string; island: string }>> {
  if (!pairs.length) return new Map();
  const raw = (await model.complete([{ role: "system", content: SYSTEM }, { role: "user", content: pairs.map((p) => p.prompt).join("\n\n") }], { temperature: 0.9, maxTokens: 2000 })).trim();
  const { answers } = Written.parse(JSON.parse(unfenced(raw)));
  return new Map(answers.map((a) => [a.pair, { botchelor: clean(a.botchelor), island: clean(a.island) }]));
}

export type ReunionVoteResult = { ok: true } | { ok: false; status: number; error: string; message: string };

/** A vote (or a changed one) on what one pair is asked, until it airs. */
export async function voteSharedReunion(db: Db, userId: string, v: { reunion: string; pair: string; pick: string }, now: Date = new Date()): Promise<ReunionVoteResult> {
  const row = sharedReunionOn() ? await rowOf(db, v.reunion) : null;
  if (!row || row.answers || now >= new Date(row.airs_at)) return { ok: false, status: 404, error: "no_reunion", message: "No reunion vote is open." };
  if (!isReunionQuestion(v.pick) || !row.pairs.some((p) => p.key === v.pair)) return { ok: false, status: 400, error: "not_on_ballot", message: "That question isn't on this ballot." };
  await db.query(
    `insert into shared_reunion_votes (season_id, user_id, pair, pick) values ($1, $2, $3, $4)
       on conflict (season_id, user_id, pair) do update set pick = excluded.pick, updated_at = now()`,
    [v.reunion, userId, v.pair, v.pick],
  );
  return { ok: true };
}

export type ReunionLink = { state: "open" | "aired"; path: string; airs_at: string; show_id: string };

/**
 * Whether there is a reunion to point at, and how it stands: the newest one, while its vote is open and for
 * REUNION_LINK_DAYS after it airs. Its own page stays up after that; the pages that link it stop. Null with the switch off.
 */
export async function sharedReunionLink(db: Db, now: Date = new Date(), env: Env = process.env): Promise<ReunionLink | null> {
  if (!sharedReunionOn(env)) return null;
  const row = (
    await db.query<Row & { show_id: string | null }>(
      `select r.season_id, r.opens_at, r.airs_at, r.pairs, r.answers, s.show_id from shared_reunions r left join show_seasons s on s.id = r.season_id order by r.airs_at desc limit 1`,
    )
  ).rows[0];
  if (!row?.show_id) return null;
  const airs = new Date(row.airs_at);
  if (row.answers && now.getTime() - airs.getTime() > REUNION_LINK_DAYS * DAY_MS) return null;
  return { state: row.answers ? "aired" : "open", path: REUNION_PATH, airs_at: airs.toISOString(), show_id: row.show_id };
}

/** The newest reunion as its page shows it: each pair as they are listed now, the viewer's picks, and what was said. */
export async function sharedReunionBoard(db: Db, viewerId: string | null): Promise<ReunionBoard | null> {
  const row = sharedReunionOn() ? await latestRow(db) : null;
  if (!row) return null;
  const ids = row.pairs.flatMap((p) => [p.botchelor.id, p.island.id]);
  const [faces, mine, show] = await Promise.all([
    db.query<ReunionFace>(`select c.id, c.name, c.is_house as house, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait from characters c where c.id = any($1) and c.visibility = 'public' and ${listedCharacterSql("c")}`, [ids]),
    viewerId ? db.query<{ pair: string; pick: string }>(`select pair, pick from shared_reunion_votes where season_id = $1 and user_id = $2`, [row.season_id, viewerId]) : Promise.resolve({ rows: [] as { pair: string; pick: string }[] }),
    db.query<{ id: string; title: string }>(`select w.id, w.title from show_seasons s join shows w on w.id = s.show_id where s.id = $1`, [row.season_id]),
  ]);
  const faceOf = new Map(faces.rows.map((f) => [f.id, f]));
  // A pair with someone who has since gone private leaves the couch together: half a pair has nobody to face.
  const pairs = row.pairs.flatMap((p): ReunionPair[] => {
    const botchelor = faceOf.get(p.botchelor.id);
    const island = faceOf.get(p.island.id);
    if (!botchelor || !island) return [];
    const pick = mine.rows.find((m) => m.pair === p.key)?.pick;
    const a = row.answers?.find((x) => x.pair === p.key);
    return [{ key: p.key, botchelor, island, my_pick: pick && isReunionQuestion(pick) ? pick : null, answer: a ? { question: a.question, botchelor: a.botchelor, island: a.island } : null }];
  });
  if (!pairs.length || !show.rows[0]) return null;
  return {
    id: row.season_id,
    state: row.answers ? "aired" : "open",
    airs_at: new Date(row.airs_at).toISOString(),
    show: { title: show.rows[0].title, path: `/shows/${show.rows[0].id}` },
    pairs,
  };
}
