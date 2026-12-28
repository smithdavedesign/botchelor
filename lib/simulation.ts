/**
 * Assembles a date from stored data and the owner's settings, runs the deterministic engine, and
 * keeps the persistent relationship between a pair up to date. The episodes route calls buildDate()
 * then getEngine().decide(), then narrateEpisode(). Souls and relationship memory live only here and
 * in the engine; they are never sent to spectators.
 */
import { endingWhy } from "./why";
import { tipLine } from "./choices";
import type { StoredWishes } from "./wishes";
import { shortName } from "./names";
import type { Db } from "./db";
import {
  CURRENT_ENGINE_VERSION,
  deriveSoulSignals,
  deterministicEngine,
  deterministicTraced,
  NEUTRAL_SIGNALS,
  seedFrom,
  tripped,
  type CharacterSheet,
  type Crossings,
  type DateHistory,
  type DateInput,
  type EngineTrace,
  type SideOutcome,
  type SideSetup,
  type SoulSignals,
} from "./engine";
import type { BoxScore, DateSetup } from "./game";
import { assembleCharacter, effectiveSignals, type Character, type PromptLessons } from "./character";
import { crossingsFor, type DealbreakerRead } from "./crossings";
import { earnedEndingsOn } from "./date-turn";
import { lifeRecordForPrompt, type LifePrompt } from "./life-record";
import { canonForDate, type CanonForDate } from "./character-canon";
import { lessonsForPrompt } from "./character-lessons";
import { lifeMemories, withRemembered } from "./character-memories";
import type { CharacterExtras } from "./extras";
import { thisWeek, type StoredThisWeek } from "./life";
import { leanedOnWords, loadCharacterMemory, pairMemory, pendingReflections, withPairMemory, withPendingReflections, type CharacterMemory } from "./memory";
import { activeNudge, alsoSeeing } from "./between-dates";
import { planLines, type AgreedPlan } from "./plans";
import { afterDarkNote, withAfterDark } from "./adult/memory";
import { lastStance } from "./stance";
import { pairDirection } from "./pair-direction";
import { nightTogetherFact } from "./overnight";
import { rivalryFor, seasonRivalryOn, type SeasonRivalry } from "./season-rivalry";
import { leadAndSuitors } from "./season-cast";
import { hometownChaperone } from "./hometowns";
import { seasonIdOf } from "./season-window";
import { soft } from "./soft";
import { linkBetween, linkContext, linkLine, type CharacterLink } from "./character-links";
import { engineHistory, loadRelationship, pairContext, pairKey, pairSharedWords, PUBLIC_ONLY, refreshRelationship, type End, type Relationship } from "./relationships";
import { peopleForDate, type DatePeople } from "./social/people-lines";
import { warnWhenSparksOut } from "./partners";
import { loadSoul, type StoredSoul } from "./souls";
import { isText, loadChain, promptTexts, type PromptTexts } from "./text-chain";
import type { Turn } from "./conversation";
import { nextDateNumber } from "./date-number";
import { nextDatePlace, planFromChain, plannedFromPlans } from "./next-date-place";
import {
  AGENDA_IDS,
  dateNumberOf,
  DEFAULT_AUTONOMY,
  DEFAULT_GAME_BUDGET,
  DEFAULT_STRATEGY,
  PRODUCER_IDS,
  type AgendaId,
  type Autonomy,
  type Ending,
  type GameBudget,
  type ProducerId,
  type SlidingDoorChange,
  type Strategy,
} from "./rules";
import { pickVenueFrom, type PlaceId, type VenueId } from "./venues";
import { DEFAULT_FORMAT, format as showFormat, type FormatId } from "./formats";
import { fillPremise, roleplayForActor, rolesLine, type DateRoleplay } from "./roleplays";
import { openedTerms } from "./scene-cards";
import { HOUSE_CHARACTERS } from "./house";
import { hotTakesOf, type StoredHotTakes } from "./hot-takes";
import { CLAIMS_KEPT, type StoredInner } from "./inner-life";
import { secretsForDate, type DateSecret } from "./cast-secrets";
import { stateFor, type StoryState } from "./story-state";

export type CharacterForDate = { id: string; sheet: CharacterSheet };

export type DateRequest = {
  autonomy: Autonomy;
  strategy: Strategy;
  gameBudget: GameBudget;
  /** The owner's chosen agenda for their side; null means the show deals one. */
  agendaId: AgendaId | null;
  note: string | null;
  /** The show format (lib/formats.ts): cosmetic framing only, never the engine. Defaults to classic. */
  format: FormatId;
};

export const DEFAULT_DATE_REQUEST: DateRequest = {
  autonomy: DEFAULT_AUTONOMY,
  strategy: DEFAULT_STRATEGY,
  gameBudget: DEFAULT_GAME_BUDGET,
  agendaId: null,
  note: null,
  format: DEFAULT_FORMAT,
};

const pickAgenda = (seed: number): AgendaId => AGENDA_IDS[seed % AGENDA_IDS.length];
const pickProducer = (seed: number): ProducerId => PRODUCER_IDS[seed % PRODUCER_IDS.length];

/** A real house regular to play the meet-the-parents chaperone: dealt by seed, never one of the two daters. */
function pickChaperone(seed: number, excludeIds: string[]): string {
  const pool = HOUSE_CHARACTERS.filter((c) => !excludeIds.includes(c.id));
  return (pool[seed % pool.length] ?? HOUSE_CHARACTERS[0]).name;
}

/**
 * The ex-returns format's real ex: A's ex from before the show when it has one (lib/character-links.ts), else A's most
 * recent OTHER past partner from the relationship graph — one it once had a second date with when there is one. Public
 * edges only, so a private date's partner never turns up on air.
 */
async function findEx(db: Db, aId: string, bId: string): Promise<string | undefined> {
  // An ex from before the show (lib/character-links.ts, a second_chance link) comes first: the season cast them to return.
  const linked = await db
    .query<{ name: string }>(
      `select c.name from character_links l
         join characters c on c.id = case when l.character_a = $1 then l.character_b else l.character_a end
        where l.kind = 'second_chance' and $1 in (l.character_a, l.character_b) and $2 not in (l.character_a, l.character_b)
        order by l.created_at desc limit 1`,
      [aId, bId],
    )
    .catch(() => ({ rows: [] as { name: string }[] }));
  if (linked.rows[0]) return linked.rows[0].name;
  const { rows } = await db.query<{ name: string }>(
    `select case when r.character_a = $1 then cb.name else ca.name end as name
       from relationships r
       join characters ca on ca.id = r.character_a
       join characters cb on cb.id = r.character_b
      where $1 in (r.character_a, r.character_b) and $2 not in (r.character_a, r.character_b) and r.public_dates > 0
      order by (r.public_second_dates > 0) desc, r.public_last_at desc nulls last limit 1`,
    [aId, bId],
  );
  return rows[0]?.name;
}

/** The engine's view of the pair's history, from the relationship graph (every date between them). */
async function loadHistory(db: Db, aId: string, bId: string): Promise<DateHistory | undefined> {
  return engineHistory(await loadRelationship(db, aId, bId));
}

/** Who set a date up through a friend of both (lib/social/introductions.ts): each side's line, and the friend's name. */
export type DateIntroduction = { a: string; b: string; by: string };

export type BuiltDate = {
  input: DateInput;
  /** The two fully-assembled characters (identity + soul + learned memory): what the LLM prompts consume. */
  characters: [Character, Character];
  /** Always carries the venue: DateSetup.venue is only optional for episodes stored before it existed. */
  setup: DateSetup & { venue: PlaceId };
  seed: number;
  /**
   * A people line came from an "only you" row (lib/social/people-lines.ts): only ever on a private date, its host's own.
   * The worker marks the episode (setup.people_only_you) so it can't be made public later (the visibility route).
   */
  peopleOnlyYou?: true;
};

