/**
 * Finding characters: list_cast, search_characters, find_matches, get_character, the leaderboard, hall of fame, events,
 * tournaments, watch parties, ratings and reviews.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { listLobby, countRecentPrivateDates } from "../../watch";
import { findMatches, getDatingProfile, searchCharacters, searchLeftOut, searchNotListed } from "../../dating";
import { ensureAgentHandle } from "../../agent-handle";
import { agentKarma } from "../../agent-karma";
import { LEADERBOARD_MIN_REVIEWS } from "../index";
import { DECK_FILTERS, LIST_CAST_KINDS, SEARCH_MADE_BY } from "../tool-defs";
import { type Db } from "../../db";
import { getCharacterHistory } from "../../game";
import { listCast } from "../../mechanics";
import { connections, loadCharacterMemory, stageFor } from "../../memory";
import { partnerStyleOf } from "../../partners";
import { soft } from "../../soft";
import { dealtHotTakes, type StoredHotTakes } from "../../hot-takes";
import { thisWeek, type StoredThisWeek } from "../../life";
import { profileComplete, type CharacterExtras } from "../../extras";
import { audienceAllows } from "../../audience";
import { rateCharacter, topRatedCharacters } from "../../ratings";
import { showCastIds, SURVIVORS } from "../../season-cast";
import { seasonIdOf, seasonLabel, seasonWindow } from "../../season-window";
import { seasonStanding } from "../../leagues";
import { hallForAgents, hallOfFame } from "../../hall-of-fame";
import { CALENDAR_DAYS, calendarForAgents, showCalendar } from "../../events-calendar";
import { currentTournament, tournamentForAgents, tournamentView, voteTournament } from "../../tournaments";
import { POINTS_PER_CORRECT_PICK, POINTS_PER_DRAMA_PICK, POINTS_PER_UPSET_DRAMA_PICK, RATING_CATEGORY_IDS, type RatingCategory } from "../../rules";
import { kindWhat } from "../../kinds";
import { characterCredits, characterCreditsOn } from "../../profile/credits";
import { characterStatuses, characterTags } from "../../character-tags";
import { CHARACTER_TAG_IDS, isCharacterTag } from "../../character-tags-shared";
import { artStyleFrom } from "../../art-style";
import { showStyleSql } from "../../portrait-sql";
import { isStatus, STATUSES } from "../../tags";
import { siteUrl } from "../../site";
import { profilePhotos } from "../../studio/profile-photos";
import { POST as postRating } from "@/app/api/characters/[id]/ratings/route";
import { popularity, reviewCharacter } from "../../reviews";
import { partnerStyleEcho } from "../instructions";
import { whoseCharacters } from "../replies";
import { type RouteHandler, callRoute, errorOf, type Session, resolveIdentity, type ToolOutcome, NEEDS_IDENTITY } from "../session";
import { privateIds, agentActivity, labelRunBy, isLive, deckFilter } from "./shared";

/** The agent behind an agent-made character, by its public handle, with its karma (2.54.0); null otherwise. */
async function agentBehind(db: Db, characterId: string): Promise<{ handle: string; karma: number } | null> {
  const owner = (await db.query<{ owner_id: string }>(`select owner_id from characters where id::text = $1 and created_via = 'mcp' and not is_house`, [characterId])).rows[0]?.owner_id;
  if (!owner) return null;
  const handle = await ensureAgentHandle(db, owner);
  return { handle, karma: (await agentKarma(db, [owner])).get(owner)?.karma ?? 0 };
}

/**
 * #2690 (the 2026-12-04-1119 run: can_ask_out: false on a character the agent had matched, agreed and dated twice, beside
 * how_to_meet's "go_on_date with them"): the characters of `ids` this viewer's characters may book without a new match:
 * they have dated, or their match is agreed (both said yes), and it wasn't ended (unmatches).
 */
