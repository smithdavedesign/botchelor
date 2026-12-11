/**
 * The season as a novella (2026-12-11, the expansion ideas doc, idea 23): a closed season's house-cast dates written up
 * as a short romantic comedy, a chapter a date, free to read on the site and a file the owner can put on Kindle.
 *
 * Written locally, for $0: the show plans the book and words every prompt (novellaPlan), a script on the owner's Mac
 * (scripts/novella/write-novella.mjs) runs each prompt on a local model and sends the chapters back, and this file
 * checks them before anything is kept. The site never calls a model for it.
 *
 * What keeps it safe:
 *  - Only a closed season (its endings are already public on the finale page), and only dates between two house
 *    characters: nobody's own character is put in a book.
 *  - Every chapter passes the show's text checks, is PG, and never holds a house character's dealbreaker (their page
 *    doesn't show it either). A chapter that fails is refused by its number, so the script can write that one again.
 *  - A book is a draft until it is published by hand (the script's --publish, after the owner has read it).
 *  - The page says an AI model wrote it, and which one.
 */
import type { Db } from "./db";
import { HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import type { Turn } from "./conversation";
import type { ChatMessage } from "./model";
import { shortName } from "./names";
import { inSpanSql } from "./reunion";
import { ENDING_LABELS, type Ending } from "./rules";
import { checkSheetText, checkShowText } from "./safety";
import { getSeasonRecap } from "./season-recap";
import { seasonRef, type SeasonRef } from "./season-ref";
import { seasonWindow } from "./season-window";
import { venueShown } from "./venues";

export const NOVELLA_PATH = "/novella";
export const novellaPath = (seasonId: string): string => `${NOVELLA_PATH}/${seasonId}`;

/** A book is the opening, up to this many dates, and the closing. */
export const NOVELLA_DATES = 12;
export const NOVELLA_CHAPTERS_MAX = NOVELLA_DATES + 2;
/** What a chapter is asked to run to, and what is accepted (a small local model rarely hits a count). */
export const NOVELLA_CHAPTER_WORDS = 1400;
export const NOVELLA_CHAPTER_MIN_WORDS = 250;
export const NOVELLA_CHAPTER_MAX_WORDS = 4000;
export const NOVELLA_MODEL_MAX = 80;
/** The upload's size: fourteen chapters of four thousand words is about 350 KB. */
export const NOVELLA_BODY_BYTES = 600 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

export type NovellaCast = Pick<HouseCharacter, "id" | "name" | "age" | "pronouns" | "archetype" | "bio" | "want" | "voice" | "appearance"> & { traits: readonly string[] };
export type NovellaDate = {
  id: string;
  day: number;
  place: string | null;
  ending: Ending;
  a: string;
  b: string;
  best_line: string | null;
  lines: { who: string; text: string; action: string }[];
};
export type NovellaChapterPlan = { n: number; kind: "opening" | "date" | "closing"; title: string; episode_id: string | null; messages: ChatMessage[] };
export type NovellaPlan = { season: SeasonRef; title: string; blurb: string; cast: NovellaCast[]; dates: number; chapters: NovellaChapterPlan[] };

/** What the book may know about a cast member: their public sheet, never the dealbreaker. */
const castOf = (c: HouseCharacter): NovellaCast => ({ id: c.id, name: c.name, age: c.age, pronouns: c.pronouns, archetype: c.archetype, bio: c.bio, traits: c.traits, want: c.want, voice: c.voice, appearance: c.appearance });

const HOUSE = new Map(HOUSE_CHARACTERS.map((c) => [c.id, c]));
const first = (id: string) => shortName(HOUSE.get(id)?.name) || HOUSE.get(id)?.name || id;

/**
 * Which of a season's dates the book tells (pure): every date of its four busiest couples, then the others in the
 * order they aired, twelve at most, told in the order they happened.
 */
export function pickNovellaDates(dates: readonly NovellaDate[], max = NOVELLA_DATES): NovellaDate[] {
  const pair = (d: NovellaDate) => [d.a, d.b].sort().join("|");
  const counts = new Map<string, number>();
  for (const d of dates) counts.set(pair(d), (counts.get(pair(d)) ?? 0) + 1);
  const busiest = new Set([...counts].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 4).map(([k]) => k));
  const ranked = [...dates.filter((d) => busiest.has(pair(d))), ...dates.filter((d) => !busiest.has(pair(d)))].slice(0, max);
  return ranked.sort((x, y) => x.day - y.day || x.id.localeCompare(y.id));
}

