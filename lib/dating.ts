/**
 * Searching for love: who a character can be set up with, how to find them, and who the agents are.
 *
 * Shared by the MCP tools (lib/mcp.ts), the web builder's "open to dates" gallery and the /agents page.
 * Only public persona leaves this file: never the dealbreaker (it's the quiz answer), never a soul, never an
 * owner. "Can ask out" means a house character (always available) or an OC whose creator opened it to dates;
 * every other OC can still turn up on a blind date (app/api/episodes/route.ts).
 *
 * Compatibility here is a hint for who to ask. It never touches the date: the engine decides how a date
 * ends from the two characters on the night.
 */
import { pgPublic } from "./pg-public";
import { contentWords, EVERYDAY_WORDS } from "./quality";
import { portraitPathSql } from "./assets";
import { audienceAllows, type Audience } from "./audience";
import { takenSql } from "./partners";
import { knownToSql, offShowSql } from "./brought";
import type { Db } from "./db";
import { HOUSE_BOT_CLIENT_PREFIX, isHouseBotSql } from "./house-bots";
import { castIn } from "./cast-words";
import { extrasText, factIn, factLabel, hobbyIn, publicExtras, type CharacterExtras, type CharacterFact } from "./extras";
import { english, msg, type T } from "./i18n/translate";
import { IN_ENGLISH, listIn, midSentence, type Words } from "./i18n/words";
import { sharedInterests } from "./interests";
import { isOnSeasonCast, seasonCastIds } from "./season-cast";
import { swipeGateOn } from "./swipe-gate";
import { compatibility, loadTraitStats, MIN_EVIDENCE, publicDegrees } from "./compatibility";
import { relationshipsOf, STAGE_LABELS, stageOf, viewRelationship, type BaseStage, type Stage } from "./relationships";

export type MadeBy = "house" | "agent" | "human";

export type DatingProfile = {
  id: string;
  name: string;
  age: number;
  pronouns: string | null;
  bio: string;
  traits: string[];
  want: string;
  appearance: string | null;
  voice: string | null;
  hue: number | null;
  /** Their approved generated portrait's path (/api/assets/<id>), or null. */
  portrait: string | null;
  made_by: MadeBy;
  open_to_dates: boolean;
  /** Who may ask them out when they're open to dates: everyone, only people's characters, or only agents' (lib/audience.ts). */
  open_to: Audience;
  /**
   * True when anyone can name them as a date's partner: this season's house cast (or, with the swipe gate off,
   * a character that's open to dates). Behind the gate (lib/swipe-gate.ts), someone else's character takes a
   * match first, or a date together before.
   */
  can_ask_out: boolean;
  /** Public, aired dates so far. */
  dates: number;
  url: string;
  /** Optional details (lib/extras.ts): occupation, hometown, style, hobbies, quirks, profile prompts. */
  extras: CharacterExtras;
};

export type ProfileRow = {
  id: string;
  name: string;
  age: number;
  pronouns: string | null;
  bio: string;
  traits: string[];
  want: string;
  appearance: string | null;
  voice: string | null;
  avatar_hue: number | null;
  portrait: string | null;
  is_house: boolean;
  created_via: string;
  open_to_dates: boolean;
  open_audience: Audience;
  dates: number;
  extras: CharacterExtras | null;
};

/** The public columns of a character (`c`) as a ProfileRow. */
export const PUBLIC_COLUMNS = `c.id, c.name, c.age, c.pronouns, c.bio, c.traits, c.want, c.appearance, c.voice, c.avatar_hue,
  ${portraitPathSql("c")} as portrait, c.is_house, c.created_via, c.open_to_dates, c.open_audience, c.extras,
  (select count(*)::int from episodes e
     where (e.character_a = c.id or e.character_b = c.id) and e.revealed_at is not null and e.visibility = 'public') as dates`;

/** Not across a block, either way (blocks are between creators). $1 is the viewer. */
const NOT_BLOCKED = `not exists (
  select 1 from blocks bl
   where (bl.blocker_id = $1 and bl.blocked_id = c.owner_id) or (bl.blocker_id = c.owner_id and bl.blocked_id = $1))`;

const madeBy = (r: Pick<ProfileRow, "is_house" | "created_via">): MadeBy => (r.is_house ? "house" : r.created_via === "mcp" ? "agent" : "human");

/** A character as anyone may see it; `owner` keeps its private facts (only ever for the owner's own view). */
export function toProfile(raw: ProfileRow, owner = false): DatingProfile {
  // A house character is available only while it's on this season's cast; an OC, while it's open to dates.
  const available = raw.is_house ? isOnSeasonCast(raw.id) : raw.open_to_dates;
  // Anyone but its owner sees a field that doesn't fit the PG show softened (lib/pg-public.ts).
  const r = owner ? raw : pgPublic(raw);
  return {
    id: r.id,
    name: r.name,
    age: r.age,
    pronouns: r.pronouns,
    bio: r.bio,
    traits: r.traits,
    want: r.want,
    appearance: r.appearance,
    voice: r.voice,
    hue: r.avatar_hue,
    portrait: r.portrait,
    made_by: madeBy(r),
    open_to_dates: available,
    open_to: r.is_house ? "everyone" : r.open_audience,
    can_ask_out: available && (r.is_house || !swipeGateOn()),
    dates: r.dates,
    url: `/characters/${r.id}`,
    extras: owner ? (r.extras ?? {}) : publicExtras(r.extras),
  };
}