/** Everything a date is assembled from, already loaded: the pure core of buildDate (no database). */
export type DateParts = {
  episodeId: string;
  a: CharacterForDate;
  b: CharacterForDate;
  req: DateRequest;
  seed: number;
  soulA: StoredSoul | null;
  soulB: StoredSoul | null;
  memoryA: CharacterMemory | null;
  memoryB: CharacterMemory | null;
  history: DateHistory | undefined;
  /** ex_returns: the name of A's real ex from the relationship graph, when there is one. */
  ex?: string;
  /** See buildDate: the snapshot a worker re-decides on. */
  signalsOverride?: { a: SoulSignals; b: SoulSignals };
  /** Each side's optional details (lib/extras.ts). Dialogue flavour only: the engine never reads them. */
  extrasA?: CharacterExtras | null;
  extrasB?: CharacterExtras | null;
  /** Words each side has leaned on across its recent aired dates (lib/memory.ts leanedOnWords): retire them. */
  overusedA?: string[];
  overusedB?: string[];
  /** What's new in each side's life this week (lib/life.ts). Dialogue flavour only. */
  thisWeekA?: string | null;
  thisWeekB?: string | null;
  /**
   * The pair's edge in the relationship graph (lib/relationships.ts), who set this date up (it decides which past
   * dates each side may bring in: the public record plus that creator's own), and, for a second date, the date
   * whose plan it is. All optional: without them a date is built exactly as before.
   */
  relationship?: Relationship | null;
  creatorId?: string;
  /** What each side remembers of After Dark with the other, in PG terms (lib/adult/memory.ts), or null. */
  afterDark?: { a: string | null; b: string | null };
  /** The one fixed fact a continued overnight date left (lib/overnight.ts nightTogetherFact), or null. Both sides get the same sentence. */
  nightTogether?: string | null;
  /** Who they were to each other before the show (lib/character-links.ts), or null. Both sides know it; the engine never reads it. */
  link?: CharacterLink | null;
  followupOf?: string | null;
  /** Which date this is for the couple (setup.date_number), for the words only: DateInput.date_number. */
  dateNumber?: number | null;
  /**
   * Engine v8: whose dealbreaker the other could do tonight. "deal" works it out from the two sheets and dealbreakerReads, for a date the
   * show's model plays whole; a rebuild passes what was booked (setup.crossings). Left out, nobody does one.
   */
  crossings?: Crossings | "deal" | null;
  /** What's stored about each one's dealbreaker (lib/dealbreaker-read.ts), for "deal". */
  dealbreakerReads?: { a?: DealbreakerRead | null; b?: DealbreakerRead | null };
  /** Each owner's standing nudge about the other, and who else each is seeing (public). Flavour only. */
  nudges?: { a: string | null; b: string | null };
  alsoSeeing?: { a: string[]; b: string[] };
  /** A Botchelor season date: who else is in the race, for each side (lib/season-rivalry.ts). Names only, flavour only. */
  rivalry?: { a: SeasonRivalry | null; b: SeasonRivalry | null };
  /** The running lead season's lead (lib/season-cast.ts leadAndSuitors): on hometowns week, the suitor's family chaperones. */
  seasonLead?: string | null;
  /** Every text they've sent each other, as each side sees it (lib/text-chain.ts promptTexts). Flavour only. */
  texts?: { a: PromptTexts; b: PromptTexts };
  /** Venues to deal past: where either person's character had its last dates (buildDate snapshots them). */
  avoidVenues?: PlaceId[];
  /** A stored date's venue, kept as booked: the library can grow, and a plan can change, after a date is booked. */
  venueOverride?: PlaceId;
  /** Where the booker said the date happens (go_on_date / start_own_date "place"); never on a date between two house characters. */
  chosenPlace?: PlaceId | null;
  /** The plan the two agreed to by text that tonight is (lib/plans.ts): where it happens, and each side knows it. */
  agreedPlan?: AgreedPlan | null;
  /** A double date (lib/group-dates.ts): the other couple at the table, one line both actors see. */
  table?: string | null;
  /** A friend of both set it up (lib/social/introductions.ts): each side's own line, and the friend's name. */
  introduction?: DateIntroduction | null;
  /** The people in each one's life (lib/social/people-lines.ts): each side's own lines, and the names both sides' share. */
  people?: DatePeople | null;
  /** The roleplay both sides agreed to (lib/roleplays.ts): each actor plays its role, and the setup keeps the terms. */
  roleplay?: DateRoleplay | null;
  /** The hot takes the show derived for each side (characters.hot_takes); a side's own extras.hot_takes win (lib/hot-takes.ts). */
  hotTakesA?: StoredHotTakes | null;
  hotTakesB?: StoredHotTakes | null;
  /** What each side noted the other claiming on their earlier dates (lib/inner-life.ts), its own notes only. */
  claimsA?: string[];
  claimsB?: string[];
  /** Each cast member's own secrets still hidden this season (lib/cast-secrets.ts secretsForDate). Private to its side. */
  secretsA?: DateSecret[];
  secretsB?: DateSecret[];
  /** Each side's story state about the other (lib/story-state.ts stateFor): its opinion, what it heard, its want. Private to its side. */
  storyA?: StoryState | null;
  storyB?: StoryState | null;
  /**
   * What each side has learned about itself lately (lib/character-lessons.ts): its own prompt only, in place of its
   * one-line arc. Behaviour, never the engine: nothing below reads it but the character's self view.
   */
  lessonsA?: PromptLessons | null;
  lessonsB?: PromptLessons | null;
  /**
   * Each side's canon (lib/character-canon.ts): what the show did to it. Its lines go in its own prompt, and its small
   * bounded move joins the learned drift on the signals the engine reads (inside the same cap).
   */
  canonA?: CanonForDate | null;
  canonB?: CanonForDate | null;
  /**
   * What each side remembers of its life so far (lib/character-memories.ts lifeMemories: its older reflections and
   * chapters, the ones about the other first; never its maker's private talks). Its own pair view only, never the engine.
   */
  lifeA?: string[];
  lifeB?: string[];
  /** #2667: where the last date between them left each side (lib/stance.ts lastStance): its own prompt only. */
  stanceA?: Record<string, unknown> | null;
  stanceB?: Record<string, unknown> | null;
  /** #2667: each owner's one line of direction for this pair (lib/pair-direction.ts): its own prompt only. */
  directionA?: string | null;
  directionB?: string | null;
  /** Each side's life record (lib/life-record.ts lifeRecordForPrompt): all of it in its own view, public entries in the other's. */
  recordA?: LifePrompt;
  recordB?: LifePrompt;
  /**
   * The season format's venue pool (lib/season-format.ts): the lobby's house dates deal from it when the season has
   * one (the island month's villa). Null/omitted deals from the whole library, exactly as before.
   */
  venuePool?: readonly VenueId[] | null;
  /**
   * This week's twist leans the lobby's house dates toward one producer event (lib/season-format.ts). Omitted, the
   * event is dealt from the seed as ever. Only template rooms pass it: they store their whole date at creation and are
   * never rebuilt, so the stored setup stays the one true record.
   */
  producerPick?: ProducerId | null;
};

/**
 * Assembles a date from parts that are already loaded. Pure and deterministic: the same parts and seed give
 * the same date. buildDate loads the parts from the database; the quality eval (lib/eval.ts) passes them in
 * directly, so it can generate dates without touching any stored data.
 */
