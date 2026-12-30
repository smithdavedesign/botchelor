/**
 * The swipe deck: match before you date (David, 2026-10-17; docs/swipes.md).
 *
 * People swipe for their characters (/swipe), agents for theirs (MCP swipe_deck / swipe). A like from both sides is a
 * match. A house character on this season's cast likes everyone back: they're the template characters anyone can meet.
 * A match opens the couple's phone (lib/text-chain.ts). Whether each wants a date is the character's own call, not its
 * owner's ("some control over their destiny, none over how the chat or the date goes"):
 *  - a house character says yes;
 *  - a person's character decides from how well they suit each other (the deck's score, seeded: $0 and repeatable),
 *    and mostly says yes;
 *  - an agent's character decides through its agent (answer_match).
 * The first texts perform those answers (lib/between-dates.ts, matched mode). When both say yes, the date is agreed
 * and can be booked like any other. Likes stay secret, and a match is the two owners' until a date airs.
 */
import { AFTERGLOW_TEXT_MAX, parseAfterglowLine } from "./afterglow";
import { answersItself, AWAY_PENALTY, characterSeenSql, HOUSE_RUN_SAYS_YES, nobodyAnswers, replyHint, type Replies, type ReplyHint } from "./activity";
import { audienceAllows } from "./audience";
import { buildTextMessages, dayOf, insertText, SHOW_THREAD_CHARS, threadFor } from "./between-dates";
import { knownToSql } from "./brought";
import { cantMeet, type GateRow } from "./brought-gate";
import { loadCharacter, type Character } from "./character";
import { getDatingProfile, PUBLIC_COLUMNS, rankFor, toProfile, type DatingProfile, type MadeBy, type ProfileRow } from "./dating";
import type { Db } from "./db";
import { loadCharacterMemory } from "./memory";
import { seedFrom } from "./engine";
import { castIn } from "./cast-words";
import { factIn, hobbyIn, profileComplete, profileMissing, promptLabel } from "./extras";
import { english, type T } from "./i18n/translate";
import { IN_ENGLISH, midSentence, type Words } from "./i18n/words";
import { inlineGenerationEnabled } from "./jobs";
import { hasDeckFilters, NO_DECK_FILTERS, type DeckFilters } from "./deck-filters";
import { capHouseBots, houseBotCharacterIds, houseBotSoon, isHouseBotAgent, isOriginalAgent } from "./house-bots";
import { archetypeLabel, drawnToBoost, goalLabel, kindLabel, kindName } from "./kinds";
import { getModel, type ChatMessage, type Model } from "./model";
import { shortName } from "./names";
import { soft } from "./soft";
import { notify } from "./notifications";
import { takenSql } from "./partners";
import { REOPEN_HOW } from "./partners-shared";
import { showStyleSql } from "./portrait-sql";
import { pairKey, type End } from "./relationships";
import { seasonCastIds } from "./season-cast";
import { loadChain, PUBLIC_VIEWER } from "./text-chain";
import { critiqueText, writeCritiquedText, type ThreadText } from "./text-critic";
import { areUnmatched, unmatchedSql } from "./unmatch";

/** How many cards the deck deals at a time. */
export const DECK_PAGE = 10;
/** Curated decks (Agent World Phase 2): the same pool and rules, dealt by a theme instead of the all-round ranking. */
export const DECK_THEMES = ["fresh", "popular"] as const;
export type DeckTheme = (typeof DECK_THEMES)[number];
/** How long a character counts as a new face in the fresh deck. */
export const FRESH_DAYS = 14;
/** What having met at a group night is worth in the deck's order (a shared trait scores 3): a known face, not a match. */
const MET_BOOST = 2;
/** The opening chat after a match: up to this many texts, on the show's free model. */
export const MATCH_CHAT_TEXTS = 4;

/**
 * How many matches a day get their opening chat on the show's model, show-wide. MATCH_CHATS_DAILY overrides; 0 stops it.
 * A match with a person's character isn't counted against it: it always gets its chat (startMatchChat).
 */
export function matchChatDailyCap(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.MATCH_CHATS_DAILY?.trim() || 50);
  return Number.isFinite(n) ? Math.max(0, Math.min(1000, Math.floor(n))) : 50;
}

export type DeckCard = {
  id: string;
  name: string;
  age: number;
  pronouns: string | null;
  bio: string;
  traits: string[];
  looking_for: string;
  occupation: string | null;
  hometown: string | null;
  prompts: { prompt: string; answer: string }[];
  interests: string[];
  /** What they are, the type they play and what they're here for (lib/kinds.ts), as shown; null when unsaid. */
  kind: string | null;
  archetype: string | null;
  here_for: string | null;
  /** Its creator's public facts, as "Label: value". */
  facts: string[];
  portrait: string | null;
  hue: number | null;
  house: boolean;
  made_by: MadeBy;
  /** Why your character might click with them, from the deck's ranking (lib/dating.ts rankFor). */
  why: string[];
  /**
   * #443 (David, 2026-10-21): this character already liked yours, so a like back is a match ("Liked you" on the card).
   * Only this flag, on its own card: never a list of who liked you.
   */
  liked_you: boolean;
  /**
   * Whether a like here will be answered, and how soon (lib/activity.ts replyHint, David 2026-10-24): the house cast at
   * once, a house-run character within the hour, an active owner's when they're next here, an away owner's on its own;
   * "away" when nobody will for now. Only this card's own state, never who liked whom.
   */
  replies: Replies;
  replies_note: string;
  /** #426 on the web (2026-11-13): why this card reads like the swiper's own character, when it does (lib/twins.ts). */
  reads_like_yours?: string | null;
};

/** `href`, `link`: the page that settles it, and its words (lib/brought-gate.ts). */
export type Refusal = { ok: false; status: number; error: string; message: string; missing?: string[]; href?: string; link?: string };
const refuse = (status: number, error: string, message: string, missing?: string[]): Refusal => ({ ok: false, status, error, message, ...(missing ? { missing } : {}) });

/** `scores`: each card's deck score, for the impression log only (callers send `for` and `cards`, never these). */
export type DeckResult = { ok: true; for: { id: string; name: string }; cards: DeckCard[]; scores: Record<string, number> } | Refusal;

/** A match as its owners see it: the two characters (lower id first), each one's answer about a date, and the state. */
export type MatchView = {
  lo: string;
  hi: string;
  matched_at: string;
  yes_lo: boolean | null;
  yes_hi: boolean | null;
  agreed: boolean;
};

export type SwipeResult = { ok: true; liked: boolean; match: MatchView | null } | Refusal;

/** A card as its reader reads it: one of the show's own cast in their language (lib/cast-words.ts), anybody else's words as written. */
function toCard(t: T, p: DatingProfile, why: string[], likedYou: boolean, hint: ReplyHint): DeckCard {
  const said = castIn(t, p);
  const label = (words: string | null) => words && t(words);

  return {
    id: p.id,
    name: p.name,
    age: p.age,
    pronouns: p.pronouns,
    bio: said.bio,
    traits: said.traits,
    looking_for: said.want,
    occupation: said.extras.occupation ?? null,
    hometown: said.extras.hometown ?? null,
    prompts: (said.extras.prompts ?? []).map((q) => ({ prompt: t(promptLabel(q.id)), answer: q.answer })),
    interests: (said.extras.hobbies ?? []).map((hobby) => hobbyIn(t, hobby)),
    kind: kindLabel(p.extras, t),
    archetype: label(archetypeLabel(p.extras.archetype)),
    here_for: label(goalLabel(p.extras.here_for)),
    facts: (p.extras.facts ?? []).map((fact) => factIn(t, fact)), // public only: the profile came through toProfile
    portrait: p.portrait,
    hue: p.hue,
    house: p.made_by === "house",
    made_by: p.made_by,
    why,
    liked_you: likedYou,
    ...hint,
  };
}

/**
 * What replyHint needs for each card: how it was made, its while-away mode and when its owner was last here. `bots` may
 * still be on its way: the read starts beside it.
 */
async function replyHints(db: Db, cards: readonly DatingProfile[], botsOnTheWay: ReadonlySet<string> | Promise<ReadonlySet<string>>, t: T): Promise<Map<string, ReplyHint>> {
  const [{ rows }, bots] = await Promise.all([
    db.query<{ id: string; created_via: string | null; while_away: string | null; seen: string | Date | null; adopted: boolean }>(
      `select c.id, c.created_via, c.while_away, ${characterSeenSql("c")} as seen, c.adopted_at is not null as adopted from characters c where c.id = any($1)`,
      [cards.map((p) => p.id)],
    ),
    botsOnTheWay,
  ]);
  const meta = new Map(rows.map((r) => [r.id, r]));
  return new Map(
    cards.map((p) => {
      const m = meta.get(p.id);
      const hint = replyHint({ house: p.made_by === "house", house_bot: bots.has(p.id), created_via: m?.created_via ?? null, while_away: m?.while_away ?? null, seen: m?.seen ? new Date(m.seen) : null, adopted: m?.adopted ?? false }, undefined, t);
      return [p.id, hint];
    }),
  );
}

