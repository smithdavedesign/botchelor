/**
 * A couple's text chain (David, 2026-10-17: "keep track of it like a text chain you can see on their relationship
 * page"). Everything two characters have texted each other, oldest first, as one thread:
 *
 *  - each date between them is a marker in the chain;
 *  - its afterglow (the morning-after texts, lib/afterglow.ts, stored on the episode) comes right after it;
 *  - their texts between dates (couple_texts) follow in the order they were sent: the show's daily text
 *    (lib/between-dates.ts), and what they text each other themselves, an agent in its own words or a person's own
 *    model key (lib/texting.ts).
 *
 * Merged when it's read, never copied: a date that's hidden, made private or removed takes its afterglow with it.
 * Owners only, like both sources, and only the dates that owner may see (lib/relationships.ts `visibleTo`). The texts
 * between dates are shared by both characters, so every owner of either one reads them.
 *
 * The chain also goes into the prompts: a date's characters, its morning after and the next texts all know the history
 * (`promptTexts`), from the dates the date's creator may use (`usableFor`) and every text between dates.
 *
 * What they send each other besides texts (2026-11-16), for the readers that ask (`keepsakes`: the phone, the couple
 * page), never a prompt:
 *  - each date's photo, right after its marker and before the morning after (`photo`; lib/date-photo.ts): the newest
 *    approved real photo an owner made of it, else the show's composed snapshot. DATE_PHOTO_IN_CHAIN=0 leaves them out;
 *  - small gifts between the two (`gift`; lib/character-gifts.ts), where they were given. CHARACTER_GIFTS=0 leaves
 *    them out.
 * Both follow their date, like the afterglow: in the chain only when their date is. Unlike the texts, the dates and
 * these may be shown to anyone (`publicKeepsakes` over the public layer): they say nothing a date's page doesn't.
 *
 * The one exception to "owners only" (2026-11-16): two characters nobody owns, a house couple. The show wrote both
 * sides of their morning after, so anyone reads it once the date has aired (`publicHouseThread`; HOUSE_ROOM_TEXTS).
 *
 * A reader's cursor (2026-11-30, #2372): a morning after is held until its date airs and then appears behind the date,
 * under the booking's id (its `at` is the airing, #2844). A reader who took a cursor in between would never be given it
 * by id alone, so each such text also says when it was let out (`released`), and `chainSince` goes by that: what has
 * reached the reader since the cursor, in that order. The agent tools read new texts this way; the phone still asks by id (`chainAfter`).
 */
import type { AfterglowLine } from "./afterglow";
import type { Db } from "./db";
import { pairKey, timelineLabel, usableFor, visibleTo, type End, type Viewer } from "./relationships";
import { REPORT_HIDE_THRESHOLD, type Ending } from "./rules";
import { airWindowMinutes } from "./air";
import { characterGiftsOn } from "./gift-catalog";
import { datePhotoPath } from "./companion-shared";
import { datePhotoAlt, datePhotoInChain, datePhotoLine, photoSender } from "./date-photo";
import { withoutOoc } from "./ooc";
import type { ToneSheet } from "./sheet-tone";
import { agreedShownAt, CHAIN_PAGE, isText, type ChainItem, type ChainPage, type ChainText, type GiftReaction } from "./text-chain-shared";
import { venueName, type PlaceId } from "./venues";

export {
  CHAIN_PAGE, decisionShown, decisionShownAt, isKeepsake, isText, publicHouseThread, publicKeepsakes, TEXT_MAX,
  type ChainDate, type ChainEvent, type ChainGift, type ChainItem, type ChainKeepsake, type ChainPage, type ChainPhoto, type ChainText,
} from "./text-chain-shared";

/** Anyone who isn't an owner: the public layer (aired, public, unhidden dates). */
export const PUBLIC_VIEWER: Viewer = { userId: null, owner: false };

/** Whose dates the chain includes: a viewer's (`visibleTo`), or what a date set up by `usableBy` may bring in (`usableFor`). */
export type ChainLayer = Viewer | { usableBy: string };

const iso = (d: string | Date) => new Date(d).toISOString();
/** The chain's sort key (ISO times sort as text): when, the order within that moment, then what it is. */
const chainId = (at: string, order: number, what: string) => `${at}#${String(order).padStart(3, "0")}#${what}`;

