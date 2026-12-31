/**
 * The Heartsease Awards night (the Heartsease world PRD, phase 3; Dave, 2026-12-30: "Build the rest of heartsease
 * world"): once a year, on New Year's Eve, whoever tops each title on /awards at the hour takes it for the year, and
 * says a few words. Voting itself never closes (David, 2026-12-12): the night keeps the year's standing, it doesn't
 * end the vote.
 *
 *  - The hourly job holds it once (runDueAwardsNight): the first pass from 23:00 UTC on 31 December, or any pass after
 *    it that finds the year unheld, counting only the votes given before that hour. One row a year, claimed by its insert.
 *  - The speeches: templates kept with the claim, then one call on the show's free model, whose lines replace them when
 *    they pass the show's checks, say nothing of how a date ended and give away no hidden secret. $0, no paid media.
 *  - Only a public character takes a title, and one who has since gone private or been removed isn't shown
 *    (lib/public-cast.ts).
 *  - The host (lib/network-host.ts): one of the house cast who isn't up for anything opens the night with a written line.
 *  - Colour only: it never reaches the engine, the odds or anyone's points. AWARDS_NIGHT=0 turns it off.
 */
import { z } from "zod";
import { portraitPathSql } from "./assets";
import { hiddenCastSecrets, slipped } from "./cast-secrets";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { needsTranslation } from "./language-check";
import { getModel, type Model } from "./model";
import { shortName } from "./names";
import { awardsHost } from "./network-host";
import { listedCharacterSql } from "./public-cast";
import { topRatedCharacters } from "./ratings";
import { RATING_CATEGORIES, type RatingCategory } from "./rules";
import { checkSheetText, checkShowText } from "./safety";
import { soft } from "./soft";
import { ENDING_WORDS } from "./tabloid";
import { unfenced } from "./text";

type Env = Record<string, string | undefined>;

export const awardsNightOn = (env: Env = process.env): boolean => env.AWARDS_NIGHT?.trim() !== "0";

/** The first year with a night: the show opened in October 2026. */
const FIRST_YEAR = 2026;
/** The hour (UTC) it starts on 31 December: the show's own night hour, before the year and the month's season turn. */
const NIGHT_HOUR_UTC = 23;
/** How many a title keeps beside its winner. */
const RUNNERS_UP = 2;
/** How far down a title's board is read for them: a character gone private since its votes takes no title. */
const READ_DEEP = 8;
const SPEECH_MAX = 280;

/** When a year's night starts. */
export const awardsNightAt = (year: number): Date => new Date(Date.UTC(year, 11, 31, NIGHT_HOUR_UTC));

/** The latest year whose night has started (pure), or null before the first. */
export function awardsYearDue(now: Date): number | null {
  const year = now.getTime() >= awardsNightAt(now.getUTCFullYear()).getTime() ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return year >= FIRST_YEAR ? year : null;
}

type Placed = { id: string; name: string; count: number };
type Winner = Placed & { category: RatingCategory; speech: string; by: "template" | "model"; runners_up: Placed[] };

/** What a winner says with no model (pure): two a title, dealt by who won, so two titles to one person don't read alike. */
const SPEECHES: Record<RatingCategory, readonly [string, string]> = {
  likable: [
    "Thank you. I'd like to apologise to everyone I was nice to for strategic reasons. It worked on me too.",
    "I don't know what to say, which you'll notice has never stopped me before. Thank you, all of you.",
  ],
  surprising: ["Nobody saw this coming, least of all me. I'd only written the speech for losing.", "I'd planned to be gracious about someone else winning. This is much better."],
  hottest: ["I'd say I'm speechless, but we both know I practised this in the mirror.", "Thank you. I woke up like this, about three hours before anyone saw me."],
  flirt: ["This means a lot. Not as much as your number would, but a lot.", "I'd like to thank everyone who voted. Individually. Over a drink."],
  villain: ["I'd like to thank everyone I stepped over to get up here. You know who you are.", "They said nobody would vote for the villain. They say a lot of things. I keep a list."],
  messiest: ["I want to thank the group chat, the screenshots, and everyone who said don't.", "In my defence, it was all true when I said it."],
  romantic: ["I wrote a speech. Then a longer one. Then I cried. This is the short one.", "I believe in love, and I believe in this trophy. I'm keeping both on my bedside table."],
  texter: ["Thank you. I'll reply to each of you personally, within four seconds.", "I typed this speech out three times and deleted it. You'll have seen the dots."],
  chaos: ["I didn't plan this. I didn't plan anything. That's rather the point.", "Somebody take this off me before I do something with it."],
};