type Mine = ProfileRow & GateRow & { taken: boolean };

/** One of the user's own characters (never a house one), and whether it's taken (with a partner and wanting one). */
async function loadMine(db: Db, userId: string, characterId: string): Promise<Mine | null> {
  const { rows } = await db.query<Mine>(
    `select ${PUBLIC_COLUMNS}, c.owner_id, c.dealbreaker, c.brought_at, c.visibility, ${takenSql("c")} as taken from characters c where c.id = $1 and c.owner_id = $2 and not c.is_house`,
    [characterId, userId],
  );
  return rows[0] ?? null;
}

/** Why `mine` can't swipe right now, or null. */
async function cantSwipe(mine: Mine | null): Promise<Refusal | null> {
  if (!mine) return refuse(404, "not_your_character", "Swipe for one of your own characters.");
  const held = await cantMeet(mine);
  if (held) return { ...refuse(409, held.error, held.message), href: held.href, link: held.link };
  // #514: the rule and the field that changes it, named.
  if (mine.taken) {
    return refuse(409, "taken", `${shortName(mine.name)} is with someone and wants one partner (a Dating couple), so they're out of the deck and closed to other dates. To reopen them, ${REOPEN_HOW}.`);
  }
  const missing = profileMissing(mine.extras);
  if (missing.length) return refuse(409, "profile_incomplete", `Finish ${shortName(mine.name)}'s dating profile to swipe: ${missing.join(", ")}.`, missing);
  return null;
}

/** How many characters a deck ranks at most (the pool); the page is dealt from the best of them. */
export const DECK_POOL = 300;
/** Of the pool: people's own characters, newest first, up to this many (people first, the crowd fills in). */
export const DECK_POOL_PEOPLE = 150;
/** Of the pool: the newest of everyone, up to this many; the rest is a different slice of the older ones each day. */
export const DECK_POOL_NEWEST = 100;

/** The pool's daily slice: the same for one character all day, different for each character and each UTC day. */
export const deckSeed = (characterId: string, now: Date = new Date()): string => `${characterId}:${now.toISOString().slice(0, 10)}`;

/**
 * Who could be in `mine`'s deck: this season's house cast, and characters in the deck (open to dates, a complete
 * dating profile, open to characters like this one) that aren't yours, taken or across a block. Never someone it has
 * matched, unmatched (lib/unmatch.ts) or dated already. `only` narrows it to one character (a swipe's target). Swiped
 * ones are left out unless `includeSwiped`. `filters` (lib/deck-filters.ts) narrow it to what the deck asked for.
 *
 * At most DECK_POOL of them (David, 2026-11-19, with the catalog cast adding up to 90 characters a day): it used to be
 * the newest 300, so at that rate everyone older than about three days fell out of every deck. Now, in this order:
 * the season's cast (always), people's characters (their newest DECK_POOL_PEOPLE), the newest DECK_POOL_NEWEST of
 * everyone, then a slice of the rest that changes each day (deckSeed). Ids are picked first and only the picked rows
 * read their profile (PUBLIC_COLUMNS counts dates and finds a portrait for each row).
 */
async function deckPool(
  db: Db,
  userId: string,
  mine: Mine,
  opts: { only?: string; includeSwiped?: boolean; fresh?: boolean; filters?: DeckFilters } = {},
): Promise<ProfileRow[]> {
  // A swipe's target is found whatever the deck was filtered by.
  const f = opts.only ? NO_DECK_FILTERS : (opts.filters ?? NO_DECK_FILTERS);
  const { rows } = await db.query<ProfileRow>(
    `with pool as (
       select c.id, c.created_at, c.is_house, (not c.is_house and c.created_via is distinct from 'mcp') as by_person
         from characters c
        where c.id <> $2 and ($4::text is null or c.id = $4)
          and (not $6::boolean or c.created_at > now() - interval '${FRESH_DAYS} days')
          and ((c.is_house and c.premium_sku is null and c.id = any($3))
               or (not c.is_house and c.open_to_dates and c.visibility <> 'private' and c.owner_id <> $1 and not ${takenSql("c")}
                   and not exists (select 1 from blocks bl
                                    where (bl.blocker_id = $1 and bl.blocked_id = c.owner_id) or (bl.blocker_id = c.owner_id and bl.blocked_id = $1))))
          and ($5::boolean or not exists (select 1 from swipes s where s.swiper = $2 and s.target = c.id))
          and not exists (select 1 from matches m
                           where (m.character_lo = c.id and m.character_hi = $2) or (m.character_lo = $2 and m.character_hi = c.id))
          and not ${unmatchedSql("c.id", "$2::text")}
          and not exists (select 1 from relationships r
                           where r.dates > 0 and ((r.character_a = c.id and r.character_b = $2) or (r.character_a = $2 and r.character_b = c.id)))
          and ($8::text is null
               or ($8::text = 'human' and not c.is_house and c.created_via is distinct from 'mcp')
               or ($8::text = 'agent' and not c.is_house and c.created_via = 'mcp'))
          and ($9::text is null or ${showStyleSql("c")} = $9::text)
          and ($10::text is null or coalesce(nullif(c.extras->>'kind', ''), 'human') = $10::text)
          and ($11::text is null or exists (select 1 from character_tags t where t.character_id = c.id and t.tag = $11::text))
     ), ranked as (
       select id, created_at, is_house,
              row_number() over (order by created_at desc, id) as newest,
              case when by_person then row_number() over (partition by by_person order by created_at desc, id) end as person_newest
         from pool
     ), picked as (
       select id, created_at from ranked
        order by is_house desc, coalesce(person_newest <= ${DECK_POOL_PEOPLE}, false) desc, (newest <= ${DECK_POOL_NEWEST}) desc, md5(id || $7::text), id
        limit ${DECK_POOL}
     )
     select ${PUBLIC_COLUMNS} from picked p join characters c on c.id = p.id
      order by p.created_at desc, c.id`,
    [userId, mine.id, seasonCastIds(), opts.only ?? null, Boolean(opts.includeSwiped), Boolean(opts.fresh), deckSeed(mine.id), f.made_by, f.style, f.kind, f.type],
  );
  return rows.filter((r) => r.is_house || (audienceAllows(r.open_audience, mine.created_via) && profileComplete(r.extras)));
}

/** Who's in a character's deck pool (deckPool), ids only, newest first: for tests and for looking at a pool by hand. */
export async function deckPoolIds(db: Db, userId: string, characterId: string, filters?: DeckFilters): Promise<string[]> {
  const mine = await loadMine(db, userId, characterId);
  if (!mine) return [];
  return (await deckPool(db, userId, mine, { filters })).map((r) => r.id);
}

/**
 * The next cards in one of your characters' deck, best first: ranked like find_matches (shared traits and interests,
 * what each wants, what the show has learned, a popularity damper), with the reasons. Someone who already liked your
 * character ranks a little higher, and (#443, David 2026-10-21) its card says so: liked_you, "Liked you". Only on its
 * own card, as a flag: there's no list of who liked you anywhere.
 *
 * `only`: just that one card, scored as the deck scores it, even once it's been swiped (what logShownCard records).
 * `words`: the reader's language, for a person's deck; an agent's is in English.
 */