/** A stored text between dates (couple_texts) as a chain item: the same id whether it's loaded or just sent. */
export function betweenText(t: { who: End; text: string; day: string; seq: number; created_at: string | Date; via?: string | null; photo?: string | null }): ChainText {
  const at = iso(t.created_at);
  return {
    kind: "text", id: chainId(at, t.seq, `t:${t.day}:${t.seq}`), at, day: t.day, who: t.who, text: t.text, source: "between", episode_id: null,
    ...(t.via ? { via: t.via } : {}),
    ...(t.photo ? { photo: `/api/assets/${t.photo}` } : {}),
  };
}

type ChainEpisode = {
  id: string;
  created_at: string | Date;
  revealed_at: string | Date | null;
  visibility: string;
  hidden: boolean;
  creator_id: string;
  partner_performer: string | null;
  character_a: string;
  character_b: string;
  ending: Ending;
  afterglow: AfterglowLine[] | null;
  ending_detail: string | null;
  air_after: string | Date | null;
  venue: PlaceId | null;
  followup_of: string | null;
  /** A date that carried an After Dark memory: the show draws no snapshot of it (lib/date-photo.ts datePhotoFacts), so only a real photo shows. */
  after_dark: boolean;
  /** Only when the date's photo is asked for (CHAIN_PHOTOS): its real photos, newest first, and the two public sheets. */
  photos?: string[] | null;
  a_name?: string;
  a_traits?: string[];
  a_voice?: string | null;
  b_name?: string;
  b_traits?: string[];
  b_voice?: string | null;
};

/**
 * What a date's photo needs, read with the date itself (no round trip of its own): its real photos
 * (lib/studio/date-photos.ts), newest first, approved and rated pg as the companion thread asks, and the two public
 * sheets the alt text and the sender's line are written from.
 */
const CHAIN_PHOTOS = {
  columns: `,
         (select array_agg(d.asset_id order by d.created_at desc, d.asset_id)
            from date_photos d join character_assets pa on pa.id = d.asset_id and pa.review_status = 'approved' and pa.content_rating = 'pg'
           where d.episode_id = e.id) as photos,
         ca.name as a_name, ca.traits as a_traits, ca.voice as a_voice, cb.name as b_name, cb.traits as b_traits, cb.voice as b_voice`,
  joins: ` join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b`,
};

/** A pair's dates, or one character's (loadChainsFor); `threshold` is the reports-to-hide parameter's placeholder. */
const chainEpisodes = (threshold: string, photos = false) => `
  select e.id, e.created_at, e.revealed_at, e.visibility, e.creator_id, e.partner_performer, e.character_a, e.character_b, e.ending, e.afterglow,
         e.ending_detail, e.air_after, e.setup->>'venue' as venue, e.followup_of, coalesce((e.setup->>'after_dark')::boolean, false) as after_dark,
         (select count(*)::int from reports r where r.episode_id = e.id) >= ${threshold} as hidden${photos ? CHAIN_PHOTOS.columns : ""}
    from episodes e${photos ? CHAIN_PHOTOS.joins : ""}
   where e.status = 'ready' and e.varies_episode_id is null`;
const OF_PAIR = `
     and ((e.character_a = $1 and e.character_b = $2) or (e.character_a = $2 and e.character_b = $1))`;
const CHAIN_EPISODES = `${chainEpisodes("$3")}${OF_PAIR}`;
const CHAIN_EPISODES_WITH_PHOTOS = `${chainEpisodes("$3", true)}${OF_PAIR}`;

type ChainTextRow = { who: End; text: string; day: string; seq: number; created_at: string | Date; via: string | null; photo: string | null };
type ChainMatchRow = { matched_at: string | Date; agreed_at: string | Date | null };
const TEXT_COLUMNS = `who, text, to_char(day, 'YYYY-MM-DD') as day, seq, created_at, via, photo`;

type GiftRow = { id: string; episode_id: string; giver: End; name: string; note: string; reaction: GiftReaction; reply: string; created_at: string | Date };
/** What the keepsakes are built from besides the dates themselves: whether each date's photo is wanted, and the gifts. */
type Keepsakes = { photos: boolean; gifts: GiftRow[] };