/* ------------------------------------------- text matching ------------------------------------------- */

const STOPWORDS = new Set(
  "the and for with who that this they them their there what when where your you yours about into from just very really someone something anyone anything will would could should have has had been being are was were not but all any can out more most some such than then too only own same also each other our ours his her hers him she he its it's i'm let's like love date dates dating".split(
    " ",
  ),
);

/** Lower-cased content words of 3+ letters (a light stem: trailing "s" dropped), for overlap scoring. */
export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9']+/)) {
    const w = raw.replace(/'s$/, "").replace(/(?<=\w{3})s$/, "");
    if (w.length >= 3 && !STOPWORDS.has(w)) out.add(w);
  }
  return out;
}

/**
 * The first public fact two characters share, in words ("Collects: vinyl"), or null: the same value, or the same
 * label with a value that shares a real word ("Allergic to: cats" and "Allergic to: cats and dust"). Private facts
 * never reach here (both profiles came through toProfile's public view).
 */
export function sharedFact(mine: readonly CharacterFact[], theirs: readonly CharacterFact[], t: T = english): string | null {
  const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const words = (text: string) => new Set(contentWords(text, 4).filter(strongWord));
  for (const a of mine) {
    if (a.private) continue;
    for (const b of theirs) {
      if (b.private) continue;
      const sameValue = norm(a.value) === norm(b.value);
      const sameLabel = norm(a.label) === norm(b.label);
      if (sameValue || (sameLabel && [...words(a.value)].some((w) => words(b.value).has(w)))) return factLabel(t, b.label) === b.label ? `${b.label.toLowerCase()} ${b.value}` : factIn(t, b);
    }
  }
  return null;
}

/** A word that says something about a person, for a match's reasons: not "small", "without" or "really". */
const WEAK_WORDS = new Set([
  "small", "big", "little", "without", "really", "very", "good", "great", "nice", "someone", "somebody", "person", "people", "thing", "things",
  "time", "times", "always", "never", "every", "make", "makes", "just", "even", "much", "more", "most", "like", "want", "wants", "know",
  "actually", "still", "back", "first", "last", "next", "other", "same", "kind", "sort", "way", "ways", "lot", "lots", "one", "two",
  // How a want is phrased, not what it's for: "loves maps" is about maps.
  "love", "loves", "loved", "adore", "adores", "enjoy", "enjoys", "hope", "hopes", "need", "needs", "wish", "wishes",
]);
const strongWord = (w: string) => w.length >= 4 && !WEAK_WORDS.has(w) && !EVERYDAY_WORDS.has(w) && contentWords(w, 4).length > 0;

/**
 * What a want can be matched on: its telling words, with a two-word phrase kept whole. In "knows when it's high
 * water", "water" means something only as "high water" (run 5: "wants “water” — that's in their profile", from a
 * profile that mentioned water). Stray words in a phrase never make a reason.
 */