/** The template speech for a title and its winner (pure). */
export const templateSpeech = (category: RatingCategory, winnerId: string): string => SPEECHES[category][seedFrom("awards-speech", category, winnerId) % 2];

// On in production; the shared test harness turns it off. tests/awards-night.test.ts passes a model of its own.
let voiceEnabled = true;
export function setAwardsVoiceEnabledForTests(on: boolean): void {
  voiceEnabled = on;
}

export type AwardsNightHeld = { year: number; titles: number; by: "model" | "template" };

/** The job's part: holds the year's night once, from its hour on. Null when off, not due yet or already held. */
export async function runDueAwardsNight(db: Db, now: Date = new Date(), o: { env?: Env; model?: Model } = {}): Promise<AwardsNightHeld | null> {
  if (!awardsNightOn(o.env)) return null;
  const year = awardsYearDue(now);
  if (year === null) return null;
  if ((await db.query(`select 1 from awards_nights where year = $1`, [year])).rows.length) return null;
  // Every vote given before the hour, so a pass that catches the night up days later names the same winners.
  const before = { start: new Date(0), end: awardsNightAt(year) };
  const boards = await Promise.all(RATING_CATEGORIES.map(async (c) => ({ category: c.id, top: await topRatedCharacters(db, c.id, READ_DEEP, before) })));
  const open = new Set((await db.query<{ id: string }>(`select id from characters where id = any($1) and visibility = 'public'`, [[...new Set(boards.flatMap((b) => b.top.map((r) => r.id)))]])).rows.map((r) => r.id));
  const winners: Winner[] = boards.flatMap(({ category, top }) => {
    const [first, ...rest] = top.filter((r) => open.has(r.id)).map((r): Placed => ({ id: r.id, name: r.name, count: r.count }));
    return first ? [{ ...first, category, speech: templateSpeech(category, first.id), by: "template" as const, runners_up: rest.slice(0, RUNNERS_UP) }] : [];
  });
  // Kept first (and claimed): a model call that dies still leaves a night, and a second pass writes nothing. A year
  // nobody voted in is kept empty, so the pass after it is one cheap read.
  const mine = await db.query(`insert into awards_nights (year, held_at, winners) values ($1, $2, $3::jsonb) on conflict (year) do nothing returning year`, [year, now.toISOString(), JSON.stringify(winners)]);
  if (!mine.rows.length) return null;
  const model = o.model ?? (voiceEnabled ? getModel(undefined, false) : null);
  if (!winners.length || !model) return { year, titles: winners.length, by: "template" };
  const ids = [...new Set(winners.map((w) => w.id))];
  const [bios, hidden] = await Promise.all([db.query<{ id: string; bio: string }>(`select id, bio from characters where id = any($1) and visibility = 'public'`, [ids]), Promise.all(ids.map((id) => hiddenCastSecrets(db, id, now)))]);
  const bioOf = new Map(bios.rows.map((r) => [r.id, r.bio]));
  const secrets = hidden.flat();
  const titleOf = new Map<RatingCategory, string>(RATING_CATEGORIES.map((c) => [c.id, c.board]));
  const asked = winners.filter((w) => bioOf.has(w.id));
  const written = await write(model, year, asked.map((w) => ({ key: w.category, prompt: `${w.category} = ${shortName(w.name)}, voted "${titleOf.get(w.category)}". Bio: ${bioOf.get(w.id)!.slice(0, 160)}` }))).catch(
    soft("awards-night:write", new Map<string, string>()),
  );
  const ok = (line: string) => line.length >= 12 && line.length <= SPEECH_MAX && checkSheetText({ line }).ok && checkShowText({ line }).ok && !needsTranslation(line) && !ENDING_WORDS.test(line) && !secrets.some((s) => slipped(line, s));
  let used = 0;
  for (const w of asked) {
    const line = written.get(w.category);
    if (!line || !ok(line)) continue;
    w.speech = line;
    w.by = "model";
    used += 1;
  }
  if (!used) return { year, titles: winners.length, by: "template" };
  await db.query(`update awards_nights set winners = $2::jsonb where year = $1`, [year, JSON.stringify(winners)]);
  return { year, titles: winners.length, by: "model" };
}