const SYSTEM = [
  "You are writing one chapter of a light romantic-comedy novella. It retells a season of Botchelor, a blind-date show whose cast are fictional adults.",
  `Write about ${NOVELLA_CHAPTER_WORDS} words of prose: third person, past tense, warm, funny and easy to read.`,
  "Keep it PG: no sex, no nudity, no crude language, no cruelty played straight.",
  "Everyone in it is an adult. Never give anyone an age under 18, leave everyone's childhood and teenage years out, and never bring in real people, brands or other stories' characters.",
  "Keep each character in their own voice, as their sheet describes it.",
  "Give each line of dialogue its own paragraph, and never use the same description or turn of phrase twice.",
  "Never mention AI, models, scores, votes, viewers or that this was a show's episode: tell it as a story that happened.",
  "Plain paragraphs only, separated by a blank line. No title, no headings, no lists, no notes to the reader. Start with the story's first sentence.",
].join("\n");

const sheet = (c: NovellaCast) =>
  `${c.name} (${c.age}, ${c.pronouns}), ${c.archetype.toLowerCase()}. ${c.bio} Traits: ${c.traits.join(", ")}. Wants: ${c.want}. Looks: ${c.appearance}. Voice: ${c.voice}`;

const ENDED: Record<Ending, string> = {
  second_date: "It went well: by the end they both want to see each other again.",
  friends: "It was pleasant and no more: they part as friends, with no second date planned.",
  disaster: "It went badly: it ends in a disaster, and neither wants a second date.",
};

const soFar = (before: readonly NovellaDate[]) =>
  before.length ? before.map((d) => `Day ${d.day}: ${first(d.a)} and ${first(d.b)}${d.place ? ` at ${d.place}` : ""} (${ENDING_LABELS[d.ending].toLowerCase()}).`).join(" ") : "Nothing yet: this is the first date of the season.";

/** One date chapter's prompt (pure): the two sheets, what came before, the scene's own lines, and how it really ended. */
function dateMessages(d: NovellaDate, cast: ReadonlyMap<string, NovellaCast>, before: readonly NovellaDate[]): ChatMessage[] {
  const lines = d.lines.map((l) => `${l.who}: ${l.text}${l.action ? ` [${l.action}]` : ""}`).join("\n");
  const user = [
    `This chapter: ${first(d.a)} and ${first(d.b)} go on a date${d.place ? ` at ${d.place}` : ""}, on day ${d.day} of the season.`,
    "",
    "The two of them:",
    sheet(cast.get(d.a)!),
    sheet(cast.get(d.b)!),
    "",
    `The season so far: ${soFar(before)}`,
    "",
    "What was really said, in order. Build the chapter on these lines: keep the best of them as dialogue, word for word or close to it, and add the setting, what each of them notices and what they don't say out loud.",
    lines,
    "",
    `How it ended, which the chapter must end on and never change: ${ENDED[d.ending]}`,
  ].join("\n");
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: user },
  ];
}

/**
 * The book's plan for a closed season (pure): its title and blurb, the cast in it, and every chapter with the prompt
 * that writes it. The opening introduces the cast before any date; the closing says where everyone was left.
 */
export function novellaPlan(season: SeasonRef, narrative: string, all: readonly NovellaDate[]): NovellaPlan {
  const dates = pickNovellaDates(all);
  const ids = [...new Set(dates.flatMap((d) => [d.a, d.b]))];
  const castList = ids.map((id) => castOf(HOUSE.get(id)!));
  const cast = new Map(castList.map((c) => [c.id, c]));
  const sheets = castList.map(sheet).join("\n");
  const opening: NovellaChapterPlan = {
    n: 1,
    kind: "opening",
    title: "Before the first date",
    episode_id: null,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: [
          `This is the opening chapter. It is the evening before the season's first date, and nobody has met yet. Move between the cast, a short scene each, as they get ready (or pretend not to), so the reader knows who everyone is and what each of them is hoping for. No date happens in this chapter.`,
          "",
          "The cast:",
          sheets,
        ].join("\n"),
      },
    ],
  };
  const told = dates.map((d, i): NovellaChapterPlan => ({ n: i + 2, kind: "date", title: `${first(d.a)} and ${first(d.b)}${d.place ? `, ${d.place}` : ""}`, episode_id: d.id, messages: dateMessages(d, cast, dates.slice(0, i)) }));
  const closing: NovellaChapterPlan = {
    n: dates.length + 2,
    kind: "closing",
    title: "After the last date",
    episode_id: null,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: [
          "This is the closing chapter. The season's dates are over. Move between the cast one last time and leave each of them where the season left them. Change nothing that happened; end on a warm, hopeful note that the next season is coming.",
          "",
          "The cast:",
          sheets,
          "",
          `Everything that happened, in order: ${soFar(dates)}`,
          narrative ? `\nThe season in a few lines: ${narrative}` : "",
        ].join("\n"),
      },
    ],
  };
  return {
    season,
    title: `Botchelor: ${season.label}`,
    blurb: `Season ${season.number} of the blind-date show, told as a romantic comedy: ${dates.length} dates, ${castList.length} hopeful people, and everything they said to each other.`,
    cast: castList,
    dates: dates.length,
    chapters: dates.length ? [opening, ...told, closing] : [],
  };
}