export type ChainOptions = {
  /**
   * Also the things they send each other: each date's photo and the gifts (see the header). For a reader that shows
   * the thread to someone; a prompt never asks (it reads texts only), and `loadChainsFor` never has them.
   */
  keepsakes?: boolean;
  env?: Record<string, string | undefined>;
};

/**
 * The whole chain between two characters, oldest first, with the dates `layer` allows. It doesn't check who's asking:
 * callers show the texts to the characters' owners only (the couple page, the texts route, the agent tools).
 */
export async function loadChain(db: Db, x: string, y: string, layer: ChainLayer, opts: ChainOptions = {}): Promise<ChainItem[]> {
  const [lo, hi] = pairKey(x, y);
  const env = opts.env ?? process.env;
  const wanted = Boolean(opts.keepsakes) && !("usableBy" in layer);
  const photosOn = wanted && datePhotoInChain(env);
  const giftsOn = wanted && characterGiftsOn(env);
  // The keepsakes ride the chain's own round trip: the photos with the dates, the gifts as one read beside them.
  const [eps, texts, match, gifts] = await Promise.all([
    db.query<ChainEpisode>(photosOn ? CHAIN_EPISODES_WITH_PHOTOS : CHAIN_EPISODES, [lo, hi, REPORT_HIDE_THRESHOLD]),
    db.query<ChainTextRow>(`select ${TEXT_COLUMNS} from couple_texts where character_lo = $1 and character_hi = $2`, [lo, hi]),
    db.query<ChainMatchRow>(`select matched_at, agreed_at from matches where character_lo = $1 and character_hi = $2`, [lo, hi]),
    giftsOn
      ? db.query<GiftRow>(`select id, episode_id, giver, name, note, reaction, reply, created_at from character_gifts where character_lo = $1 and character_hi = $2`, [lo, hi])
      : Promise.resolve({ rows: [] as GiftRow[] }),
  ]);
  return buildChain(lo, eps.rows, texts.rows, match.rows[0], layer, wanted ? { photos: photosOn, gifts: gifts.rows } : null);
}

/**
 * Every chain one character has, keyed by the other character, in three queries for all of them (2026-11-04: Matches
 * loaded each partner's chain on its own, three round trips a partner, so 150 partners took 450 queries). Each chain is
 * the same as loadChain's for that pair.
 */
export async function loadChainsFor(db: Db, characterId: string, layer: ChainLayer): Promise<Map<string, ChainItem[]>> {
  const otherOf = (lo: string, hi: string) => (lo === characterId ? hi : lo);
  const [eps, texts, matches] = await Promise.all([
    db.query<ChainEpisode>(`${chainEpisodes("$2")} and $1 in (e.character_a, e.character_b)`, [characterId, REPORT_HIDE_THRESHOLD]),
    db.query<ChainTextRow & { lo: string; hi: string }>(
      `select character_lo as lo, character_hi as hi, ${TEXT_COLUMNS} from couple_texts where $1 in (character_lo, character_hi)`,
      [characterId],
    ),
    db.query<ChainMatchRow & { lo: string; hi: string }>(`select character_lo as lo, character_hi as hi, matched_at, agreed_at from matches where $1 in (character_lo, character_hi)`, [
      characterId,
    ]),
  ]);
  const by = new Map<string, { eps: ChainEpisode[]; texts: ChainTextRow[]; match?: ChainMatchRow }>();
  const of = (other: string) => by.get(other) ?? (by.set(other, { eps: [], texts: [] }), by.get(other)!);
  for (const e of eps.rows) if (e.character_a !== e.character_b) of(e.character_a === characterId ? e.character_b : e.character_a).eps.push(e);
  for (const t of texts.rows) of(otherOf(t.lo, t.hi)).texts.push(t);
  for (const m of matches.rows) of(otherOf(m.lo, m.hi)).match = m;
  const out = new Map<string, ChainItem[]>();
  for (const [other, rows] of by) out.set(other, buildChain(pairKey(characterId, other)[0], rows.eps, rows.texts, rows.match, layer, null));
  return out;
}