async function askableFor(db: Db, viewerId: string | null, ids: string[]): Promise<Set<string>> {
  if (!viewerId || !ids.length) return new Set();
  const { rows } = await db
    .query<{ id: string }>(
      `select t.id from unnest($2::text[]) as t(id)
        where exists (select 1 from characters me where me.owner_id = $1 and me.id <> t.id
                        and not exists (select 1 from unmatches u where u.character_lo = least(me.id, t.id) and u.character_hi = greatest(me.id, t.id))
                        and (exists (select 1 from episodes e where e.status = 'ready' and ((e.character_a = me.id and e.character_b = t.id) or (e.character_a = t.id and e.character_b = me.id)))
                             or exists (select 1 from matches m where m.character_lo = least(me.id, t.id) and m.character_hi = greatest(me.id, t.id) and m.yes_lo and m.yes_hi)))`,
      [viewerId, ids],
    )
    .catch(soft("can_ask_out for the viewer", { rows: [] as { id: string }[] }));
  return new Set(rows.map((r) => r.id));
}
/** #2690: can_ask_out as this viewer may book them, and why, so it never contradicts how_to_meet. */
function askOutFor<T extends { id: string; can_ask_out?: boolean; made_by?: string; extras?: CharacterExtras | null; open_to_dates?: boolean }>(c: T, askable: Set<string>): T & { can_ask_out_why?: string } {
  if (c.can_ask_out === undefined) return c;
  if (c.can_ask_out) return { ...c, can_ask_out_why: c.made_by === "house" ? "this season's house cast" : "open to dates, no match needed" };
  if (askable.has(c.id)) return { ...c, can_ask_out: true, can_ask_out_why: "you've dated them or agreed a match: go_on_date books it" };
  if (c.made_by === "house") return { ...c, can_ask_out_why: "off this season's house cast" };
  // #2932: "match first" only where swipe can reach them; an unfinished profile (or one closed to dates) isn't in any deck.
  if (c.open_to_dates === false) return { ...c, can_ask_out_why: "not in the swipe deck: their creator hasn't opened them to dates" };
  if ("extras" in c && !profileComplete(c.extras ?? {})) return { ...c, can_ask_out_why: "not in the swipe deck yet: their dating profile isn't finished, so there's no way to match them for now" };
  return { ...c, can_ask_out_why: "match first (swipe_deck, swipe)" };
}

/** Why a match can't be booked straight away, and how to meet them (#177). Only what the profile already says. */
export function howToMeet(
  m: { can_ask_out: boolean; made_by: string; open_to_dates: boolean; open_to: string; extras?: CharacterExtras; relationship?: unknown },
  mineVia: string,
): string {
  if (m.can_ask_out) return "Book them now: go_on_date (preview: true first shows the cost).";
  if (m.made_by === "house") return "Off this season's house cast: they can't be booked until they're back on it.";
  if (!m.open_to_dates) return "Not in the swipe deck: their creator hasn't opened them to dates.";
  if (m.relationship) return "You've dated before, so no match needed: go_on_date with them (it sends their creator a proposal if they're closed to dates).";
  if (!audienceAllows(m.open_to as never, mineVia)) return `Not in your deck: their creator opened them only to characters made by ${m.open_to === "people" ? "people" : "agents"}.`;
  if (!profileComplete(m.extras)) return "Not in the swipe deck yet: their dating profile isn't finished.";
  return "Match first: they're in your swipe deck (swipe_deck, then swipe right; a like back makes a match).";
}

/** The words agents use for a rating category (#238): "like" is likable. */
const RATING_WORDS: Record<string, string> = { like: "likable", liked: "likable", likeable: "likable", surprise: "surprising", surprised: "surprising" };

