/**
 * Audition tapes, the reading half (lib/audition-tape.ts films them): the switch, the ceilings, the words a tape says,
 * what an owner's panel shows and where a kept clip is. Kept apart from the filming half so a page that only shows a
 * tape doesn't load the video tools with it (as lib/date-film-read.ts is from lib/date-film.ts).
 */
import { isAdmin } from "./admins";
import { TAPE_MAX_CHARS, TAPE_MIN_CHARS, TAPE_TOKENS, tapeUrl, type TapeSeconds, type TapeState, type TapeStatus, type TapeView } from "./audition-tape-shared";
import { type Character, loadCharacter } from "./character";
import type { Db } from "./db";
import { readBytes } from "./object-store";
import { shortName } from "./names";
import { pgFlags } from "./pg-public";
import { characterPortrait } from "./portraits";
import { english, msg, told, type Sentence, type T, type Told } from "./i18n/translate";
import { checkPgPictureText } from "./safety";
import { siteUrl } from "./site";

type Env = Record<string, string | undefined>;

/* ------------------------------------------------- switches and ceilings ------------------------------------------------- */

/** Who can film a tape here: everyone (the default), admins only (AUDITION_TAPES=admins), or nobody (AUDITION_TAPES=0). */
export function tapesOpenTo(env: Env = process.env): "everyone" | "admins" | "nobody" {
  const v = env.AUDITION_TAPES?.trim().toLowerCase();
  return v === "0" || v === "off" ? "nobody" : v === "admins" ? "admins" : "everyone";
}

/** Whether filming is off for this person: for everyone, or for all but admins. Then there's nothing to offer them. */
export function tapesOff(admin: boolean, env: Env = process.env): boolean {
  const open = tapesOpenTo(env);
  return open === "nobody" || (open === "admins" && !admin);
}

/** What the model charges for a second of 480p, the size every tape is made at (fal.ai's price, 2026-11-29). */
export const TAPE_USD_PER_SECOND = 0.05;
/** What a tape of this length costs at the model. */
export const tapeCost = (seconds: number): number => Math.round(seconds * TAPE_USD_PER_SECOND * 100) / 100;

export type TapePool = "free" | "paid";
/**
 * The ceilings, in dollars, a UTC day's and a month's. Free: four short tapes a day, forty a month. Paid: twenty short
 * tapes a day; tokens paid for those, so this one only stops a runaway.
 */
export const TAPE_BUDGETS: Readonly<Record<TapePool, { day: number; month: number }>> = { free: { day: 2, month: 20 }, paid: { day: 10, month: 100 } };

const dollars = (raw: string | undefined, fallback: number): number => {
  const v = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(v) && v >= 0 ? v : fallback;
};

/** The ceilings in force: AUDITION_TAPE_FREE_DAY_USD, _FREE_MONTH_USD, _DAY_USD and _MONTH_USD when they're numbers (0 stops that pool). */
export function tapeBudgets(pool: TapePool, env: Env = process.env): { day: number; month: number } {
  const d = TAPE_BUDGETS[pool];
  return pool === "free"
    ? { day: dollars(env.AUDITION_TAPE_FREE_DAY_USD, d.day), month: dollars(env.AUDITION_TAPE_FREE_MONTH_USD, d.month) }
    : { day: dollars(env.AUDITION_TAPE_DAY_USD, d.day), month: dollars(env.AUDITION_TAPE_MONTH_USD, d.month) };
}

/** What tapes have cost today and this month (UTC), holds included, by pool. */
export async function tapeSpent(db: Db, now: Date = new Date()): Promise<Record<TapePool, { today: number; month: number; items: number }>> {
  const day = now.toISOString().slice(0, 10);
  const { rows } = await db.query<{ pool: TapePool; today: number | null; month: number | null; items: number | null }>(
    `select pool, coalesce(sum(usd) filter (where day = $1), 0) as today, coalesce(sum(usd), 0) as month, coalesce(sum(items), 0)::int as items
       from audition_tape_spend where day like $2 group by pool`,
    [day, `${day.slice(0, 7)}-%`],
  );
  const of = (pool: TapePool) => {
    const r = rows.find((x) => x.pool === pool);
    return { today: Number(r?.today ?? 0), month: Number(r?.month ?? 0), items: Number(r?.items ?? 0) };
  };
  return { free: of("free"), paid: of("paid") };
}