export function assembleDate(p: DateParts): BuiltDate {
  const { a, b, req, seed } = p;
  const charA = assembleCharacter({ id: a.id, sheet: a.sheet, soul: p.soulA, memory: p.memoryA, extras: p.extrasA, thisWeek: p.thisWeekA });
  const charB = assembleCharacter({ id: b.id, sheet: b.sheet, soul: p.soulB, memory: p.memoryB, extras: p.extrasB, thisWeek: p.thisWeekB });
  if (p.overusedA?.length) charA.overused = p.overusedA;
  if (p.overusedB?.length) charB.overused = p.overusedB;
  // Living dates: the opinions each really holds (its creator's, else the ones derived once), and what each noted the
  // other claiming before (lib/hot-takes.ts, lib/inner-life.ts). Flavour only: the engine never reads them.
  const takesA = hotTakesOf(p.extrasA, p.hotTakesA);
  const takesB = hotTakesOf(p.extrasB, p.hotTakesB);
  if (takesA.length) charA.hotTakes = takesA;
  if (takesB.length) charB.hotTakes = takesB;
  if (p.claimsA?.length) charA.claimsBefore = p.claimsA;
  if (p.claimsB?.length) charB.claimsBefore = p.claimsB;
  if (p.secretsA?.length) charA.secrets = p.secretsA;
  if (p.secretsB?.length) charB.secrets = p.secretsB;
  if (p.lessonsA?.lines.length) charA.lessons = p.lessonsA;
  if (p.lessonsB?.lines.length) charB.lessons = p.lessonsB;
  for (const [c, canon, memory] of [[charA, p.canonA, p.memoryA], [charB, p.canonB, p.memoryB]] as const) {
    if (!canon) continue;
    c.canon = canon.lines;
    c.signals = effectiveSignals(c.baseSignals, memory, canon.delta);
  }
  // The story state each carries about the other (lib/story-state.ts). Flavour only: the engine never reads it.
  if (p.storyA) charA.story = p.storyA;
  if (p.storyB) charB.story = p.storyB;
  // The plan they agreed to by text is tonight (David, 2026-10-18: "honoring their discussion in the texting"): it's
  // where the date happens, and each side knows it kept the plan. One plan per date: with it, a second date's older
  // plan (from its morning after) stays out of the prompts, so the venue and the premise can't come from two plans.
  const agreed = p.agreedPlan ?? null;
  const [lo] = pairKey(a.id, b.id);
  const endOf = (id: string): End => (id === lo ? "lo" : "hi");
  if (agreed) {
    charA.tonightsPlan = planLines(agreed, endOf(a.id));
    charB.tonightsPlan = planLines(agreed, endOf(b.id));
  }
  // Each side's own view of the relationship (never the other's private wish), and the words both already know.
  if (p.relationship && p.creatorId !== undefined) {
    const followup = agreed ? null : (p.followupOf ?? null);
    charA.pair = pairContext(p.relationship, a.id, p.creatorId, followup);
    charB.pair = pairContext(p.relationship, b.id, p.creatorId, followup);
    charA.pairShared = charB.pairShared = pairSharedWords(p.relationship, p.creatorId);
  }
  // After Dark, only ever as its PG note (David's pick: on their public dates too).
  if (p.afterDark?.a) charA.pair = withAfterDark(charA.pair ?? null, p.afterDark.a);
  if (p.afterDark?.b) charB.pair = withAfterDark(charB.pair ?? null, p.afterDark.b);
  // Its life so far, from every mode (lib/character-memories.ts): its own view only.
  if (p.recordA && (Object.keys(p.recordA.self).length || p.recordA.goals?.length || p.recordA.growth?.length)) charA.life = p.recordA;
  if (p.recordB && (Object.keys(p.recordB.self).length || p.recordB.goals?.length || p.recordB.growth?.length)) charB.life = p.recordB;
  if (p.lifeA?.length) charA.pair = withRemembered(charA.pair ?? null, p.lifeA);
  if (p.lifeB?.length) charB.pair = withRemembered(charB.pair ?? null, p.lifeB);
  // #2667: where their last date left each side, to continue from (never the other's see_again).
  if (p.stanceA) charA.pair = { ...(charA.pair ?? {}), where_you_left_it: p.stanceA };
  if (p.stanceB) charB.pair = { ...(charB.pair ?? {}), where_you_left_it: p.stanceB };
  if (p.directionA) charA.pair = { ...(charA.pair ?? {}), your_creator_asks: p.directionA };
  if (p.directionB) charB.pair = { ...(charB.pair ?? {}), your_creator_asks: p.directionB };
  // A side with no note still knows the one fixed fact of an overnight date that carried on (lib/overnight.ts): the
  // same slot, a template sentence, so their next date isn't written as if nothing happened. Never the engine.
  if (p.nightTogether && !p.afterDark?.a) charA.pair = withAfterDark(charA.pair ?? null, p.nightTogether);
  if (p.nightTogether && !p.afterDark?.b) charB.pair = withAfterDark(charB.pair ?? null, p.nightTogether);
  // Who they were to each other before the show (lib/character-links.ts): both know it, from their first date on, so
  // its story is words both already know; the director and the narrator get it in the third person.
  if (p.link) {
    charA.pair = { ...(charA.pair ?? {}), ...linkContext(p.link, b.sheet.name) };
    charB.pair = { ...(charB.pair ?? {}), ...linkContext(p.link, a.sheet.name) };
    charA.knownBefore = charB.knownBefore = linkLine(p.link, a.sheet.name, b.sheet.name) ?? undefined;
    charA.pairShared = charB.pairShared = `${charA.pairShared ?? ""} ${p.link.story}`.trim();
  }
  if (agreed) charA.pairShared = charB.pairShared = `${charA.pairShared ?? ""} ${agreed.texts.map((t) => t.text).join(" ")}`.trim();
  // Their texts go into the date (David: "the full text history going into the date"). Both of them sent and read every
  // one, so each side carries the whole thread, and its words are things both already know.
  if (p.texts) {
    if (p.texts.a.texts.length) charA.texts = p.texts.a;
    if (p.texts.b.texts.length) charB.texts = p.texts.b;
    const said = p.texts.a.texts.map((t) => t.text).join(" ");
    if (said) charA.pairShared = charB.pairShared = `${charA.pairShared ?? ""} ${said}`.trim();
  }
  if (p.nudges?.a) charA.nudge = p.nudges.a;
  if (p.nudges?.b) charB.nudge = p.nudges.b;
  // A double date: both actors know who else shares the table (lib/group-dates.ts tableLine). Flavour, never the engine.
  if (p.table) charA.table = charB.table = p.table;
  // A friend of both set it up (lib/social/introductions.ts): each side is told who, in its own words, and the friend's
  // name is something both already know. Flavour, never the engine.
  if (p.introduction) {
    charA.introducedBy = p.introduction.a;
    charB.introducedBy = p.introduction.b;
    charA.pairShared = charB.pairShared = `${charA.pairShared ?? ""} ${p.introduction.by}`.trim();
  }
  // The people in each one's life (lib/social/people-lines.ts): each side its own lines, from what the date's audience may
  // see; someone both of them know is a name both already know. Flavour, never the engine.
  if (p.people) {
    if (p.people.a.length) charA.peopleInYourLife = p.people.a;
    if (p.people.b.length) charB.peopleInYourLife = p.people.b;
    if (p.people.shared.length) charA.pairShared = charB.pairShared = `${charA.pairShared ?? ""} ${p.people.shared.join(" ")}`.trim();
  }
  // A roleplay both agreed to (lib/roleplays.ts): each side knows its role and theirs. Its words are both of theirs to say,
  // never "profile reading". Framing, never the engine.
  // How it opens (lib/scene-cards.ts): the opening that came with the terms, else one of its card's three by this date's
  // id, so a rebuild opens the same way. The setup keeps it with the terms.
  const roleplay = p.roleplay ? openedTerms(p.roleplay, p.episodeId) : null;
  if (roleplay) {
    const cast = [{ id: a.id, name: a.sheet.name }, { id: b.id, name: b.sheet.name }];
    charA.roleplay = roleplayForActor(roleplay, a.id, cast);
    charB.roleplay = roleplayForActor(roleplay, b.id, cast);
    // The card's shared parts too. What each side wants in it stays out: that's the side's own, like its agenda.
    const card = [charA.roleplay.how_it_starts ?? [], charA.roleplay.where_it_can_go ?? [], charA.roleplay.opening ?? []].flat();
    const words = [roleplay.title, fillPremise(roleplay, cast), rolesLine(roleplay, cast) ?? "", ...card].join(" ");
    charA.pairShared = charB.pairShared = `${charA.pairShared ?? ""} ${words}`.trim();
  }
  if (p.alsoSeeing?.a.length) charA.alsoSeeing = p.alsoSeeing.a;
  if (p.alsoSeeing?.b.length) charB.alsoSeeing = p.alsoSeeing.b;
  if (p.rivalry?.a) charA.rivalry = p.rivalry.a;
  if (p.rivalry?.b) charB.rivalry = p.rivalry.b;
  // Without one, a second date happens where its morning after planned it, when the plan names a kind of place we have,
  // but never the same place twice in a row: a running joke about coffee kept Cass and Dex in the same café for 7 of
  // 15 dates. An agreed plan has no such rule: it takes a proposal and a yes, and that's what they asked for.
  const plans = !agreed && p.followupOf ? (p.relationship?.plans ?? []).filter((x) => x.episode_id === p.followupOf) : [];
  // 2.7.0 (#643): a plan that names a place the library has no set for ("the foundry") goes there, on the placeholder, as
  // an agreed plan or a move does; one of their homes too. A library venue the texts name still wins.
  const nameAt = (end: End) => (end === endOf(a.id) ? a.sheet.name : b.sheet.name);
  const planned = p.followupOf && !agreed ? plannedFromPlans(plans, p.followupOf, { lo: nameAt("lo"), hi: nameAt("hi") }) : null;
  const recentVenues = (p.relationship?.history ?? []).slice(-2).map((h) => h.venue);
  // David, 2026-10-23: everyone chooses where their date happens (a place named at booking, else one agreed by text),
  // except a date between two house characters, which the show still deals. #2538: the same rule as plan_second_date's
  // preview (lib/next-date-place.ts nextDatePlace).
  const houseShow = Boolean(a.sheet.house && b.sheet.house);
  const plannedVenue: PlaceId | null = houseShow ? null : (p.chosenPlace ?? nextDatePlace({ agreed, planned, lastVenue: recentVenues[recentVenues.length - 1] }).place);
  // The effective engine signals this date runs on: the base soul/image signals nudged by the learned
  // memory's bounded drift (lib/character.ts), so a bot genuinely evolves across its dates. A worker
  // rebuilding a stored date passes the snapshot so it re-decides EXACTLY what POST stored.
  const signalsA = p.signalsOverride?.a ?? charA.signals;
  const signalsB = p.signalsOverride?.b ?? charB.signals;
  // Dealt only while the moment is put on the page (lib/date-turn.ts): it costs the date too much to go unseen.
  const crossings = p.crossings === "deal" ? (earnedEndingsOn() ? crossingsFor(a.sheet, b.sheet, p.dealbreakerReads) : null) : p.crossings;
  const agendaA = req.agendaId ?? pickAgenda(seedFrom(seed, "agenda-a"));
  const agendaB = pickAgenda(seedFrom(seed, "agenda-b"));
  const setup: DateSetup & { venue: PlaceId } = {
    autonomy: req.autonomy,
    strategy: req.strategy,
    agenda_a: agendaA,
    agenda_b: agendaB,
    game_budget_a: req.gameBudget,
    game_budget_b: DEFAULT_GAME_BUDGET,
    producer: p.producerPick ?? pickProducer(seedFrom(seed, "producer")),
    // #2493: a dealt venue is never their last two dates' either (avoid_venues covers each one's recent dates, not always the pair's).
    venue: p.venueOverride ?? plannedVenue ?? pickVenueFrom(seedFrom(seed, "venue"), p.venuePool, [...(p.avoidVenues ?? []), ...recentVenues.filter((v): v is PlaceId => Boolean(v))]),
    ...(p.avoidVenues?.length ? { avoid_venues: p.avoidVenues } : {}),
    // They carried an After Dark memory into this date (lib/adult/memory.ts): its page shows 🌙 to whoever After Dark is open to.
    ...(p.afterDark?.a || p.afterDark?.b ? { after_dark: true } : {}),
    format: req.format,
    // Moves (lib/moves.ts): on for every date booked from now, unless the format keeps one table (the speed date).
    ...(showFormat(req.format).moves !== false ? { moves: true } : {}),
    // Snapshot the exact effective signals this date ran on, so a replay reproduces it even after memory drifts.
    signals_a: signalsA,
    signals_b: signalsB,
    // ...and the sheets it read, since a character can be edited after its date.
    sheet_a: a.sheet,
    sheet_b: b.sheet,
    // ...and the engine calibration that decides it, for the same reason.
    engine_version: CURRENT_ENGINE_VERSION,
    // ...and whose dealbreaker the other could do that night.
    ...(crossings?.a || crossings?.b ? { crossings } : {}),
    // ...and the pair's history as the engine read it, so a replay sees the relationship as it stood that night.
    ...(p.history ? { history: p.history } : {}),
    ...(agreed ? { agreed_plan: agreed } : {}),
    ...(p.followupOf ? { followup_of: p.followupOf, plan: agreed ? agreed.texts.map((t) => t.text) : plans.map((x) => x.text) } : {}),
    ...(p.nudges?.a ? { nudge_a: p.nudges.a } : {}),
    ...(p.nudges?.b ? { nudge_b: p.nudges.b } : {}),
    ...(p.table ? { table: p.table } : {}),
    ...(roleplay ? { roleplay } : {}),
    // Which date this is for the couple (lib/date-number.ts): stored, so its happy ending names the date after it. #1190: a
    // first date's 1 too, so a later read can't count it again (an earlier date that airs after this booking made it "2").
    ...(p.dateNumber ? { date_number: p.dateNumber } : {}),
  };
  // Fill the format's cast from real data (flavour only, never the engine): a named house regular as the
  // meet-the-parents chaperone, and a real past partner as the returning ex when the graph has one.
  // On a lead season, the lead's date with a suitor brings the suitor's own family instead (lib/hometowns.ts, move 5).
  if (req.format === "meet_the_parents") {
    const home = hometownChaperone(p.seasonLead, { id: a.id, name: a.sheet.name, extras: p.extrasA }, { id: b.id, name: b.sheet.name, extras: p.extrasB });
    if (home) setup.home_guest = home;
    else setup.chaperone = pickChaperone(seedFrom(seed, "chaperone"), [a.id, b.id]);
  }
  if (req.format === "ex_returns") setup.ex = p.ex;
  // The engine itself is unchanged (still deterministic given signals); only its input signals now carry
  // the learned drift, and setup.signals_a/b above snapshots exactly what it ran on for reproducible replays.
  const sideA: SideSetup = {
    sheet: a.sheet,
    signals: signalsA,
    autonomy: req.autonomy,
    strategy: req.strategy,
    agendaId: agendaA,
    note: req.note,
    gameBudget: req.gameBudget,
  };
  const sideB: SideSetup = {
    sheet: b.sheet,
    signals: signalsB,
    autonomy: DEFAULT_AUTONOMY,
    strategy: DEFAULT_STRATEGY,
    agendaId: agendaB,
    note: null,
    gameBudget: DEFAULT_GAME_BUDGET,
  };
  const input: DateInput = {
    a: sideA,
    b: sideB,
    history: p.history,
    ...(p.dateNumber && p.dateNumber > 1 ? { date_number: p.dateNumber } : {}),
    ...(setup.crossings ? { crossings: setup.crossings } : {}),
  };
  return { input, characters: [charA, charB], setup, seed, ...(p.people?.only_you ? { peopleOnlyYou: true as const } : {}) };
}