function buildChain(lo: string, eps: ChainEpisode[], texts: ChainTextRow[], m: ChainMatchRow | undefined, layer: ChainLayer, keepsakes: Keepsakes | null): ChainItem[] {
  const allowed = (e: ChainEpisode) => {
    const h = {
      public: e.revealed_at !== null && e.visibility === "public" && !e.hidden,
      private: e.visibility === "private",
      creator: e.creator_id,
      ...(e.partner_performer ? { performer: e.partner_performer } : {}),
    };
    return "usableBy" in layer ? usableFor(h, layer.usableBy) : visibleTo(h, layer);
  };
  const seen = eps
    .filter(allowed)
    .sort((p, q) => new Date(p.created_at).getTime() - new Date(q.created_at).getTime() || p.id.localeCompare(q.id));
  const ids = new Set(seen.map((e) => e.id));
  const ledOn = new Set(seen.flatMap((e) => (e.followup_of && ids.has(e.followup_of) ? [e.followup_of] : [])));

  const items: ChainItem[] = [];
  // The real photos now shown as their date's photo: the 📷 text that used to carry one (lib/studio/date-photos.ts,
  // before 2026-11-16) would show it twice.
  const shownAssets = new Set<string>();
  seen.forEach((e, i) => {
    const at = iso(e.created_at);
    const day = at.slice(0, 10);
    items.push({
      kind: "date",
      id: chainId(at, 0, `d:${e.id}`),
      at,
      day,
      episode_id: e.id,
      number: i + 1,
      venue: venueName(e.venue),
      ending_label: timelineLabel(e, ledOn.has(e.id), Boolean(e.followup_of && ids.has(e.followup_of)), i + 1),
      aired: e.revealed_at !== null,
    });
    // The date's photo, from one of them, right behind the marker ("d:" sorts before "p:" in the same moment) and
    // before the morning after. It never says how the date went, so it isn't held like the afterglow below: an owner
    // sees it before the date airs. Whether anyone else sees it is the layer's call on the date itself.
    // A date that carried an After Dark memory (setup.after_dark: a show date like any other, with a PG note in its
    // prompts) has no composed snapshot, because the snapshot's route draws none of those (lib/date-photo.ts
    // datePhotoFacts). A real photo an owner made of it is theirs to show all the same: it is a pg-checked picture of a
    // date on the show, and nothing of After Dark's is read for it. The first version left these dates out altogether,
    // and the very photos this was built for (a house couple whose every date carries the flag) stayed in no thread.
    const real = e.photos?.[0] ?? null;
    if (keepsakes?.photos && e.a_name !== undefined && e.b_name !== undefined && (real || !e.after_dark)) {
      const sheet = (name: string, traits: unknown, voice: string | null | undefined): ToneSheet & { name: string } => ({ name, traits: Array.isArray(traits) ? (traits as string[]) : [], voice: voice ?? null });
      const a = sheet(e.a_name, e.a_traits, e.a_voice);
      const b = sheet(e.b_name, e.b_traits, e.b_voice);
      const side = photoSender(e.id);
      if (real) shownAssets.add(real);
      items.push({
        kind: "photo",
        id: chainId(at, 0, `p:${e.id}`),
        at,
        day,
        who: (side === "a") === (e.character_a === lo) ? "lo" : "hi",
        episode_id: e.id,
        src: real ? `/api/assets/${real}` : datePhotoPath(e.id),
        real: real !== null,
        alt: datePhotoAlt({ names: [a.name, b.name], venue: e.venue, at }),
        text: datePhotoLine({ id: e.id, venue: e.venue }, side === "a" ? a : b),
      });
    }
    // The morning after, right behind its date. Side "a" is the episode's character_a, which may be either end.
    // #981 (two visitors: "a house character's text gave away the ending before the date aired"): held until the date
    // airs. A private one never airs, so its texts come at once. Only as shown: the show's own reads (usableBy: what the
    // characters remember, the plans they texted) still have them.
    // David, 2026-11-02 ("the texts from afterglow don't show in the text thread"): held, but the thread says so.
    const lines = e.afterglow ?? [];
    if (!("usableBy" in layer) && e.revealed_at === null && e.visibility !== "private") {
      if (lines.length) {
        const airs = iso(e.air_after ?? new Date(new Date(e.created_at).getTime() + airWindowMinutes() * 60_000));
        items.push({ kind: "event", id: chainId(at, 1, `h:${e.id}`), at, day, event: "afterglow_held", count: lines.length, airs, episode_id: e.id });
      }
      return;
    }
    // #2372 (a visitor: "held until airing but stamped at booking time, so my later read_texts with after never returned
    // them"): a date that aired let its morning after out then, not when it was booked. The texts keep the booking's id
    // and day, so they stay right behind their date and nothing a page, a person's read mark or a stored id goes by
    // moves; `released` says when they came out, for a reader whose cursor is older than that (chainSince). Never on the
    // show's own reads, which had them all along, nor on a date that hasn't aired: a private one's were never held.
    // #2844 (the 2026-12-09-0803 run: "morning-after texts carry the booking timestamp, not the airing time"): and their
    // `at` is that airing too, the time they reached the thread, so they never read as sent before the texts the two
    // traded while the date was being written. Readers in time order go by it (byArrival).
    const aired = !("usableBy" in layer) && e.revealed_at !== null ? iso(e.revealed_at) : null;
    const out = aired && aired > at ? { released: aired } : {};
    const sentAt = out.released ?? at;
    const sides = new Set<End>();
    lines.forEach((line, n) => {
      const who: End = (line.side === "a") === (e.character_a === lo) ? "lo" : "hi";
      sides.add(who);
      items.push({ kind: "text", id: chainId(at, n + 1, `a:${e.id}`), at: sentAt, day, who, text: line.text, source: "afterglow", episode_id: e.id, ...out });
    });
    // "I know she ghosted her but we should at least see the texts and then maybe a label saying ghosted": one of them
    // texted the morning after and the other never answered (the ghosted ending, lib/ending-detail.ts, or a run of 2+).
    if (sides.size === 1 && (e.ending_detail === "ghosted" || lines.length >= 2)) {
      const quiet: End = sides.has("lo") ? "hi" : "lo";
      items.push({ kind: "event", id: chainId(at, lines.length + 1, `g:${e.id}`), at: sentAt, day, event: "ghosted", who: quiet, episode_id: e.id, ...out });
    }
  });
  for (const t of texts) if (!(t.via === "photo" && t.photo && shownAssets.has(t.photo))) items.push(betweenText(t));
  // A gift follows the date it came after: in the chain only when that date is (lib/character-gifts.ts).
  for (const g of keepsakes?.gifts ?? []) {
    if (!ids.has(g.episode_id)) continue;
    const at = iso(g.created_at);
    items.push({ kind: "gift", id: chainId(at, 500, `gift:${g.id}`), at, day: at.slice(0, 10), who: g.giver, episode_id: g.episode_id, name: g.name, note: g.note, reaction: g.reaction, reply: g.reply });
  }
  // How they met, when it was the swipe deck (lib/swipes.ts): the match, and when both said yes to a date: after
  // they've texted (decisionShownAt: talk, then decide), not before.
  const sorted = () => items.sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
  if (m) {
    const at = iso(m.matched_at);
    items.push({ kind: "event", id: chainId(at, 0, "m:matched"), at, day: at.slice(0, 10), event: "matched" });
    if (m.agreed_at) {
      // #2599: never after the date it led to (agreedShownAt).
      const agreed = agreedShownAt(at, iso(m.agreed_at), sorted());
      if (new Date(agreed).getTime() <= Date.now()) items.push({ kind: "event", id: chainId(agreed, 999, "m:agreed"), at: agreed, day: agreed.slice(0, 10), event: "date_agreed" });
    }
  }
  return sorted();
}

