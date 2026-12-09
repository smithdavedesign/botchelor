/**
 * The Suitors Tell All (Dave, 2026-12-08: "Yes on show extras"): the days after a lead season's final rose. Everyone who
 * went home, and the lead, take a seat at /seasons/<slug>/tell-all. Viewers pick what each is asked until the third
 * midnight (UTC) after the finale; then it airs, with an after-the-rose look at the couple, and stays up.
 *
 *  - The hourly job opens it once the finale is held and airs it once the vote closes (runDueTellAll). One vote a seat a
 *    viewer, changeable; nobody voted, the seat's first question.
 *  - The answers: templates from the public record, kept as soon as the vote closes, then one call on the show's free
 *    model, whose lines replace them when they pass the show's checks and give away no hidden secret. $0, no paid media.
 *  - TELL_ALL=0 turns it off.
 */
import { z } from "zod";
import { hiddenCastSecrets, slipped } from "./cast-secrets";
import type { Db } from "./db";
import { needsTranslation } from "./language-check";
import { getModel, type Model } from "./model";
import { shortName } from "./names";
import { STAGE_LABELS, storedStages } from "./relationships";
import { checkSheetText, checkShowText } from "./safety";
import { heldNights, type HeldNight } from "./season-nights";
import { winnerOf } from "./situations";
import { soft } from "./soft";
import { english } from "./i18n/translate";
import { questionWords, tellAllOn, type Question, type TellAllBoard, type TellAllSeat } from "./tell-all-shared";

type Env = Record<string, string | undefined>;

const DAY_MS = 86_400_000;
const LINE_MAX = 320;
const CODE_FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

type Seat = { id: string; name: string; lead: boolean; week: number | null; questions: Question[]; facts: string[] };
type Answer = { seat: string; question: string; text: string; comeback: string | null };
type Row = { season_id: string; closes_at: string | Date; seats: Seat[]; answers: Answer[] | null };

const rowOf = async (db: Db, seasonId: string): Promise<Row | null> => (await db.query<Row>(`select season_id, closes_at, seats, answers from tell_alls where season_id = $1`, [seasonId])).rows[0] ?? null;

/** When the vote closes: the third midnight (UTC) after the finale's Sunday, so Wednesday 00:00. */
export const tellAllClosesAt = (finaleDay: string): Date => new Date(Date.parse(`${finaleDay}T00:00:00Z`) + 3 * DAY_MS);

/** Who sits down, from the season's held ceremonies (pure): the lead, then everyone who went home, the latest first. */
export function tellAllSeats(nights: readonly HeldNight[], rivals: readonly { pair: [string, string]; line: string }[]): Seat[] {
  const last = nights[nights.length - 1];
  if (!last?.finale || !last.reveal.final_rose) return [];
  const out = new Map<string, Seat>();
  for (const n of [...nights].reverse())
    for (const f of [...n.reveal.runners_up, n.reveal.lead_out, n.reveal.voted_out]) {
      if (!f || n.hidden.has(f.id) || out.has(f.id) || f.id === last.reveal.final_rose.id) continue;
      const exit = n.reveal.exits.find((e) => e.id === f.id);
      out.set(f.id, { id: f.id, name: f.name, lead: false, week: n.finale ? null : n.week, questions: [], facts: exit ? [`In the limo they said: ${exit.lines.join(" ")}`] : [] });
    }
  for (const s of out.values()) {
    const r = rivals.find((x) => x.pair.includes(s.id) && x.pair.every((id) => out.has(id)));
    const other = r?.pair.find((id) => id !== s.id);
    if (r) s.facts.push(`On the show: ${r.line}`);
    s.questions = [{ id: "saw_coming", kind: "saw_coming" }, { id: "take_back", kind: "take_back" }, other ? { id: "rivalry", kind: "rivalry", other } : { id: "differently", kind: "differently" }];
  }
  const lead: Seat = {
    id: last.lead.id,
    name: last.lead.name,
    lead: true,
    week: null,
    facts: [`They gave the final rose to ${last.reveal.final_rose.name}.`],
    questions: [{ id: "hardest", kind: "hardest" }, { id: "knew", kind: "knew" }, { id: "regret", kind: "regret" }],
  };
  return out.size ? [...(last.hidden.has(last.lead.id) ? [] : [lead]), ...out.values()] : [];
}