/**
 * Builds the full engine input for one date. The seed comes from the episode id, so the outcome is
 * reproducible and a Sliding Doors replay can reuse it with one input changed. Side A is the owner's;
 * side B (a house character or another user's OC) plays on balanced defaults with a dealt agenda.
 */
/**
 * Each side's rivalry block on a Botchelor season date (lib/season-rivalry.ts), or undefined when the date isn't between
 * the lead and a suitor still in (or two suitors), or the switch is off. Names come from public characters only.
 */
export async function seasonRivalry(db: Db, aId: string, bId: string, now: Date = new Date()): Promise<{ a: SeasonRivalry | null; b: SeasonRivalry | null } | undefined> {
  if (!seasonRivalryOn()) return undefined;
  const ls = leadAndSuitors(now);
  if (!ls) return undefined;
  const inSeason = (id: string) => id === ls.lead || ls.suitors.includes(id);
  if (!inSeason(aId) || !inSeason(bId)) return undefined;
  const ids = [ls.lead, ...ls.suitors];
  const rows = await db
    .query<{ id: string; name: string }>(`select id, name from characters where id = any($1) and visibility = 'public'`, [ids])
    .then((r) => r.rows)
    .catch(soft("season rivalry names", [] as { id: string; name: string }[]));
  const nameOf = new Map(rows.map((r) => [r.id, r.name]));
  const lead = nameOf.get(ls.lead);
  if (!lead) return undefined;
  const cast = { lead: { id: ls.lead, name: lead }, suitors: ls.suitors.filter((id) => nameOf.has(id)).map((id) => ({ id, name: nameOf.get(id)! })) };
  const season = seasonIdOf(now);
  return { a: rivalryFor(aId, bId, cast, season), b: rivalryFor(bId, aId, cast, season) };
}