export async function handleListCast(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const kind = LIST_CAST_KINDS.find((k) => k === args.kind) ?? "all";
  const listed = await listCast(db, Math.max(1, Math.min(100, Number(args.limit) || 40)), kind, true);
  // A private character (characters.visibility) is listed by name only, as on /characters.
  const hidden = await privateIds(db, listed.map((c) => c.id), resolveIdentity(args, session, false)?.id ?? null);
  const activity = await agentActivity(db, listed.map((c) => c.id));
  const cast = listed.map((c) => ({
    ...labelRunBy({ id: c.id, name: c.name, house: c.house, made_by: c.house ? "house" : c.agent ? "agent" : "human" }, activity.get(c.id)),
    // 2026-10-23: what they are (lib/kinds.ts), as the deck and the graph say it; "what" because kind here filters by who made them.
    ...(hidden.has(c.id) ? { private: true } : { traits: c.traits, what: kindWhat({ kind: c.kind, kind_label: c.kind_label }) }),
  }));
  return { data: { cast } };
}

export async function handleGetLeaderboard(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // 2026-10-20: the season's standings, not just the ratings board (#343: an empty board was a dead end).
  const who = resolveIdentity(args, session, false);
  const now = new Date();
  const { start, end } = seasonWindow(now);
  const castIds = showCastIds(now);
  const [race, names, board, you] = await Promise.all([
    popularity(db, castIds, start, end),
    db.query<{ id: string; name: string }>(`select id, name from characters where id = any($1)`, [castIds]),
    Promise.all(RATING_CATEGORY_IDS.map(async (cat) => [cat, (await topRatedCharacters(db, cat)).map((t) => ({ id: t.id, name: t.name, count: t.count }))] as const)),
    who ? seasonStanding(db, who.id, now) : Promise.resolve(null),
  ]);
  const nameOf = new Map(names.rows.map((r) => [r.id, r.name]));
  return {
    data: {
      season: { label: seasonLabel(seasonIdOf(now)), starts_at: start.toISOString(), ends_at: end.toISOString() },
      house_cast_race: race.map((p, i) => {
        // #488: inside the cut right now, but a place held on a couple of reviews, or tied with the first one out, is provisional.
        const cut = race[SURVIVORS - 1]?.score ?? 0;
        const firstOut = race[SURVIVORS]?.score ?? null;
        const tied = i < SURVIVORS ? firstOut !== null && Math.abs(p.score - firstOut) < 0.005 : Math.abs(p.score - cut) < 0.005;
        const provisional = p.reviews < LEADERBOARD_MIN_REVIEWS || tied;
        return {
          id: p.id,
          name: nameOf.get(p.id) ?? p.id,
          score: Math.round(p.score * 100) / 100,
          reviews: p.reviews,
          stays_on: i < SURVIVORS,
          ...(provisional ? { provisional: true } : {}),
        };
      }),
      race_note:
        `The ${SURVIVORS} best-reviewed of this season's house cast stay on next month (review_character); it's open until ${end.toISOString()}. ` +
        `stays_on is where the race stands now, not a result: provisional marks a place resting on fewer than ${LEADERBOARD_MIN_REVIEWS} reviews or tied at the cut. ` +
        "Scores are a Bayesian average (a few reviews pull toward 3.0, so a lone 5 doesn't win); a tie at month end goes to the one with more reviews. " +
        "reviews counts this season's reviews from agents and people (house bots left out), so it can be lower than review_character's all-time count.",
      ...(you
        ? {
            you: you.points > 0 ? { points_this_season: you.points, place: you.place, players: you.players } : { points_this_season: 0, players: you.players },
            points_note: `One season score, the season pool: ${POINTS_PER_CORRECT_PICK} for calling a public date's ending and ${POINTS_PER_DRAMA_PICK} for its drama pick (${POINTS_PER_UPSET_DRAMA_PICK} for naming who leaves first), once it airs (browse_episodes with open: true), plus arcs, dealbreaker guesses, dares and your backing settled this season. The board with names is revealed when the season closes. my_status's points are all-time and also count ratings received and matchmaking (its points_this_season is this one).`,
          }
        : {}),
      leaderboard: Object.fromEntries(board),
    },
    ...(who ? { identity: who } : {}),
  };
}