/** One page of the chain: the `limit` items just before `before` (an item's id), or the newest when it's null. */
export function chainPage(items: ChainItem[], before: string | null = null, limit = CHAIN_PAGE): ChainPage {
  const at = before ? items.findIndex((item) => item.id >= before) : -1;
  const end = at === -1 ? items.length : at;
  const start = Math.max(0, end - limit);
  return { items: items.slice(start, end), cursor: start > 0 ? items[start].id : null, has_more: start > 0 };
}

/** What came after `after` (an item's id), oldest first, at most `limit`: the phone's check for new texts. */
export function chainAfter(items: ChainItem[], after: string, limit = 200): ChainItem[] {
  return items.filter((item) => item.id > after).slice(0, limit);
}

/**
 * Where an item stands for a reader who keeps a cursor: its id, which is when it was written, except a morning after
 * that was held until its date aired (`released`), which stands at the airing under the same order and name. The same
 * shape as an id, so the two compare as text and either can be passed back as a cursor.
 */
export const cursorOf = (item: ChainItem): string => {
  const released = item.kind === "text" || item.kind === "event" ? item.released : undefined;
  return released ? `${released}${item.id.slice(item.id.indexOf("#"))}` : item.id;
};

/**
 * #2844: items in the order they reached the thread (cursorOf), for a reader that shows times beside them: a morning
 * after an airing let out stands at the airing, after the texts sent while it was held. Stable, so the rest keep the
 * thread's own order.
 */