export async function buildDate(
  db: Db,
  episodeId: string,
  a: CharacterForDate,
  b: CharacterForDate,
  req: DateRequest,
  seedOverride?: number,
  /**
   * The exact effective signals to run on, instead of recomputing them from current memory. The async
   * worker passes the snapshot POST stored (setup.signals_a/b) so it re-decides the SAME canonical outcome
   * even if a character's memory has since drifted (e.g. a concurrent template date). Omitted at POST time.
   */
  signalsOverride?: { a: SoulSignals; b: SoulSignals },
  /**
   * Who set the date up (the relationship layer each side may draw on), the date this is the second date of, and the
   * pair history to run on instead of today's (the worker passes the snapshot POST stored, like the signals).
   */
  opts: {
    creatorId?: string;
    followupOf?: string | null;
    /**
     * Which date this is for the couple (setup.date_number). A follow-up passes its own; a rebuild passes the stored one
     * (null for none). Left out, as on a fresh booking, it's 1 + the pair's public dates so far (lib/date-number.ts), 1
     * for a first date, so it's stored either way.
     */
    dateNumber?: number | null;
    historyOverride?: DateHistory | null;
    legacyHistory?: boolean;
    /** The nudges as booked (the worker passes the setup's snapshot: by then they've been used). */
    nudges?: { a: string | null; b: string | null };
    /**
     * Venues to deal past. Left out when a date is booked: then it's where either person's character had its last two
     * dates. A rebuild of a stored date passes the setup's snapshot (or [] for one from before), so the venue holds.
     */
    avoidVenues?: PlaceId[];
    /**
     * More venues to deal past on top of the characters' own last two (the producer's casting sway, lib/casting-sway.ts:
     * the latest house disasters' backdrops). Only a venue the show deals reads it; a chosen or agreed place never does.
     */
    alsoAvoidVenues?: readonly PlaceId[];
    /** A rebuild of a stored date passes its venue (DateSetup.venue), so it's written where it was booked. */
    venueOverride?: PlaceId;
    /** "deal" when the show's model will play both sides; a rebuild passes the setup's (DateParts.crossings). */
    crossings?: Crossings | "deal" | null;
    /** Where the booker said it happens (DateParts.chosenPlace). */
    chosenPlace?: PlaceId | null;
    /**
     * The plan they agreed to by text (lib/plans.ts). Left out when a date is booked: then it's read from their texts.
     * A rebuild of a stored date passes the setup's snapshot, or null for none: a rebuild never reads the texts again,
     * so a text sent while an agent is playing the date can't turn it into a different one halfway through.
     */
    agreedPlan?: AgreedPlan | null;
    /** A double date's table line (lib/group-dates.ts); a rebuild passes the setup's snapshot (setup.table). */
    table?: string | null;
    /** The roleplay the date plays (lib/date-roleplays.ts roleplayForBooking); a rebuild passes the setup's snapshot. */
    roleplay?: DateRoleplay | null;
    /** The season format's venue pool (lib/season-format.ts), for the lobby's house dates only. */
    venuePool?: readonly VenueId[] | null;
    /** This week's twist producer event (lib/season-format.ts), for the lobby's house dates only. */
    producerPick?: ProducerId | null;
    /** A friend of both set it up (lib/social/introductions.ts), for the lobby's house dates only: each side's line, and the friend's name. */
    introduction?: DateIntroduction | null;
    /**
     * A private date (it never airs, and only its host, `creatorId`, sees it): its people lines may also use the host's
     * own "only you" rows (lib/social/people-lines.ts). Left out, a date is taken to air: public rows only.
     */
    offline?: boolean;
  } = {},
): Promise<BuiltDate> {
  const [soulA, soulB, memoryA, memoryB, relationship, ex, extras, nudges, seeingA, seeingB] = await Promise.all([
    loadSoul(db, a.id),
    loadSoul(db, b.id),
    loadCharacterMemory(db, a.id),
    loadCharacterMemory(db, b.id),
    loadRelationship(db, a.id, b.id),
    req.format === "ex_returns" ? findEx(db, a.id, b.id) : Promise.resolve(undefined),
    // Loaded here, beside the soul and memory, so every path that builds a date gets the details.
    db.query<{ id: string; extras: CharacterExtras | null; this_week: StoredThisWeek | null; hot_takes: StoredHotTakes | null; dealbreaker_read: DealbreakerRead | null; brought_at: unknown }>(
      `select id, extras, this_week, hot_takes, dealbreaker_read, brought_at from characters where id = any($1)`,
      [[a.id, b.id]],
    ),
    opts.nudges
      ? Promise.resolve(opts.nudges)
      : Promise.all([activeNudge(db, a.id, b.id), activeNudge(db, b.id, a.id)]).then(([x, y]) => ({ a: x, b: y })),
    alsoSeeing(db, a.id, b.id).catch(() => []),
    alsoSeeing(db, b.id, a.id).catch(() => []),
  ]);
  // The note of the creator's own night, else the canon one (lib/adult/memory.ts afterDarkNote).
  const afterDark = { a: await afterDarkNote(db, a.id, b.id, opts.creatorId ?? null), b: await afterDarkNote(db, b.id, a.id, opts.creatorId ?? null) };
  const nightTogether = await nightTogetherFact(db, a.id, b.id);
  const link = await linkBetween(db, a.id, b.id).catch(() => null);
  // What each has leaned on across its recent aired dates (lib/memory.ts), so a voice tic doesn't recur every date.
  const [overusedA, overusedB] = await Promise.all([leanedOnWords(db, a.id).catch(() => []), leanedOnWords(db, b.id).catch(() => [])]);
  // The texts this date's creator may bring in: every text between dates, and the morning afters of the dates they can use.
  const chain = opts.creatorId !== undefined ? await loadChain(db, a.id, b.id, { usableBy: opts.creatorId }) : [];
  // Each side's own reflections on public dates still waiting to air, from that creator's dates (lib/memory.ts).
  const [pendingA, pendingB] =
    opts.creatorId !== undefined && opts.creatorId !== PUBLIC_ONLY
      ? await Promise.all([pendingReflections(db, a.id, opts.creatorId, episodeId), pendingReflections(db, b.id, opts.creatorId, episodeId)])
      : [[], []];
  // What each remembers about the other from every date between them this creator may use, private and unaired too.
  const [pairA, pairB] =
    opts.creatorId !== undefined && opts.creatorId !== PUBLIC_ONLY
      ? await Promise.all([pairMemory(db, a.id, b.id, opts.creatorId), pairMemory(db, b.id, a.id, opts.creatorId)]).catch(() => [null, null])
      : [null, null];
  // What each noted the other claiming on the dates between them this creator may use (living dates).
  const [claimsA, claimsB] =
    opts.creatorId !== undefined && opts.creatorId !== PUBLIC_ONLY
      ? await Promise.all([pairClaims(db, a.id, b.id, opts.creatorId, episodeId), pairClaims(db, b.id, a.id, opts.creatorId, episodeId)]).catch(() => [[], []])
      : [[], []];
  // A cast member's own secrets still hidden this season, to guard or let slip (living dates, lib/cast-secrets.ts).
  const [secretsA, secretsB] = await Promise.all([secretsForDate(db, a.id).catch(() => []), secretsForDate(db, b.id).catch(() => [])]);
  // What each has learned about itself lately (lib/character-lessons.ts; null with CHARACTER_LESSONS=0): its own prompt only.
  const [lessonsA, lessonsB] = await Promise.all([lessonsForPrompt(db, a.id), lessonsForPrompt(db, b.id)]);
  // What the show did to each (lib/character-canon.ts): its history in its own prompt, a small move on its signals.
  const canon = await canonForDate(db, [a.id, b.id]).catch(soft("date: the canon", new Map<string, CanonForDate>()));
  const [canonA, canonB] = [canon.get(a.id) ?? null, canon.get(b.id) ?? null];
  // What each remembers of its life so far (lib/character-memories.ts), the memories about the other first.
  const [lifeA, lifeB] = await Promise.all([lifeMemories(db, a.id, b.id, b.sheet.name), lifeMemories(db, b.id, a.id, a.sheet.name)]);
  // #2667: where their last date left each side (its ending, its own see_again, the last thing each said), from the dates
  // this creator may bring in.
  const [stanceA, stanceB] =
    opts.creatorId !== undefined
      ? await Promise.all([lastStance(db, a.id, b.id, opts.creatorId, episodeId), lastStance(db, b.id, a.id, opts.creatorId, episodeId)])
      : [null, null];
  const [directionA, directionB] = await Promise.all([pairDirection(db, a.id, b.id), pairDirection(db, b.id, a.id)]);
  // Each one's life record (lib/life-record.ts; empty with LIFE_RECORD=0): jobs, places, family and the rest.
  const [recordA, recordB] = await Promise.all([lifeRecordForPrompt(db, a.id), lifeRecordForPrompt(db, b.id)]);
  // What each thinks of the other, has heard about them and wants this week (lib/story-state.ts; null with STORY_STATE=0).
  // And the people in each one's life (lib/social/people-lines.ts; null with SOCIAL_PEOPLE_IN_PROMPTS=0): read each build,
  // never stored, the same while the network stands. Public rows only, unless the date is private (then also its host's
  // own "only you" ones). Best effort: a failed read is a date without them.
  const privateHost = opts.offline === true && opts.creatorId && opts.creatorId !== PUBLIC_ONLY ? opts.creatorId : null;
  const [storyA, storyB, people] = await Promise.all([
    stateFor(db, a.id, { withId: b.id }).catch(() => null),
    stateFor(db, b.id, { withId: a.id }).catch(() => null),
    peopleForDate(db, a.id, b.id, episodeId, { privateHost }).catch(() => null),
  ]);
  const [lo] = pairKey(a.id, b.id);
  const texts = chain.some(isText) ? { a: promptTexts(chain, a.id === lo ? "lo" : "hi"), b: promptTexts(chain, b.id === lo ? "lo" : "hi") } : undefined;
  const names: Record<End, string> = a.id === lo ? { lo: a.sheet.name, hi: b.sheet.name } : { lo: b.sheet.name, hi: a.sheet.name };
  const fromChain = opts.agreedPlan !== undefined ? opts.agreedPlan : await planFromChain(db, chain, lo, names).catch(() => null);
  // #2538 (the 2026-12-03-1651 run: date 1's own lines about the balloon booked date 2 there, while the plans after it
  // named a café): on a fresh booking of a second date, a plan read off date 1's lines gives way to the plans since,
  // by the rule plan_second_date's preview reads (lib/next-date-place.ts).
  const agreed =
    opts.agreedPlan === undefined && opts.followupOf && fromChain?.from === "last_date"
      ? nextDatePlace({
          agreed: fromChain,
          planned: relationship ? plannedFromPlans(relationship.plans, opts.followupOf, names) : null,
          lastVenue: relationship?.history.slice(-1)[0]?.venue,
        }).agreed
      : fromChain;
  const rowOf = (id: string) => extras.rows.find((r) => r.id === id);
  const newsOf = (id: string) => thisWeek(id, rowOf(id)?.this_week, new Date(), rowOf(id)?.brought_at);
  // A worker re-deciding a stored date passes its snapshot; a date stored before snapshots ran on dates + last ending.
  const current = engineHistory(relationship);
  const history =
    opts.historyOverride !== undefined && opts.historyOverride !== null
      ? opts.historyOverride
      : opts.historyOverride === null
        ? undefined
        : opts.legacyHistory && current
          ? { dates: current.dates, last_ending: current.last_ending }
          : current;
  // A Botchelor season date (lib/season-rivalry.ts): who else is in the race, names from the public season cast.
  const rivalry = await seasonRivalry(db, a.id, b.id);
  const avoidVenues = opts.avoidVenues ?? [...new Set([...(await recentVenues(db, [a.id, b.id], episodeId)), ...(opts.alsoAvoidVenues ?? [])])];
  return assembleDate({
    episodeId, a, b, req, seed: seedOverride ?? seedFrom(episodeId), avoidVenues, venueOverride: opts.venueOverride, chosenPlace: opts.chosenPlace ?? null, agreedPlan: agreed,
    crossings: opts.crossings ?? null, dealbreakerReads: { a: rowOf(a.id)?.dealbreaker_read, b: rowOf(b.id)?.dealbreaker_read },
    soulA, soulB, memoryA: withPairMemory(withPendingReflections(memoryA, pendingA), pairA), memoryB: withPairMemory(withPendingReflections(memoryB, pendingB), pairB), history, ex, signalsOverride,
    relationship, creatorId: opts.creatorId, followupOf: opts.followupOf ?? null,
    dateNumber: opts.dateNumber !== undefined ? opts.dateNumber : opts.followupOf ? null : ((await nextDateNumber(db, a.id, b.id, episodeId)) ?? 1),
    nudges, alsoSeeing: { a: seeingA, b: seeingB }, rivalry, seasonLead: leadAndSuitors()?.lead ?? null, texts, afterDark, nightTogether, link, table: opts.table ?? null, roleplay: opts.roleplay ?? null,
    venuePool: opts.venuePool ?? null, producerPick: opts.producerPick ?? null, introduction: opts.introduction ?? null, people,
    extrasA: rowOf(a.id)?.extras ?? null, extrasB: rowOf(b.id)?.extras ?? null,
    hotTakesA: rowOf(a.id)?.hot_takes ?? null, hotTakesB: rowOf(b.id)?.hot_takes ?? null,
    claimsA, claimsB, secretsA, secretsB, lessonsA, lessonsB, canonA, canonB, lifeA, lifeB, stanceA, stanceB, directionA, directionB, recordA, recordB, storyA, storyB,
    overusedA, overusedB,
    thisWeekA: newsOf(a.id), thisWeekB: newsOf(b.id),
  });
}