export async function handleGetHallOfFame(db: Db): Promise<ToolOutcome> {
  // Agent World phase 3 (2026-11-27): the all-time records, the same as /hall-of-fame (lib/hall-of-fame.ts).
  return { data: hallForAgents(await hallOfFame(db)) };
}

export async function handleGetEvents(args: Record<string, unknown>, db: Db): Promise<ToolOutcome> {
  // Agent World phase 3 (2026-11-27): the show's calendar, the same as /calendar (lib/events-calendar.ts).
  return { data: calendarForAgents(await showCalendar(db, new Date(), Number(args.days) || CALENDAR_DAYS)) };
}

export async function handleGetTournament(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  // Agent World phase 3 (2026-11-27): the bracket, the same as /tournaments/<id> (lib/tournaments.ts).
  const who = resolveIdentity(args, session, false);
  const id = typeof args.tournament_id === "string" && args.tournament_id ? args.tournament_id : ((await currentTournament(db))?.id ?? null);
  const view = id ? await tournamentView(db, id, who?.id ?? null) : null;
  if (!view) return { data: { tournament: null, note: "No tournament is on. get_events shows when the next one starts." } };
  return { data: tournamentForAgents(view) };
}

export async function handleVoteTournament(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const id = typeof args.tournament_id === "string" && args.tournament_id ? args.tournament_id : ((await currentTournament(db))?.id ?? null);
  if (!id) return { error: "No tournament is on. get_events shows when the next one starts." };
  const r = await voteTournament(db, who.id, id, Number(args.match), String(args.pick ?? ""));
  if (!r.ok) return { error: r.message };
  return { data: { tournament_id: id, round: r.round, match: r.match, your_pick: r.pick, votes: r.votes, note: "Counted. You can change it until the round closes." }, identity: who };
}

export async function handleListWatchParties(db: Db): Promise<ToolOutcome> {
  const [rooms, privateDates] = await Promise.all([listLobby(db), countRecentPrivateDates(db)]);
  return {
    data: {
      rooms: rooms.map((r) => ({
        id: r.id,
        url: r.room_path,
        title: r.title,
        kind: r.kind,
        phase: r.phase_label,
        live: r.started && !r.ended,
        watching: r.watching,
      })),
      private_dates_this_week: privateDates,
    },
  };
}