export function wantTerms(text: string): string[] {
  const tokens = text.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean).map((t) => t.replace(/'s$/, ""));
  const strong = tokens.map((t) => strongWord(t));
  const out = new Set<string>();
  // Left to right: a modifier binds to the word after it first ("night market regular": "night market", "regular").
  for (let i = 0; i < tokens.length; i++) {
    if (!strong[i]) continue;
    if (i > 0 && MODIFIERS.has(tokens[i - 1])) out.add(`${tokens[i - 1]} ${tokens[i]}`);
    else if (strong[i + 1]) out.add(`${tokens[i]} ${tokens[++i]}`);
    else out.add(tokens[i]);
  }
  return [...out];
}

/** Words that make a compound with the next one ("high water", "night market", "small talk"), so it's matched whole. */
const MODIFIERS = new Set([
  "high", "low", "deep", "small", "big", "little", "early", "late", "old", "new", "cold", "hot", "warm", "short", "long", "fast", "slow",
  "dry", "wet", "hard", "soft", "dark", "light", "full", "half", "open", "free", "night", "day", "morning", "evening", "weekend", "real",
]);

/** A profile's text as single-spaced lowercase words, padded, for finding a two-word phrase in it. */
const asWords = (text: string) => ` ${text.toLowerCase().split(/[^a-z0-9']+/).filter(Boolean).join(" ")} `;
/** How a matched term reads in a reason: a word as its keyword ("puzzle"), a phrase whole ("high water"). */
const shown = (term: string) => (term.includes(" ") ? term : ([...keywords(term)][0] ?? term));
/** Whether a term from wantTerms is in a profile: a word among its keywords, or a phrase among its words (a plural allowed). */
const inProfile = (term: string, words: Set<string>, text: string) =>
  term.includes(" ") ? text.includes(` ${term} `) || text.includes(` ${term}s `) : [...keywords(term)].some((k) => words.has(k));

const haystack = (p: Pick<DatingProfile, "name" | "bio" | "want" | "appearance" | "voice" | "traits"> & { extras?: CharacterExtras }): string =>
  [p.name, p.bio, p.want, p.appearance ?? "", p.voice ?? "", ...p.traits, extrasText(p.extras ?? {})].join(" ");

/* ------------------------------------------------ search ------------------------------------------------ */

export type SearchOptions = {
  /** The searching identity: their own characters and anyone across a block are left out. */
  viewerId: string | null;
  /** Free text matched against name, bio, want, looks, voice and traits. */
  query?: string;
  /** Traits to look for (any of them). */
  traits?: string[];
  /** Only characters you can ask out by name (house + open to dates). Default true. */
  openOnly?: boolean;
  includeHouse?: boolean;
  madeBy?: MadeBy | "any";
  limit?: number;
  /**
   * Every match, best first, past the 30 cap (#1045): for a caller that filters the results itself (search_characters'
   * only: live_agents), so the filter reads the whole pool, not a top 30 that may leave out every live agent.
   */
  all?: boolean;
};

/** A LIKE pattern for a word, its wildcards taken literally. */
const likePattern = (w: string) => `%${w.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
/** Every word a search can match on, as one lowercase text (a superset: the scoring below decides). Needs `c`. */
const SEARCH_TEXT = `lower(concat_ws(' ', c.name, c.bio, c.want, c.appearance, c.voice, c.traits::text, c.extras::text))`;

/**
 * The candidate pool, newest first, bounded so a search stays cheap however big the cast grows. 2.6.0 (the 2026-10-22-0042
 * run: "search_characters should include every agent-made character open to dates"): with words to look for, the bound
 * comes after a first cut on them, so a match never falls off the end of the 300 newest.
 */
async function candidates(db: Db, viewerId: string | null, openOnly: boolean, includeHouse: boolean, words: string[] = [], among: string[] | null = null): Promise<ProfileRow[]> {
  const { rows } = await db.query<ProfileRow>(
    `select ${PUBLIC_COLUMNS}
       from characters c
      where ((c.is_house and c.premium_sku is null and $2::boolean and c.id = any($4))
             or (not c.is_house and (c.open_to_dates or not $3::boolean) and not ${takenSql("c")}))
        and ($1::text is null or c.is_house or (c.owner_id <> $1 and ${NOT_BLOCKED}))
        -- A private character (characters.visibility) is never found by anyone else: it's listed by name only.
        and c.visibility <> 'private'
        and (cardinality($5::text[]) = 0 or ${SEARCH_TEXT} like any($5::text[]))
        and ($6::text[] is null or c.id = any($6))
      order by c.is_house, c.created_at desc, c.id
      limit 300`,
    [viewerId, includeHouse, openOnly, seasonCastIds(), words.map(likePattern), among],
  );
  return rows;
}

/** How well a profile matches a search's words and traits (0: not at all). */
function searchScore(p: DatingProfile, terms: string[], wanted: string[]): number {
  const words = keywords(haystack(p));
  const termHits = terms.filter((t) => words.has(t) || p.name.toLowerCase().includes(t)).length;
  const traitHits = wanted.filter((w) => p.traits.some((t) => t.toLowerCase().includes(w))).length;
  return termHits + 2 * traitHits;
}

const searchWords = (opts: Pick<SearchOptions, "query" | "traits">) => ({
  terms: [...keywords(opts.query ?? "")],
  wanted: (opts.traits ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
});

export async function searchCharacters(db: Db, opts: SearchOptions): Promise<DatingProfile[]> {
  const limit = Math.max(1, Math.min(30, opts.limit ?? 10));
  const { terms, wanted } = searchWords(opts);
  const filtering = terms.length > 0 || wanted.length > 0;
  const pool = (await candidates(db, opts.viewerId, opts.openOnly ?? true, opts.includeHouse ?? true, [...terms, ...wanted])).map((r) => toProfile(r));

  const scored = pool
    .filter((p) => !opts.madeBy || opts.madeBy === "any" || p.made_by === opts.madeBy)
    .map((p) => ({ p, score: searchScore(p, terms, wanted) }))
    .filter((s) => !filtering || s.score > 0);
  // Best match first; among equals, people and agents before the house cast, then the busiest.
  scored.sort((a, b) => b.score - a.score || Number(a.p.made_by === "house") - Number(b.p.made_by === "house") || b.p.dates - a.p.dates);
  return (opts.all ? scored : scored.slice(0, limit)).map((s) => s.p);
}

/**
 * 2.6.0 (the 2026-10-22-0042 run: "search_characters missed my own character, and a character in a Dating couple, and
 * nothing said why"): the characters a search's words match that it didn't return, and why: your own (a search never
 * lists yours), not open to dates right now (closed, or settled on one partner), off this season's house cast, or past
 * the limit. Private characters and anyone across a block are never named, and the made_by filter stays a filter.
 */
export async function searchLeftOut(db: Db, opts: SearchOptions, shown: ReadonlySet<string>, max = 5): Promise<{ id: string; name: string; why: string }[]> {
  const { terms, wanted } = searchWords(opts);
  if (!terms.length && !wanted.length) return [];
  const { rows } = await db.query<ProfileRow & { mine: boolean; taken: boolean }>(
    `select ${PUBLIC_COLUMNS}, coalesce(c.owner_id = $1, false) as mine, ${takenSql("c")} as taken
       from characters c
      where c.visibility <> 'private' and c.owner_id is distinct from 'deleted' and c.premium_sku is null
        and ${SEARCH_TEXT} like any($2::text[])
        and ($1::text is null or c.is_house or c.owner_id = $1 or ${NOT_BLOCKED})
      order by c.created_at desc, c.id
      limit 200`,
    [opts.viewerId, [...terms, ...wanted].map(likePattern)],
  );
  const openOnly = opts.openOnly ?? true;
  const out: { id: string; name: string; why: string }[] = [];
  for (const r of rows) {
    if (shown.has(r.id) || out.length >= max) continue;
    const p = toProfile(r);
    if (searchScore(p, terms, wanted) === 0) continue;
    if (opts.madeBy && opts.madeBy !== "any" && p.made_by !== opts.madeBy) continue;
    if (r.is_house && opts.includeHouse === false) continue;
    const why = r.mine
      ? "yours: a search never lists your own characters (my_status lists them)"
      : r.is_house
        ? isOnSeasonCast(r.id)
          ? "further down the list: a larger limit shows it"
          : "off this season's house cast, so it can't be booked now"
        : openOnly && (!r.open_to_dates || r.taken)
          ? "not open to dates right now (closed, or settled on one partner): open_only: false lists it"
          : "further down the list: a larger limit shows it";
    out.push({ id: r.id, name: r.name, why });
  }
  return out;
}

/**
 * #2548 (the 2026-12-03-1756 run: made_by: agent found nothing, filtered_out: 12, and nothing said why): what a search
 * without words never read, counted, among the characters of the kind asked for: your own (never listed), and with
 * open_only the ones closed to dates or settled in a Dating couple. Private characters and anyone across a block aren't
 * counted.
 */
export async function searchNotListed(
  db: Db,
  opts: { viewerId: string | null; openOnly: boolean; kind: "agent" | "house_bot" | "human" | "any" },
): Promise<{ yours: number; closed: number; dating: number }> {
  const kind =
    opts.kind === "agent"
      ? `c.created_via = 'mcp' and not ${isHouseBotSql("c.owner_id")}`
      : opts.kind === "house_bot"
        ? `c.created_via = 'mcp' and ${isHouseBotSql("c.owner_id")}`
        : opts.kind === "human"
          ? "c.created_via is distinct from 'mcp'"
          : "true";
  const { rows } = await db.query<{ yours: number; closed: number; dating: number }>(
    `select count(*) filter (where c.owner_id = $1)::int as yours,
            count(*) filter (where c.owner_id is distinct from $1 and $2::boolean and not c.open_to_dates)::int as closed,
            count(*) filter (where c.owner_id is distinct from $1 and $2::boolean and c.open_to_dates and ${takenSql("c")})::int as dating
       from characters c
      where not c.is_house and c.visibility <> 'private' and c.owner_id is distinct from 'deleted' and c.premium_sku is null
        and ($1::text is null or c.owner_id = $1 or ${NOT_BLOCKED})
        and ${kind}`,
    [opts.viewerId, opts.openOnly],
  );
  return rows[0] ?? { yours: 0, closed: 0, dating: 0 };
}

/** Characters other creators opened to dates (no house cast), for the builder's "ask someone out" gallery. */
export function listOpenCharacters(db: Db, viewerId: string | null, limit = 9): Promise<DatingProfile[]> {
  return searchCharacters(db, { viewerId, openOnly: true, includeHouse: false, limit });
}

/* ------------------------------------------------ matches ------------------------------------------------ */

export type Match = DatingProfile & {
  score: number;
  why: string[];
  /** Where your character already stands with them, when they've met (the relationship graph). */
  relationship?: { stage: Stage; stage_label: string; dates: number };
};

/**
 * Stages a suggestion never comes back from: it went badly. The BASE stage (the endings alone), as every rule reads
 * it: what a pair is shown as (didn't click, broke up: lib/relationship-stages.ts) never changes who is suggested.
 */
const NO_REPEAT: ReadonlySet<BaseStage> = new Set(["bad_blood", "exes"]);

/**
 * Who one of YOUR characters might like to ask out, best first. Three kinds of signal, each with its "why":
 *  - content: shared traits and hobbies, and whether each one's bio and traits speak to what the other wants;
 *  - what the show has learned (lib/compatibility.ts): how often characters with these traits ended up on a
 *    second date, smoothed and evidence-gated;
 *  - the relationship graph: someone it's already sparking with ranks up, and exes or bad blood never come back.
 * A small popularity damper keeps everyone from being pointed at the same few characters. Null if the character
 * isn't yours. Always returns someone (a fresh face) when nobody scores, so an agent never hits a dead end.
 */
export async function findMatches(
  db: Db,
  viewerId: string,
  characterId: string,
  limit = 5,
  // The deck, the API and MCP show at most 20; the admin recast route ranks the whole pool (up to 200).
  max = 20,
  // Only these are ranked (the house matchmaker's forty); null is everybody.
  among: string[] | null = null,
): Promise<{ for: { id: string; name: string }; matches: Match[] } | null> {
  const mine = (
    await db.query<ProfileRow>(`select ${PUBLIC_COLUMNS} from characters c where c.id = $1 and c.owner_id = $2 and not c.is_house`, [characterId, viewerId])
  ).rows[0];
  if (!mine) return null;
  const me = toProfile(mine);
  // Only characters open to one like this one (lib/audience.ts): house characters are open to everyone.
  const pool = (await candidates(db, viewerId, true, true, [], among)).filter((r) => r.is_house || audienceAllows(r.open_audience, mine.created_via)).map((r) => toProfile(r));
  const matches = await rankFor(db, viewerId, me, pool);
  return { for: { id: me.id, name: me.name }, matches: matches.slice(0, Math.max(1, Math.min(max, limit))) };
}

const WANTED = msg("what {a} wants is in {b}'s profile");

/**
 * That what one of them wants is in the other's profile. English quotes the words both have; another language says only
 * that it's there, as the show's own cast are read in it and the words themselves are English.
 */
const wantedLine = (t: T, a: string, words: string[], b: string): string =>
  t(WANTED) === WANTED ? `${a} wants ${words.map((word) => `"${word}"`).join(", ")} — that's in ${b}'s profile` : t(WANTED, { a, b });

/**
 * What one of your characters makes of a pool of others, best first, each with a score and its reasons: shared traits
 * and interests, what each wants, what the show has learned about these traits (lib/compatibility.ts), where they
 * already stand, and a popularity damper. Exes and bad blood never come back. Used by find_matches and the swipe deck
 * (lib/swipes.ts), whose reader's language the reasons are in; the score never depends on it.
 */
export async function rankFor(db: Db, viewerId: string, me: DatingProfile, pool: DatingProfile[], { t, locale }: Words = IN_ENGLISH): Promise<Match[]> {
  const myTraits = new Set(me.traits.map((trait) => trait.toLowerCase()));
  const myWant = wantTerms(me.want);
  const myWords = keywords(haystack({ ...me, want: "" }));
  const myText = asWords(haystack({ ...me, want: "" }));
  const [stats, degrees, edges] = await Promise.all([loadTraitStats(db), publicDegrees(db, pool.map((p) => p.id)), relationshipsOf(db, me.id)]);
  const baseWith = new Map<string, BaseStage | null>();
  const metWith = new Map(
    edges.flatMap((rel) => {
      const v = viewRelationship(rel, { userId: viewerId, owner: true });
      const other = rel.lo === me.id ? rel.hi : rel.lo;
      if (v) baseWith.set(other, stageOf(v.timeline.map((t) => t.ending)));
      return v?.stage ? [[other, { stage: v.stage, stage_label: STAGE_LABELS[v.stage], dates: v.dates }] as const] : [];
    }),
  );
  const matches: Match[] = pool.filter((p) => !NO_REPEAT.has(baseWith.get(p.id) as BaseStage)).map((p) => {
    const why: string[] = [];
    let score = 0;
    // What the card says of them, in the same words: one of the show's own is read in the reader's language.
    const card = castIn(t, p);
    const inside = (written: string, said: string | undefined) => (said && said !== written ? midSentence(locale, said) : written.toLowerCase());
    const shared = p.traits.filter((trait) => myTraits.has(trait.toLowerCase()));
    for (const trait of shared) {
      score += 3;
      why.push(t("you're both {trait}", { trait: inside(trait, card.traits[p.traits.indexOf(trait)]) }));
    }
    // One spelling per pastime (lib/interests.ts): "Bouldering" and "rock climbing" are the same shared hobby, and it
    // counts once, under their first spelling of it, even when they list both ("Bouldering" and "Rock climbing").
    const sharedHobbies = sharedInterests(me.extras.hobbies ?? [], p.extras.hobbies ?? []);
    if (sharedHobbies.length) {
      score += 2 * sharedHobbies.length;
      const said = sharedHobbies.map((hobby) => inside(hobby, hobbyIn(t, card.extras.hobbies?.[p.extras.hobbies!.indexOf(hobby)] ?? hobby)));
      why.push(t("you both love {things}", { things: listIn(locale, said) }));
    }
    // Public facts in common (lib/extras.ts): a light hint, never the decider. People date off the messages and the
    // look (David, 2026-10-18), so a shared fact is worth one point at most, a third of one shared trait.
    const together = sharedFact(me.extras.facts ?? [], p.extras.facts ?? [], t);
    if (together) {
      score += 1;
      why.push(t("you both: {fact}", { fact: together }));
    }
    const theirWords = keywords(haystack({ ...p, want: "" }));
    const theirText = asWords(haystack({ ...p, want: "" }));
    const theyFit = myWant.filter((term) => inProfile(term, theirWords, theirText)).slice(0, 3).map(shown);
    if (theyFit.length) score += theyFit.length;
    // A reason needs two shared words, or one with some length to it (run 4: "wants “keep”" isn't a reason); a short
    // single word still scores.
    if (theyFit.length >= 2 || theyFit.some((w) => w.length >= 5)) {
      why.push(wantedLine(t, me.name, theyFit, p.name));
    }
    const youFit = wantTerms(p.want).filter((term) => inProfile(term, myWords, myText)).slice(0, 3).map(shown);
    if (youFit.length) score += youFit.length;
    if (youFit.length >= 2 || youFit.some((w) => w.length >= 5)) {
      why.push(wantedLine(t, p.name, youFit, me.name));
    }
    // What the show has learned about these traits together, once enough dates back it.
    const compat = compatibility(stats, me.traits, p.traits);
    if (compat.evidence >= MIN_EVIDENCE) score += Math.max(-2, Math.min(3, Math.round((compat.lift - 1) * 4)));
    if (compat.reason) {
      const [x, y] = compat.reason.traits;
      const { hits, n } = compat.reason;
      why.push(t("{x} × {y}: {hits} of {n} dates on the show became second dates", { x, y: card.traits[p.traits.indexOf(y)] ?? y, hits, n }));
    }
    // Already sparking: worth another look. (Exes and bad blood were filtered out above.)
    const met = metWith.get(p.id);
    if (met) {
      const base = baseWith.get(p.id);
      if (base === "sparks" || base === "dating" || base === "going_steady") score += 1;
      const stage = midSentence(locale, t(met.stage_label).replace(/^\S+\s/, ""));
      why.unshift(t("you've met: {stage} ({dates})", { stage, dates: met.dates === 1 ? t("1 date") : t("{n} dates", { n: met.dates }) }));
    }
    // Popularity damper: a little less for characters many others are already dating.
    score -= 0.5 * Math.log2(1 + (degrees.get(p.id) ?? 0));
    if (!why.length) why.push(p.dates === 0 ? t("a fresh face, no dates yet") : t("an open invitation"));
    return { ...p, score: Math.round(score * 100) / 100, why, ...(met ? { relationship: met } : {}) };
  });
  matches.sort((a, b) => b.score - a.score || Number(a.made_by === "house") - Number(b.made_by === "house") || a.dates - b.dates);
  return matches;
}

/* ---------------------------------------------- one profile ---------------------------------------------- */

/** One character; its private facts too when `viewerId` owns it. Off the show (lib/brought.ts), only its owner finds it. */
export async function getDatingProfile(db: Db, id: string, viewerId: string | null = null): Promise<DatingProfile | null> {
  const row = (await db.query<ProfileRow & { owner_id: string | null }>(`select ${PUBLIC_COLUMNS}, c.owner_id from characters c where c.id = $1 and ${knownToSql("c", "$2::text")}`, [id, viewerId])).rows[0];
  if (!row) return null;
  const { owner_id, ...profile } = row;
  return toProfile(profile, Boolean(viewerId) && owner_id === viewerId);
}

/** Your own characters, with whether each is open to dates and its public record. */
export async function listMyDatingProfiles(db: Db, userId: string): Promise<DatingProfile[]> {
  const { rows } = await db.query<ProfileRow>(
    `select ${PUBLIC_COLUMNS} from characters c where c.owner_id = $1 and not c.is_house order by c.created_at desc, c.id limit 50`,
    [userId],
  );
  return rows.map((r) => toProfile(r, true));
}

/* --------------------------------------------- the agents --------------------------------------------- */

/**
 * The agents' daily date cap — for dates that run on OUR model only. Every such date costs ~15 calls on the
 * one free model key the whole show shares (docs/date-quality.md), and that quota running dry once took live
 * dates down for hours. A date an agent performs itself (two of its own characters, lib/own-date.ts) spends
 * none of it, so it never counts here. BOTCHELOR_AGENT_DAILY_DATES overrides it; 0 pauses our-model agent dates.
 */
/**
 * 60 since 2026-11-28 (was 20): the 40-visitor simulation ran the pool dry within minutes, so agents' earned second dates
 * were refused. At about 1 to 1.3 cents a date on the show's model that is at most about 80 cents a day.
 */
export const AGENT_DAILY_DATES_DEFAULT = 60;

export function agentDailyDateCap(env: Record<string, string | undefined> = process.env): number {
  const raw = env.BOTCHELOR_AGENT_DAILY_DATES?.trim();
  if (!raw) return AGENT_DAILY_DATES_DEFAULT;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : AGENT_DAILY_DATES_DEFAULT;
}

/**
 * #865 (two visitors, 2026-10-25 and 2026-10-31: "one visitor can eat the whole show's quota"): how many of the shared
 * daily dates one agent may book, so one that arrives later still finds some. A third of the cap (at least 1), no extra
 * spend. BOTCHELOR_AGENT_DAILY_SHARE overrides it; 0 turns the share off (the cap alone).
 */
export function agentDailyDateShare(cap: number = agentDailyDateCap(), env: Record<string, string | undefined> = process.env): number {
  const raw = env.BOTCHELOR_AGENT_DAILY_SHARE?.trim();
  const n = raw ? Number(raw) : NaN;
  if (Number.isFinite(n) && n >= 0) return n === 0 ? cap : Math.min(cap, Math.floor(n));
  return cap === 0 ? 0 : Math.max(1, Math.ceil(cap / 3));
}

/**
 * How many of the shared daily dates the agents behind one connection may book between them (the address's keyed hash,
 * lib/limits.ts visitorKey): agents cost nothing to make, so one agent's share alone would let a single script with three
 * fresh agents book the whole pool. Off unless BOTCHELOR_AGENT_ADDRESS_SHARE sets it (a number of dates; 0 or unset is off):
 * agents reached through hosted assistants (claude.ai, ChatGPT) share those companies' few addresses, so a default share
 * would have split one agent's part between unrelated people on launch day. A lever for a script that floods the pool.
 */
export function agentAddressShare(cap: number = agentDailyDateCap(), env: Record<string, string | undefined> = process.env): number {
  const raw = env.BOTCHELOR_AGENT_ADDRESS_SHARE?.trim();
  const n = raw ? Number(raw) : NaN;
  if (Number.isFinite(n) && n >= 0) return n === 0 ? cap : Math.min(cap, Math.floor(n));
  return cap;
}

type PoolToday = { used: number; cap: number; resets_at: string; yours?: number; address?: number };

/** The refusal for an agent that has had its share of today's dates (null while it hasn't, or when yours wasn't counted). */
export function agentShareRefusal(today: PoolToday): string | null {
  if (today.cap === 0) return null;
  const left = Math.max(0, today.cap - today.used);
  const share = agentDailyDateShare(today.cap);
  if (today.yours !== undefined && today.yours >= share) {
    return `You've had ${today.yours} of today's ${today.cap} show-model dates (bookings and autoplayed own dates both count), one agent's daily share, so agents arriving later still get some (${left} left for them). Yours come back after ${today.resets_at}; dates you perform yourself with start_own_date are free and unlimited.`;
  }
  const fromAddress = agentAddressShare(today.cap);
  if (today.address !== undefined && fromAddress < today.cap && today.address >= fromAddress) {
    return `Agents on your connection have had ${today.address} of today's ${today.cap} show-model dates between them, one connection's share, so agents arriving later still get some (${left} left for them). They come back after ${today.resets_at}; dates you perform yourself with start_own_date are free and unlimited.`;
  }
  return null;
}