type DateRow = { id: string; character_a: string; character_b: string; ending: Ending; at: Date | string; venue: string | null; best_line: string | null; transcript: Turn[] | null };

/** A season's aired house-cast dates with their lines, in the order they aired. */
export async function novellaDates(db: Db, seasonId: string): Promise<NovellaDate[]> {
  const { start, end } = seasonWindow(new Date(`${seasonId}T00:00:00Z`));
  const { rows } = await db.query<DateRow>(
    `select e.id, e.character_a, e.character_b, e.ending, e.revealed_at as at, e.setup ->> 'venue' as venue, e.best_line, e.transcript
       from episodes e
      where ${inSpanSql("e")} and e.character_a = any($3::text[]) and e.character_b = any($3::text[])
      order by e.revealed_at, e.id`,
    [start.toISOString(), end.toISOString(), [...HOUSE.keys()]],
  );
  return rows
    .filter((r) => Array.isArray(r.transcript) && r.transcript.length >= 4)
    .map((r) => ({
      id: r.id,
      day: Math.floor((new Date(r.at).getTime() - start.getTime()) / DAY_MS) + 1,
      // A stored venue is an id ("swan_pedalo"): the book says its name, with a small first word so it reads mid-sentence.
      place: venueShown(r.venue?.trim())?.replace(/^(A|An|The) /, (w) => w.toLowerCase()) ?? null,
      ending: r.ending,
      a: r.character_a,
      b: r.character_b,
      best_line: r.best_line,
      lines: r.transcript!.filter((t) => t.dialogue?.trim()).map((t) => ({ who: first(t.side === "a" ? r.character_a : r.character_b), text: t.dialogue.trim(), action: (t.action ?? "").trim() })),
    }));
}

export type NovellaPlanResult = { ok: true; plan: NovellaPlan } | { ok: false; status: number; error: "not_a_season" | "season_running" | "no_dates"; message: string };

/** The plan for one season, or why there isn't one: only a season that has closed, with house-cast dates in it. */
export async function novellaPlanFor(db: Db, seasonId: string, now?: Date): Promise<NovellaPlanResult> {
  const recap = await getSeasonRecap(db, seasonId, { now });
  if (recap.status === "not_a_season") return { ok: false, status: 404, error: "not_a_season", message: "No such season. Give its id, the first day of its month as YYYY-MM-DD." };
  if (recap.status !== "closed") return { ok: false, status: 409, error: "season_running", message: "That season is still running. Its book is written once it has closed, so it gives nothing away." };
  const plan = novellaPlan(seasonRef(seasonId), recap.recap.narrative, await novellaDates(db, seasonId));
  if (!plan.chapters.length) return { ok: false, status: 409, error: "no_dates", message: "That season has no aired dates between two of the house cast to tell." };
  return { ok: true, plan };
}