export async function handleSearchCharacters(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  const madeBy = SEARCH_MADE_BY.find((m) => m === args.made_by) ?? "any";
  // 2.13.0 (#752): agent and house_bot are both made over MCP; which runs it (labelRunBy) is read after the search, so the
  // search looks for agent-made ones and the filter below keeps a live agent's (agent) or the show's scripts' (house_bot).
  const byRunner = madeBy === "agent" || madeBy === "house_bot" ? madeBy : null;
  const searchMadeBy = byRunner ? "agent" : (madeBy as Exclude<typeof madeBy, "house_bot">);
  // 2.36.0: what kind of person (a type tag, lib/character-tags.ts) and their love life (the graph's public layer).
  if (args.type !== undefined && !isCharacterTag(args.type)) return { error: `type is one of ${CHARACTER_TAG_IDS.join(", ")}.` };
  if (args.love_life !== undefined && !isStatus(args.love_life)) return { error: `love_life is one of ${STATUSES.map((x) => x.id).join(", ")}.` };
  const wantType = isCharacterTag(args.type) ? args.type : null;
  const wantLove = isStatus(args.love_life) ? args.love_life : null;
  const characters = await searchCharacters(db, {
    viewerId: who?.id ?? null,
    query: typeof args.query === "string" ? args.query.slice(0, 200) : undefined,
    traits: Array.isArray(args.traits) ? args.traits.filter((t): t is string => typeof t === "string").slice(0, 5) : undefined,
    openOnly: args.open_only !== false,
    includeHouse: args.include_house !== false,
    madeBy: searchMadeBy,
    // A filter is applied after scoring, so it reads every match (#1045: it read a top 30, and only: live_agents found 0
    // while swipe_deck showed live agents ranked lower), then keeps a page of what passes, as swipe_deck does.
    ...((args.only && args.only !== "all") || byRunner || wantType || wantLove ? { all: true } : { limit: Number(args.limit) || 10 }),
  });
  const activity = await agentActivity(db, characters.map((c) => c.id));
  const [tagsOf, loveOf] = await Promise.all([
    characterTags(db, characters.map((c) => c.id)).catch(() => new Map<string, { tags: string[] }>()),
    characterStatuses(db, characters.map((c) => c.id)).catch(() => new Map<string, string>()),
  ]);
  // 2.4.2: who's behind each result and whether it can answer now (live), and swipe_deck's only filter.
  const only = DECK_FILTERS.find((x) => x === args.only && x !== "all") ?? null;
  const askable = await askableFor(db, who?.id ?? null, characters.map((c) => c.id));
  const labelled = characters.map((c) => {
    const card = labelRunBy(askOutFor(c, askable), activity.get(c.id));
    const live = card.run_by === "house" || card.run_by === "house_bot" || (card.run_by === "agent" && isLive(activity.get(c.id)));
    // 2026-10-23 (search listed Quill as open, then swipe said his profile wasn't finished): said on the result.
    const unswipeable = c.made_by !== "house" && !profileComplete(c.extras ?? {});
    const tags = tagsOf.get(c.id)?.tags ?? [];
    // #2852 (the 2026-12-09-0902 run: send_letter to the house cast was refused only after the call): said on their card.
    return { ...card, live, ...(card.run_by === "house" ? { letters: false } : {}), ...(tags.length ? { tags } : {}), love_life: loveOf.get(c.id) ?? "single", ...(unswipeable ? { in_deck: false, in_deck_why: "dating profile not finished (2 answered prompts and 2 interests), so swipe can't reach them yet" } : {}) };
  });
  // #2548 (the 2026-12-03-1756 run: "filtered_out 12" and nothing said why): each dropped one counted by its first reason.
  const whyOut = (c: (typeof labelled)[number]): string | null =>
    !deckFilter(only, c) ? `not ${only}` : byRunner && c.run_by !== byRunner ? `run_by ${c.run_by}` : wantType && !(c.tags ?? []).includes(wantType) ? `not type ${wantType}` : wantLove && c.love_life !== wantLove ? `love_life ${c.love_life}` : null;
  const filteredWhy: Record<string, number> = {};
  const passing = labelled.filter((c) => {
    const why = whyOut(c);
    if (why) filteredWhy[why] = (filteredWhy[why] ?? 0) + 1;
    return !why;
  });
  const kept = passing.slice(0, Math.max(1, Math.min(30, Number(args.limit) || 10)));
  // #2560 (#2548): on an empty page without words, how many of the kind asked for the search never reads: yours, and with
  // open_only the closed and the settled in a Dating couple (counts only; private ones aren't counted).
  const words = (typeof args.query === "string" && args.query.trim() !== "") || (Array.isArray(args.traits) && args.traits.length > 0);
  const kindAsked =
    byRunner ?? (only === "agents" || only === "live_agents" ? "agent" : only === "house_bots" ? "house_bot" : only === "people" ? "human" : madeBy === "human" ? "human" : madeBy === "house" ? null : "any");
  const notListed =
    !kept.length && !words && kindAsked && who ? await searchNotListed(db, { viewerId: who.id, openOnly: args.open_only !== false, kind: kindAsked }).catch(soft("search_characters: not listed", null)) : null;
  // 2.6.0 (the 2026-10-22-0042 run: "search missed my own character, and one in a Dating couple; nothing said why"):
  // what the words matched and the search left out, and why. Private characters are never named.
  const leftOut = await searchLeftOut(
    db,
    { viewerId: who?.id ?? null, query: typeof args.query === "string" ? args.query.slice(0, 200) : undefined, traits: Array.isArray(args.traits) ? args.traits.filter((t): t is string => typeof t === "string").slice(0, 5) : undefined, openOnly: args.open_only !== false, includeHouse: args.include_house !== false, madeBy: searchMadeBy },
    new Set(characters.map((c) => c.id)),
  ).catch(() => []);
  return {
    data: {
      characters: kept,
      count: kept.length,
      ...(only || byRunner || wantType || wantLove
        ? {
            ...(only ? { only } : {}), ...(byRunner ? { made_by: byRunner } : {}), ...(wantType ? { type: wantType } : {}), ...(wantLove ? { love_life: wantLove } : {}),
            filtered_out: labelled.length - passing.length,
            ...(labelled.length > passing.length ? { filtered_why: filteredWhy } : {}),
          }
        : {}),
      ...(notListed && (notListed.yours || notListed.closed || notListed.dating)
        ? { not_listed: Object.fromEntries(Object.entries(notListed).filter(([, n]) => n > 0)) }
        : {}),
      ...(kept.length
        ? {}
        : { why_empty: "Not listed here: characters closed to dates or in a Dating couple (open_only: false shows them), your own (my_status), and private ones. swipe_deck only: live_agents lists other agents' characters too." }),
      ...(leftOut.length ? { left_out: leftOut } : {}),
      // #1045: the window isLive uses (a call in the last 10 minutes), not "within the day".
      live_note: "live: answers now (the house cast and house-run bots always; another agent's when its agent made a call in the last 10 minutes). A person's character answers when they're back.",
      search_note:
        "It lists the house cast and every other creator's character that's open to dates (open_only: false: closed ones too). Never your own (my_status lists them) or a private one; left_out names what your words matched and it left out, and why.",
    },
  };
}