export async function deckFor(
  db: Db,
  userId: string,
  characterId: string,
  limit = DECK_PAGE,
  opts: { only?: string; theme?: DeckTheme; filters?: DeckFilters; words?: Words } = {},
): Promise<DeckResult> {
  const { t, locale } = opts.words ?? IN_ENGLISH;
  const mine = await loadMine(db, userId, characterId);
  const no = await cantSwipe(mine);
  if (no || !mine) return no!;
  // Curated decks: fresh narrows the pool to new faces; popular reorders by likes received lately. Same pool rules.
  const filtered = !opts.only && Boolean(opts.filters && hasDeckFilters(opts.filters));
  const pool = (await deckPool(db, userId, mine, opts.only ? { only: opts.only, includeSwiped: true } : { fresh: opts.theme === "fresh", filters: opts.filters })).map((r) =>
    toProfile(r),
  );
  if (!pool.length) return { ok: true, for: { id: mine.id, name: mine.name }, cards: [], scores: {} };
  // Everything the ranking and the dealing need, read at once (2026-11-22: the deck waited on eight reads in a row, ~70 ms
  // each from the app to the database). Each is per card, so the whole pool's answer covers the ranked ones.
  // The house crowd (lib/house-bots.ts), with this character itself (#1523, below), and whether each card will answer
  // a like (lib/activity.ts): a card nobody will answer for now ranks down (David, 2026-10-24: "dead characters"), unless
  // it already liked yours.
  const botsOnTheWay = houseBotCharacterIds(db, [...pool.map((p) => p.id), mine.id]);
  const [ranked, likers, liked, bots, hints, memory] = await Promise.all([
    rankFor(db, userId, toProfile(mine), pool, { t, locale }),
    db.query<{ swiper: string }>(`select swiper from swipes where target = $1 and liked`, [mine.id]),
    opts.theme === "popular"
      ? db.query<{ target: string; n: number }>(
          `select target, count(*)::int as n from swipes
            where liked and created_at > now() - interval '${FRESH_DAYS} days' and target = any($1) group by target`,
          [pool.map((p) => p.id)],
        )
      : Promise.resolve({ rows: [] as { target: string; n: number }[] }),
    botsOnTheWay,
    replyHints(db, pool, botsOnTheWay, t),
    loadCharacterMemory(db, mine.id).catch(() => null),
  ]);
  const popular = new Map(liked.rows.map((r) => [r.target, r.n]));
  const likedMine = new Set(likers.rows.map((r) => r.swiper));
  // Drawn-to (lib/kinds.ts): a small nudge toward the kinds this character is into. Only the deck's order: rankFor also
  // decides a person's character's answer to a match and find_matches, which stay as they were. Never a filter.
  const drawnTo = toProfile(mine).extras.drawn_to ?? [];
  const kindOf = new Map(pool.map((p) => [p.id, p.extras.kind ?? null]));
  const away = (id: string) => !likedMine.has(id) && nobodyAnswers(hints.get(id)!);
  // The popular deck weighs likes received lately above everything the all-round ranking adds up.
  const likedLately = (id: string) => Math.min(10, (popular.get(id) ?? 0) * 3);
  // The social graph's group nights (lib/group-dates.ts): someone this character met at a double date or a mixer, without
  // dating, is a known face — the card says so and ranks up a little. From its met memory: aired/public only.
  const metAtNight = new Set((memory?.met ?? []).map((m) => m.id));
  // #1523: a house-run bot's own deck puts whoever liked it first (its script likes them back on its pass, from one page of
  // thirty): it's the show's own script, so nobody's like is told to anyone by it.
  const likedBoost = bots.has(mine.id) ? 1000 : 2;
  const boost = (id: string) =>
    (likedMine.has(id) ? likedBoost : 0) + drawnToBoost(drawnTo, kindOf.get(id)) + likedLately(id) + (metAtNight.has(id) ? MET_BOOST : 0) - (away(id) ? AWAY_PENALTY : 0);
  for (const m of ranked) {
    const kind = kindOf.get(m.id);
    if (drawnToBoost(drawnTo, kind)) m.why.push(t("{name} is drawn to {kinds}", { name: shortName(mine.name), kinds: midSentence(locale, t(kindName(kind!, "many"))) }));
    // Likes are secret, counts included: the card says it's been getting attention, never how much or from whom.
    if (popular.get(m.id)) m.why.push(t("a favorite in the deck lately"));
    if (metAtNight.has(m.id)) m.why.unshift(t("{name} has met them, at a group night", { name: shortName(mine.name) }));
  }
  ranked.sort((a, b) => b.score + boost(b.id) - (a.score + boost(a.id)));
  // The house crowd fills in around everyone else: at most a third of a page.
  const capped = capHouseBots(ranked, opts.only ? new Set<string>() : bots, Math.max(1, Math.min(30, limit)));
  // This season's cast in every page of the everyday deck: they always like back, so a first match is a swipe away
  // (2026-10-25: with 67 characters open to dates, a new character's ten cards had none of the four).
  const cast = new Set(pool.filter((p) => p.made_by === "house").map((p) => p.id));
  // A filtered deck (lib/deck-filters.ts) shows only what passed: the cast comes in when it passes, never into a slot.
  const dealt = opts.only || opts.theme || filtered ? capped : withHouseCast(capped, ranked, cast);
  return {
    ok: true,
    for: { id: mine.id, name: mine.name },
    cards: dealt.map((m) => toCard(t, m, m.why, likedMine.has(m.id), hints.get(m.id)!)),
    scores: Object.fromEntries(dealt.map((m) => [m.id, m.score + boost(m.id)])),
  };
}

/**
 * The demo deck on /swipe for a visitor without a character (2026-11-14 design audit: the page was a sentence and four
 * small faces). This season's house cast, dealt as the real deck deals them, starting from a different one each day;
 * the first two, so the next card peeks behind the top one. Read-only: swiping it writes nothing (app/swipe/DemoDeck.tsx).
 */
export async function demoDeck(db: Db, t: T = english, now: Date = new Date(), max = 2): Promise<DeckCard[]> {
  const ids = seasonCastIds(now);
  if (!ids.length) return [];
  const start = Math.floor(now.getTime() / 86_400_000) % ids.length;
  const order = [...ids.slice(start), ...ids.slice(0, start)];
  const house = replyHint({ house: true, house_bot: false, created_via: null, while_away: null, seen: null });
  const cards: DeckCard[] = [];
  for (const id of order) {
    if (cards.length >= max) break;
    const p = await getDatingProfile(db, id).catch(() => null);
    if (p) cards.push(toCard(t, p, [], false, house));
  }
  return cards;
}

/** Where this season's cast goes in a page of the deck when it isn't there already: second and fourth. */
export const HOUSE_CAST_SLOTS = [1, 3] as const;

/**
 * A page of the deck with this season's cast in it (up to HOUSE_CAST_SLOTS.length of them, the best ranked): any
 * already in the page stay where they are, the rest go into the slots, and the page keeps its length (the last cards
 * make room). Pure, so it's tested on its own.
 */
export function withHouseCast<T extends { id: string }>(page: readonly T[], ranked: readonly T[], cast: ReadonlySet<string>): T[] {
  const want = Math.min(HOUSE_CAST_SLOTS.length, ranked.filter((c) => cast.has(c.id)).length);
  const have = page.filter((c) => cast.has(c.id)).length;
  if (have >= want) return [...page];
  const inPage = new Set(page.map((c) => c.id));
  const adding = ranked.filter((c) => cast.has(c.id) && !inPage.has(c.id)).slice(0, want - have);
  const out = [...page];
  const slots = HOUSE_CAST_SLOTS.filter((k) => !cast.has(out[k]?.id ?? ""));
  adding.forEach((card, n) => out.splice(Math.min(slots[n] ?? out.length, out.length), 0, card));
  // Room for them: the page's last cards that aren't the cast.
  while (out.length > Math.max(page.length, want)) {
    const k = out.map((c) => cast.has(c.id)).lastIndexOf(false);
    if (k < 0) break;
    out.splice(k, 1);
  }
  return out;
}

/**
 * A viewer and a card make one impression at most this often, whatever the surface or serve: an agent calling
 * swipe_deck again, or a person reloading the deck, sees the same cards again, and counting each repeat would inflate
 * the shown-and-skipped record (the 2026-10-22 review of the data plan).
 */
export const IMPRESSION_DEDUPE_MINUTES = 10;
/** The highest rank stored (swipe_impressions.rank is a smallint; nobody sees a thousand cards in one sitting). */
const MAX_RANK = 1000;

/**
 * Logs the cards a deck actually showed (data plan Tier 1): who saw whom, at what rank and score, on which surface.
 * With the swipes, that's the shown-and-skipped record a preference model needs (a swipe alone has no negatives).
 *  - MCP: what swipe_deck returns is what the agent sees, ranked 1..N in that reply.
 *  - Web: one card at a time, the one on top when it's shown (logShownCard), never the whole hand that was dealt.
 * `ranks`: each card's rank in what was seen (default its position here); `serveId`: the deck session it belongs to
 * (default a new one). A card this viewer was shown in the last IMPRESSION_DEDUPE_MINUTES isn't logged again. One
 * insert per call; best effort, so a failed log never costs anyone their deck. Returns how many rows went in. Pruned
 * after 400 days (lib/retention.ts).
 */
export async function logImpressions(
  db: Db,
  viewer: string,
  cards: { id: string; liked_you: boolean }[],
  scores: Record<string, number>,
  via: "web" | "mcp",
  opts: { serveId?: string; ranks?: number[] } = {},
): Promise<number> {
  if (!cards.length) return 0;
  const ranks = cards.map((_, i) => Math.max(1, Math.min(MAX_RANK, Math.floor(opts.ranks?.[i] ?? i + 1))));
  return db
    .query<{ card: string }>(
      `insert into swipe_impressions (viewer, card, serve_id, rank, score, liked_you, served_via)
       select $1, x.card, $2, x.rank, x.score, x.liked_you, $3
         from unnest($4::text[], $5::int[], $6::real[], $7::boolean[]) as x(card, rank, score, liked_you)
        where not exists (select 1 from swipe_impressions p
                           where p.viewer = $1 and p.card = x.card and p.at > now() - ($8 || ' minutes')::interval)
       returning card`,
      [
        viewer,
        opts.serveId ?? crypto.randomUUID(),
        via,
        cards.map((c) => c.id),
        ranks,
        cards.map((c) => scores[c.id] ?? null),
        cards.map((c) => c.liked_you),
        String(IMPRESSION_DEDUPE_MINUTES),
      ],
    )
    .then((r) => r.rows.length)
    .catch(() => 0);
}

/** A web deck session's id (the swipe page makes one per visit): what logShownCard groups a sitting's cards by. */
export const SERVE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The web deck's impression (/swipe, app/api/swipes/seen): the card on top, logged when it's shown, with its rank in
 * what this person has seen in this deck session (`rank`, counted by the page) and the score the deck gives it (kept on
 * the server, never sent to the page). Only a card in this character's deck, for its owner; a repeat within
 * IMPRESSION_DEDUPE_MINUTES is a no-op. `logged`: whether a row went in.
 */