export const novellaWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** A chapter as it is kept: a model's stray markup and thinking gone, paragraphs a blank line apart. */
export function tidyChapter(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((p) => p.trim().replace(/\s*\n\s*/g, " ").replace(/^#{1,6}\s+.*$/, "").replace(/[*_`]{1,3}/g, "").trim())
    .filter((p) => p && !/^(chapter\s+\w+|the end)\b[\s:.-]*$/i.test(p))
    .join("\n\n");
}

export type NovellaChapter = { n: number; title: string; text: string };
export type ChapterIssue = { n: number; why: "short" | "long" | "refused" | "dealbreaker" };

/** Why a written chapter can't be kept, or null when it can (pure). */
export function chapterIssue(n: number, text: string): ChapterIssue | null {
  const words = novellaWords(text);
  if (words < NOVELLA_CHAPTER_MIN_WORDS) return { n, why: "short" };
  if (words > NOVELLA_CHAPTER_MAX_WORDS) return { n, why: "long" };
  // The show's checks read a field at a time: a paragraph each, so one bad paragraph is what's found.
  const paragraphs = text.split(/\n{2,}/);
  if (!checkSheetText({ paragraphs }).ok || !checkShowText({ paragraphs }).ok) return { n, why: "refused" };
  const lower = text.toLowerCase();
  if (HOUSE_CHARACTERS.some((c) => lower.includes(c.dealbreaker.toLowerCase()))) return { n, why: "dealbreaker" };
  return null;
}

export type Novella = {
  season: SeasonRef;
  title: string;
  blurb: string;
  chapters: NovellaChapter[];
  words: number;
  written_by: string | null;
  cast: NovellaCast[];
  published_at: string | null;
  updated_at: string;
  path: string;
};

type Row = { season_id: string; title: string; blurb: string; chapters: NovellaChapter[]; words: number; model_name: string | null; cast_ids: string[]; published_at: Date | string | null; updated_at: Date | string };
const asNovella = (r: Row): Novella => ({
  season: seasonRef(r.season_id),
  title: r.title,
  blurb: r.blurb,
  chapters: r.chapters,
  words: r.words,
  written_by: r.model_name,
  cast: r.cast_ids.flatMap((id) => (HOUSE.has(id) ? [castOf(HOUSE.get(id)!)] : [])),
  published_at: r.published_at ? new Date(r.published_at).toISOString() : null,
  updated_at: new Date(r.updated_at).toISOString(),
  path: novellaPath(r.season_id),
});

export type NovellaSave = { ok: true; novella: Novella } | { ok: false; status: number; error: string; message: string; chapters?: ChapterIssue[] };

/**
 * Keeps a written book as a draft: one text per planned chapter, in the plan's order, each tidied and checked. Any
 * chapter that fails refuses the whole save and names the chapters, so nothing half-checked is ever stored. Saving
 * over a published book takes it down until it is published again.
 */
export async function saveNovella(db: Db, seasonId: string, input: { chapters: readonly string[]; written_by?: string | null }, now?: Date): Promise<NovellaSave> {
  const planned = await novellaPlanFor(db, seasonId, now);
  if (!planned.ok) return planned;
  const { plan } = planned;
  if (input.chapters.length !== plan.chapters.length) {
    return { ok: false, status: 422, error: "chapter_count", message: `This season's book has ${plan.chapters.length} chapters; ${input.chapters.length} were sent.` };
  }
  const chapters = plan.chapters.map((c, i): NovellaChapter => ({ n: c.n, title: c.title, text: tidyChapter(input.chapters[i]) }));
  const issues = chapters.flatMap((c) => chapterIssue(c.n, c.text) ?? []);
  if (issues.length) {
    return { ok: false, status: 422, error: "chapters_refused", message: `Chapters to write again: ${issues.map((x) => `${x.n} (${x.why})`).join(", ")}.`, chapters: issues };
  }
  const words = chapters.reduce((n, c) => n + novellaWords(c.text), 0);
  const { rows } = await db.query<Row>(
    `insert into season_novellas (season_id, title, blurb, chapters, words, model_name, cast_ids)
     values ($1, $2, $3, $4::jsonb, $5, $6, $7::jsonb)
     on conflict (season_id) do update set title = excluded.title, blurb = excluded.blurb, chapters = excluded.chapters, words = excluded.words,
       model_name = excluded.model_name, cast_ids = excluded.cast_ids, published_at = null, updated_at = now()
     returning *`,
    [seasonId, plan.title, plan.blurb, JSON.stringify(chapters), words, input.written_by?.trim().slice(0, NOVELLA_MODEL_MAX) || null, JSON.stringify(plan.cast.map((c) => c.id))],
  );
  return { ok: true, novella: asNovella(rows[0]) };
}

/** Publishes a draft, or takes a published book down. Null when the season has no book. */
export async function publishNovella(db: Db, seasonId: string, on: boolean): Promise<Novella | null> {
  const { rows } = await db.query<Row>(
    `update season_novellas set published_at = case when $2 then coalesce(published_at, now()) else null end, updated_at = now() where season_id = $1 returning *`,
    [seasonId, on],
  );
  return rows[0] ? asNovella(rows[0]) : null;
}

/** One season's book: the published one, or with `drafts` whatever is stored. */
export async function novellaOf(db: Db, seasonId: string, opts: { drafts?: boolean } = {}): Promise<Novella | null> {
  const { rows } = await db.query<Row>(`select * from season_novellas where season_id = $1 ${opts.drafts ? "" : "and published_at is not null"}`, [seasonId]);
  return rows[0] ? asNovella(rows[0]) : null;
}

/** Every published book, newest season first, without the chapters' text (for the shelf and the sitemap). */
export async function novellaShelf(db: Db): Promise<Omit<Novella, "chapters">[]> {
  const { rows } = await db.query<Row>(`select season_id, title, blurb, '[]'::jsonb as chapters, words, model_name, cast_ids, published_at, updated_at from season_novellas where published_at is not null order by season_id desc`);
  return rows.map(asNovella);
}

/** A cast member's page with the visit tagged, opening on a text from them (?text=1, lib/companion-preview.ts). */
export const novellaTextHref = (characterId: string): string => `/characters/${encodeURIComponent(characterId)}?${new URLSearchParams({ utm_source: "novella", utm_medium: "book", text: "1" })}`;
/** About how long a book takes to read, in minutes, at 230 words a minute. */
export const novellaMinutes = (words: number): number => Math.max(1, Math.round(words / 230));