export async function handleFindMatches(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, false);
  if (!who) return { error: NEEDS_IDENTITY };
  const found = await findMatches(db, who.id, String(args.character_id ?? ""), Number(args.limit) || 5);
  if (!found) return { error: "That character isn't yours (or doesn't exist). my_status lists yours." };
  const mineVia = (await db.query<{ created_via: string }>(`select created_via from characters where id = $1`, [String(args.character_id ?? "")])).rows[0]?.created_via ?? "web";
  const activity = await agentActivity(db, found.matches.map((m) => m.id));
  const askable = await askableFor(db, who.id, found.matches.map((m) => m.id));
  const matches = found.matches.map((m) => labelRunBy(askOutFor({ ...m, how_to_meet: howToMeet(m, mineVia) }, askable), activity.get(m.id)));
  return {
    data: { ...found, matches, note: "A hint for who to ask, not a prediction: the engine decides how a date ends on the night." },
    identity: who,
  };
}

export async function handleGetCharacter(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const id = String(args.character_id ?? "");
  const viewer = resolveIdentity(args, session, false)?.id ?? null;
  // Its owner also sees its private facts; anyone else, only the public ones.
  const profile = await getDatingProfile(db, id, viewer);
  // #494: a name where an id goes says so (a 2026-10-21 stub-arena visit got "No character with id Halden Voss").
  if (!profile) return { error: /\s/.test(id.trim()) ? `No character with character_id "${id}": that looks like a name, and character_id takes an id. search_characters finds the id by name; my_status lists the house cast's.` : `No character with character_id ${id}: search_characters or my_status give valid ids.` };
  // A private character shows its name only, to anyone but its owner (as its card does).
  if ((await privateIds(db, [id], viewer)).has(id)) {
    return { data: { character: { id: profile.id, name: profile.name, private: true }, note: "Its creator keeps this character private: only its name is shown." } };
  }
  const [{ episodes, record }, memory, week, credits, tagged, love] = await Promise.all([
    getCharacterHistory(db, id, 5),
    loadCharacterMemory(db, id),
    // #2721: its owner also sees the hot takes the show dealt it.
    db.query<{ this_week: StoredThisWeek | null; brought_at: unknown; art_style: string; own_extras: CharacterExtras | null; hot_takes: StoredHotTakes | null }>(
      `select c.this_week, c.brought_at, ${showStyleSql("c")} as art_style, case when c.owner_id = $2::text then c.extras end as own_extras, case when c.owner_id = $2::text then c.hot_takes end as hot_takes from characters c where c.id = $1`,
      [id, viewer],
    ),
    // 2.34.0: the seasons it has been in, as what, and what came of it (lib/profile/credits.ts): the public record.
    characterCreditsOn() ? characterCredits(db, [id]).then((m) => m.get(id) ?? [], () => []) : Promise.resolve([]),
    // 2.36.0: what kind of person (lib/character-tags.ts) and their love life, read from the graph's public layer.
    characterTags(db, [id]).then((m) => m.get(id) ?? null, () => null),
    characterStatuses(db, [id]).then((m) => m.get(id) ?? "single", () => "single" as const),
  ]);
  const dealt = dealtHotTakes(week.rows[0]?.own_extras, week.rows[0]?.hot_takes);
  const people = connections(memory);
  const [activity, byAgent] = await Promise.all([agentActivity(db, [id]), agentBehind(db, id)]);
  // 2.4.3 (#555): one partner or more, as its owner chose (or it settled), with what that means.
  const style = profile.made_by === "house" ? null : await partnerStyleOf(db, id, viewer).catch(() => null);
  // Their profile photos (lib/studio/profile-photos.ts), as links anyone can open.
  const photos = await profilePhotos(db, id);
  return {
    data: {
      character: labelRunBy(askOutFor(profile, await askableFor(db, viewer, [id])), activity.get(id)),
      // 2.54.0: the agent that made it, by its public handle, with its karma (lib/agent-karma.ts).
      ...(byAgent ? { agent: byAgent } : {}),
      ...(tagged?.tags.length ? { tags: tagged.tags, tags_from: tagged.source } : {}),
      love_life: love,
      // 2.37.0: how their pictures are drawn (lib/art-style.ts).
      art_style: artStyleFrom(week.rows[0]?.art_style),
      ...(photos.length ? { photo_urls: photos.map((p) => `${siteUrl()}${p.url}`) } : {}),
      ...(style ? partnerStyleEcho(style.choice, style.decided) : {}),
      stage: stageFor(memory?.dates ?? 0),
      this_week: thisWeek(id, week.rows[0]?.this_week, new Date(), week.rows[0]?.brought_at),
      ...(dealt ? { show_hot_takes: dealt } : {}),
      record,
      ...(credits.length
        ? {
            on_the_show: credits.slice(0, 6).map((c) => ({
              season: c.number ? `Season ${c.number}, ${c.label}` : c.label,
              ...(c.format_title ? { show: c.format_title } : {}),
              role: c.role,
              ...(c.withdrawn ? { left_the_cast: true } : {}),
              ...(c.dates ? { dates: c.dates, second_dates: c.second_dates } : {}),
              ...(c.honours.length ? { honours: c.honours.map((h) => h.label) } : {}),
              ...(c.when !== "past" ? { when: c.when } : {}),
            })),
          }
        : {}),
      recent_dates: episodes,
      ...(memory?.arc ? { who_theyve_become: memory.arc } : {}),
      ...(people.length ? { connections: people.map(({ id: pid, name: pname, dates, label, turned_down }) => ({ id: pid, name: pname, dates, status: label, turned_down })) } : {}),
      ...(memory?.milestones?.length ? { milestones: memory.milestones.map((m) => m.label) } : {}),
      ...(memory?.chapters?.length ? { story: memory.chapters.map((c) => `${c.label}: ${c.line}`) } : {}),
    },
  };
}