const SYSTEM =
  "You write the acceptance speeches at the Heartsease Awards, the yearly awards night of Botchelor, an AI reality-dating show set in a seaside town. " +
  "Each winner says one or two short spoken sentences on taking the title the audience voted them, in first person, in their own voice: specific to who they are, funny or a little raw, never cruel. " +
  "PG, adults, no real people or brands, no hashtags or emoji. Use ONLY the facts given: never invent a date, a kiss or a fight, never say how any date or the season ended, and never reveal a secret. " +
  'Reply with JSON only: {"speeches": [{"key": "<key>", "text": "..."}]}';
const Written = z.object({ speeches: z.array(z.object({ key: z.string(), text: z.string() })) });
const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/^["“]+|["”]+$/g, "").trim();

async function write(model: Model, year: number, winners: readonly { key: string; prompt: string }[]): Promise<Map<string, string>> {
  const raw = (await model.complete([{ role: "system", content: SYSTEM }, { role: "user", content: `The ${year} winners:\n\n${winners.map((w) => w.prompt).join("\n\n")}` }], { temperature: 0.9, maxTokens: 1500 })).trim();
  const { speeches } = Written.parse(JSON.parse(unfenced(raw)));
  return new Map(speeches.map((s) => [s.key, clean(s.text)]));
}

export type AwardsFace = { id: string; name: string; house: boolean; hue: number | null; portrait: string | null };
export type AwardsNightTitle = { category: RatingCategory; winner: AwardsFace; count: number; speech: string; runners_up: (AwardsFace & { count: number })[] };
/** `host`: who opens the night and what she says (lib/network-host.ts); null when she isn't listed any more. */
export type AwardsNight = { year: number; held_at: string; titles: AwardsNightTitle[]; host: (AwardsFace & { line: string }) | null };

/** A held night as its page shows it: each title's winner as they are listed now. Null when the year has none to show. */
export async function awardsNight(db: Db, year: number): Promise<AwardsNight | null> {
  if (!awardsNightOn() || !Number.isInteger(year)) return null;
  const row = (await db.query<{ held_at: string | Date; winners: Winner[] }>(`select held_at, winners from awards_nights where year = $1`, [year])).rows[0];
  if (!row?.winners.length) return null;
  const up = [...new Set(row.winners.flatMap((w) => [w.id, ...w.runners_up.map((r) => r.id)]))];
  // The host is read from the kept row, so a night's host never changes: nobody who was up for a title that night.
  const host = awardsHost(year, new Set(up));
  const ids = host ? [...up, host.id] : up;
  const faces = new Map(
    (await db.query<AwardsFace>(`select c.id, c.name, c.is_house as house, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait from characters c where c.id = any($1) and c.visibility = 'public' and ${listedCharacterSql("c")}`, [ids])).rows.map((f) => [f.id, f]),
  );
  const order = new Map<RatingCategory, number>(RATING_CATEGORIES.map((c, i) => [c.id, i]));
  const titles = row.winners
    .flatMap((w): AwardsNightTitle[] => {
      const winner = faces.get(w.id);
      if (!winner || !order.has(w.category)) return [];
      return [{ category: w.category, winner, count: w.count, speech: w.speech, runners_up: w.runners_up.flatMap((r) => (faces.has(r.id) ? [{ ...faces.get(r.id)!, count: r.count }] : [])) }];
    })
    .sort((a, b) => order.get(a.category)! - order.get(b.category)!);
  const face = host ? faces.get(host.id) : undefined;
  return titles.length ? { year, held_at: new Date(row.held_at).toISOString(), titles, host: host && face ? { ...face, line: host.line } : null } : null;
}

/** The newest year with winners to show, for the page that links it; null before the first night. */
export async function latestAwardsYear(db: Db): Promise<number | null> {
  if (!awardsNightOn()) return null;
  return (await db.query<{ year: number }>(`select year from awards_nights where jsonb_array_length(winners) > 0 order by year desc limit 1`)).rows[0]?.year ?? null;
}