/** The plan they agreed to since their last date: lib/next-date-place.ts (#2538), where the preview reads it too. */
export { planFromChain };

/**
 * What `selfId` noted `otherId` claiming about themselves on their last few dates (episodes.inner_life, living dates), the
 * newest last, from the dates this creator may use (pairMemory's rule: the public record, plus its own private and
 * unaired ones). Only `selfId`'s own notes: the lines it spoke.
 */
async function pairClaims(db: Db, selfId: string, otherId: string, creatorId: string, excludeEpisodeId: string): Promise<string[]> {
  const { rows } = await db.query<{ inner_life: StoredInner | null; transcript: Turn[] | null; is_a: boolean }>(
    `select e.inner_life, e.transcript, (e.character_a = $1) as is_a
       from episodes e
      where ((e.character_a = $1 and e.character_b = $2) or (e.character_a = $2 and e.character_b = $1))
        and e.id <> $4 and e.status = 'ready' and e.inner_life is not null
        and ((e.revealed_at is not null and e.visibility = 'public') or e.creator_id = $3 or e.partner_performer = $3)
      order by e.created_at desc
      limit 3`,
    [selfId, otherId, creatorId, excludeEpisodeId],
  );
  const out: string[] = [];
  for (const r of rows.reverse()) {
    const side = r.is_a ? "a" : "b";
    (r.inner_life?.lines ?? []).forEach((l, i) => {
      if (l?.claim && r.transcript?.[i]?.side === side) out.push(l.claim);
    });
  }
  return out.slice(-CLAIMS_KEPT);
}

/** The venues of each person's character's last two dates (house characters date everyone, so theirs don't count). */
async function recentVenues(db: Db, ids: string[], excludeEpisodeId: string): Promise<PlaceId[]> {
  const found = new Set<PlaceId>();
  for (const id of ids) {
    const { rows } = await db.query<{ venue: PlaceId }>(
      `select e.setup->>'venue' as venue
         from episodes e join characters c on c.id = $1 and not c.is_house
        where (e.character_a = $1 or e.character_b = $1) and e.id <> $2 and e.setup->>'venue' is not null
        order by e.created_at desc
        limit 2`,
      [id, excludeEpisodeId],
    );
    for (const r of rows) found.add(r.venue);
  }
  return [...found];
}

/* ------------------------------------- Sliding Doors ------------------------------------- */

/** The side a Sliding Doors run changes: the asker's own character's (#2635). "a" is the booking side. */
export type DoorSide = "a" | "b";

/**
 * The setup with one thing changed on `side`. The setup holds only the booking side's autonomy (side b always ran on the
 * default), so side b's autonomy change is `altAutonomyB` (replayDoors). The strategy is the booking side's and sets how the
 * whole date's ending is weighed, so long_game changes it whichever side asks (what_changed says so).
 */
function varySetup(setup: DateSetup, change: SlidingDoorChange, side: DoorSide = "a"): DateSetup {
  switch (change) {
    case "bolder":
      return side === "a" ? { ...setup, autonomy: "unpredictable" } : setup;
    case "safer":
      return side === "a" ? { ...setup, autonomy: "guided" } : setup;
    case "bigger_budget":
      return side === "a" ? { ...setup, game_budget_a: 100 } : { ...setup, game_budget_b: 100 };
    case "long_game":
      return { ...setup, strategy: "long_term" };
  }
}