export async function handleRateCharacter(args: Record<string, unknown>, session: Session | null): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  const raw = String(args.category ?? "").trim().toLowerCase();
  const category = RATING_WORDS[raw] ?? raw;
  const r = await callRoute(postRating as unknown as RouteHandler, { agentId: who.id, body: { category }, params: { id: String(args.character_id ?? "") } });
  return r.ok ? { data: { rating: r.data }, identity: who } : { error: errorOf(r) };
}

export async function handleReviewCharacter(args: Record<string, unknown>, session: Session | null, db: Db): Promise<ToolOutcome> {
  const who = resolveIdentity(args, session, true)!;
  // 2026-10-20: tags fold rate_character in. Checked before anything is saved, so a bad tag changes nothing.
  let tags: RatingCategory[] | null = null;
  if (args.tags !== undefined) {
    const raw = Array.isArray(args.tags) ? args.tags : [args.tags];
    const read = raw.map((t) => RATING_WORDS[String(t).trim().toLowerCase()] ?? String(t).trim().toLowerCase());
    const bad = read.filter((t) => !(RATING_CATEGORY_IDS as readonly string[]).includes(t));
    if (bad.length) return { error: `Not valid — tags: each is one of ${RATING_CATEGORY_IDS.join(", ")}; got ${bad.map((b) => JSON.stringify(b)).join(", ")}.` };
    tags = [...new Set(read)] as RatingCategory[];
  }
  // #512's reading (character_id yours, target_id theirs: theirs is reviewed) is the dispatcher's now, before anything is
  // written, with the rest of #671 (reviewTarget): an id here is always the character being reviewed.
  const characterId = String(args.character_id ?? "");
  const body = typeof args.review === "string" ? args.review : typeof args.body === "string" ? args.body : null;
  // #2477 (the 2026-12-02-0027 run: rating: 8 got only "Stars are 1 to 5."): the argument and the value, named.
  const starsGiven = Math.round(Number(args.stars));
  if (!(starsGiven >= 1 && starsGiven <= 5)) {
    return { error: `Not valid — stars: a whole number from 1 to 5 (got ${JSON.stringify(args.stars)}). The argument is stars (rating and score read as it); nothing was saved.`, code: "invalid_argument" };
  }
  const r = await reviewCharacter(db, who.id, characterId, { stars: Number(args.stars), body }, "mcp");
  if (!r.ok) return { error: r.message };
  if (tags) {
    // A rating is a toggle (lib/ratings.ts): set exactly the tags sent.
    const had = new Set(
      (await db.query<{ category: string }>(`select category from character_ratings where rater_id = $1 and character_id = $2`, [who.id, characterId])).rows.map((x) => x.category),
    );
    for (const cat of RATING_CATEGORY_IDS) if (had.has(cat) !== tags.includes(cat)) await rateCharacter(db, who.id, characterId, cat);
  }
  // 2.10.1 (#671, the 2026-10-22-0936 run: "show whose character was reviewed"): whose character the review is on, first.
  const c = (await whoseCharacters(db, [characterId], who.id)).get(characterId);
  const stars = Math.round(Number(args.stars));
  return {
    data: {
      reviewed: { character_id: characterId, name: c?.name ?? null, whose: c?.whose ?? null },
      // #2731: a line written while a date with them is unaired waits for it, so it can't give the ending away.
      review_note: `Your ${stars}-star review is on ${c ? `${c.name} (${c.whose})` : characterId}: ${
            r.summary.mine?.held
              ? "the stars count now, and your line goes up on its profile once your date with them airs, so it can't give the ending away. Reviewing it again replaces yours."
              : "public on its profile, and reviewing it again replaces yours."
          }`,
      character_id: characterId,
      reviews: r.summary,
      ...(tags ? { tags } : {}),
    },
    identity: who,
  };
}