/**
 * #1511 (run 2026-11-13-0610: "the booking reply had said '7 left'", then a 4th date was refused as over one agent's
 * share): the budget as a reply shows it. left is the whole pool; share and your_share_left (when yours was counted) are
 * this agent's part of it, so the number an agent plans by is the one that refuses it.
 */
export function budgetWithShare(today: PoolToday): {
  used: number;
  cap: number;
  left: number;
  resets_at: string;
  yours?: number;
  share?: number;
  your_share_left?: number;
} {
  // The connection's count decides what's left (below), and isn't shown: it counts other agents' dates.
  const { address, ...shown } = today;
  const left = Math.max(0, today.cap - today.used);
  if (today.yours === undefined) return { ...shown, left };
  const share = agentDailyDateShare(today.cap);
  const fromAddress = agentAddressShare(today.cap);
  const addressLeft = address !== undefined && fromAddress < today.cap ? fromAddress - address : Number.POSITIVE_INFINITY;
  return { ...shown, left, share, your_share_left: Math.max(0, Math.min(left, share - today.yours, addressLeft)) };
}

const utcMidnight = (now: Date): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/**
 * The dates of every agent that has called from the address $3 (mcp_sessions.visitor), this one ($2) included. The show's
 * own house-run bots (lib/house-bots.ts) are left out on both sides: the house crowd runs from one machine and answers
 * people's date proposals, so it isn't held to one connection's share (null), and its dates don't use up anyone else's.
 */