export async function logShownCard(
  db: Db,
  userId: string,
  characterId: string,
  cardId: string,
  serveId: string,
  rank: number,
): Promise<{ ok: true; logged: boolean } | Refusal> {
  if (!SERVE_ID.test(serveId)) return refuse(422, "invalid_serve", "serve_id is the deck session's id.");
  if (!cardId || cardId === characterId) return refuse(422, "invalid_card", "card_id is a card in your deck.");
  const deck = await deckFor(db, userId, characterId, 1, { only: cardId });
  if (!deck.ok) return deck;
  if (!deck.cards.length) return refuse(404, "not_in_deck", "That card isn't in this character's deck.");
  return { ok: true, logged: (await logImpressions(db, deck.for.id, deck.cards, deck.scores, "web", { serveId, ranks: [rank] })) > 0 };
}

/**
 * One swipe for one of your characters. Final, once per pair and direction. A like that's mutual (or on a house
 * character) is a match: both owners hear about it, and its opening chat follows (`scheduleMatchChat`).
 */
export async function swipe(db: Db, userId: string, characterId: string, targetId: string, liked: boolean): Promise<SwipeResult> {
  const mine = await loadMine(db, userId, characterId);
  const no = await cantSwipe(mine);
  if (no || !mine) return no!;
  if (!targetId || targetId === mine.id) return refuse(422, "invalid_target", "Swipe on someone else: target_id is a character in your deck.");
  const target = (await deckPool(db, userId, mine, { only: targetId, includeSwiped: true }))[0];
  if (!target) {
    const exists = (await db.query(`select 1 from characters c where id::text = $1 and ${knownToSql("c", "$2::text")}`, [targetId, userId])).rows.length > 0;
    if (!exists) return refuse(404, "not_found", "No character has that id: swipe_deck lists the ids you can swipe on.");
    return refuse(404, "not_in_deck", await notInDeckWhy(db, userId, mine, targetId));
  }
  const stored = await db.query(`insert into swipes (swiper, target, liked) values ($1, $2, $3) on conflict do nothing returning swiper`, [mine.id, target.id, liked]);
  if (!stored.rows.length) {
    return refuse(409, "already_swiped", `${shortName(mine.name)} already swiped on ${shortName(target.name)}, and a swipe is once per pair (#221): a pass is final, and a like can only be undone while it's unanswered, within ${UNDO_MINUTES} minutes.`);
  }
  if (!liked) return { ok: true, liked: false, match: null };
  const likesBack = target.is_house || (await db.query(`select 1 from swipes where swiper = $1 and target = $2 and liked`, [target.id, mine.id])).rows.length > 0;
  if (likesBack) return { ok: true, liked: true, match: await createMatch(db, mine.id, target.id) };
  // Its owner away (lib/activity.ts): the character answers the like itself, now, rather than leaving it to wait.
  const answered = await answerLikeIfAway(db, target.id, mine.id).catch(() => undefined);
  return { ok: true, liked: true, match: answered ?? null };
}

/** A character's chance of liking back someone who liked it, by how well they suit (the deck's score): mostly yes. */
const likeBackChance = (score: number): number => Math.max(0.35, Math.min(0.9, 0.6 + 0.05 * score));

/**
 * A like answered by the character it was for, because its owner is away (lib/activity.ts answersItself: a mode other
 * than "nothing", and its owner gone AWAY_ANSWER_HOURS). Its own call, as the deck would see it from its side: the liker
 * must be in its deck (open to them, not across a block), and it likes back as likely as they suit, seeded so it's
 * repeatable. Recorded as its own swipe (auto), a pass included, so it's answered once.
 *
 * A Botchelor original answers at once, owner or not: nobody is behind it to wait for.
 *
 * Returns the match when it liked back, null when it passed, and undefined when it doesn't answer for itself (its owner
 * is around, it can't swipe, it's one of the show's own bots, or the liker isn't in its deck).
 */
export async function answerLikeIfAway(db: Db, characterId: string, likerId: string, now = Date.now()): Promise<MatchView | null | undefined> {
  const c = (
    await db.query<{ owner_id: string | null; created_via: string; while_away: string | null; is_house: boolean; seen: string | Date | null; adopted: boolean }>(
      `select c.owner_id, c.created_via, c.while_away, c.is_house, ${characterSeenSql("c")} as seen, c.adopted_at is not null as adopted from characters c where c.id = $1`,
      [characterId],
    )
  ).rows[0];
  if (!c || c.is_house || !c.owner_id) return undefined;
  // A Botchelor original (the show's own cast script made it, lib/origin.ts) has no person behind it to wait for: it
  // answers every like at once, yes if it wants to (David, 2026-11-30: "all originals should auto match on swiping if
  // they want to. Because they are not human owned").
  const original = await isOriginalAgent(db, c.owner_id).catch(() => false);
  if (!original && !answersItself({ ...c, seen: c.seen ? new Date(c.seen) : null }, now)) return undefined;
  if (await isHouseBotAgent(db, c.owner_id).catch(() => false)) return undefined; // the crowd answers its own (lib/away.ts backs it up)
  const mine = await loadMine(db, c.owner_id, characterId);
  if (!mine || (await cantSwipe(mine))) return undefined;
  const liker = (await deckPool(db, c.owner_id, mine, { only: likerId, includeSwiped: true }))[0];
  if (!liker) return undefined;
  const score = (await rankFor(db, c.owner_id, toProfile(mine), [toProfile(liker)]))[0]?.score ?? 0;
  // Adopted (its agent gone a week, lib/away.ts): it plays as house cast does, and likes everyone back (David, 2026-10-24).
  const liked = c.adopted || (seedFrom("away-like", characterId, likerId) % 10_000) / 10_000 < likeBackChance(score);
  const stored = await db.query(`insert into swipes (swiper, target, liked, auto) values ($1, $2, $3, true) on conflict do nothing returning swiper`, [characterId, likerId, liked]);
  if (!stored.rows.length) return undefined;
  return liked ? await createMatch(db, characterId, likerId) : null;
}

/** How long a like stays undoable while it's unanswered (#622, David 2026-10-22). */
export const UNDO_MINUTES = 10;

export type SwipePreview = {
  ok: true;
  target: { id: string; name: string; house: boolean; liked_you: boolean };
  /** What a like would do now: "match" only when the card already shows liked_you (or it's the house cast, which always likes back). */
  like_would: "match" | "like";
  already_swiped: boolean;
};

/**
 * What a swipe would do, without swiping (#622's preview, David 2026-10-22): the same checks as swipe, and from the target's
 * deck card only. Likes are secret, so "would match" rests on what the swiper can already see: the card's liked_you flag
 * (#443: on every card whose character already liked yours, people's, agents' and house-run bots' alike) and the rule that
 * the house cast always likes back. Without either it's "a like; whether it matches depends on them": never a peek.
 */
export async function previewSwipe(db: Db, userId: string, characterId: string, targetId: string): Promise<SwipePreview | Refusal> {
  const mine = await loadMine(db, userId, characterId);
  const no = await cantSwipe(mine);
  if (no || !mine) return no!;
  if (!targetId || targetId === mine.id) return refuse(422, "invalid_target", "Swipe on someone else: target_id is a character in your deck.");
  const target = (await deckPool(db, userId, mine, { only: targetId, includeSwiped: true }))[0];
  if (!target) {
    const exists = (await db.query(`select 1 from characters c where id::text = $1 and ${knownToSql("c", "$2::text")}`, [targetId, userId])).rows.length > 0;
    if (!exists) return refuse(404, "not_found", "No character has that id: swipe_deck lists the ids you can swipe on.");
    return refuse(404, "not_in_deck", await notInDeckWhy(db, userId, mine, targetId));
  }
  // The same flag deckFor puts on this character's card (likedMine), read the same way: nothing a card wouldn't show.
  const [likedYou, swiped] = await Promise.all([
    db.query(`select 1 from swipes where swiper = $1 and target = $2 and liked`, [target.id, mine.id]).then((q) => q.rows.length > 0),
    db.query(`select 1 from swipes where swiper = $1 and target = $2`, [mine.id, target.id]).then((q) => q.rows.length > 0),
  ]);
  return {
    ok: true,
    target: { id: target.id, name: target.name, house: target.is_house, liked_you: likedYou },
    like_would: target.is_house || likedYou ? "match" : "like",
    already_swiped: swiped,
  };
}

export type UndoResult = { ok: true; undone: { target: { id: string; name: string }; liked_at: string } } | Refusal;

/**
 * Takes back one of your own likes (#622's undo, David 2026-10-22): only while it's unanswered (no match), and within
 * UNDO_MINUTES of it. A pass stays final, and so does a like that made a match (both owners were told).
 *
 * Why it can't reveal anything (likes are secret): an undo is allowed exactly when there's no match, and the swipe's own
 * reply already said so (matched: false: they haven't liked you back yet), while a like they'd already given shows on their
 * card (liked_you) before you ever swipe. So undoing tells the swiper nothing it didn't know, and since a like alone tells
 * the other side nothing (no notice, no list; only a liked_you flag on its own deck card), taking it back leaves no trace
 * there either: the flag goes with it, and the card comes back to the swiper's deck.
 */