/** What a seat says with no model: the public record in a sentence or two (pure). */
export function templateAnswer(s: Seat, q: Question, o: { lead: string; final: string; hardest: string; other: string }): { text: string; comeback: string | null } {
  switch (q.kind) {
    case "saw_coming":
      return { text: s.week === null ? `I was standing right there when ${o.lead} said ${o.final}'s name. No, I did not see it coming.` : `Week ${s.week}? No. I'd already planned what I was going to wear for the next one.`, comeback: null };
    case "take_back":
      return { text: `Ask me in front of ${o.lead} and I'll say no. Ask me in the car park and it's a longer conversation.`, comeback: null };
    case "differently":
      return { text: "I'd say the thing I was thinking, about two weeks earlier than I said it.", comeback: null };
    case "rivalry":
      return { text: `You all saw it. I'd say the same to ${o.other}'s face, and I'm about to.`, comeback: "I'm sitting right here. Go on, then." };
    case "hardest":
      return { text: `${o.hardest}. I rehearsed that goodbye, and I still got it wrong.`, comeback: null };
    case "knew":
      return { text: `I'd love to say the first night. It was later than that, and once I knew it was ${o.final}, every other rose got harder to hand over.`, comeback: null };
    case "regret":
      return { text: "I stand by the roses. I don't stand by how I said some of those goodbyes.", comeback: null };
  }
}

// On in production; the shared test harness turns it off. tests/tell-all.test.ts passes a model of its own.
let voiceEnabled = true;
export function setTellAllVoiceEnabledForTests(on: boolean): void {
  voiceEnabled = on;
}

/** The job's part: open the season's Tell All after its finale, and air any whose vote has closed. */
export async function runDueTellAll(db: Db, now: Date = new Date(), o: { env?: Env; model?: Model } = {}): Promise<{ opened: string } | { aired: string; by: "model" | "template" } | null> {
  if (!tellAllOn(o.env)) return null;
  const due = (await db.query<Row>(`select season_id, closes_at, seats, answers from tell_alls where answered_at is null and closes_at <= $1 limit 1`, [now.toISOString()])).rows[0];
  if (due) return { aired: due.season_id, by: await air(db, due, now, o.model) };
  const fin = (
    await db.query<{ season_id: string; held_on: string }>(
      `select c.season_id, c.held_on from ceremonies c where c.finale and c.final_rose is not null and c.held_at <= $1 and c.held_at > $2
          and not exists (select 1 from tell_alls x where x.season_id = c.season_id) limit 1`,
      [now.toISOString(), new Date(now.getTime() - 2 * DAY_MS).toISOString()],
    )
  ).rows[0];
  if (!fin) return null;
  // The producer's public loglines (never its why) about two people who both went home.
  const { rows } = await db.query<{ who: string[]; logline: string }>(`select who, logline from story_beats where season_id = $1 and logline is not null and status in ('staged', 'played') order by day desc`, [fin.season_id]);
  const rivals = rows.flatMap((b) => (Array.isArray(b.who) ? b.who.flatMap((x, i) => b.who.slice(i + 1).map((y) => ({ pair: [x, y] as [string, string], line: b.logline }))) : []));
  const seats = tellAllSeats(await heldNights(db, fin.season_id), rivals);
  if (!seats.length) return null;
  await db.query(`insert into tell_alls (season_id, opens_at, closes_at, seats) values ($1, $2, $3, $4::jsonb) on conflict do nothing`, [fin.season_id, now.toISOString(), tellAllClosesAt(fin.held_on).toISOString(), JSON.stringify(seats)]);
  return { opened: fin.season_id };
}