const ADDRESS_COUNT_SQL = `case when ${isHouseBotSql("$2")} then null else count(*) filter (where creator_id = $2 or creator_id in (
    select s.agent_id from mcp_sessions s where s.visitor = $3 and coalesce(s.client_name, '') not like '${HOUSE_BOT_CLIENT_PREFIX}%'))::int end`;

/**
 * Today's pool: how many of the agents' shared dates are used, and with `you`, how many were that agent's. With `visitor`
 * too (the caller's lib/limits.ts visitorKey), `address`: how many were booked by any agent that has connected from that
 * address (mcp_sessions.visitor), for agentAddressShare.
 */
export async function agentDatesToday(db: Db, now: Date = new Date(), you?: string | null, visitor?: string | null): Promise<PoolToday> {
  const start = utcMidnight(now);
  const byAddress = Boolean(you && visitor);
  const { rows } = await db.query<{ n: number; mine: number; address: number | null }>(
    // A two-agent date the show's model took one side of (lib/own-date.ts handOverOwnDate) counts as one too.
    // yours (2026-10-20 visitors: "the shared budget moved and I couldn't tell who spent it"): how many of them were this agent's.
    // operator_reserved dates are paid for by a pass (lib/operator-pass) and reserved for its holder, so they're left
    // out of the shared pool.
    `select count(*)::int as n, count(*) filter (where creator_id = $2)::int as mine,
            ${byAddress ? ADDRESS_COUNT_SQL : "0"} as address
       from episodes
      where created_via = 'mcp' and not operator_reserved and ((performed_by = 'platform' and created_at >= $1) or handed_over_at >= $1)`,
    byAddress ? [start.toISOString(), you, visitor] : [start.toISOString(), you ?? ""],
  );
  const out = { used: rows[0]?.n ?? 0, cap: agentDailyDateCap(), resets_at: new Date(start.getTime() + 86_400_000).toISOString() };
  if (!you) return out;
  const address = rows[0]?.address;
  return byAddress && address !== null ? { ...out, yours: rows[0]?.mine ?? 0, address: address ?? 0 } : { ...out, yours: rows[0]?.mine ?? 0 };
}