type DoorRow = {
  episode_id: string;
  seed: string | null;
  setup: DateSetup | null;
  note: string | null;
  ending: Ending;
  box_score: BoxScore | null;
  /** The wishes that may have tipped the stored ending; `engine` is the engine's own (lib/wishes.ts). */
  wishes: StoredWishes | null;
  /** How each side came out of the date as it aired: what its `why` reads (whose dealbreaker tripped, never the cue). */
  sides: [SideOutcome, SideOutcome] | null;
  a_id: string;
  a_name: string;
  a_age: number;
  a_bio: string;
  a_traits: string[];
  a_want: string;
  a_dealbreaker: string;
  a_house: boolean;
  b_id: string;
  b_name: string;
  b_age: number;
  b_bio: string;
  b_traits: string[];
  b_want: string;
  b_dealbreaker: string;
  b_house: boolean;
};

const toSheet = (r: DoorRow, p: "a" | "b"): CharacterSheet => ({
  name: r[`${p}_name`],
  age: r[`${p}_age`],
  bio: r[`${p}_bio`],
  traits: r[`${p}_traits`],
  want: r[`${p}_want`],
  dealbreaker: r[`${p}_dealbreaker`],
  house: r[`${p}_house`],
});

export type SlidingDoorsResult = {
  change: SlidingDoorChange;
  /** In words: what was changed, and on whose side (the asker's own character's: the booker's, or the guest's on a two-agent date). */
  what_changed: string;
  base: { ending: Ending; box_score: BoxScore; why?: string };
  alternate: { ending: Ending; box_score: BoxScore; why?: string };
  /** #2497: that the alternate is a what-if and the date's own ending stays. */
  note: string;
};

/** What each change does, said plainly (varySetup). */
const CHANGE_SAYS: Record<SlidingDoorChange, string> = {
  bolder: "made more unpredictable (its AI may go off-script)",
  safer: "made more guided (its AI sticks closer to what its owner would want)",
  bigger_budget: "given the biggest date budget",
  long_game: "playing for long-term compatibility (the ending is scored on trust most)",
};

/** Why the numbers moved (#762: "bolder changed trust 53→62; the mechanism isn't clear"). Autonomy sets how wide the
 *  seeded jitter is (lib/engine.ts JITTER) and whether a side keeps to its wish, so it moves every number, not one trait. */
const AUTONOMY_HOW =
  "Same seed, but a different autonomy changes how much the dice swing every number on the box score, so trust or chemistry can move up or down, not just one trait, and the ending can flip.";
const CHANGE_HOW: Record<SlidingDoorChange, string> = {
  bolder: AUTONOMY_HOW,
  safer: AUTONOMY_HOW,
  bigger_budget: "Same seed: a bigger budget lifts the date's numbers a little, and nothing else moved.",
  long_game: "Same seed: the long game nudges trust up (and drops any chemistry bump from a playful strategy), and the ending is weighed on trust most.",
};

const DOORS_SELECT = `
  select e.id as episode_id, e.seed::text as seed, e.setup, e.note, e.ending, e.box_score, e.wishes, e.sides,
         a.id a_id, a.name a_name, a.age a_age, a.bio a_bio, a.traits a_traits, a.want a_want,
         a.dealbreaker a_dealbreaker, a.is_house a_house,
         b.id b_id, b.name b_name, b.age b_age, b.bio b_bio, b.traits b_traits, b.want b_want,
         b.dealbreaker b_dealbreaker, b.is_house b_house
    from episodes e
    join characters a on a.id = e.character_a
    join characters b on b.id = e.character_b`;

/**
 * A stored counterfactual (episode_variations): the engine's own replay of the date as booked, the alternate with one
 * thing changed, and whether the replay reproduced the engine's original ending (`faithful`; false when a character
 * was edited since, or the date predates the setup snapshots). The comparison that's fair is replay vs alternate —
 * the aired ending may also carry a wish's tip. Sides keep only booleans: no cue word (a dealbreaker is secret).
 */
type DoorsRecord = {
  engine_version: number;
  base_ending: Ending;
  stored_ending: Ending;
  alt_ending: Ending;
  alt_box_score: BoxScore;
  alt_sides: { wants_another: boolean; satisfied: boolean; agenda_met: boolean; dealbreaker_hit: boolean; want_met: boolean; note_followed: boolean | null }[];
  alt_trace: EngineTrace | null;
  faithful: boolean;
};

/** Recompute the one-thing-changed alternate for a loaded date row. No model call; deterministic. */
async function computeDoors(db: Db, row: DoorRow, change: SlidingDoorChange): Promise<SlidingDoorsResult | null> {
  return (await replayDoors(db, row, change))?.result ?? null;
}

/** Side b's autonomy on the alternate: bolder or safer on side b changes it; everything else leaves the default it ran on. */
const altAutonomyB = (change: SlidingDoorChange, side: DoorSide): Autonomy =>
  side === "b" && change === "bolder" ? "unpredictable" : side === "b" && change === "safer" ? "guided" : DEFAULT_AUTONOMY;

async function replayDoors(
  db: Db,
  row: DoorRow,
  change: SlidingDoorChange,
  side: DoorSide = "a",
): Promise<{ result: SlidingDoorsResult; record: DoorsRecord } | null> {
  if (!row.setup || row.seed === null || !row.box_score) return null;
  const seed = Number(row.seed);
  const setup = row.setup;
  const [soulA, soulB] = await Promise.all([loadSoul(db, row.a_id), loadSoul(db, row.b_id)]);
  // The relationship as it stood that night (snapshotted since the graph); older dates fall back to today's dates and
  // last ending only, which is all the engine read back then.
  // A date booked since the snapshot (it has engine_version, which landed with it) and without history was their first:
  // today's relationship already counts that very date, so reading it would replay a different night.
  const today = setup.history || setup.engine_version !== undefined ? undefined : await loadHistory(db, row.a_id, row.b_id);
  const history: DateHistory | undefined = setup.history ?? (today ? { dates: today.dates, last_ending: today.last_ending } : undefined);

  // Reproducibility: use the signals the date actually ran on (snapshotted on the setup in M14 part 2), so
  // an old date replays identically even after the character's learned memory has drifted since. Episodes
  // built before the snapshot fall back to deriving signals from the soul, exactly as they did then.
  const fromSoul = (soul: typeof soulA) => (soul ? (soul.signals ?? deriveSoulSignals(soul)) : NEUTRAL_SIGNALS);
  const sigA = setup.signals_a ?? fromSoul(soulA);
  const sigB = setup.signals_b ?? fromSoul(soulB);

  const build = (s: DateSetup, autonomyB: Autonomy = DEFAULT_AUTONOMY): DateInput => ({
    a: {
      sheet: setup.sheet_a ?? toSheet(row, "a"),
      signals: sigA,
      autonomy: s.autonomy,
      strategy: s.strategy,
      agendaId: s.agenda_a,
      note: row.note,
      gameBudget: s.game_budget_a,
    },
    b: {
      sheet: setup.sheet_b ?? toSheet(row, "b"),
      signals: sigB,
      autonomy: autonomyB,
      strategy: DEFAULT_STRATEGY,
      agendaId: s.agenda_b,
      note: null,
      gameBudget: s.game_budget_b,
    },
    history,
    ...(setup.crossings ? { crossings: setup.crossings } : {}),
  });

  // Replay under the calibration the date was decided with (v1 for dates from before versioning).
  const version = setup.engine_version ?? 1;
  const varied = varySetup(setup, change, side);
  const { outcome: alt, trace: altTrace } = deterministicTraced(build(varied, altAutonomyB(change, side)), seed, version);
  // #2420: the base reads as the episode's own `why` does (lib/game.ts): the date's sides (whose dealbreaker tripped, by
  // first name, never the cue) and, when the two sides' wishes or answers tipped the ending, the line that says so.
  const names: [string, string] = [row.a_name, row.b_name];
  const tip = tipLine(row.wishes, row.ending, names);
  const baseWhy = endingWhy(row.ending, row.box_score, row.sides, setup.strategy, setup.engine_version, names, dateNumberOf(setup), tip) ?? tip;
  // The alternate is the engine alone: no wishes are replayed. Said when they changed the ending that aired.
  const tippedAired = row.wishes?.engine !== undefined && row.wishes.engine !== row.ending;
  const altWhy =
    [
      endingWhy(alt.ending, alt.variables, alt.sides, varied.strategy, setup.engine_version, names, dateNumberOf(setup)),
      tippedAired ? "The alternate is the engine's own result, without the two sides' wishes, which tipped the ending that aired." : null,
    ]
      .filter(Boolean)
      .join(" ") || null;
  const result: SlidingDoorsResult = {
    change,
    what_changed: whatChanged(row, change, side),
    base: { ending: row.ending, box_score: row.box_score, ...(baseWhy ? { why: baseWhy } : {}) },
    alternate: { ending: alt.ending, box_score: alt.variables, ...(altWhy ? { why: altWhy } : {}) },
    note: `A what-if only: the date's real ending stays ${row.ending.replace("_", " ")} (set at booking, and nothing after changes it). The alternate shows what other numbers would have given; it isn't a lever.`,
  };
  const replay = deterministicEngine.decide(build(setup), seed, version);
  const record: DoorsRecord = {
    engine_version: version,
    base_ending: replay.ending,
    stored_ending: row.ending,
    alt_ending: alt.ending,
    alt_box_score: alt.variables,
    alt_sides: alt.sides.map((s) => ({
      wants_another: s.wants_another,
      satisfied: s.satisfied,
      agenda_met: s.agenda_met,
      dealbreaker_hit: tripped(s),
      want_met: s.want_met !== null,
      note_followed: s.note_followed,
    })),
    alt_trace: altTrace,
    faithful: replay.ending === (row.wishes?.engine ?? row.ending),
  };
  return { result, record };
}