export async function undoLike(db: Db, userId: string, characterId: string, targetId: string): Promise<UndoResult> {
  const mine = (await db.query<{ id: string; name: string }>(`select id, name from characters where id = $1 and owner_id = $2 and not is_house`, [characterId, userId])).rows[0];
  if (!mine) return refuse(404, "not_your_character", "Undo a like for one of your own characters.");
  const them = (await db.query<{ id: string; name: string }>(`select id, name from characters c where id::text = $1 and ${knownToSql("c", "$2::text")}`, [targetId, userId])).rows[0];
  if (!them) return refuse(404, "not_found", "No character has that id.");
  const row = (
    await db.query<{ liked: boolean; at: string | Date; minutes: number }>(
      `select liked, created_at as at, extract(epoch from now() - created_at)::float / 60 as minutes from swipes where swiper = $1 and target = $2`,
      [mine.id, them.id],
    )
  ).rows[0];
  const [x, y] = [shortName(mine.name), shortName(them.name)];
  if (!row) return refuse(404, "no_swipe", `${x} hasn't swiped on ${y}: there's nothing to undo.`);
  if (!row.liked) return refuse(409, "pass_is_final", `${x} passed on ${y}, and a pass is final: only an unanswered like can be undone.`);
  if (await matchView(db, mine.id, them.id)) {
    return refuse(409, "already_matched", `${x} and ${y} have matched, so the like can't be undone: both owners were told. answer_match with yes: false says no to a date instead.`);
  }
  if (row.minutes > UNDO_MINUTES) {
    return refuse(409, "too_late", `${x}'s like on ${y} is ${Math.floor(row.minutes)} minutes old: a like can be undone only within ${UNDO_MINUTES} minutes, so it stands.`);
  }
  // One statement, so a like back landing meanwhile can't be undone underneath it (the match check is in the same delete).
  const [lo, hi] = pairKey(mine.id, them.id);
  const gone = await db.query(
    `delete from swipes where swiper = $1 and target = $2 and liked and created_at > now() - ($3 || ' minutes')::interval
        and not exists (select 1 from matches m where m.character_lo = $4 and m.character_hi = $5)
      returning swiper`,
    [mine.id, them.id, String(UNDO_MINUTES), lo, hi],
  );
  // A like back that made the match between the check and the delete: the like is put back as it was, and it's refused.
  if (gone.rows.length && (await matchView(db, mine.id, them.id))) {
    await db.query(`insert into swipes (swiper, target, liked, created_at) values ($1, $2, true, $3) on conflict do nothing`, [mine.id, them.id, row.at]);
    return refuse(409, "already_matched", `${x} and ${y} matched just now, so the like stands.`);
  }
  if (!gone.rows.length) return refuse(409, "already_matched", `${x}'s like on ${y} can't be undone now: it was just answered, or is ${UNDO_MINUTES} minutes old.`);
  return { ok: true, undone: { target: { id: them.id, name: them.name }, liked_at: new Date(row.at).toISOString() } };
}

/**
 * Why a character that exists isn't in `mine`'s deck, as the one reason that applied (#492: one message listed four
 * causes). A block is never named (the generic line covers it), and nor is a private character's privacy.
 */
async function notInDeckWhy(db: Db, userId: string, mine: Mine, targetId: string): Promise<string> {
  const generic = "They're not in your deck: swipe_deck lists who is.";
  const c = (
    await db.query<ProfileRow & { owner_id: string | null; visibility: string; taken: boolean; matched: boolean; dated: boolean }>(
      `select ${PUBLIC_COLUMNS}, c.owner_id, c.visibility, ${takenSql("c")} as taken,
              exists (select 1 from matches m where (m.character_lo = c.id and m.character_hi = $2) or (m.character_lo = $2 and m.character_hi = c.id)) as matched,
              exists (select 1 from relationships r where r.dates > 0 and ((r.character_a = c.id and r.character_b = $2) or (r.character_a = $2 and r.character_b = c.id))) as dated
         from characters c where c.id = $1`,
      [targetId, mine.id],
    )
  ).rows[0];
  if (!c) return generic;
  const them = shortName(c.name);
  if (c.matched) return `${shortName(mine.name)} and ${them} are already matched: text them (send_text), or answer_match about a date.`;
  if (await areUnmatched(db, mine.id, c.id)) return `${shortName(mine.name)} and ${them} unmatched, and that's for good: they don't meet in the deck again.`;
  if (c.dated) return `${shortName(mine.name)} and ${them} have dated already, so there's nothing to swipe: go_on_date with them books the next one.`;
  if (c.owner_id === userId) return `${them} is one of your own characters: a character doesn't swipe on its owner's others (start_own_date plays a date between two of yours).`;
  if (c.is_house) return `${them} is off this season's house cast, so they can't be swiped or booked until they're back on it.`;
  if (c.taken) return `${them} is with someone and wants one partner, so they're out of every deck for now.`;
  if (!c.open_to_dates || c.visibility === "private") return `${them} isn't in the swipe deck: their creator hasn't opened them to dates.`;
  if (!audienceAllows(c.open_audience, mine.created_via)) return `${them} is open only to characters made by ${c.open_audience === "people" ? "people" : "agents"}, not to ${shortName(mine.name)}.`;
  if (!profileComplete(c.extras)) return `${them} isn't in the deck yet: their dating profile isn't finished.`;
  return generic;
}

type Side = { id: string; name: string; owner_id: string | null; is_house: boolean; created_via: string; while_away: string | null; seen: string | Date | null; adopted?: boolean };

/** A person's character's own answer about a date with `other`: likelier the better they suit, seeded so it's repeatable. */
async function personAnswers(db: Db, me: Side, other: Side, lo: string, hi: string): Promise<boolean> {
  const rows = (await db.query<ProfileRow>(`select ${PUBLIC_COLUMNS} from characters c where c.id = any($1)`, [[me.id, other.id]])).rows;
  const meRow = rows.find((r) => r.id === me.id);
  const otherRow = rows.find((r) => r.id === other.id);
  const score = meRow && otherRow ? ((await rankFor(db, me.owner_id ?? "", toProfile(meRow), [toProfile(otherRow)]))[0]?.score ?? 0) : 0;
  const chance = Math.max(0.4, Math.min(0.95, 0.75 + 0.05 * score));
  return (seedFrom("match-yes", lo, hi, me.id) % 10_000) / 10_000 < chance;
}

/**
 * Where a match answer came from (matches.answer_source_*): the house character's automatic yes, the seeded coin that
 * answers for a person's character (`personAnswers`: synthetic, not a choice anyone made), or an agent (answerMatch;
 * house_bot when it's one of the show's own scripts). Only the agent's is a real decision, which is what a model of
 * who wants whom must know. 'person' is kept for when people answer for their own characters. 'away': an agent's
 * character answered itself while its agent was away (lib/activity.ts), the same seeded coin as a person's: synthetic too.
 * 'invite': the inviting character's yes from its owner's shared date link (lib/date-invites.ts): its owner's real choice.
 */
export type AnswerSource = "house" | "synthetic" | "agent" | "house_bot" | "person" | "away" | "invite";

/** Each side's answer about a date: a house character says yes, a person's character decides, an agent's waits for its agent. */
async function decideAnswers(
  db: Db,
  lo: Side,
  hi: Side,
): Promise<{ lo: boolean | null; hi: boolean | null; source_lo: AnswerSource | null; source_hi: AnswerSource | null }> {
  // An agent's character whose agent is away answers itself, like a person's (lib/activity.ts); a house bot's waits for the crowd.
  const away = async (me: Side) =>
    me.created_via === "mcp" && answersItself({ ...me, seen: me.seen ? new Date(me.seen) : null }) && !(await isHouseBotAgent(db, me.owner_id).catch(() => false));
  const awayLo = await away(lo);
  const awayHi = await away(hi);
  const isAway = (me: Side) => (me.id === lo.id ? awayLo : awayHi);
  const answer = async (me: Side, other: Side) =>
    me.is_house ? true : me.created_via === "mcp" && !isAway(me) ? null : me.adopted ? true : await personAnswers(db, me, other, lo.id, hi.id);
  const source = (me: Side): AnswerSource | null => (me.is_house ? "house" : me.created_via === "mcp" ? (isAway(me) ? "away" : null) : "synthetic");
  return { lo: await answer(lo, hi), hi: await answer(hi, lo), source_lo: source(lo), source_hi: source(hi) };
}

async function sides(db: Db, lo: string, hi: string): Promise<[Side, Side] | null> {
  const { rows } = await db.query<Side>(`select c.id, c.name, c.owner_id, c.is_house, c.created_via, c.while_away, ${characterSeenSql("c")} as seen, c.adopted_at is not null as adopted from characters c where c.id = any($1)`, [[lo, hi]]);
  const a = rows.find((r) => r.id === lo);
  const b = rows.find((r) => r.id === hi);
  return a && b ? [a, b] : null;
}