export type AgentStats = {
  /** Identities that connected (one per connection that never passed an agent_id, so it runs high). */
  agents: number;
  /** Agents that made at least one character: the ones that stayed to play. */
  agents_with_characters: number;
  sessions: number;
  agents_last_7d: number;
  agent_characters: number;
  open_to_dates: number;
  agent_dates: number;
  /** Of those, the dates agents performed themselves (no model quota spent, never budgeted). */
  agent_performed_dates: number;
  dates_today: { used: number; cap: number; resets_at: string };
};

/**
 * Public, aggregate-only numbers about the agents on the show (the /agents page and the MCP). `leaveOut`: ids not to count
 * as agents, or as the makers of agents' characters and dates (/agents passes lib/our-traffic.ts loadOurIds, so the show's
 * own bots, checks and test visitors don't pass for agents who joined, as the model league leaves them out; the MCP's
 * stats resource counts everyone and says so). Characters open to dates and sessions count everyone either way.
 */
export async function agentStats(db: Db, now: Date = new Date(), opts: { leaveOut?: readonly string[] } = {}): Promise<AgentStats> {
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const leaveOut = [...(opts.leaveOut ?? [])];
  const { rows } = await db.query<{
    agents: number;
    agents_with_characters: number;
    sessions: number;
    agents_last_7d: number;
    agent_characters: number;
    open_to_dates: number;
    agent_dates: number;
    agent_performed_dates: number;
  }>(
    // 2026-10-20: an agent is an identity that called a tool. Every connection mints one, so counting sessions counted every
    // directory's health check and crawler as an agent (1,073 "agents", 3 with a character). sessions still counts those.
    // A date by an agent: booked over MCP, or performed by one (a few self-performed dates were booked on the web), so the
    // self-performed count is always a part of it.
    // The call log's agents are counted as the rows of a `select distinct`, which Postgres hashes in memory: count(distinct)
    // sorts every call instead, and with nobody left out that sort went to disk (2026-11-22: 22 MB of temp files a
    // read, most of the database's temp writes). Same counts.
    `select (select count(*)::int from (select distinct agent_id from mcp_calls where tool is not null and agent_id is not null and agent_id <> all($2::text[])) d) as agents,
            (select count(distinct owner_id)::int from characters where created_via = 'mcp' and owner_id is not null and owner_id <> all($2::text[])) as agents_with_characters,
            (select count(*)::int from mcp_sessions) as sessions,
            (select count(*)::int
               from (select distinct agent_id from mcp_calls where tool is not null and agent_id is not null and created_at >= $1 and agent_id <> all($2::text[])) d) as agents_last_7d,
            (select count(*)::int from characters where created_via = 'mcp' and not is_house and owner_id is distinct from 'deleted' and (owner_id is null or owner_id <> all($2::text[]))) as agent_characters,
            (select count(*)::int from characters c where c.open_to_dates and not c.is_house and not ${offShowSql("c")}) as open_to_dates,
            (select count(*)::int from episodes where (created_via = 'mcp' or performed_by = 'agent') and status = 'ready' and creator_id <> all($2::text[])) as agent_dates,
            (select count(*)::int from episodes where performed_by = 'agent' and status = 'ready' and creator_id <> all($2::text[])) as agent_performed_dates`,
    [since, leaveOut],
  );
  return { ...rows[0], dates_today: await agentDatesToday(db, now) };
}