async function air(db: Db, row: Row, now: Date, given?: Model): Promise<"model" | "template"> {
  const [votes, nights] = await Promise.all([
    db.query<{ seat: string; pick: string; n: number }>(`select seat, pick, count(*)::int as n from tell_all_votes where season_id = $1 group by seat, pick`, [row.season_id]),
    heldNights(db, row.season_id),
  ]);
  const last = nights[nights.length - 1];
  const name = (id: string | undefined) => shortName(row.seats.find((s) => s.id === id)?.name ?? "them");
  const names = { lead: shortName(last?.lead.name ?? "the lead"), final: shortName(last?.reveal.final_rose?.name ?? "them"), hardest: name(row.seats.find((s) => !s.lead)?.id) };
  const asked = row.seats.map((s) => ({ s, q: winnerOf(s.questions, new Map(votes.rows.filter((v) => v.seat === s.id).map((v) => [v.pick, v.n]))) ?? s.questions[0] }));
  const answers: Answer[] = asked.map(({ s, q }) => ({ seat: s.id, question: q.id, ...templateAnswer(s, q, { ...names, other: name(q.other) }) }));
  // Kept first (and claimed): a model call that dies still leaves a Tell All.
  const mine = await db.query(`update tell_alls set answers = $2::jsonb, answered_at = $3 where season_id = $1 and answered_at is null returning season_id`, [row.season_id, JSON.stringify(answers), now.toISOString()]);
  const model = given ?? (voiceEnabled ? getModel(undefined, false) : null);
  if (!mine.rows.length || !model) return "template";
  // As of the finale: secrets belong to its season, though the vote may close in the next.
  const asOf = last ? new Date(last.held_at) : now;
  const hidden = (await Promise.all(row.seats.map((s) => hiddenCastSecrets(db, s.id, asOf)))).flat();
  const bios = new Map((await db.query<{ id: string; bio: string }>(`select id, bio from characters where id = any($1) and visibility = 'public'`, [row.seats.map((s) => s.id)])).rows.map((r) => [r.id, r.bio]));
  const written = await write(model, asked.filter(({ s }) => bios.has(s.id)).map(({ s, q }) => ({
    seat: s.id,
    prompt: `${s.id} = ${shortName(s.name)}${s.lead ? " (the lead)" : s.week ? ` (went home week ${s.week})` : " (runner-up)"}. Bio: ${bios.get(s.id)!.slice(0, 160)} ${s.facts.join(" ")}\nAsked: "${questionWords(english, q, { lead: names.lead, other: name(q.other) })}"${q.other ? ` (${name(q.other)} answers back with one line: "comeback")` : ""}`,
  }))).catch(soft("tell-all:write", new Map<string, { text: string; comeback: string | null }>()));
  const ok = (line: string) => line.length >= 12 && line.length <= LINE_MAX && checkSheetText({ line }).ok && checkShowText({ line }).ok && !needsTranslation(line) && !hidden.some((h) => slipped(line, h));
  let used = 0;
  for (const a of answers) {
    const w = written.get(a.seat);
    if (!w || !ok(w.text)) continue;
    a.text = w.text;
    if (a.comeback) a.comeback = w.comeback && ok(w.comeback) ? w.comeback : null;
    used += 1;
  }
  if (!used) return "template";
  await db.query(`update tell_alls set answers = $2::jsonb where season_id = $1`, [row.season_id, JSON.stringify(answers)]);
  return "model";
}

const SYSTEM =
  "You write the reunion episode of Botchelor, an AI reality-dating show. Each person on the couch answers one question from the audience, in first person, in their own voice: " +
  "two or three short spoken sentences, specific, funny or a little raw, never cruel. PG, adults, no real people or brands, no hashtags or emoji. " +
  "Use ONLY the facts given: never invent a date, a kiss, a fight or anything else that happened, and never reveal a secret. " +
  'Reply with JSON only: {"answers": [{"seat": "<id>", "text": "...", "comeback": "..." or null}]}';
const Written = z.object({ answers: z.array(z.object({ seat: z.string(), text: z.string(), comeback: z.string().nullish() })) });
const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/^["“]+|["”]+$/g, "").trim();