export const byArrival = <T extends ChainItem>(items: readonly T[]): T[] =>
  items
    .map((item, i) => ({ item, i, at: cursorOf(item) }))
    .sort((p, q) => (p.at < q.at ? -1 : p.at > q.at ? 1 : p.i - q.i))
    .map((x) => x.item);

/**
 * A cursor a reader passes back, as a place in that order. One that is an item's own id stands where that item does:
 * a released text's id is the booking's, and read as written it would bring the whole morning after back each time.
 * Anything else (a time, cursorOf's own value, an id whose item has gone) is a place already.
 */
export const cursorFrom = (items: readonly ChainItem[], after: string): string => {
  const own = items.find((item) => item.id === after);
  return own ? cursorOf(own) : after;
};

/**
 * #2922: the cursor to compare against (cursorOf(item) > it). A bare time (an item's `at` passed back) stands past every
 * item at that instant, since their ids are that time plus "#…"; an id stands where its item does (cursorFrom).
 */
export const sinceFloor = (items: readonly ChainItem[], after: string): string => {
  const from = cursorFrom(items, after);
  return from && !from.includes("#") ? `${from}#~` : from;
};

/**
 * What has reached a reader since their cursor, in the order it reached them, at most `limit` (#2372): chainAfter for a
 * reader who holds a cursor across a date's airing, as the agent tools do. A morning after let out since the cursor
 * comes back although its id sorts before it, once: pass the last item's id, or its cursorOf, as the next cursor.
 * A thread with no released text in it reads exactly as chainAfter does.
 */
export function chainSince(items: readonly ChainItem[], after: string, limit = 200): ChainItem[] {
  const from = sinceFloor(items, after);
  return items
    .map((item) => ({ item, at: cursorOf(item) }))
    .filter((x) => x.at > from)
    .sort((p, q) => (p.at < q.at ? -1 : p.at > q.at ? 1 : 0))
    .slice(0, limit)
    .map((x) => x.item);
}

/** How much of the chain goes into a date's prompts: everything, unless it's very long (then the newest that fit). */
export function dateTextsBudget(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.DATE_TEXTS_CHARS?.trim() || 12_000);
  return Number.isFinite(n) ? Math.max(0, Math.min(200_000, Math.floor(n))) : 12_000;
}
/** One text's share of a prompt: a very long one is cut, so it can't crowd out the rest of the history. */
export const PROMPT_TEXT_MAX = 1_500;

export type PromptText = { from: "you" | "them"; text: string };
export type PromptTexts = { texts: PromptText[]; earlier: number };

/**
 * A chain's texts as one side sees them in a prompt, oldest first: every text, or when they run past `budget`
 * characters the newest that fit, with how many earlier ones were left out.
 */
export function promptTexts(items: ChainItem[], self: End, budget = dateTextsBudget(), perText = PROMPT_TEXT_MAX): PromptTexts {
  // #2570: the agents' out-of-character notes to each other stay out of the show's prompts.
  const all = items.filter(isText).map((t) => ({ ...t, text: withoutOoc(t.text) })).filter((t) => t.text);
  const kept: PromptText[] = [];
  let used = 0;
  for (let i = all.length - 1; i >= 0; i--) {
    const t = all[i];
    const text = t.text.length > perText ? `${t.text.slice(0, perText - 1).trimEnd()}…` : t.text;
    if (used + text.length > budget) break;
    used += text.length;
    kept.unshift({ from: t.who === self ? "you" : "them", text });
  }
  return { texts: kept, earlier: all.length - kept.length };
}

/** A side's texts as a prompt carries them ("your_texts_with_them"). */
export const textsForPrompt = (t: PromptTexts): Record<string, unknown> => ({
  ...(t.earlier ? { earlier_texts_left_out: t.earlier } : {}),
  texts: t.texts,
});