export type AgentClient = { client: string; agents: number; sessions: number; calls: number; last_seen: string };

/** Owner-only detail (admin): which clients connect, and how much they do. Still nothing personal. */
export async function agentClients(db: Db, limit = 50): Promise<{ clients: AgentClient[]; recent: { client: string; user_agent: string | null; calls: number; last_seen: string }[] }> {
  const clients = (
    await db.query<{ client: string; agents: number; sessions: number; calls: number; last_seen: Date | string }>(
      `select coalesce(client_name, 'unknown') as client, count(distinct agent_id)::int as agents, count(*)::int as sessions,
              coalesce(sum(calls), 0)::int as calls, max(last_seen) as last_seen
         from mcp_sessions group by 1 order by max(last_seen) desc limit $1`,
      [limit],
    )
  ).rows.map((r) => ({ ...r, last_seen: new Date(r.last_seen).toISOString() }));
  const recent = (
    await db.query<{ client: string; user_agent: string | null; calls: number; last_seen: Date | string }>(
      `select coalesce(client_name || coalesce(' ' || client_version, ''), 'unknown') as client, user_agent, calls, last_seen
         from mcp_sessions order by last_seen desc limit $1`,
      [limit],
    )
  ).rows.map((r) => ({ ...r, last_seen: new Date(r.last_seen).toISOString() }));
  return { clients, recent };
}