/* ------------------------------------------------- the words ------------------------------------------------- */

export const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();
const sentence = (s: string): string => {
  const t = oneLine(s).replace(/[\s,;:]+$/, "");
  if (!t) return "";
  const cased = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?…]["')\]]?$/.test(cased) ? cased : `${cased}.`;
};

/**
 * What they say when their owner writes nothing: their name, three words for themselves (their traits) and what they
 * want, with a closing ask when there's room. All from the public sheet, and never the dealbreaker (the quiz's answer).
 * The longest version that fits the take is used, down to their name alone; a version the PG check turns down is skipped.
 */
export function tapeLineFor(c: Pick<Character, "name" | "persona">, seconds: TapeSeconds): string {
  // As the pages name them (lib/names.ts): "Teo" of "Teo Brandt", "The Duke" of "The Duke of Ash".
  const first = shortName(c.name) || "me";
  const traits = c.persona.traits.map((t) => oneLine(t).replace(/[.!?,;:]+$/, "").toLowerCase()).filter((t) => t && t.length <= 24).slice(0, 3);
  const hello = `Hi, I'm ${first}.`;
  const words = traits.length >= 2 ? `${traits.length === 3 ? "Three" : "Two"} words for me: ${traits.join(", ")}.` : "";
  const want = sentence(c.persona.want);
  const wants = want ? `What I want? ${want}` : "";
  const ask = "So, who's taking me on a date?";
  const max = TAPE_MAX_CHARS[seconds];
  const tries = [
    [hello, words, wants, ask],
    [hello, words, wants],
    [hello, wants, ask],
    [hello, wants],
    [hello, words, ask],
    [hello, ask],
  ].map((parts) => parts.filter(Boolean).join(" "));
  for (const line of tries) {
    if (line.length <= max && checkPgPictureText({ line }).ok) return line;
  }
  return `${hello} ${ask}`;
}