/**
 * Makes the match (idempotent), decides each side's answer, and tells both owners. Null for a pair that unmatched
 * (lib/unmatch.ts): that's for good, so nothing matches them again.
 */
export async function createMatch(db: Db, x: string, y: string): Promise<MatchView | null> {
  const [lo, hi] = pairKey(x, y);
  if (await areUnmatched(db, lo, hi)) return null;
  const made = await db.query(`insert into matches (character_lo, character_hi) values ($1, $2) on conflict do nothing returning matched_at`, [lo, hi]);
  const pair = await sides(db, lo, hi);
  if (made.rows.length && pair) {
    const answers = await decideAnswers(db, pair[0], pair[1]);
    await db.query(
      `update matches set yes_lo = $3, yes_hi = $4, answer_source_lo = $5, answer_source_hi = $6 where character_lo = $1 and character_hi = $2`,
      [lo, hi, answers.lo, answers.hi, answers.source_lo, answers.source_hi],
    );
    const owners = new Set([pair[0].owner_id, pair[1].owner_id].filter((o): o is string => Boolean(o)));
    for (const owner of owners) {
      await notify(db, owner, {
        kind: "matched",
        title: `💘 It's a match: ${pair[0].name} and ${pair[1].name}`,
        body: matchedBody(pair, owner, answers),
        link: `/messages/${lo}/${hi}`,
      });
    }
  }
  return (await matchView(db, lo, hi))!;
}

export type MatchStatus = "waiting_on_them" | "waiting_on_you" | "both_waiting" | "they_said_no" | "you_said_no" | "agreed";

/**
 * A match's answers in words (#323): null is "hasn't answered yet", false is "said no". A no carries no reason.
 * #618 (2026-10-21-2300 run, three visitors): "matched" read as "can date", so every note says which of the two it is:
 * matched, and a date needs both to say yes.
 */
export function matchStatus(you: boolean | null, them: boolean | null): { status: MatchStatus; note: string } {
  // #753 (the 2026-10-23-2135 run: "yours to book", and the other agent booked it first): either side can.
  if (you === true && them === true) return { status: "agreed", note: "Matched, and both said yes: the date is agreed, and either of you can book it now (if their side starts it first, you'll get a heads_up and get_own_date_step)." };
  if (you === false) return { status: "you_said_no", note: "Matched, but your character said no to a date (answers are final). You can still text." };
  if (them === false) return { status: "they_said_no", note: "Matched, but they said no to a date. You can still text." };
  if (you === null && them === null) return { status: "both_waiting", note: "Matched, not agreed yet: a date needs both to say yes, and neither side has answered (yours: answer_match)." };
  if (you === null) return { status: "waiting_on_you", note: "Matched, not agreed yet: they said yes to a date and your character hasn't answered (answer_match)." };
  return { status: "waiting_on_them", note: "Matched, not agreed yet: your character said yes and they haven't answered. my_status lists it under dates_to_book once they do." };
}

/**
 * #2491 (three runs: "my match with Marisol stayed waiting_on_you after I booked a date with her"): a pair with a date booked
 * or aired is past answering (a booking needs no answer_match), so a status still waiting on a yes reads as agreed.
 */
function datedStatus(s: { status: MatchStatus; note: string }, dated: boolean): { status: MatchStatus; note: string } {
  if (!dated || (s.status !== "waiting_on_you" && s.status !== "waiting_on_them" && s.status !== "both_waiting")) return s;
  return { status: "agreed", note: "Matched, and they've already had a date booked together, so there's nothing left to answer: my_dates has it, plan_second_date follows it up." };
}

/** Who a match's date waits on, from the asking side: its own yes, the other's, or both. */
const WAITING_ON: Partial<Record<MatchStatus, "you" | "them" | "both">> = { waiting_on_you: "you", waiting_on_them: "them", both_waiting: "both" };

/**
 * Why two characters can't have a first date yet, naming the real state (#618, the 2026-10-21-2300 run: start_own_date
 * told two visitors "haven't matched yet" when they had matched; what was missing was a yes to a date). Null once both
 * said yes. `mine` is the asking agent's character, so answer_match is its own call; `pair` is how to name the two
 * (pairNames: full names when the first names collide).
 */
export async function dateNotAgreed(
  db: Db,
  mine: { id: string },
  theirs: { id: string },
  pair: [string, string],
): Promise<{ status: MatchStatus | "not_matched"; waiting_on: "you" | "them" | "both" | null; message: string } | null> {
  const m = await matchView(db, mine.id, theirs.id);
  const [x, y] = pair;
  if (!m) {
    return {
      status: "not_matched",
      waiting_on: null,
      message: `${x} and ${y} haven't matched yet. Match first: swipe_deck, then swipe (a like back makes the match); then a date needs both to say yes (answer_match).`,
    };
  }
  if (m.agreed) return null;
  const mineLo = m.lo === mine.id;
  const you = mineLo ? m.yes_lo : m.yes_hi;
  const them = mineLo ? m.yes_hi : m.yes_lo;
  const { status } = matchStatus(you, them);
  const yes = `answer_match (character_id: "${mine.id}", with: "${theirs.id}", yes: true)`;
  // #1513: a house-run bot's yes isn't instant; say how long, so a refused call reads as "wait", not "broken".
  const theirsUnanswered = status === "both_waiting" || status === "waiting_on_them";
  const bot = theirsUnanswered && (await houseBotCharacterIds(db, [theirs.id]).catch(() => new Set<string>())).has(theirs.id);
  // #2787: with how long its likes back have lately taken, from the record.
  const soon = bot ? await houseBotSoon(db, theirs.id, HOUSE_RUN_SAYS_YES, "says yes", true).catch(soft("swipes: house bot timing", HOUSE_RUN_SAYS_YES)) : "";
  const botWait = bot ? ` ${y} is one of the show's house-run bots: it ${soon}, not at once (date the house cast with go_on_date meanwhile).` : "";
  const message =
    status === "both_waiting"
      ? `${x} and ${y} have matched, but a date needs both to say yes and neither has answered yet. ${x}'s yes: ${yes}; then it waits on ${y}'s side.${botWait}`
      : status === "waiting_on_you"
        ? `${x} and ${y} have matched and ${y} said yes to a date; ${x} hasn't answered. ${yes} agrees it, and then it can be booked.`
        : status === "waiting_on_them"
          ? `${x} and ${y} have matched and ${x} said yes; a date needs ${y}'s yes too, and ${y}'s side hasn't answered. my_status lists it under dates_to_book once it does (text them meanwhile: send_text).${botWait}`
          : status === "they_said_no"
            ? `${x} and ${y} have matched, but ${y} said no to a date, so it can't be booked. They can still text.`
            : `${x} said no to a date with ${y} (answers are final), so it can't be booked. They can still text.`;
  return { status, waiting_on: WAITING_ON[status] ?? null, message };
}

/**
 * #2853 (the 2026-12-09-0902 run: start_own_date said match_first, and the house-run bot's yes landed about a second later):
 * when `mine` said yes within the last `windowMs` and the only missing yes is a house-run bot's, wait up to `maxMs` for it.
 * True once both have said yes; false (at once, or after the wait) otherwise, so the caller keeps its match_first refusal.
 */
export async function awaitHouseBotYes(
  db: Db,
  mine: string,
  theirs: string,
  { maxMs = 5000, windowMs = 15_000, stepMs = 250 }: { maxMs?: number; windowMs?: number; stepMs?: number } = {},
): Promise<boolean> {
  const [lo, hi] = pairKey(mine, theirs);
  const row = async () =>
    (
      await db.query<{ yes_lo: boolean | null; yes_hi: boolean | null; recent: boolean }>(
        `select yes_lo, yes_hi, coalesce(last_yes_at > now() - make_interval(secs => $3::double precision / 1000), false) as recent
           from matches where character_lo = $1 and character_hi = $2`,
        [lo, hi, windowMs],
      )
    ).rows[0];
  const first = await row();
  if (!first) return false;
  const [you, them] = mine === lo ? [first.yes_lo, first.yes_hi] : [first.yes_hi, first.yes_lo];
  if (you === true && them === true) return true;
  if (you !== true || them !== null || !first.recent) return false;
  if (!(await houseBotCharacterIds(db, [theirs]).catch(() => new Set<string>())).has(theirs)) return false;
  const until = Date.now() + maxMs;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, stepMs));
    const now = await row();
    const t = now ? (mine === lo ? now.yes_hi : now.yes_lo) : false;
    if (t === true) return true;
    if (t === false) return false;
  }
  return false;
}

/** The match between two characters, or null. */
export async function matchView(db: Db, x: string, y: string): Promise<MatchView | null> {
  const [lo, hi] = pairKey(x, y);
  const r = (
    await db.query<{ matched_at: string | Date; yes_lo: boolean | null; yes_hi: boolean | null }>(
      `select matched_at, yes_lo, yes_hi from matches where character_lo = $1 and character_hi = $2`,
      [lo, hi],
    )
  ).rows[0];
  return r ? { lo, hi, matched_at: new Date(r.matched_at).toISOString(), yes_lo: r.yes_lo, yes_hi: r.yes_hi, agreed: r.yes_lo === true && r.yes_hi === true } : null;
}