async function write(model: Model, seats: readonly { seat: string; prompt: string }[]): Promise<Map<string, { text: string; comeback: string | null }>> {
  const raw = (await model.complete([{ role: "system", content: SYSTEM }, { role: "user", content: seats.map((s) => s.prompt).join("\n\n") }], { temperature: 0.9, maxTokens: 2000 })).trim();
  const { answers } = Written.parse(JSON.parse(CODE_FENCE.exec(raw)?.[1] ?? raw));
  return new Map(answers.map((a) => [a.seat, { text: clean(a.text), comeback: a.comeback ? clean(a.comeback) : null }]));
}

export type TellAllVoteResult = { ok: true } | { ok: false; status: number; error: string; message: string };

/** A vote (or a changed one) on what one seat is asked. */
export async function voteTellAll(db: Db, userId: string, v: { season: string; seat: string; pick: string }, now: Date = new Date()): Promise<TellAllVoteResult> {
  const row = tellAllOn() ? await rowOf(db, v.season) : null;
  if (!row || row.answers || now >= new Date(row.closes_at)) return { ok: false, status: 404, error: "no_tell_all", message: "No Tell All vote is open." };
  if (!row.seats.find((s) => s.id === v.seat)?.questions.some((q) => q.id === v.pick)) return { ok: false, status: 400, error: "not_on_ballot", message: "That question isn't on this ballot." };
  await db.query(
    `insert into tell_all_votes (season_id, user_id, seat, pick) values ($1, $2, $3, $4)
       on conflict (season_id, user_id, seat) do update set pick = excluded.pick, updated_at = now()`,
    [v.season, userId, v.seat, v.pick],
  );
  return { ok: true };
}

/** Whether a season has one, for the pages that link it. */
export const hasTellAll = async (db: Db, seasonId: string): Promise<boolean> => tellAllOn() && Boolean(await rowOf(db, seasonId));

export async function tellAllBoard(db: Db, seasonId: string, viewerId: string | null): Promise<TellAllBoard | null> {
  const row = tellAllOn() ? await rowOf(db, seasonId) : null;
  if (!row) return null;
  const [nights, mine] = await Promise.all([
    heldNights(db, seasonId),
    viewerId ? db.query<{ seat: string; pick: string }>(`select seat, pick from tell_all_votes where season_id = $1 and user_id = $2`, [seasonId, viewerId]) : Promise.resolve({ rows: [] as { seat: string; pick: string }[] }),
  ]);
  const last = nights[nights.length - 1];
  const final = last?.reveal.final_rose;
  if (!last || !final) return null;
  const faces = new Map([last.lead, final, ...nights.flatMap((n) => [...n.reveal.runners_up, n.reveal.lead_out, n.reveal.voted_out])].flatMap((f) => (f && !last.hidden.has(f.id) ? [[f.id, f] as const] : [])));
  // A question about someone who has since gone private is asked without them on screen.
  const named = (q: Question) => ({ ...q, ...(q.other ? { other_name: shortName(faces.get(q.other)?.name ?? "") || undefined } : {}) });
  const seats = row.seats.flatMap((s): TellAllSeat[] => {
    const face = faces.get(s.id);
    if (!face || nights.some((n) => n.hidden.has(s.id))) return [];
    const a = row.answers?.find((x) => x.seat === s.id);
    const q = a && s.questions.find((x) => x.id === a.question);
    if (q?.other && !faces.has(q.other)) return [];
    return [
      {
        face,
        lead: s.lead,
        questions: s.questions.filter((x) => !x.other || faces.has(x.other)).map(named),
        my_pick: mine.rows.find((m) => m.seat === s.id)?.pick ?? null,
        answer: a && q ? { question: named(q), text: a.text, comeback: a.comeback && q.other ? { name: shortName(faces.get(q.other)!.name), text: a.comeback } : null } : null,
      },
    ];
  });
  const both = faces.get(last.lead.id) && faces.get(final.id);
  const stage = both && row.answers ? (await storedStages(db, last.lead.id, final.id)).public_shown : null;
  return {
    season_id: seasonId,
    state: row.answers ? "aired" : "open",
    closes_at: new Date(row.closes_at).toISOString(),
    lead: shortName(last.lead.name),
    seats,
    couple: both && row.answers ? { faces: [last.lead, final], stage: stage ? STAGE_LABELS[stage] : null } : null,
  };
}