/** An owner's own words for a take, tidied; or why they can't be filmed. */
export function tapeWords(raw: string, seconds: TapeSeconds): { ok: true; line: string } | ({ ok: false } & Told) {
  // Straight quotes inside the line would end the line in the prompt: the model reads what's between them as the words.
  const line = oneLine(raw).replace(/["“”]/g, "'");
  if (line.length < TAPE_MIN_CHARS) return { ok: false, ...told({ of: msg("Give them a little more to say: at least {n} characters."), with: { n: TAPE_MIN_CHARS } }) };
  if (line.length > TAPE_MAX_CHARS[seconds]) return { ok: false, ...told({ of: msg("That's too long to say in {seconds} seconds: {n} characters at most."), with: { seconds, n: TAPE_MAX_CHARS[seconds] } }) };
  if (!checkPgPictureText({ line }).ok) return { ok: false, message: msg("Those words don't fit the show: it's PG, with no real people's names.") };
  return { ok: true, line };
}

/** What to post a tape with: where to vote, the contest's tags (a post made to enter says so) and that it's AI-made. */
export function tapeCaption(name: string, env: Env = process.env): string {
  const host = siteUrl(env).replace(/^https?:\/\//, "").replace(/\/$/, "");
  return `${name} is auditioning for the next cast of Botchelor, the AI dating show. Vote at ${host}/casting #BotchelorCasting #contest #AImade`;
}

/* ------------------------------------------------- rows ------------------------------------------------- */

export type TapeRow = {
  id: string;
  character_id: string;
  owner_id: string;
  status: TapeStatus;
  seconds: number;
  line: string;
  own_words: boolean;
  request_id: string | null;
  status_url: string | null;
  response_url: string | null;
  tokens: number;
  free: boolean;
  pool: TapePool;
  hold_day: string | null;
  held_usd: number;
  error: string | null;
  created_at: Date | string;
};

export const TAPE_COLS = `id, character_id, owner_id, status, seconds, line, own_words, request_id, status_url, response_url, tokens, free, pool, hold_day, held_usd, error, created_at`;

/** What became of a take that never was a clip, or is one no longer. */
function problemOf(r: Pick<TapeRow, "status" | "tokens">, t: T): string | null {
  const paid = r.tokens > 0;

  switch (r.status) {
    case "failed":
      return paid ? t("That take didn't come through. Your tokens are back. Try again.") : t("That take didn't come through. Try again.");
    case "refused":
      return paid ? t("The show's picture check turned that take down. Your tokens are back. Try other words.") : t("The show's picture check turned that take down. Try other words.");
    case "removed":
      return t("The show took this tape down.");
    default:
      return null;
  }
}

export const tapeView = (r: TapeRow, t: T = english): TapeView => ({
  id: r.id,
  status: r.status,
  seconds: r.seconds,
  line: r.line,
  own_words: r.own_words,
  free: r.free,
  tokens: r.tokens,
  url: r.status === "ready" ? tapeUrl(r.id) : null,
  problem: problemOf(r, t),
  created_at: new Date(r.created_at).toISOString(),
});

/** Whether this person's free tape is used: one in the making, kept, or turned down by the check (that one cost its price). */
export async function freeTapeUsed(db: Db, userId: string): Promise<boolean> {
  return (await db.query(`select 1 from audition_tapes where owner_id = $1 and free and status in ('making', 'ready', 'refused', 'removed') limit 1`, [userId])).rows.length > 0;
}

/** Why this character's sheet keeps it off camera, for its owner; null when it doesn't. */
export function tapeSheetBlock(c: Character): Sentence | null {
  if (c.house) return null;
  const flags = pgFlags({ bio: c.bio, want: c.persona.want, dealbreaker: c.dealbreaker, appearance: c.look.appearance, voice: c.voice, traits: c.persona.traits, extras: c.extras });
  return flags.length ? { of: msg("{name}'s public sheet has to fit the PG show before a tape can be filmed. Edit the sheet first."), with: { name: c.name } } : null;
}

/** What a character with no portrait to film from is told. */
export const tapeNeedsFace = (name: string): Sentence => ({ of: msg("A tape is filmed from {name}'s portrait: it needs an approved one first."), with: { name } });

/** What anybody is told while no tapes are being filmed. */
export const TAPES_OFF: Sentence = { of: msg("Audition tapes aren't being filmed right now.") };

/** Whether they have a face to film from: the house cast's reviewed portrait, or an approved PG portrait of their own. */
async function hasFace(db: Db, c: Pick<Character, "id">): Promise<boolean> {
  if (characterPortrait(c.id)) return true;
  return (await db.query(`select 1 from character_assets where character_id = $1 and kind = 'portrait' and review_status = 'approved' and content_rating = 'pg' and url is not null limit 1`, [c.id])).rows.length > 0;
}

/* ------------------------------------------------- reading ------------------------------------------------- */

/**
 * The owner's panel for a character already loaded and known to be theirs (the character's page has both): their tapes
 * of it and what the next one costs. One round trip, whatever it reads. An admin sees every take of the character. `t` is
 * the owner's language: the panel shows these sentences as they come.
 */
export async function tapeStateFor(db: Db, userId: string, c: Character, t: T = english, env: Env = process.env): Promise<TapeState> {
  const [admin, { rows }, used, face, spent] = await Promise.all([
    isAdmin(db, userId),
    db.query<TapeRow>(`select ${TAPE_COLS} from audition_tapes where character_id = $1 order by created_at desc limit 24`, [c.id]),
    freeTapeUsed(db, userId),
    hasFace(db, c),
    tapeSpent(db),
  ]);
  const budget = tapeBudgets("free", env);
  const freeLeft = spent.free.today + tapeCost(10) <= budget.day + 1e-9 && spent.free.month + tapeCost(10) <= budget.month + 1e-9;
  const off = tapesOff(admin, env);
  const views = rows.filter((r) => admin || r.owner_id === userId).slice(0, 12).map((r) => tapeView(r, t));
  const block = off ? TAPES_OFF : (tapeSheetBlock(c) ?? (face ? null : tapeNeedsFace(c.name)));

  return {
    blocked: block && t(block.of, block.with),
    name: c.name,
    making: views.find((v) => v.status === "making") ?? null,
    // The takes that came through, and a failed one only while it's the newest (so its reason is read once).
    tapes: views.filter((v, k) => v.status === "ready" || (k === 0 && v.status !== "making")),
    free: !admin && !used && freeLeft,
    admin,
    line: tapeLineFor(c, 10),
    prices: TAPE_TOKENS,
    max_chars: TAPE_MAX_CHARS,
    caption: tapeCaption(c.name, env),
  };
}

/** The owner's panel by the character's id: null when it isn't theirs to film (an admin may film any character). */
export async function tapeState(db: Db, userId: string, characterId: string, t: T = english, env: Env = process.env): Promise<TapeState | null> {
  const [admin, c] = await Promise.all([isAdmin(db, userId), loadCharacter(db, characterId, userId)]);
  if (!c || (c.ownerId !== userId && !admin)) return null;
  return tapeStateFor(db, userId, c, t, env);
}

/** A character's newest tape that came through, for anyone who may see the character (the page decides that). */
export async function newestTape(db: Db, characterId: string): Promise<{ id: string; url: string; line: string; seconds: number } | null> {
  const r = (await db.query<{ id: string; line: string; seconds: number }>(`select id, line, seconds from audition_tapes where character_id = $1 and status = 'ready' order by ready_at desc nulls last, created_at desc limit 1`, [characterId])).rows[0];
  return r ? { id: r.id, url: tapeUrl(r.id), line: r.line, seconds: r.seconds } : null;
}

/**
 * Where a ready tape is kept (its store key; null when only Postgres has it), whose character it is of, and who may
 * watch it: `open` when the character is public (anyone with the link); otherwise only its owner, the tape's maker or an
 * admin (`owners`), the way a private character's page shows only its name to anyone else.
 */
export async function tapeKey(db: Db, id: string): Promise<{ key: string | null; mime: string; character_id: string; name: string; open: boolean; owners: string[] } | null> {
  const r = (
    await db.query<{ object_key: string | null; mime: string | null; character_id: string; name: string; open: boolean; owner_id: string | null; maker_id: string }>(
      `select t.object_key, t.mime, t.character_id, c.name, c.visibility = 'public' as open, c.owner_id, t.owner_id as maker_id
         from audition_tapes t join characters c on c.id = t.character_id where t.id = $1 and t.status = 'ready'`,
      [id],
    )
  ).rows[0];
  if (!r) return null;
  const owners = [...new Set([r.owner_id, r.maker_id].filter((u): u is string => Boolean(u)))];
  return { key: r.object_key, mime: r.mime ?? "video/mp4", character_id: r.character_id, name: r.name, open: r.open, owners };
}

/** Whether this viewer may watch a tape tapeKey found: anyone when it's open, else its owners and admins. */
export async function tapeVisibleTo(db: Db, kept: { open: boolean; owners: string[] }, viewerId: string | null): Promise<boolean> {
  if (kept.open) return true;
  if (!viewerId) return false;
  return kept.owners.includes(viewerId) || (await isAdmin(db, viewerId));
}

/**
 * An admin takes a tape down: it's 'removed', its bytes go from Postgres and its stored object is queued to be deleted
 * now (the media_file_gone trigger queues it a week out; a takedown doesn't wait). The owner's panel says so. False when
 * there's no such tape, or it's already down.
 */
export async function removeTape(db: Db, id: string, reason = "Taken down by the show."): Promise<boolean> {
  const { rows } = await db.query<{ key: string | null }>(
    `update audition_tapes t set status = 'removed', object_key = null, data = null, error = $2, updated_at = now()
       from (select id, object_key from audition_tapes where id = $1 and status <> 'removed' for update) old
      where t.id = old.id returning old.object_key as key`,
    [id, reason.slice(0, 500)],
  );
  if (!rows.length) return false;
  const key = rows[0].key;
  if (key) await db.query(`update media_deletions set due_at = now() where key = $1 and done_at is null`, [key]);
  return true;
}

/** A ready tape's bytes. */
export async function tapeFile(db: Db, id: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const r = (await db.query<{ object_key: string | null; data: Buffer | null; mime: string | null }>(`select object_key, data, mime from audition_tapes where id = $1 and status = 'ready'`, [id])).rows[0];
  if (!r) return null;
  const bytes = await readBytes(r);
  return bytes ? { bytes, mime: r.mime ?? "video/mp4" } : null;
}