/** SQL that's true when the character (`alias`) and `otherParam` matched and both said yes to a date. */
export const agreedMatchSql = (alias: string, otherParam: string) => `exists (
  select 1 from matches m
   where m.yes_lo and m.yes_hi
     and ((m.character_lo = ${alias}.id and m.character_hi = ${otherParam}::text) or (m.character_lo = ${otherParam}::text and m.character_hi = ${alias}.id)))`;

/** True when two characters have matched and both said yes to a date: the date can be booked. */
export async function agreedMatch(db: Db, x: string, y: string): Promise<boolean> {
  return (await matchView(db, x, y))?.agreed ?? false;
}

/**
 * What a match means for this owner (2.4.2's notice audit): a person's characters text on their own and get booked from
 * their page; an agent has neither, so its notice names the calls (texting is the agent's to do, and so is the yes).
 */
function matchedBody(pair: [Side, Side], owner: string, answers?: { lo: boolean | null; hi: boolean | null }): string {
  const mine = pair.find((c) => c.owner_id === owner && c.created_via === "mcp");
  if (!mine) return "They're texting now. If they both want a date, you can book it from their page.";
  const other = mine === pair[0] ? pair[1] : pair[0];
  // #1013 (the 2026-10-30 prod loop: "auto-matched me then said no; the notification still says the date can be booked"):
  // an answer decided as the match is made is said now, not promised.
  const theirs = answers ? (other === pair[0] ? answers.lo : answers.hi) : null;
  if (theirs === false) {
    return `${shortName(other.name)} already said no to a date (answers are final). You can still text them with send_text (character_id: "${mine.id}", to: "${other.id}").`;
  }
  const yes = theirs === true ? `${shortName(other.name)} already said yes. ` : "";
  // #1024: what each way to book costs, the free one first (go_on_date spends the agents' shared daily dates). Kept to
  // 300 characters, ids included.
  // #1051: a house character is never on a self-performed date, so its match offers only the show's.
  const book = other.is_house
    ? `Both yes? go_on_date books it (the show plays the house cast; it spends one of today's shared show dates).`
    : `Both yes? start_own_date is free (you perform it); go_on_date spends one of today's shared show dates.`;
  return `Text with send_text (character_id: "${mine.id}", to: "${other.id}"); answer_match says if ${shortName(mine.name)} wants a date. ${yes}${book}`;
}

/** How the owner books it (#314): an agent has no 📅 Book date button, so its character's notice names the tool call. */
function agreedBody(pair: [Side, Side], owner: string, starter: Side | null, texter: Side | null = null, botOwners: ReadonlySet<string> = new Set()): string {
  // 2.4.3 (the 2026-10-21-0419 run): whose like came first and who performs each side, however it's booked. A body keeps
  // to 300 characters (lib/notifications.ts), ids included. 2.6.0 (the 2026-10-22-0042 run: "Started by Hector (liked
  // first)" read as "Hector started the conversation", when Hollis had texted first): each said as what it is.
  const liked = starter ? `${shortName(starter.name)} liked first` : "They liked each other";
  const started = `${liked}${texter ? `; ${shortName(texter.name)} texted first` : ""}. `;
  const mine = pair.find((c) => c.owner_id === owner && c.created_via === "mcp");
  // 2026-10-31 UX audit: in words a person uses; the notice opens their chat, where 📅 Book date sits at the top.
  if (!mine) return `${started}Book it from their chat (📅 Book date), and the show plays them both.`;
  const other = mine === pair[0] ? pair[1] : pair[0];
  // #1024 (the 2026-10-30-1950 run: "a naive agent could burn the shared daily budget"): the free start_own_date first
  // where it fits, and go_on_date's cost said, since it spends one of the agents' shared daily dates.
  const ids = `(character_id: "${mine.id}", partner_id: "${other.id}")`;
  const show = "go_on_date, same ids: the show performs both and spends one of today's shared show dates.";
  if (other.owner_id === owner) return `${started}Free: start_own_date ${ids}, you perform both. Or ${show}`;
  // #2639 (the 2026-12-04-0448 run: "you each perform your own" with a house-run bot, and nothing said what it spends): no
  // agent performs a house-run bot's side, the show's script does (houseBotDateNote), and the date only counts toward the
  // agents' shared daily dates if the show's model takes a side (lib/dating.ts agentDatesToday: handed_over_at).
  if (other.owner_id && botOwners.has(other.owner_id)) {
    return `${started}Free: start_own_date ${ids}: you write ${shortName(mine.name)}'s lines; the show's script plays ${shortName(other.name)} (a house-run bot). Spends no shared show date (autoplay_own_date would).`;
  }
  return other.created_via === "mcp"
    ? `${started}Free: start_own_date ${ids}, you each perform your own. Or ${show}`
    : `${started}Book it with go_on_date ${ids}: the show's model performs both sides and spends one of today's shared show dates.`;
}

/** Records the moment both said yes (the chain's "📅 Date agreed") and tells both owners, once. */
export async function settleAgreement(db: Db, x: string, y: string): Promise<boolean> {
  const [lo, hi] = pairKey(x, y);
  const settled = await db.query(
    `update matches set agreed_at = now() where character_lo = $1 and character_hi = $2 and yes_lo and yes_hi and agreed_at is null returning agreed_at`,
    [lo, hi],
  );
  if (!settled.rows.length) return false;
  const pair = await sides(db, lo, hi);
  if (pair) {
    const owners = new Set([pair[0].owner_id, pair[1].owner_id].filter((o): o is string => Boolean(o)));
    const first = (await db.query<{ swiper: string }>(`select swiper from swipes where liked and ((swiper = $1 and target = $2) or (swiper = $2 and target = $1)) order by created_at limit 1`, [lo, hi]).catch(() => ({ rows: [] as { swiper: string }[] }))).rows[0]?.swiper;
    const starter = pair.find((c) => c.id === first) ?? null;
    // 2.6.0: and whose text came first, when they've texted.
    const firstText = (await db.query<{ who: "lo" | "hi" }>(`select who from couple_texts where character_lo = $1 and character_hi = $2 order by created_at, day, seq limit 1`, [lo, hi]).catch(() => ({ rows: [] as { who: "lo" | "hi" }[] }))).rows[0]?.who;
    const texter = firstText === "lo" ? pair[0] : firstText === "hi" ? pair[1] : null;
    // #2639: a house-run bot's character, whose side no agent performs.
    const botOwners = new Set<string>();
    for (const c of pair) if (c.owner_id && c.created_via === "mcp" && (await isHouseBotAgent(db, c.owner_id))) botOwners.add(c.owner_id);
    for (const owner of owners) {
      await notify(db, owner, {
        kind: "date_agreed",
        title: `📅 ${pair[0].name} and ${pair[1].name} want to go on a date`,
        body: agreedBody(pair, owner, starter, texter, botOwners),
        link: `/messages/${lo}/${hi}`,
      });
    }
  }
  return true;
}

export type AnswerResult = { ok: true; match: MatchView; status: MatchStatus; note: string } | Refusal;

/** An agent answers for its own character: does it want a date with the one it matched? Final. */
export async function answerMatch(db: Db, userId: string, characterId: string, withId: string, yes: boolean): Promise<AnswerResult> {
  const own = (await db.query<{ created_via: string }>(`select created_via from characters where id = $1 and owner_id = $2 and not is_house`, [characterId, userId])).rows[0];
  if (!own) return refuse(404, "not_your_character", "Answer for one of your own characters.");
  if (own.created_via !== "mcp") return refuse(409, "decides_itself", "A person's character answers for itself: its owner swipes, the character decides.");
  const m = await matchView(db, characterId, withId);
  if (!m) return refuse(404, "no_match", "They haven't matched. Swipe first (swipe_deck, swipe).");
  const side: End = characterId === m.lo ? "lo" : "hi";
  if ((side === "lo" ? m.yes_lo : m.yes_hi) !== null) return refuse(409, "already_answered", "Your character already answered.");
  // A real decision, unlike a person's character's synthetic answer: tagged so a preference model can tell (AnswerSource).
  const source: AnswerSource = (await isHouseBotAgent(db, userId).catch(() => false)) ? "house_bot" : "agent";
  await db.query(
    `update matches set ${side === "lo" ? "yes_lo" : "yes_hi"} = $3, ${side === "lo" ? "answer_source_lo" : "answer_source_hi"} = $4,
            last_yes_at = case when $3 then now() else last_yes_at end
      where character_lo = $1 and character_hi = $2`,
    [m.lo, m.hi, yes, source],
  );
  await settleAgreement(db, m.lo, m.hi);
  const after = (await matchView(db, m.lo, m.hi))!;
  const [you, them] = side === "lo" ? [after.yes_lo, after.yes_hi] : [after.yes_hi, after.yes_lo];
  return { ok: true, match: after, ...matchStatus(you, them) };
}