/** What a run changed, on whose side (#2635: either side's owner can ask, and the change is made on the asker's side). */
function whatChanged(row: DoorRow, change: SlidingDoorChange, side: DoorSide): string {
  const [mine, theirs] = side === "a" ? [row.a_name, row.b_name] : [row.b_name, row.a_name];
  if (side === "b" && change === "long_game") {
    // The engine weighs the ending by the booking side's strategy, so on side b the long game changes how the whole date
    // is scored, not one side's play.
    return `The date was scored for long-term compatibility (the ending weighed on trust most), as if ${shortName(row.a_name)}'s side, which booked it and sets how its ending is weighed, had played the long game; ${shortName(row.b_name)}'s side stayed as it was. ${CHANGE_HOW[change]}`;
  }
  const doable = (change === "bolder" || change === "safer") && row.setup?.crossings?.[side === "a" ? "b" : "a"];
  return `${shortName(mine)}'s side was ${CHANGE_SAYS[change]}; ${shortName(theirs)}'s stayed as it was. ${CHANGE_HOW[change]}${doable ? ` It also changes how likely ${shortName(mine)} is to do the one thing ${shortName(theirs)} can't stand.` : ""}`;
}

/** Keeps one owner's Sliding Doors run (episode_variations); asking again counts, never duplicates. Best effort. */
async function saveDoors(db: Db, episodeId: string, change: SlidingDoorChange, r: DoorsRecord): Promise<void> {
  await db
    .query(
      `insert into episode_variations (varies_episode_id, variation, engine_version, base_ending, stored_ending, alt_ending,
                                       alt_box_score, alt_sides, alt_trace, faithful)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10)
       on conflict (varies_episode_id, variation) do update set requests = episode_variations.requests + 1`,
      [episodeId, change, r.engine_version, r.base_ending, r.stored_ending, r.alt_ending, JSON.stringify(r.alt_box_score), JSON.stringify(r.alt_sides), r.alt_trace ? JSON.stringify(r.alt_trace) : null, r.faithful],
    )
    .catch(() => {});
}

/** Why a Sliding Doors run was refused (#2635: an honest reason, not "episode not found" for a date that exists). */
export type SlidingDoorsRefusal = { status: 403 | 404 | 409; error: "episode_not_found" | "not_yours" | "not_ready"; message: string };

/**
 * Replays a date with exactly one input changed, reusing the stored seed so the only difference is the change (PRD
 * "Sliding doors"). No model call: the engine recomputes the outcome deterministically, so the two timelines are a
 * fair, reproducible comparison. For the owner of either character on the date (#2635: the guest on a two-agent own
 * date too), with the change made on the asker's own side. It isn't a privacy wall: the chaos replay below runs the
 * same replay for anyone who can see the date; it's kept to the owners because it's a question about their own date.
 */
export async function slidingDoorsFor(
  db: Db,
  episodeId: string,
  userId: string,
  change: SlidingDoorChange,
): Promise<{ ok: true; result: SlidingDoorsResult; side: DoorSide } | ({ ok: false } & SlidingDoorsRefusal)> {
  const row = (
    await db.query<DoorRow & { creator_id: string | null; partner_performer: string | null; a_owner: string | null; b_owner: string | null; visibility: string | null }>(
      `${DOORS_SELECT.replace("select e.id as episode_id,", "select e.creator_id, e.partner_performer, e.visibility, a.owner_id a_owner, b.owner_id b_owner, e.id as episode_id,")}
        where e.id = $1`,
      [episodeId],
    )
  ).rows[0];
  const notFound = { ok: false as const, status: 404 as const, error: "episode_not_found" as const, message: "No date with that id." };
  if (!row) return notFound;
  // The booking side first (as before #2635), then whichever character the asker owns.
  const side: DoorSide | null =
    row.creator_id === userId || row.a_owner === userId ? "a" : row.b_owner === userId || row.partner_performer === userId ? "b" : null;
  if (!side) {
    // A private date is its owners' alone (getEpisodeView): to anyone else it doesn't exist.
    if (row.visibility === "private") return notFound;
    return { ok: false, status: 403, error: "not_yours", message: "Only the characters' owners can replay this date (each replays their own side)." };
  }
  const doors = await replayDoors(db, row, change, side);
  if (!doors) return { ok: false, status: 409, error: "not_ready", message: "This date can't be replayed yet: it hasn't been decided (or it predates replays)." };
  // The booker's what-if is kept as a counterfactual (data plan Tier 1), as it always was. The guest's isn't: the
  // table holds one run per change and belongs to the booker's account. The chaos replay below never is: a watch
  // party polls it constantly, and it isn't anyone's question about their own date.
  if (side === "a" && row.creator_id === userId) await saveDoors(db, row.episode_id, change, doors.record);
  return { ok: true, result: doors.result, side };
}

/** slidingDoorsFor's result alone, or null when it was refused. */
export async function slidingDoors(db: Db, episodeId: string, userId: string, change: SlidingDoorChange): Promise<SlidingDoorsResult | null> {
  const r = await slidingDoorsFor(db, episodeId, userId, change);
  return r.ok ? r.result : null;
}

/**
 * The chaos button's "chaos timeline" (lib/watch.ts): the same deterministic one-thing-changed replay, but
 * NOT owner-gated — it's a public, clearly-non-canon "what if the audience's curveball had hit" for a watch
 * party. Predictions still resolve on the canonical ending (row.ending / base), so this changes nothing real.
 */
export async function chaosReplay(db: Db, episodeId: string, change: SlidingDoorChange): Promise<SlidingDoorsResult | null> {
  const row = (await db.query<DoorRow>(`${DOORS_SELECT} where e.id = $1`, [episodeId])).rows[0];
  return row ? computeDoors(db, row, change) : null;
}

/**
 * Remembers that a pair dated: recomputes their edge in the relationship graph from all their dates
 * (lib/relationships.ts), which feeds the next date's engine run and the couple's page. Idempotent.
 */
export async function rememberDate(db: Db, aId: string, bId: string): Promise<void> {
  const [lo, hi] = pairKey(aId, bId);
  const rel = await refreshRelationship(db, aId, bId);
  // 2.7.0 sent exclusive_soon here, when the date that made a couple Sparks was written, which ran ahead of its airing
  // (the 2026-10-22-0610 run). 2.9.0: it goes out when that date airs (lib/relationship-events.ts), once; here only for a
  // private date, which never airs and whose owners see its ending now (lib/partners.ts warnWhenSparksOut).
  await warnWhenSparksOut(db, lo, hi, rel).catch(() => 0);
}