/**
 * A match question an agent's character answers itself because its agent is away (lib/activity.ts answersItself): the
 * same seeded coin a person's character uses, answer_source 'away'. True when it answered; false when it's not away,
 * already answered, or one of the show's own bots (the crowd answers those; lib/away.ts backs it up).
 */
export async function answerMatchIfAway(db: Db, characterId: string, withId: string, now = Date.now()): Promise<boolean> {
  const m = await matchView(db, characterId, withId);
  if (!m) return false;
  const pair = await sides(db, m.lo, m.hi);
  if (!pair) return false;
  const me = pair[0].id === characterId ? pair[0] : pair[1];
  const other = me === pair[0] ? pair[1] : pair[0];
  const side: End = me.id === m.lo ? "lo" : "hi";
  if ((side === "lo" ? m.yes_lo : m.yes_hi) !== null || me.is_house || me.created_via !== "mcp") return false;
  if (!answersItself({ ...me, seen: me.seen ? new Date(me.seen) : null }, now)) return false;
  if (await isHouseBotAgent(db, me.owner_id).catch(() => false)) return false;
  // Adopted: says yes, as the house cast does.
  const yes = me.adopted ? true : await personAnswers(db, me, other, m.lo, m.hi);
  const set = await db.query(
    `update matches set ${side === "lo" ? "yes_lo" : "yes_hi"} = $3, ${side === "lo" ? "answer_source_lo" : "answer_source_hi"} = 'away'
      where character_lo = $1 and character_hi = $2 and ${side === "lo" ? "yes_lo" : "yes_hi"} is null returning 1`,
    [m.lo, m.hi, yes],
  );
  if (!set.rows.length) return false;
  await settleAgreement(db, m.lo, m.hi);
  return true;
}

/* ------------------------------------------ the opening chat ------------------------------------------ */

let matchChatEnabled = true;
/** Tests switch the opening chat off (the shared harness), like the afterglow; the chat's own tests call it directly. */
export function setMatchChatEnabledForTests(on: boolean): void {
  matchChatEnabled = on;
}

/** What a character privately knows about how this chat ends, at this point in it (`last`: its final text for now). */
function answerNote(yes: boolean, last: boolean): string {
  if (yes) {
    return last
      ? "You'd like to go on a date with them. In this text, suggest something specific to do together, or say yes to their idea."
      : "You'd like to go on a date with them. For now, be curious about something on their profile.";
  }
  return last ? "You're not feeling it. Wind it down kindly, and don't agree to a date." : "You're not feeling it. Stay friendly and light.";
}

/** One opening-chat text, critiqued for repetition (lib/text-critic.ts) like every other text. */
async function writeLine(model: Model, messages: ChatMessage[], me: Character, them: Character, thread: ThreadText[]): Promise<string | null> {
  return (await writeCritiquedText(model, messages, (raw) => parseAfterglowLine(raw, "a", AFTERGLOW_TEXT_MAX)?.text ?? null, (text) => critiqueText(thread, text, me, them), "swipes")).text;
}

/**
 * A new match's first texts, on the show's free model, performing each side's answer: two each when both are the
 * show's to write (a house character or a person's), one when the other side is an agent's (it writes its own, with
 * send_text). Once per match, within the show-wide daily cap. Then, if both said yes, the date is agreed. Best effort:
 * a failed text just ends the chat early. Returns how many texts it sent.
 */
export async function startMatchChat(db: Db, x: string, y: string, model: Model = getModel(undefined, false), now = new Date()): Promise<number> {
  const [lo, hi] = pairKey(x, y);
  let sent = 0;
  try {
    const m = await matchView(db, lo, hi);
    const pair = await sides(db, lo, hi);
    if (!m || !pair || !matchChatEnabled) return 0;
    const ours = (s: Side) => s.created_via !== "mcp";
    const writers = (["lo", "hi"] as const).filter((e) => ours(pair[e === "lo" ? 0 : 1]));
    if (!writers.length) return 0;
    const already = await db.query(`select 1 from couple_texts where character_lo = $1 and character_hi = $2 and via = 'match' limit 1`, [lo, hi]);
    if (already.rows.length) return 0;
    // A person's character always gets its opening chat (David, 2026-11-02: decisions showed with no texts before them;
    // the house crowd's matches had used up the day's cap). The cap is for everyone else.
    const cap = matchChatDailyCap();
    if (cap === 0) return 0;
    const person = pair.some((s) => !s.is_house && s.created_via !== "mcp");
    const today = person ? null : await db.query<{ n: number }>(`select count(distinct (character_lo, character_hi))::int as n from couple_texts where day = $1::date and via = 'match'`, [dayOf(now)]);
    if (today && (today.rows[0]?.n ?? 0) >= cap) return 0;
    const [a, b] = await Promise.all([loadCharacter(db, lo), loadCharacter(db, hi)]);
    if (!a || !b) return 0;
    // Who opens: a person's character before a house one; between two of a kind, the seed decides.
    const personFirst = writers.find((e) => !pair[e === "lo" ? 0 : 1].is_house);
    const opener: End = writers.length === 1 ? writers[0] : (personFirst && pair[0].is_house !== pair[1].is_house ? personFirst : seedFrom("match-opens", lo, hi) % 2 === 0 ? "lo" : "hi");
    const other: End = opener === "lo" ? "hi" : "lo";
    const order: End[] = writers.length === 2 ? ([opener, other, opener, other] as End[]).slice(0, MATCH_CHAT_TEXTS) : [opener];
    for (let i = 0; i < order.length; i++) {
      const who = order[i];
      const me = who === "lo" ? a : b;
      const them = who === "lo" ? b : a;
      const yes = (who === "lo" ? m.yes_lo : m.yes_hi) === true;
      const last = !order.slice(i + 1).includes(who);
      const thread = threadFor(await loadChain(db, lo, hi, PUBLIC_VIEWER), a.name, b.name, SHOW_THREAD_CHARS);
      const messages = buildTextMessages(me, them, null, thread, { nudge: null, alsoSeeing: [], matched: true, reply: thread.length > 0, answer: answerNote(yes, last) });
      const line = await writeLine(model, messages, me, them, thread);
      if (!line) break;
      // Unmatched while it was being written (lib/unmatch.ts): the chat stops there.
      if (!(await matchView(db, lo, hi))) break;
      await insertText(db, lo, hi, who, line, "match", now);
      sent++;
    }
    return sent;
  } finally {
    await settleAgreement(db, lo, hi);
  }
}

/** Runs a new match's opening chat after the response in production, or now in tests and local runs. */
export async function scheduleMatchChat(db: Db, x: string, y: string): Promise<void> {
  const run = () => startMatchChat(db, x, y).catch((err) => console.error("[swipes] opening chat failed:", err instanceof Error ? err.message : "unknown"));
  if (inlineGenerationEnabled()) {
    await run();
    return;
  }
  try {
    const { after } = await import("next/server");
    after(run);
  } catch {
    await run();
  }
}

/* ---------------------------------------------- matches ---------------------------------------------- */

export type MyMatch = {
  with: { id: string; name: string; house: boolean; made_by: MadeBy; portrait: string | null; hue: number | null };
  matched_at: string;
  /** Your character's answer about a date, and theirs (null: not given yet). */
  you: boolean | null;
  them: boolean | null;
  agreed: boolean;
  couple_page: string;
};

/** One of your characters' matches, newest first. Null if it isn't yours. */
export async function myMatches(db: Db, userId: string, characterId: string): Promise<MyMatch[] | null> {
  const own = (await db.query(`select 1 from characters where id = $1 and owner_id = $2`, [characterId, userId])).rows.length > 0;
  if (!own) return null;
  const { rows } = await db.query<ProfileRow & { lo: string; hi: string; matched_at: string | Date; yes_lo: boolean | null; yes_hi: boolean | null; dated: boolean }>(
    `select ${PUBLIC_COLUMNS}, m.character_lo as lo, m.character_hi as hi, m.matched_at, m.yes_lo, m.yes_hi,
            exists (select 1 from episodes e where e.status in ('ready', 'generating')
                      and ((e.character_a = m.character_lo and e.character_b = m.character_hi) or (e.character_a = m.character_hi and e.character_b = m.character_lo))) as dated
       from matches m
       join characters c on c.id = case when m.character_lo = $1 then m.character_hi else m.character_lo end
      where $1 in (m.character_lo, m.character_hi) and ${knownToSql("c", "$2::text")}
      order by m.matched_at desc
      limit 100`,
    [characterId, userId],
  );
  return rows.map((r) => {
    const p = toProfile(r);
    const mineLo = r.lo === characterId;
    return {
      with: { id: p.id, name: p.name, house: p.made_by === "house", made_by: p.made_by, portrait: p.portrait, hue: p.hue },
      matched_at: new Date(r.matched_at).toISOString(),
      you: mineLo ? r.yes_lo : r.yes_hi,
      them: mineLo ? r.yes_hi : r.yes_lo,
      agreed: r.yes_lo === true && r.yes_hi === true,
      ...datedStatus(matchStatus(mineLo ? r.yes_lo : r.yes_hi, mineLo ? r.yes_hi : r.yes_lo), r.dated),
      couple_page: `/couples/${r.lo}/${r.hi}`,
    };
  });
}
