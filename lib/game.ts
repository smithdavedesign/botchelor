import { tippedSql } from "./tipped";
import type { WritingStyle } from "./narration";
import { pgFlags, pgPublic, type PgField } from "./pg-public";
import { endingWhy } from "./why";
import type { StoredWishes } from "./wishes";
import { tipLine } from "./choices";
import { innerForViewer, type SeeAgain, type StoredInner } from "./inner-life";
import { tripped, type CharacterSheet, type Crossings, type DateHistory, type EngineVersion, type SideOutcome, type SoulSignals, type VariableArc } from "./engine";
import { approvedPortraitSelect, portraitForSql, portraitPathSql } from "./portrait-sql";
import { filmedSql, knownToSql, offShowSql, unsaidOf, type Unsaid } from "./brought";
import type { Db } from "./db";
import { publicExtras, type CharacterExtras } from "./extras";
import { isHouseBotSql } from "./house-bots";
import { matchmakerHitSql } from "./mechanics";
import { dateNumberSql } from "./date-number";
import { sentenceCase } from "./sentence-case";
import { tellingCue } from "./quality";
import {
  agendaLabel,
  dateNumberOf,
  ENDING_DETAIL_LABELS,
  endingDetailOf,
  ENDING_LABELS,
  type EndingDetail,
  ENDINGS,
  POINTS_PER_CORRECT_PICK,
  POINTS_PER_DEALBREAKER_PICK,
  POINTS_PER_DRAMA_PICK,
  UPSET_DRAMA_MULTIPLIER,
  POINTS_PER_MATCHMAKER,
  POINTS_PER_ARC,
  POINTS_PER_BACKING,
  POINTS_PER_RATING_RECEIVED,
  pointsFor,
  predictionPoints,
  producerLabel,
  REPORT_HIDE_THRESHOLD,
  type AgendaId,
  type Autonomy,
  type DateVariable,
  type DramaAnswer,
  type DramaQuestion,
  type Ending,
  type GameBudget,
  type ProducerId,
  type Strategy,
} from "./rules";
import type { AgreedPlan } from "./plans";
import { fillPremise, rolesLine, type DateRoleplay } from "./roleplays";
import type { PlaceId } from "./venues";
import { placesOf } from "./moves";
import type { Turn } from "./conversation";
import type { AfterglowLine, AfterglowVerdict } from "./afterglow";
import { isDefaultFormat, type FormatId } from "./formats";
import { featurableFlag, featurableSql, storyPassedSql } from "./story-check-gate";
import { shotsJsonSql, shotUrlsOf } from "./show-shots-sql";
import type { ShotUrls } from "./show-shots-shared";
import { filmedAs, type FilmedAs } from "./filmed-as";
import { soundsOf } from "./voice-side";

// The rules moved to lib/rules.ts (client-safe); M1 code and tests import them from here.
export { ENDING_LABELS, ENDINGS, POINTS_PER_CORRECT_PICK, pointsFor, type Ending };

export const FEED_LIMIT = 30;
const ANONYMOUS_CREATOR = "Anonymous creator";

export type CharacterRef = {
  id: string;
  name: string;
  house: boolean;
  hue: number | null;
  /** Their approved generated (BYOK) portrait's path, /api/assets/<id> (lib/assets.ts portraitPathSql), or null. */
  portrait: string | null;
  /** A realistic headshot that wins over every other face (After Dark: the face the viewer keeps for them), or none. */
  photo?: string | null;
  /** The show kit's faces (lib/show-shots.ts): the expressions and moments drawn of them so far, or none. */
  shots?: ShotUrls | null;
  /** The cut-out figure they stand as on the date theater's stage (lib/cutout.ts stageFigure), when the page loaded one. */
  figure?: string | null;
  /** Made by an AI agent over MCP rather than by a person on the website (characters.created_via); never a house-run bot's (#2684). */
  agent?: boolean;
  /** #2684: made and played by a house-run bot, one of the show's own scripts (lib/house-bots.ts), not another agent. */
  house_bot?: boolean;
  /** Private to someone other than the viewer (characters.visibility): its name is shown, never linked (app/CharacterName.tsx). */
  private?: boolean;
  /** How they're referred to (the sheet's public field): the daily clip picks a voice by it (scripts/clips/voice.mjs). */
  pronouns?: string | null;
  /** The kind of voice they're read aloud in when their pronouns don't say it (lib/voice-side.ts: their looks). */
  sounds?: "she" | "he";
  /**
   * Who it's credited to: its owner's creator name (lib/showcase.ts creator_profiles, opt-in, public, not hidden), the
   * same credit its own page shows (#1699). Present only on an aired public date with a public character, so the clips
   * made from it can keep the casting invite's promise of credit on Botchelor's socials (scripts/clips/post-kit.mjs,
   * episode-cut.mjs). It is a public persona, not the person: their profile name still needs every owner's consent.
   */
  credit?: { handle: string; name: string };
  /**
   * Who they were when this date was filmed, when their name or pronouns have changed since (lib/filmed-as.ts): the
   * lines keep the old ones, and the page says so. Only where the viewer reads the lines.
   */
  filmed_as?: FilmedAs;
};
export type CreatorRef = { character_id: string; name: string };

/** The per-date settings the owner chose (PRD budget & autonomy). Stored as episodes.setup (jsonb). */
/** How a date came about (DateSetup.met_via). */
export const MET_VIA = ["blind", "match", "proposal", "chosen", "second_date", "own_date", "show", "step_in", "casting", "introduced"] as const;
export type MetVia = (typeof MET_VIA)[number];

export type DateSetup = {
  autonomy: Autonomy;
  strategy: Strategy;
  agenda_a: AgendaId;
  agenda_b: AgendaId;
  game_budget_a: GameBudget;
  game_budget_b: GameBudget;
  /** The AI producer's situation for act 2 (PRD "the AI producer"). Dealt by seed when the date is built. */
  producer: ProducerId;
  /**
   * Where the date happened: dealt by seed from the venue library (lib/venues.ts), or the place the two agreed to by
   * text (`agreed_plan`), which can be one of their homes or a place the library has no set for yet ("elsewhere@the
   * observatory"). Optional: episodes written before the library existed have no venue, and `venue()` falls back for them.
   */
  /** They carried an After Dark memory into this date (lib/adult/memory.ts); only its PG note, never the scene. */
  after_dark?: boolean;
  /**
   * The early verdict (lib/jobs.ts onOutcome): the job set this, with the ending beside it, once the characters' own
   * answers weighed in and before the recap was written. While the date is still 'generating', the booked ending on the
   * row is only the engine's first word (engine v5 can move it); this says the one there now will stand. Stays set once
   * the date is ready, where every ending is final.
   */
  ending_final?: boolean;
  /**
   * A people line of this private date came from its host's own "only you" rows (lib/social/people-lines.ts; the job
   * sets it). Such a date stays private: the visibility route won't make it public or unlisted.
   */
  people_only_you?: boolean;
  venue?: PlaceId;
  /**
   * The venues the dealer stepped past: where either person's character had its last dates (lib/venues.ts
   * pickVenueAvoiding). Snapshotted when the date is booked, so the worker that writes it deals the same venue.
   */
  avoid_venues?: PlaceId[];
  /**
   * The show format (lib/formats.ts): a cosmetic narrative wrapper chosen by the owner. Optional:
   * episodes made before formats existed have none and read as the classic blind date. Never the engine.
   */
  format?: FormatId;
  /**
   * How the date is written (lib/narration.ts): "narrated" wraps each line in prose once it's written. Set when it's booked,
   * from the booker's style (lib/writing-style.ts styleFor: the Companion Plan's, and admins'); absent is the script.
   */
  style?: WritingStyle;
  /** meet_the_parents: a real house regular's name to play the chaperone (lib/simulation.ts). Flavour only. */
  chaperone?: string;
  /**
   * meet_the_parents on a lead season's hometowns date (lib/hometowns.ts): the suitor's own family, as one line ("Paco,
   * Inés's grandfather, from Seville"), in the chaperone's place. Flavour only.
   */
  home_guest?: string;
  /** ex_returns: a real past partner's name from the relationship graph, when there is one. Flavour only. */
  ex?: string;
  /**
   * A double date (lib/group-dates.ts): the other couple at the table, as one line both actors see
   * ("Also at your table tonight: …"). Snapshotted so the worker rebuilds the same night. Flavour only, never the engine.
   */
  table?: string;
  /**
   * M14 part 2: the EXACT effective engine signals this date ran on, snapshotted per side (base soul/image
   * signals plus the learned memory drift). Stored so a Sliding Doors / chaos replay reproduces the date even
   * after the character's memory has since drifted. Optional: episodes built before the snapshot have none,
   * and the replay falls back to deriving signals from the soul (lib/simulation.ts computeDoors).
   */
  signals_a?: SoulSignals;
  signals_b?: SoulSignals;
  /**
   * The two character sheets exactly as they were when the date was decided (the engine reads traits, bio, want,
   * dealbreaker and appearance). Characters are editable, so replays use these instead of today's sheet.
   * Private like the rest of the setup (it holds dealbreakers): never sent to a viewer. Optional: older episodes
   * have none and replay against the current sheet.
   */
  sheet_a?: CharacterSheet;
  sheet_b?: CharacterSheet;
  /**
   * Which engine calibration decided this date (lib/engine.ts EngineVersion). Replays and the async worker's
   * re-decide use the same version, so a date always reproduces. Absent on dates decided before versioning: v1.
   */
  engine_version?: EngineVersion;
  /**
   * Engine v8: whose dealbreaker the other could have done that night (lib/crossings.ts), worked out when it was booked, so
   * a replay or the worker decides the same date. Absent on a date nobody could, an agent's own date and a stepped-in one.
   */
  crossings?: Crossings;
  /**
   * The pair's history exactly as the engine read it (lib/relationships.ts engineHistory), so a replay or the
   * async worker re-decides on the same relationship even after the pair has dated again since. Absent on dates
   * built before the snapshot (and on first dates).
   */
  history?: DateHistory;
  /** A second date: the date whose morning-after plan this is, and the plan itself (their texts). Flavour only. */
  followup_of?: string;
  plan?: string[];
  /**
   * The plan the two agreed to by text that this date is (lib/plans.ts), snapshotted when it's booked: a rebuild (the
   * worker, an agent's next step) never reads the texts again, so a text sent mid-date can't change tonight. Flavour only.
   */
  agreed_plan?: AgreedPlan;
  /**
   * The date can move when both characters agree (lib/moves.ts), set when it's booked. Absent on dates from before
   * moves, so an agent's date already being played keeps its length and prompts when this ships.
   */
  moves?: boolean;
  /**
   * On a date an agent performs (lib/own-date.ts): the line count at which a side said "done" in the goodbye stretch,
   * so the date ends there (#491), as the show's model's dates do (lib/conversation.ts).
   */
  end_by?: number;
  /**
   * On a date agents perform: how many lines were in when the show's model first took a side (a quiet agent's side, a
   * hand-over or autoplay), so the finished date can say which lines were the show's (lib/own-date.ts dateLines; the
   * 2026-10-21-2300 run: "I never learned whether the show took over a turn").
   */
  show_from_line?: number;
  /** Which date this is in the couple's run (2 for the second date, 3 for the third...). Set when one is booked. */
  date_number?: number;
  /**
   * How this date came about (data plan Tier 2), set when it's booked: a blind date, a swipe match, a proposal, a
   * partner picked by name, a second date from a morning-after plan, a date agents perform, or a show room. Absent on
   * dates booked before 2026-10-22. Server-side only: no public view carries it.
   */
  met_via?: MetVia;
  /**
   * A show date set up through a friend of both (`met_via` "introduced", lib/social/introductions.ts): that friend's
   * character id. Server-side, like met_via.
   */
  introduced_by?: string;
  /** Each owner's standing nudge about the other, as booked (lib/between-dates.ts). Private, flavour only. */
  nudge_a?: string;
  nudge_b?: string;
  /**
   * The roleplay the date plays (lib/roleplays.ts), as agreed before it was booked: by both owners, or at once by the
   * show's own side or a booker's own two. Snapshotted, so a rebuild (the worker, an agent's next step) plays the same
   * one, and a used agreement is the one a date's snapshot names (lib/date-roleplays.ts). Framing only, never the engine.
   */
  roleplay?: DateRoleplay;
  /** Step into the date (lib/step-in.ts): a person plays side a, the show's model side b. Server-side only. */
  step_in?: StepInSetup;
  /**
   * An overnight date (lib/overnight.ts), marked once it's booked. Display only: when the engine ends it in another
   * date, the ending is told as leaving together (lib/overnight-shared.ts). No prompt and no engine reads it.
   */
  overnight?: boolean;
};

/**
 * A step-in date's own bookkeeping (lib/step-in.ts): how the person came (one of their characters, or as themselves), how
 * the date was paid for, a crisis pause, and what the show's side has cost so far (model tokens, never words).
 */
export type StepInSetup = {
  mode: "own" | "you";
  /** "guest": someone without an account, one of their few (lib/step-in.ts STEP_IN_GUEST_DATES). */
  charge: "admin" | "daily_free" | "free" | "pack" | "guest";
  /** The person's lines tripped the self-harm check: the date waits until they choose to go on (lib/crisis.ts). */
  paused?: boolean;
  cost?: { calls: number; input_tokens: number; output_tokens: number; cost_usd: number };
  /** How they played, in the cast member's eyes (lib/step-in-play.ts): kept before the ending settles, so it moves it once. */
  play?: import("./step-in-play").StepInPlay;
  /** The coach's notes, once the person asked for them (lib/step-in-coach.ts), and how many asks this date has had. */
  coach?: import("./step-in-shared").StepInCoach;
  coach_tries?: number;
};

export type BoxScore = Record<DateVariable, VariableArc>;

/** M10: an episode is 'generating' while the background worker fills it in, then 'ready'. A terminal
 *  failure deletes the episode (nothing stored, date refunded), so only these two statuses persist. */
export type EpisodeStatus = "generating" | "ready";

export type StoredEpisode = {
  id: string;
  characters: [CharacterRef, CharacterRef];
  /** The episode's display title, written once at air time (lib/episode-title.ts); null before, and for old episodes. */
  title?: string | null;
  /** When the finale aired, for the episode code ("S1 · Night 14" on the title card). */
  aired_at?: Date | string | null;
  setting: string;
  goals: string[];
  scenes: string[];
  twist: string;
  finale: string;
  ending: Ending;
  drama_question: DramaQuestion | null;
  drama_answer: DramaAnswer | null;
  revealed: boolean;
  best_line: string | null;
  box_score: BoxScore | null;
  confessionals: [string, string] | null;
  sides: [SideOutcome, SideOutcome] | null;
  setup: DateSetup | null;
  /** M9: the turn-by-turn conversation. Empty for pre-M9 episodes or when it couldn't be produced. */
  transcript: Turn[];
  /** J1: only the start of it was kept (the conversation failed partway); the backfill finishes it (lib/backfill.ts). */
  transcript_partial?: boolean;
  /** M11: the private morning-after text thread (lib/afterglow.ts). Owners only; empty when not produced. */
  afterglow: AfterglowLine[];
  status: EpisodeStatus;
  /** How the two sides' private wishes counted (lib/wishes.ts). Never shown; only a tip is told, beside the ending. */
  wishes?: StoredWishes | null;
  /** Which date it is for the couple, as read (lib/date-number.ts): the stored number, or computed for an older date. */
  date_number?: number | null;
  /** Living dates (lib/inner-life.ts): each line's private feeling, thought and note, and each side's own answer. */
  inner_life?: StoredInner | null;
  /** More endings (lib/ending-detail.ts): which kind of its ending it was, or null for the plain one. */
  ending_detail?: string | null;
};

export type EpisodeJson = {
  id: string;
  share_path: string;
  /** Always true: every episode is written by the showrunner model. */
  ai_generated: true;
  /** M10: 'generating' until the background worker finishes; the page polls while it is. */
  status: EpisodeStatus;
  characters: [CharacterRef, CharacterRef];
  setting: string;
  goals: { character_id: string; goal: string }[];
  drama_question: DramaQuestion | null;
  revealed: boolean;
  /** The episode's display title ("The Fountain Incident"), written once at air time (lib/episode-title.ts). */
  title?: string;
  /** When the finale aired (ISO), for the episode code ("S1 · Night 14"). Absent until it airs. */
  aired_at?: string;
  /** Where the date happened (lib/venues.ts). Not a secret: it is the teaser's location, shown from the start. */
  /** This date carried an After Dark memory (the page shows 🌙 only to someone After Dark is open to). */
  after_dark?: boolean;
  venue?: PlaceId;
  /**
   * #1363 (the 2026-11-08-0610 run: a date labelled "An ice rink, and neither can skate" whose story was a harbour wall and
   * a cocoa stand): every place a date that moved was at, in order (venue first), wherever its lines are shown. A move is
   * part of the story, so it's never in the teaser view. Absent when the date stayed put.
   */
  places?: PlaceId[];
  /** The show format (lib/formats.ts). Not a secret: it is the episode's billing, shown from the start. Classic omitted. */
  format?: FormatId;
  /** The roleplay both sides agreed to (lib/date-roleplays.ts), in their names: billing too, shown from the start. */
  roleplay?: { id: string; title: string; icon: string; premise: string; roles: string | null };
  /** A second date: the first date it follows (lib/second-date.ts). Shown as a badge; not a spoiler. */
  followup_of?: string;
  /**
   * Which date this is for the couple (2, 3, ...) when they've dated before: every follow-up (older ones without it are
   * second dates), and a rematch, counted from their public dates (lib/date-number.ts). Absent on a first date.
   */
  date_number?: number;
  // Only present for the creators, or for everyone once the finale has aired.
  scenes?: string[];
  /** The turn-by-turn date "footage" (M9). A spoiler (it reaches the ending), so gated like `scenes`. */
  transcript?: Turn[];
  /** #1146: a finished date with no lines (its conversation failed); transcript_note says why. */
  transcript_missing?: true;
  /** J1: a finished date with only its first lines (its conversation failed partway); transcript_note says why. */
  transcript_partial?: true;
  transcript_note?: string;
  twist?: string;
  finale?: string;
  ending?: Ending;
  /**
   * A date still 'generating', seen by its creator: `ending` is decided and will stand (the early verdict, lib/jobs.ts).
   * Without it, a generating date's `ending` is only the booking's first word, which the characters' answers can still move.
   */
  ending_final?: true;
  /** More endings: which kind of `ending` it was (lib/rules.ts ENDING_DETAILS), with its label, once the ending is shown. */
  ending_detail?: EndingDetail;
  ending_detail_label?: string;
  drama_answer?: DramaAnswer | null;
  best_line?: string;
  box_score?: BoxScore;
  /** One line on why it ended this way (lib/why.ts), once the ending is shown. */
  why?: string;
  /** On a repeat date: which box-score numbers carried over and which started fresh. */
  box_score_note?: string;
  /** The secret agendas, revealed only once the finale airs (or always to the creators). */
  agendas?: { character_id: string; agenda: string }[];
  /** The AI producer's act-2 situation, revealed with the agendas. */
  producer?: string;
  /** Approved confessionals: to the creators always, to spectators only after the finale airs. */
  confessionals?: { character_id: string; line: string }[];
  /**
   * The diary cam (docs/ideas.md "Bringing viewers back", idea 7): each side's confessional as a to-camera take, to
   * everyone, once the finale has aired. A house character's is the show's own, so it's always there; a person's
   * character's only when the host shared the confessionals (the PRD's approval). Never before the ending is out.
   */
  diary?: { character_id: string; line: string }[];
  /**
   * Living dates (lib/inner-life.ts innerForViewer): each line's private thought, aligned with `transcript`, with the
   * lines this viewer gets (its creator's from the first line; null where there was none, or the side's are kept
   * private: the diary cam's rule, plus the viewer's own side), and, once it has aired and never before, each side's own
   * answer to "see them again?" (its reason under the same rule).
   */
  inner?: { thoughts: (string | null)[]; choices: { character_id: string; see_again: SeeAgain; reason: string | null }[] };
  // Only present once every creator of the episode has consented (POST /api/reveal).
  creators?: CreatorRef[];
};

/** The owner's private debrief of their own AI's date (PRD core feature 1). Owner-only, one-way. */
export type Debrief = {
  wants_another: boolean;
  agenda_met: boolean;
  satisfied: boolean;
  /** What made it uncomfortable: the other's cue that tripped the dealbreaker, or the dealbreaker itself when the other did it (engine v8); else null. */
  uncomfortable: string | null;
  /** What it liked: the other character's cue that met the want, or null (none, or one too slight to say: lib/quality.ts tellingCue). */
  liked: string | null;
  note_followed: boolean | null;
  agenda: string;
};

export type EpisodeView = EpisodeJson & {
  /** The viewer owns one of the two characters. */
  is_creator: boolean;
  /** The viewer asked for this date, so they air the finale. */
  is_host: boolean;
  /** public (in the feed), unlisted (link only), or private (creator only). */
  visibility: "public" | "private" | "unlisted";
  /** Reported by enough distinct people: out of the feed, and only its creators can open it. */
  hidden: boolean;
  /** The viewer blocked this episode's creator(s) from this episode. Per episode, so it links nothing. */
  blocked: boolean;
  my_pick: Ending | null;
  my_drama_pick: DramaAnswer | null;
  my_points: number | null;
  /** Whether the host has shared the confessionals with viewers (meaningful to the host). */
  confessionals_shared: boolean;
  /** The owner's private debrief of their own AI (the side they own). Owner-only. */
  debrief?: Debrief;
  /** Creators only: where the mutual identity reveal stands. */
  identity?: { consented: boolean; consents: number; needed: number };
  /**
   * The story check (lib/story-check.ts) found this date's lines and recap disagree with how it ended (or had to mend
   * its finale): it is never featured (the home excerpt, the 18+ gate, the home clip, the daily clip). Only ever false,
   * and absent otherwise: never the verdict or its reason, which are the admin's.
   */
  featurable?: false;
  /** One table of a group night (a double date or a mixer): the episode page links the rest. */
  double?: boolean;
  /** Which group night: a double date (two couples at one table) or a mixer (a room of singles, one pairing each). */
  group_kind?: "double" | "mixer";
  /**
   * M11 afterglow: the morning-after texts and whether the interest was mutual, for the characters' owners
   * only (never a spectator), as soon as the thread exists. No owner has to agree first (David, 2026-10-16).
   * `revealed` is always true; kept so older agent clients reading it still work.
   */
  afterglow?: {
    revealed: true;
    thread: AfterglowLine[];
    verdict?: AfterglowVerdict;
  };
  /** #2896: the morning after is written but held until the date airs (as in the text thread, lib/text-chain.ts). */
  afterglow_held?: { count: number; note: string };
};

type EpisodeJsonOpts = {
  full: boolean;
  showConfessionals: boolean;
  creators?: CreatorRef[];
  /** Which sides' confessionals may be a public diary cam once it airs: [a, b] (see EpisodeJson.diary). */
  diarySides?: [boolean, boolean];
  /** Which sides' thoughts and reasons may show once it airs (the diary cam's rule, plus the viewer's own sides). */
  innerSides?: [boolean, boolean];
  /** #469: both characters are the viewer's, so the cue that tripped a dealbreaker can be said (never across owners). */
  dealbreakers?: [string | null, string | null];
  /**
   * #2879 (the 2026-12-09-2239 run: an own date's recap goals were public before it aired): a recap written after the last
   * line knows the ending, so until it airs only its creators read its goals.
   */
  hideGoals?: boolean;
};

export function toEpisodeJson(ep: StoredEpisode, opts: EpisodeJsonOpts): EpisodeJson {
  const [a, b] = ep.characters;
  const json: EpisodeJson = {
    id: ep.id,
    share_path: `/episodes/${ep.id}`,
    ai_generated: true,
    status: ep.status,
    characters: ep.characters,
    setting: ep.setting,
    goals: [
      { character_id: a.id, goal: opts.hideGoals ? "" : ep.goals[0] },
      { character_id: b.id, goal: opts.hideGoals ? "" : ep.goals[1] },
    ],
    drama_question: ep.drama_question,
    revealed: ep.revealed,
  };
  if (ep.title) json.title = ep.title;
  if (ep.aired_at) json.aired_at = new Date(ep.aired_at).toISOString();
  if (ep.setup?.venue) json.venue = ep.setup.venue;
  if (ep.setup?.after_dark) json.after_dark = true;
  // The format is the episode's billing (shown from the start), not a spoiler. Classic is the default, so
  // it needs no badge; only a chosen non-classic format is surfaced.
  if (ep.setup?.format && !isDefaultFormat(ep.setup.format)) json.format = ep.setup.format;
  const rp = ep.setup?.roleplay;
  if (rp) json.roleplay = { id: rp.id, title: rp.title, icon: rp.icon, premise: fillPremise(rp, ep.characters), roles: rolesLine(rp, ep.characters) };
  if (ep.setup?.followup_of) {
    json.followup_of = ep.setup.followup_of;
    json.date_number = ep.setup.date_number ?? 2;
  }
  // A rematch's number too (stored at booking, or read for an older one), so its ending names the right date.
  const number = ep.date_number ?? dateNumberOf(ep.setup);
  if (number && number > 1) json.date_number = number;
  if (opts.full) {
    json.scenes = ep.scenes;
    // A date still being written shows its lines without interest: a side's last one can stand in for its private wish
    // (lib/wishes.ts), and on a two-agent date both agents see this view before the ending.
    if (ep.transcript.length) {
      json.transcript = ep.status === "generating" ? ep.transcript.map(({ interest: _private, ...line }) => line as Turn) : ep.transcript;
      const places = ep.setup?.venue ? placesOf(ep.transcript, ep.setup.venue) : [];
      if (places.length > 1) json.places = places;
      if (ep.status === "ready" && ep.transcript_partial) {
        json.transcript_partial = true;
        json.transcript_note = "Its last lines didn't come out when it was written, so it stops early for now. The rest is written in later from the same outcome, so the ending and the score stay as they are.";
      }
    }
    // #1146: a finished date whose line-by-line conversation failed (its acts, best line and box score came out) says
    // so instead of leaving the key out; the daily job writes the lines in later, from the stored outcome (lib/backfill.ts).
    else if (ep.status === "ready") {
      json.transcript = [];
      json.transcript_missing = true;
      json.transcript_note = "Its lines didn't come out when it was written; the acts (scenes), best line and box score did. They're written in later from the same outcome, so the ending and the score stay as they are.";
    }
    json.twist = ep.twist;
    json.finale = ep.finale;
    json.ending = ep.ending;
    // The early verdict: only the creator reads a generating date in full, so only they learn the ending stands early.
    if (ep.status === "generating" && ep.setup?.ending_final === true) json.ending_final = true;
    const kind = endingDetailOf(ep.ending_detail, ep.ending);
    if (kind) {
      json.ending_detail = kind;
      json.ending_detail_label = ENDING_DETAIL_LABELS[kind];
    }
    json.drama_answer = ep.drama_answer;
    if (ep.best_line) json.best_line = ep.best_line;
    if (ep.box_score) json.box_score = ep.box_score;
    // When the two sides' wishes tipped the ending, the numbers alone don't explain it: say so (never which way a lone wish went).
    // Under engine v5 the two answers are said as they were (lib/choices.ts), when they moved it.
    const tipped = tipLine(ep.wishes, ep.ending, [a.name, b.name]);
    const why = endingWhy(ep.ending, ep.box_score, ep.sides, ep.setup?.strategy, ep.setup?.engine_version, [a.name, b.name], number, tipped) ?? tipped;
    // #469: on a date between a viewer's own two characters, which cue tripped which dealbreaker (the debrief the
    // engine keeps for exactly this); never shown when another owner's character is on the date.
    const cues = opts.dealbreakers && ep.sides
      ? ep.sides.flatMap((s, i) =>
          !tripped(s) || !opts.dealbreakers![i]
            ? []
            : s.crossed
              ? [`${[a, b][i].name}'s dealbreaker is "${opts.dealbreakers![i]}", and ${[a, b][1 - i].name} did it on this date.`]
              : [`${[a, b][i].name}'s dealbreaker "${opts.dealbreakers![i]}" was tripped by ${[a, b][1 - i].name}'s "${s.dealbreaker_hit}".`],
        )
      : [];
    if (why || cues.length) json.why = [why, ...cues].filter(Boolean).join(" ");
    // Run 2 asked why attraction reset on a second date while chemistry carried over: it's by design, so say so.
    if (ep.box_score && ep.setup?.followup_of) {
      json.box_score_note = "Chemistry and trust carry over from their last date; attraction and awkwardness start fresh each date.";
    }
    if (ep.setup) {
      json.agendas = [
        { character_id: a.id, agenda: agendaLabel(ep.setup.agenda_a) },
        { character_id: b.id, agenda: agendaLabel(ep.setup.agenda_b) },
      ];
      json.producer = producerLabel(ep.setup.producer);
    }
  }
  if (opts.showConfessionals && ep.confessionals) {
    json.confessionals = [
      { character_id: a.id, line: ep.confessionals[0] },
      { character_id: b.id, line: ep.confessionals[1] },
    ];
  }
  if (ep.revealed && ep.confessionals && opts.diarySides) {
    const diary = [a, b]
      .map((c, i) => ({ character_id: c.id, line: ep.confessionals![i]?.trim() ?? "" }))
      .filter((d, i) => opts.diarySides![i] && d.line);
    if (diary.length) json.diary = diary;
  }
  // Living dates: each line's thought with the lines (a full view is the lines this viewer gets: its creator's from the
  // first line, as it's filmed), and the see-again answers only once it has aired (lib/inner-life.ts innerForViewer).
  if (opts.full && ep.inner_life) {
    const seen = innerForViewer(ep.inner_life, ep.revealed, opts.innerSides ?? opts.diarySides ?? [false, false], ep.transcript, true);
    if (seen) json.inner = { thoughts: seen.thoughts, choices: seen.choices.map((c) => ({ character_id: (c.side === "a" ? a : b).id, see_again: c.see_again, reason: c.reason })) };
  }
  if (opts.creators) json.creators = opts.creators;
  return json;
}

type EpisodeRow = {
  grouped: boolean;
  group_kind: string | null;
  id: string;
  title: string | null;
  aired_at: Date | string | null;
  setting: string;
  goals: string[];
  scenes: string[];
  twist: string;
  finale: string;
  ending: Ending;
  drama_question: DramaQuestion | null;
  drama_answer: DramaAnswer | null;
  revealed: boolean;
  best_line: string | null;
  box_score: BoxScore | null;
  confessionals: [string, string] | null;
  confessionals_shared: boolean;
  sides: [SideOutcome, SideOutcome] | null;
  setup: DateSetup | null;
  transcript: Turn[];
  transcript_partial: boolean;
  afterglow: AfterglowLine[];
  status: EpisodeStatus;
  wishes: StoredWishes | null;
  inner_life: StoredInner | null;
  ending_detail: string | null;
  /** #2879: a date agents performed, whose recap (goals included) was written after its last line, with the ending known. */
  agent_recap: boolean | null;
  a_id: string;
  a_name: string;
  a_house: boolean;
  a_hue: number | null;
  a_pronouns?: string | null;
  /** For the voice their lines are read in when their pronouns don't say (lib/voice-side.ts). */
  a_look_gender?: string | null;
  a_appearance?: string | null;
  a_portrait: string | null;
  a_agent: boolean;
  a_house_bot?: boolean;
  a_private: boolean;
  a_credit_handle?: string | null;
  a_credit_name?: string | null;
  b_id: string;
  b_name: string;
  b_house: boolean;
  b_hue: number | null;
  b_pronouns?: string | null;
  /** For the voice their lines are read in when their pronouns don't say (lib/voice-side.ts). */
  b_look_gender?: string | null;
  b_appearance?: string | null;
  b_portrait: string | null;
  b_agent: boolean;
  b_house_bot?: boolean;
  b_private: boolean;
  b_credit_handle?: string | null;
  b_credit_name?: string | null;
  is_creator: boolean;
  is_host: boolean;
  /** Both characters are the viewer's (#469). */
  owns_both: boolean;
  visibility: "public" | "private" | "unlisted";
  my_side: 0 | 1 | null;
  hidden: boolean;
  consents: number;
  needed: number;
  a_creator_name: string | null;
  b_creator_name: string | null;
  my_pick: Ending | null;
  my_drama_pick: DramaAnswer | null;
  my_tipped: boolean;
  my_consent: boolean;
  blocked: boolean;
  /** Which date it is for the couple (lib/date-number.ts dateNumberSql), or null for a first date. */
  date_number: number | null;
  /** The story check's verdict (lib/story-check.ts), or null while unchecked. Read here, never sent: see featurable. */
  story_verdict: string | null;
  /** Whether the story check repaired the date's finale (also kept off the featured places by default). */
  story_repaired: boolean | null;
};

/**
 * Everything one viewer may know about episodes, in one statement. $1 is the viewer (or null) and
 * $2 the report threshold. User ids never leave SQL: creator roles come back as booleans, and the
 * creators' display names are only joined once every creator has consented, so no later code can
 * leak them early. The private soul and the note are never selected here.
 */
const EPISODE_SELECT = `
select e.id, e.setting, e.goals, e.scenes, e.twist, e.finale, e.ending, e.drama_question, e.drama_answer,
       e.revealed_at is not null as revealed, e.title, e.revealed_at as aired_at,
       e.best_line, e.box_score, e.confessionals, e.confessionals_shared, e.sides, e.setup, e.transcript, e.afterglow, e.status, e.wishes, e.inner_life, e.ending_detail,
       coalesce((e.generated_with->>'transcript_partial')::boolean, false) as transcript_partial,
       e.performed_by = 'agent' as agent_recap,
       a.id as a_id, ${filmedSql("a", "name", "$1::text")} as a_name, a.is_house as a_house, a.avatar_hue as a_hue, ${filmedSql("a", "pronouns", "$1::text")} as a_pronouns, a.extras #>> '{looks,gender}' as a_look_gender, a.appearance as a_appearance, ${portraitForSql("a", "$1::text")} as a_portrait, a.created_via = 'mcp' and not ${isHouseBotSql("a.owner_id")} as a_agent, ${isHouseBotSql("a.owner_id")} and a.created_via = 'mcp' as a_house_bot,
       (a.visibility = 'private' and a.owner_id is distinct from $1::text) as a_private,
       b.id as b_id, ${filmedSql("b", "name", "$1::text")} as b_name, b.is_house as b_house, b.avatar_hue as b_hue, ${filmedSql("b", "pronouns", "$1::text")} as b_pronouns, b.extras #>> '{looks,gender}' as b_look_gender, b.appearance as b_appearance, ${portraitForSql("b", "$1::text")} as b_portrait, b.created_via = 'mcp' and not ${isHouseBotSql("b.owner_id")} as b_agent, ${isHouseBotSql("b.owner_id")} and b.created_via = 'mcp' as b_house_bot,
       (b.visibility = 'private' and b.owner_id is distinct from $1::text) as b_private,
       cra.handle as a_credit_handle, cra.display_name as a_credit_name, crb.handle as b_credit_handle, crb.display_name as b_credit_name,
       coalesce($1::text in (a.owner_id, b.owner_id), false) as is_creator,
       coalesce(e.creator_id = $1::text, false) as is_host,
       coalesce($1::text = a.owner_id and $1::text = b.owner_id, false) as owns_both,
       e.visibility,
       case when a.owner_id = $1::text then 0 when b.owner_id = $1::text then 1 else null end as my_side,
       rep.n >= $2::int as hidden,
       cons.n as consents, need.n as needed,
       pa.name as a_creator_name, pb.name as b_creator_name,
       p.pick as my_pick, p.drama_pick as my_drama_pick, coalesce(${tippedSql()}, false) as my_tipped,
       exists (select 1 from identity_consents mc where mc.episode_id = e.id and mc.user_id = $1::text) as my_consent,
       exists (select 1 from blocks bl where bl.blocker_id = $1::text and bl.via_episode_id = e.id) as blocked,
       ${dateNumberSql("e")} as date_number,
       e.group_id is not null as grouped,
       (select gn.kind from group_nights gn where gn.id = e.group_id) as group_kind,
       stc.verdict as story_verdict, stc.repaired as story_repaired
  from episodes e
  join characters a on a.id = e.character_a
  join characters b on b.id = e.character_b
  left join story_checks stc on stc.episode_id = e.id
  cross join lateral (select count(*)::int as n from reports r where r.episode_id = e.id) rep
  cross join lateral (select (a.owner_id is not null)::int + (b.owner_id is not null)::int as n) need
  cross join lateral (
    select count(*)::int as n from identity_consents ic
     where ic.episode_id = e.id and ic.user_id in (a.owner_id, b.owner_id)
  ) cons
  left join profiles pa on pa.user_id = a.owner_id and need.n > 0 and cons.n >= need.n
  left join profiles pb on pb.user_id = b.owner_id and need.n > 0 and cons.n >= need.n
  left join creator_profiles cra on cra.user_id = a.owner_id and not cra.hidden and a.visibility = 'public' and e.visibility = 'public' and e.revealed_at is not null
  left join creator_profiles crb on crb.user_id = b.owner_id and not crb.hidden and b.visibility = 'public' and e.visibility = 'public' and e.revealed_at is not null
  left join predictions p on p.episode_id = e.id and p.user_id = $1::text`;

function debriefFrom(side: SideOutcome, setup: DateSetup | null, mySide: 0 | 1): Debrief {
  return {
    wants_another: side.wants_another,
    agenda_met: side.agenda_met,
    satisfied: side.satisfied,
    uncomfortable: (side.crossed ? (mySide === 0 ? setup?.sheet_a : setup?.sheet_b)?.dealbreaker : null) ?? side.dealbreaker_hit,
    // #2724: the engine's cue can be a bare word that says nothing ("sit").
    liked: side.want_met && tellingCue(side.want_met) ? side.want_met : null,
    note_followed: side.note_followed,
    agenda: setup ? agendaLabel(mySide === 0 ? setup.agenda_a : setup.agenda_b) : "",
  };
}

/** A character's credit for the view, or nothing (the key is left off, so views without one are unchanged). */
function creditOf(handle: string | null | undefined, name: string | null | undefined): { credit?: { handle: string; name: string } } {
  return handle && name ? { credit: { handle, name } } : {};
}

function toView(row: EpisodeRow): EpisodeView {
  const full = row.revealed || row.is_creator;
  // Renamed since it was filmed (lib/filmed-as.ts): said where the lines are read, which keep the old name.
  const filmed = (sheet: CharacterSheet | undefined, name: string, pronouns: string | null | undefined) => {
    const was = full ? filmedAs(sheet, { name, pronouns }) : null;
    return was ? { filmed_as: was } : {};
  };
  const characters: [CharacterRef, CharacterRef] = [
    { id: row.a_id, name: row.a_name, house: row.a_house, hue: row.a_hue, portrait: row.a_portrait, agent: row.a_agent, ...(row.a_house_bot ? { house_bot: true } : {}), pronouns: row.a_pronouns ?? null, ...soundsOf(row.a_pronouns, row.a_look_gender, row.a_appearance), ...(row.a_private ? { private: true } : {}), ...creditOf(row.a_credit_handle, row.a_credit_name), ...filmed(row.setup?.sheet_a, row.a_name, row.a_pronouns) },
    { id: row.b_id, name: row.b_name, house: row.b_house, hue: row.b_hue, portrait: row.b_portrait, agent: row.b_agent, ...(row.b_house_bot ? { house_bot: true } : {}), pronouns: row.b_pronouns ?? null, ...soundsOf(row.b_pronouns, row.b_look_gender, row.b_appearance), ...(row.b_private ? { private: true } : {}), ...creditOf(row.b_credit_handle, row.b_credit_name), ...filmed(row.setup?.sheet_b, row.b_name, row.b_pronouns) },
  ];
  const identityRevealed = row.needed > 0 && row.consents >= row.needed;
  const creators = identityRevealed
    ? [
        { house: row.a_house, character_id: row.a_id, name: row.a_creator_name },
        { house: row.b_house, character_id: row.b_id, name: row.b_creator_name },
      ]
        .filter((c) => !c.house)
        .map((c) => ({ character_id: c.character_id, name: c.name ?? ANONYMOUS_CREATOR }))
    : undefined;

  const episode = toEpisodeJson(
    {
      id: row.id,
      characters,
      // Sentence case for titles written in Title Case before 2026-11-22 (lib/sentence-case.ts, docs/glossary.md).
      title: sentenceCase(row.title, [row.a_name, row.b_name], row.setting),
      aired_at: row.aired_at,
      setting: row.setting,
      goals: row.goals,
      scenes: row.scenes,
      twist: row.twist,
      finale: row.finale,
      ending: row.ending,
      drama_question: row.drama_question,
      drama_answer: row.drama_answer,
      revealed: row.revealed,
      best_line: row.best_line,
      box_score: row.box_score,
      confessionals: row.confessionals,
      sides: row.sides,
      setup: row.setup,
      transcript: row.transcript ?? [],
      transcript_partial: row.transcript_partial,
      afterglow: row.afterglow ?? [],
      status: row.status,
      wishes: row.wishes,
      date_number: row.date_number,
      inner_life: row.inner_life,
      ending_detail: row.ending_detail,
    },
    {
      full,
      showConfessionals: row.is_creator || (row.revealed && row.confessionals_shared),
      diarySides: [row.a_house || row.confessionals_shared, row.b_house || row.confessionals_shared],
      innerSides: [row.a_house || row.confessionals_shared || row.my_side === 0, row.b_house || row.confessionals_shared || row.my_side === 1],
      creators,
      hideGoals: !full && Boolean(row.agent_recap),
      ...(row.owns_both ? { dealbreakers: [row.setup?.sheet_a?.dealbreaker ?? null, row.setup?.sheet_b?.dealbreaker ?? null] } : {}),
    },
  );
  const view: EpisodeView = {
    ...episode,
    is_creator: row.is_creator,
    is_host: row.is_host,
    visibility: row.visibility,
    hidden: row.hidden,
    // A contradicting (or repaired) date is kept off the featured places (lib/story-check-gate.ts); nothing for any other.
    ...featurableFlag(row.story_verdict, row.story_repaired),
    ...(row.grouped ? { double: true, ...(row.group_kind === "mixer" || row.group_kind === "double" ? { group_kind: row.group_kind } : {}) } : {}),
    blocked: row.blocked,
    my_pick: row.my_pick,
    my_drama_pick: row.my_drama_pick,
    my_points:
      row.revealed && row.my_pick
        ? predictionPoints({ pick: row.my_pick, drama_pick: row.my_drama_pick, tipped: row.my_tipped }, row)
        : null,
    confessionals_shared: row.confessionals_shared,
  };
  if (row.is_creator) view.identity = { consented: row.my_consent, consents: row.consents, needed: row.needed };
  // The private debrief: the owner's own side only, visible to that owner.
  if (row.my_side !== null && row.sides) view.debrief = debriefFrom(row.sides[row.my_side], row.setup, row.my_side);
  // The afterglow: the characters' owners read the thread and the mutual verdict once it exists. #2896 (Dave's call,
  // 2026-12-10: one answer everywhere): held until the date airs, as the text thread holds it (#981); a private date
  // never airs, so its come at once.
  const thread = row.afterglow ?? [];
  if (row.is_creator && thread.length > 0 && !row.revealed && row.visibility !== "private") {
    view.afterglow_held = { count: thread.length, note: `${thread.length} morning-after text${thread.length === 1 ? "" : "s"}, shown once the date airs.` };
  } else if (row.is_creator && thread.length > 0) {
    view.afterglow = {
      revealed: true,
      thread,
      ...(row.sides ? { verdict: { a_wants: row.sides[0].wants_another, b_wants: row.sides[1].wants_another } } : {}),
    };
  }
  return view;
}

/**
 * What `viewerId` may see of an episode: spectators get a teaser until the host airs the finale.
 * A hidden episode is still returned (with `hidden: true`); callers show it to its creators only.
 */
export async function getEpisodeView(db: Db, id: string, viewerId: string | null): Promise<EpisodeView | null> {
  // With each side's show-kit faces (lib/show-shots.ts) in the same round trip: a line shows its speaker's expression.
  const { rows } = await db.query<EpisodeRow & { a_shots: Record<string, string> | null; b_shots: Record<string, string> | null }>(
    `select q.*, ${shotsJsonSql("q.a_id", "$1::text")} as a_shots, ${shotsJsonSql("q.b_id", "$1::text")} as b_shots from (${EPISODE_SELECT} where e.id = $3) q`,
    [viewerId, REPORT_HIDE_THRESHOLD, id],
  );
  const row = rows[0];
  if (!row) return null;
  // A private date is the creator's alone: a character owner or the host, nobody else. ('unlisted' is
  // viewable by anyone with the link, so it is not gated here — only kept out of the feed below.)
  if (row.visibility === "private" && !row.is_creator && !row.is_host) return null;
  const view = toView(row);
  const [a, b] = view.characters;
  const shotsA = shotUrlsOf(row.a_shots);
  const shotsB = shotUrlsOf(row.b_shots);
  if (shotsA || shotsB) view.characters = [shotsA ? { ...a, shots: shotsA } : a, shotsB ? { ...b, shots: shotsB } : b];
  return view;
}

/**
 * Newest episodes, minus hidden ones and any starring a character the viewer blocked: the blocked
 * creator's characters in the episode the block was made from. Blocks follow those visible
 * characters, never the person behind them. Hiding "everything this creator made" would show which
 * anonymous episodes share a creator, and one mutual reveal would then name them all. The blocked
 * creator's own feed is unchanged, so they aren't told.
 */
export async function listFeed(db: Db, viewerId: string | null, limit = FEED_LIMIT): Promise<EpisodeView[]> {
  const { rows } = await db.query<EpisodeRow>(
    `${EPISODE_SELECT}
      where ${PUBLIC_FEED_WHERE}
      order by e.created_at desc, e.id
      limit $3`,
    [viewerId, REPORT_HIDE_THRESHOLD, limit],
  );
  return rows.map(toView);
}

/**
 * What any public list of dates may show ($1 = the viewer, $2 = the report threshold): ready, public, not hidden by
 * reports, and not involving a creator the viewer blocked (see listFeed). Needs EPISODE_SELECT's `e`, `a`, `b`, `rep`.
 * Exported for the episode page's "Up next" (lib/up-next.ts), which reads its own few columns.
 */
export const PUBLIC_FEED_WHERE = `rep.n < $2::int
        and e.status = 'ready'
        and e.visibility = 'public'
        and not exists (
          select 1 from blocks bl
            left join episodes be on be.id = bl.via_episode_id
            join characters bc on bc.id in (be.character_a, be.character_b, bl.via_character_id) and bc.owner_id = bl.blocked_id
           where bl.blocker_id = $1::text and bc.id in (e.character_a, e.character_b))`;

/** Not one of the viewer's own dates ($1): those are on their account page, so Watch leaves them out. */
export const NOT_THE_VIEWERS = `not coalesce($1::text in (a.owner_id, b.owner_id), false)`;

/** Watch's "Latest episodes": this many aired dates a page. */
export const WATCH_PAGE_SIZE = 12;
/** `?page=` as a page number (lib/paging.ts, shared by every paged list). */
export { parsePage } from "./paging";

export type EpisodePage = {
  episodes: EpisodeView[];
  /** The page asked for (it may be past the last one, which then has no episodes). */
  page: number;
  /** How many pages there are, at least 1. */
  pages: number;
  total: number;
  per_page: number;
};

/**
 * One page of aired public dates, the most recently aired first (Watch's "Latest episodes", `?page=N`). The viewer's
 * own dates are left out (their account page lists them). A page past the end comes back empty, with the real count.
 */
export async function listAiredPage(db: Db, viewerId: string | null, page = 1, perPage = WATCH_PAGE_SIZE): Promise<EpisodePage> {
  const where = `${PUBLIC_FEED_WHERE} and e.revealed_at is not null and ${NOT_THE_VIEWERS}`;
  const total =
    (
      await db.query<{ n: number }>(
        `select count(*)::int as n
           from episodes e
           join characters a on a.id = e.character_a
           join characters b on b.id = e.character_b
           cross join lateral (select count(*)::int as n from reports r where r.episode_id = e.id) rep
          where ${where}`,
        [viewerId, REPORT_HIDE_THRESHOLD],
      )
    ).rows[0]?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (page > pages) return { episodes: [], page, pages, total, per_page: perPage };
  const { rows } = await db.query<EpisodeRow>(
    `${EPISODE_SELECT}
      where ${where}
      order by e.revealed_at desc, e.created_at desc, e.id
      limit $3 offset $4`,
    [viewerId, REPORT_HIDE_THRESHOLD, perPage, (page - 1) * perPage],
  );
  return { episodes: rows.map(toView), page, pages, total, per_page: perPage };
}

/** One entry of Watch's latest list and home's Just aired: a date, or a whole mixer night (the tables of it you may see). */
export type FeedItem =
  | { kind: "episode"; episode: EpisodeView }
  | { kind: "mixer"; night_id: string; venue: string | null; episodes: EpisodeView[] };

export type FeedPage = { items: FeedItem[]; page: number; pages: number; total: number; per_page: number };

/** Which dates a list keeps: only those `with` a character, or only those `without` them (lib/on-show.ts). */
export type DateScope = { with?: string | null; without?: string | null };
const scopeId = (o: DateScope): string | null => o.with ?? o.without ?? null;
const scopeSql = (o: DateScope, n: number): string => (o.with ? ` and $${n}::text in (e.character_a, e.character_b)` : o.without ? ` and $${n}::text not in (e.character_a, e.character_b)` : "");

/** How far back, and how many, the home page's standout list ranks (listStandoutDates). */
export const STANDOUT_DAYS = 7;
export const STANDOUT_LIMIT = 12;
/**
 * The standout list's score for episodes row `e`: chemistry at the end, a second date, and the two characters' review
 * stars. Shared with the story check's sweep (lib/story-check.ts), which checks the dates this list would pick from first.
 */
export const STANDOUT_SCORE_SQL = `(coalesce((e.box_score -> 'chemistry' ->> 'final')::numeric, 0)
             + case when e.ending = 'second_date' then 15 else 0 end
             + 10 * coalesce((select avg(cr.stars) from character_reviews cr where cr.character_id in (e.character_a, e.character_b)) - 3, 0))`;

/**
 * The home page's and the 18+ gate's sample date (2026-11-11 bounce review, David: "yes do 1-4"): the best-rated aired
 * public dates of the last `days`, best first, where the newest date used to be shown whatever it was like (that week's
 * was a spatula and a tea urn, hard to follow cold). Nobody rates a date directly yet (watch reactions were all zero),
 * so it ranks by what every aired date has: chemistry at the end, a second date, and the two characters' review stars
 * (lib/reviews.ts). The same filters as Watch's list. lib/featured-date.ts picks one and cuts its best moment.
 *
 * The story check (lib/story-check-gate.ts): a date whose ending contradicts its lines is left out, and among equal
 * scores a date the check has passed comes first, so the hero prefers a checked one while the backfill runs.
 */
export async function listStandoutDates(db: Db, viewerId: string | null, days = STANDOUT_DAYS, limit = STANDOUT_LIMIT, scope: DateScope = {}): Promise<EpisodeView[]> {
  const { rows: keys } = await db.query<{ id: string }>(
    `select e.id
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
       cross join lateral (select count(*)::int as n from reports r where r.episode_id = e.id) rep
      where ${PUBLIC_FEED_WHERE} and e.revealed_at > now() - make_interval(days => $3::int) and ${NOT_THE_VIEWERS} and ${featurableSql("e")}${scopeSql(scope, 5)}
      order by ${STANDOUT_SCORE_SQL} desc, ${storyPassedSql("e")} desc, e.revealed_at desc, e.id
      limit $4`,
    [viewerId, REPORT_HIDE_THRESHOLD, days, limit, ...(scopeId(scope) ? [scopeId(scope)] : [])],
  );
  const ids = keys.map((k) => k.id);
  if (!ids.length) return [];
  const { rows } = await db.query<EpisodeRow>(`${EPISODE_SELECT} where e.id = any($3::text[])`, [viewerId, REPORT_HIDE_THRESHOLD, ids]);
  const views = new Map(rows.map((r) => [r.id, toView(r)]));
  return ids.map((id) => views.get(id)).filter((v): v is EpisodeView => !!v);
}

/**
 * listAiredPage with a mixer night as ONE entry (2026-11-08 UI audit, item 2: a single night's nine tables filled Watch
 * with the same rooftop and nine "Golden Hour" titles). The same dates and filters (public, ready, not hidden, not the
 * viewer's own, nobody they blocked), but a mixer's tables share one key, so a page is `perPage` entries, a night is
 * placed by its newest table and brings every table of it on the list, in the order they aired. A night with only one
 * table left to show reads as that date.
 */
export async function listAiredFeed(db: Db, viewerId: string | null, page = 1, perPage = WATCH_PAGE_SIZE, opts: DateScope & { mixers?: boolean } = {}): Promise<FeedPage> {
  // `with`: only the dates that character is on (a Botchelor season's lead, app/watch/page.tsx); a mixer night keeps
  // just their tables. `without`: every date but theirs (app/dates). `mixers`: the mixer nights alone. The character's
  // placeholder is the last of each statement's.
  const only = scopeId(opts);
  const withSql = (n: number) => `${scopeSql(opts, n)}${opts.mixers ? ` and gn.kind = 'mixer'` : ""}`;
  const keyedWith = (n: number) => `select e.id, e.revealed_at, e.created_at,
           case when gn.kind = 'mixer' then 'n:' || gn.id else 'e:' || e.id end as item
      from episodes e
      join characters a on a.id = e.character_a
      join characters b on b.id = e.character_b
      cross join lateral (select count(*)::int as n from reports r where r.episode_id = e.id) rep
      left join group_nights gn on gn.id = e.group_id
     where ${PUBLIC_FEED_WHERE} and e.revealed_at is not null and ${NOT_THE_VIEWERS}${withSql(n)}`;
  const total = (await db.query<{ n: number }>(`select count(distinct item)::int as n from (${keyedWith(3)}) k`, [viewerId, REPORT_HIDE_THRESHOLD, ...(only ? [only] : [])])).rows[0]?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (page > pages) return { items: [], page, pages, total, per_page: perPage };
  const { rows: keys } = await db.query<{ id: string; item: string }>(
    `with k as (${keyedWith(5)}),
          items as (
            select item, max(revealed_at) as at, max(created_at) as made
              from k
             group by item
             order by at desc, made desc, item
             limit $3 offset $4)
     select k.id, k.item
       from k
       join items on items.item = k.item
      order by items.at desc, items.made desc, items.item, k.revealed_at, k.created_at, k.id`,
    [viewerId, REPORT_HIDE_THRESHOLD, perPage, (page - 1) * perPage, ...(only ? [only] : [])],
  );
  const ids = keys.map((k) => k.id);
  const { rows } = ids.length ? await db.query<EpisodeRow>(`${EPISODE_SELECT} where e.id = any($3::text[])`, [viewerId, REPORT_HIDE_THRESHOLD, ids]) : { rows: [] as EpisodeRow[] };
  const views = new Map(rows.map((r) => [r.id, toView(r)]));
  const items: FeedItem[] = [];
  const nights = new Map<string, Extract<FeedItem, { kind: "mixer" }>>();
  for (const { id, item } of keys) {
    const view = views.get(id);
    if (!view) continue;
    if (!item.startsWith("n:")) {
      items.push({ kind: "episode", episode: view });
      continue;
    }
    const night = nights.get(item);
    if (night) night.episodes.push(view);
    else {
      const entry = { kind: "mixer" as const, night_id: item.slice(2), venue: view.venue ?? null, episodes: [view] };
      nights.set(item, entry);
      items.push(entry);
    }
  }
  return { items: items.map((i) => (i.kind === "mixer" && i.episodes.length === 1 ? { kind: "episode", episode: i.episodes[0] } : i)), page, pages, total, per_page: perPage };
}

export type AiringSoon = EpisodeView & {
  /** When its finale airs on its own: its scheduled time, or its booking plus the prediction window. */
  airs_at: string;
};

/**
 * Public dates that haven't aired, so they're still open to predictions, the soonest to air first (Watch's "Airing
 * soon: call it before it airs"). A date with a watch room airs in its room, so the rooms list it instead. The
 * prediction window (lib/air.ts airWindowMinutes) is passed in, so this module needn't import the airing code.
 */
export async function listAiringSoon(db: Db, viewerId: string | null, windowMinutes: number, limit = 8, scope: DateScope = {}): Promise<AiringSoon[]> {
  const { rows } = await db.query<EpisodeRow & { airs_at: Date | string }>(
    `select x.*, coalesce(ea.air_after, ea.created_at + $3 * interval '1 minute') as airs_at
       from (${EPISODE_SELECT}
              where ${PUBLIC_FEED_WHERE} and e.revealed_at is null and ${NOT_THE_VIEWERS}
                and not exists (select 1 from watch_parties w where w.episode_id = e.id)${scopeSql(scope, 5)}) x
       join episodes ea on ea.id = x.id
      order by airs_at asc, x.id
      limit $4`,
    [viewerId, REPORT_HIDE_THRESHOLD, windowMinutes, limit, ...(scopeId(scope) ? [scopeId(scope)] : [])],
  );
  return rows.map((row) => ({ ...toView(row), airs_at: new Date(row.airs_at).toISOString() }));
}

export type DateVisibility = "public" | "private" | "unlisted";

/** One side of a date on the account list: enough to draw its avatar. */
export type MyEpisodeSide = { id: string; name: string; hue: number | null; house: boolean; portrait: string | null };

export type MyEpisodeCard = {
  episode_id: string;
  share_path: string;
  title: string;
  ending: Ending;
  revealed: boolean;
  status: EpisodeStatus;
  visibility: DateVisibility;
  is_host: boolean;
  a: MyEpisodeSide;
  b: MyEpisodeSide;
};

export type MyEpisodePage = {
  episodes: MyEpisodeCard[];
  /** The page asked for (past the last one it has no episodes). */
  page: number;
  /** How many pages the current filter has, at least 1. */
  pages: number;
  /** Dates under the current filter. */
  total: number;
  per_page: number;
  /** Every one of the user's dates by visibility, whatever the filter, for the filter's counts. */
  counts: Record<DateVisibility, number>;
};

export const MY_DATES_PAGE_SIZE = 10;

const MY_DATES_WHERE = `(e.creator_id = $1 or a.owner_id = $1 or b.owner_id = $1)`;

/**
 * A light list of the user's own dates for the account page: the ones they host or whose characters they
 * own, every visibility included (this is the owner's private view), one page at a time, optionally only one
 * visibility. No scenes or transcript, so it's cheap.
 */
export async function listMyEpisodeCards(
  db: Db,
  userId: string,
  { page = 1, perPage = MY_DATES_PAGE_SIZE, visibility = null }: { page?: number; perPage?: number; visibility?: DateVisibility | null } = {},
): Promise<MyEpisodePage> {
  const countRows = (
    await db.query<{ visibility: DateVisibility; n: number }>(
      `select e.visibility, count(*)::int as n
         from episodes e
         join characters a on a.id = e.character_a
         join characters b on b.id = e.character_b
        where ${MY_DATES_WHERE}
        group by e.visibility`,
      [userId],
    )
  ).rows;
  const counts: Record<DateVisibility, number> = { public: 0, private: 0, unlisted: 0 };
  for (const r of countRows) if (r.visibility in counts) counts[r.visibility] = r.n;
  const total = visibility ? counts[visibility] : counts.public + counts.private + counts.unlisted;
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (page > pages) return { episodes: [], page, pages, total, per_page: perPage, counts };
  const { rows } = await db.query<{
    id: string;
    ending: Ending;
    revealed: boolean;
    status: EpisodeStatus;
    visibility: DateVisibility;
    is_host: boolean;
    a_id: string;
    a_name: string;
    a_hue: number | null;
    a_house: boolean;
    a_portrait: string | null;
    b_id: string;
    b_name: string;
    b_hue: number | null;
    b_house: boolean;
    b_portrait: string | null;
  }>(
    `select e.id, e.ending, e.revealed_at is not null as revealed, e.status, e.visibility,
            e.creator_id = $1 as is_host,
            a.id as a_id, ${filmedSql("a", "name", "$1::text")} as a_name, a.avatar_hue as a_hue, a.is_house as a_house, ${portraitForSql("a", "$1::text")} as a_portrait,
            b.id as b_id, ${filmedSql("b", "name", "$1::text")} as b_name, b.avatar_hue as b_hue, b.is_house as b_house, ${portraitForSql("b", "$1::text")} as b_portrait
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where ${MY_DATES_WHERE} and ($2::text is null or e.visibility = $2)
      order by e.created_at desc, e.id
      limit $3 offset $4`,
    [userId, visibility, perPage, (page - 1) * perPage],
  );
  const episodes = rows.map((r) => ({
    episode_id: r.id,
    share_path: `/episodes/${r.id}`,
    title: `${r.a_name} × ${r.b_name}`,
    ending: r.ending,
    revealed: r.revealed,
    status: r.status,
    visibility: r.visibility,
    is_host: r.is_host,
    a: { id: r.a_id, name: r.a_name, hue: r.a_hue, house: r.a_house, portrait: r.a_portrait },
    b: { id: r.b_id, name: r.b_name, hue: r.b_hue, house: r.b_house, portrait: r.b_portrait },
  }));
  return { episodes, page, pages, total, per_page: perPage, counts };
}

/** Episodes where the user owns one of the characters, hidden ones included. */
export async function listMyEpisodes(db: Db, userId: string, limit = FEED_LIMIT): Promise<EpisodeView[]> {
  const { rows } = await db.query<EpisodeRow>(
    `${EPISODE_SELECT}
      where $1::text in (a.owner_id, b.owner_id)
      order by e.created_at desc, e.id
      limit $3`,
    [userId, REPORT_HIDE_THRESHOLD, limit],
  );
  return rows.map(toView);
}

/**
 * SQL for one prediction's points, with `p` = predictions and `e` = episodes; mirrors
 * predictionPoints(). Only placeholder names are spliced in, never values.
 */
export function predictionPointsSql(pickPoints: `$${number}`, dramaPoints: `$${number}`): string {
  // #2543: a right upset (naming who leaves first) pays UPSET_DRAMA_MULTIPLIER times the drama pick (dramaPickPoints).
  // The multiplier is a code constant, checked to be a whole number, not a value from a caller.
  const times = Number.isInteger(UPSET_DRAMA_MULTIPLIER) ? UPSET_DRAMA_MULTIPLIER : 1;
  return `(case when ${tippedSql()} then 0 else 1 end) * (case when p.pick = e.ending then ${pickPoints}::int else 0 end
         + case when p.drama_pick = e.drama_answer
                then ${dramaPoints}::int * (case when e.drama_question = 'leaves_first' and e.drama_answer in ('a', 'b') then ${times} else 1 end)
                else 0 end)`;
}

/**
 * The guess-the-dealbreaker points of dates aired in [from, to), as rows of (user_id, points): the calling game's third
 * pick, so a league board and a season podium add it beside predictionPointsSql (the 2026-11-28 run: the episode page
 * said 25 points and the league board 20). The placeholders are the caller's.
 */
export function dealbreakerPointsRowsSql(points: `$${number}`, from: `$${number}`, to: `$${number}`): string {
  return `select g.user_id, ${points}::int as points
            from dealbreaker_guesses g
            join episodes e on e.id = g.episode_id
            join characters a on a.id = e.character_a
           where e.revealed_at >= ${from} and e.revealed_at < ${to} and e.visibility = 'public' and g.pick = a.dealbreaker`;
}

/** How many of the creator's characters the builder offers to send on another date. */
export const MY_CHARACTERS_SHOWN = 20;

/** `unfinished`: brought here from another app without all a date is played from (lib/brought.ts unsaidOf). */
export type MyCharacter = CharacterRef & { private?: boolean; unfinished?: true };

/** The user's own characters, newest first, so the builder can send one on another date (M4). */
export async function listMyCharacters(db: Db, userId: string, limit = MY_CHARACTERS_SHOWN): Promise<(MyCharacter & { private: boolean })[]> {
  const { rows } = await db.query<CharacterRef & { private: boolean; brought: boolean; bio: string; traits: string[]; want: string; dealbreaker: string }>(
    `select c.id, c.name, false as house, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait, c.visibility = 'private' as private,
            c.brought_at is not null as brought, c.bio, c.traits, c.want, c.dealbreaker
       from characters c
      where c.owner_id = $1 and not c.is_house
      order by c.created_at desc, c.id
      limit $2`,
    [userId, limit],
  );

  return rows.map(({ brought, bio, traits, want, dealbreaker, ...c }) => ({ ...c, ...(brought && unsaidOf({ bio, traits, want, dealbreaker }).length ? { unfinished: true as const } : {}) }));
}

/**
 * A player's all-time points: the prediction game (ending + drama) plus the free side games (guess the
 * dealbreaker, matchmakers). League and season boards score the prediction game only (that is the
 * weekly contest); this total also counts the side games. All of it is free and none of it can be bought.
 */
/** The public persona for a character's shareable card: no dealbreaker (it is the quiz) and no soul. */
export type PublicCharacter = {
  id: string;
  name: string;
  age: number;
  bio: string;
  traits: string[];
  appearance: string | null;
  want: string;
  house: boolean;
  hue: number | null;
  pronouns: string | null;
  voice: string | null;
  /** A BYOK-generated portrait to render, served from /api/assets/<id>, or null for the drawn avatar. */
  portrait_asset_id: string | null;
  /** Made by an AI agent over MCP rather than by a person on the website (characters.created_via). */
  made_by_agent: boolean;
  /** Its owner made it private: everyone else sees only its name (characters.visibility). */
  private: boolean;
  /** Brought here from another app (lib/brought.ts): the show deals it no news of its own. */
  brought: boolean;
  /** Private, and brought here from another app: nobody but its owner is ever handed it (lib/brought.ts). */
  off_show: boolean;
  /** What it still lacks for a date (lib/brought.ts unsaidOf). */
  unsaid: Unsaid[];
  /** Who owns it (server-only use: the private check), null for a house character. */
  owner_id: string | null;
  /** A BYOK intro clip, or null. A Veo clip plays from /api/assets/<id>/video; an old Sora one is only a still. */
  clip_asset_id: string | null;
  /** Whether that clip is a playable video (Veo) rather than a still (from the retired Sora era). */
  clip_is_video: boolean;
  /** Optional public details (lib/extras.ts). */
  extras: CharacterExtras;
  /** The creator's own "this week" update as stored (lib/life.ts thisWeek turns it into what's shown). */
  this_week: { text: string; season: string } | null;
  /**
   * Public fields that don't fit the PG show as saved (lib/pg-public.ts): shown softened above, and named to the owner on
   * their page so they can fix them. The dealbreaker is checked too (the quiz shows it), never returned.
   */
  pg_flags: PgField[];
};

/**
 * A character's public persona. Its private facts are stripped (lib/extras.ts publicExtras): the owner's page reads them
 * itself. Null for an unknown id, and for one off the show (lib/brought.ts) unless `viewer` owns it.
 */
export async function getPublicCharacter(db: Db, id: string, viewer: string | null = null): Promise<PublicCharacter | null> {
  // One statement, its approved portrait and clip included (approvedPortraitId, approvedClipId, approvedClipIsVideo):
  // three round trips in a row were most of a character page's first wait (2026-11-04 performance audit). Whether the
  // clip is a video comes from its url's first 16 characters, so the stored video isn't read (lib/assets.ts).
  const { rows } = await db.query<
    Omit<PublicCharacter, "portrait_asset_id" | "clip_asset_id" | "clip_is_video" | "pg_flags" | "unsaid"> & {
      dealbreaker: string;
      portrait_asset_id: string | null;
      clip_asset_id: string | null;
      clip_is_video: boolean;
    }
  >(
    `select c.id, c.name, c.age, c.bio, c.traits, c.appearance, c.want, c.dealbreaker, c.is_house as house, c.avatar_hue as hue, c.pronouns, c.voice,
            coalesce(c.extras, '{}'::jsonb) as extras, c.this_week, c.created_via = 'mcp' as made_by_agent,
            c.visibility = 'private' as private, c.brought_at is not null as brought, ${offShowSql("c")} as off_show, c.owner_id,
            (${approvedPortraitSelect("c.id")}) as portrait_asset_id,
            clip.id as clip_asset_id, coalesce(left(clip.url, 16) like 'data:video/mp4;%', false) as clip_is_video
       from characters c
       left join lateral (
         select a.id, a.url from character_assets a
          where a.character_id = c.id and a.kind = 'clip' and a.review_status = 'approved' and a.url is not null and a.content_rating = 'pg'
          order by a.created_at desc limit 1
       ) clip on true
      where c.id = $1 and ${knownToSql("c", "$2::text")}`,
    [id, viewer],
  );
  if (!rows[0]) return null;
  // The dealbreaker is read only for the PG check and for whether there is one: it stays the quiz's secret.
  const { dealbreaker: _quiz, portrait_asset_id, clip_asset_id, clip_is_video, ...row } = rows[0];
  const pg_flags = pgFlags(rows[0]);
  const shown = pgPublic(row);
  return { ...shown, extras: publicExtras(shown.extras), portrait_asset_id, clip_asset_id, clip_is_video, pg_flags, unsaid: unsaidOf(rows[0]) };
}

/** date_number: which date it was for the couple (absent on a first date), so its ending reads right. */
export type CharacterEpisode = { episode_id: string; share_path: string; partner: string; ending: Ending; date_number?: number };
export type CharacterRecord = { dates: number; second_dates: number; friends: number; disasters: number };

/**
 * A character's public date record: the aired episodes it appeared in, newest first, and a tally. Makes
 * a character a reusable asset with a history (the competitor report's Talkie lesson). Aired only.
 */
export async function getCharacterHistory(
  db: Db,
  id: string,
  limit = 10,
): Promise<{ episodes: CharacterEpisode[]; record: CharacterRecord }> {
  const { rows } = await db.query<{ episode_id: string; partner: string; ending: Ending; date_number: number | null }>(
    `select e.id as episode_id, e.ending,
            case when e.character_a = $1 then b.name else a.name end as partner,
            ${dateNumberSql("e")} as date_number
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where (e.character_a = $1 or e.character_b = $1) and e.revealed_at is not null and e.visibility = 'public'
      order by e.revealed_at desc, e.id
      limit $2`,
    [id, limit],
  );
  const episodes: CharacterEpisode[] = rows.map((r) => ({
    episode_id: r.episode_id,
    share_path: `/episodes/${r.episode_id}`,
    partner: r.partner,
    ending: r.ending,
    ...(r.date_number ? { date_number: r.date_number } : {}),
  }));
  const record: CharacterRecord = {
    dates: episodes.length,
    second_dates: episodes.filter((e) => e.ending === "second_date").length,
    friends: episodes.filter((e) => e.ending === "friends").length,
    disasters: episodes.filter((e) => e.ending === "disaster").length,
  };
  return { episodes, record };
}

/** One of a character's aired dates on its card, with who it was with (a face and a link: app/CharacterName.tsx). */
/** date_number: which date it was for the couple (absent on a first date), so its ending reads right. */
/** aired_at: when it aired (ISO), for the page's "Right now" (lib/character-now.ts). */
export type CharacterDate = {
  episode_id: string;
  share_path: string;
  partner: CharacterRef;
  ending: Ending;
  date_number?: number;
  aired_at?: string;
  /** Where it was (the venue's id): the contestant card blurs the latest one behind the character. */
  venue?: string;
};

/** A character card's "Date record" this many dates a page (?dates=N). */
export const CHARACTER_DATES_PAGE = 10;

/**
 * A page of a character's public date record for its card (?dates=N): the aired public dates it was on, newest first,
 * `per` a page from the database, and the tally over all of them (getCharacterHistory's counts only what it lists).
 * The partner is marked private when it's private to someone other than `viewerId`. A page past the end is clamped.
 */
export async function getCharacterDatesPage(
  db: Db,
  id: string,
  viewerId: string | null,
  page = 1,
  per = CHARACTER_DATES_PAGE,
): Promise<{ dates: CharacterDate[]; record: CharacterRecord; page: number; pages: number; total: number }> {
  const where = `(e.character_a = $1 or e.character_b = $1) and e.revealed_at is not null and e.visibility = 'public'`;
  // The page asked for and the tally at once (2026-11-04 performance audit); only a page past the end reads again.
  const asked = Math.max(1, Math.floor(page) || 1);
  const pageAt = (n: number) =>
    db.query<{
      episode_id: string;
      ending: Ending;
      p_id: string;
      p_name: string;
      p_house: boolean;
      p_hue: number | null;
      p_portrait: string | null;
      p_private: boolean;
      date_number: number | null;
      aired_at: Date | string | null;
      venue: string | null;
    }>(
      `select e.id as episode_id, e.ending, e.revealed_at as aired_at, e.setup->>'venue' as venue, ${dateNumberSql("e")} as date_number, p.id as p_id, p.name as p_name, p.is_house as p_house, p.avatar_hue as p_hue,
              ${portraitPathSql("p")} as p_portrait,
              (p.visibility = 'private' and p.owner_id is distinct from $2::text) as p_private
         from episodes e
         join characters p on p.id = case when e.character_a = $1 then e.character_b else e.character_a end
        where ${where}
        order by e.revealed_at desc, e.id
        limit $3 offset $4`,
      [id, viewerId, per, (n - 1) * per],
    );
  const askedRows = pageAt(asked);
  askedRows.catch(() => {}); // awaited below; a failed tally mustn't leave it unhandled
  const tally = (
    await db.query<CharacterRecord>(
      `select count(*)::int as dates,
              count(*) filter (where e.ending = 'second_date')::int as second_dates,
              count(*) filter (where e.ending = 'friends')::int as friends,
              count(*) filter (where e.ending = 'disaster')::int as disasters
         from episodes e where ${where}`,
      [id],
    )
  ).rows[0] ?? { dates: 0, second_dates: 0, friends: 0, disasters: 0 };
  const pages = Math.max(1, Math.ceil(tally.dates / per));
  const p = Math.min(asked, pages);
  const { rows } = p === asked ? await askedRows : await pageAt(p);
  const dates = rows.map((r) => ({
    episode_id: r.episode_id,
    share_path: `/episodes/${r.episode_id}`,
    ending: r.ending,
    ...(r.date_number ? { date_number: r.date_number } : {}),
    ...(r.aired_at ? { aired_at: new Date(r.aired_at).toISOString() } : {}),
    ...(r.venue ? { venue: r.venue } : {}),
    partner: { id: r.p_id, name: r.p_name, house: r.p_house, hue: r.p_hue, portrait: r.p_portrait, ...(r.p_private ? { private: true } : {}) },
  }));
  return { dates, record: tally, page: p, pages, total: tally.dates };
}

/** Where a viewer's points came from, by source (getPoints is their sum). */
export type PointsBreakdown = { predictions: number; dealbreaker_guesses: number; matchmaking: number; ratings_received: number; arc_calls: number; backings: number; dares: number };

export async function getPointsBreakdown(db: Db, userId: string): Promise<PointsBreakdown> {
  const { rows } = await db.query<PointsBreakdown>(
    `select
        coalesce((select sum(${predictionPointsSql("$2", "$3")})
                    from predictions p join episodes e on e.id = p.episode_id
                   where p.user_id = $1 and e.revealed_at is not null and e.visibility = 'public'), 0)::int as predictions,
        (coalesce((select count(*)
                    from dealbreaker_guesses g
                    join episodes e on e.id = g.episode_id
                    join characters a on a.id = e.character_a
                   where g.user_id = $1 and e.revealed_at is not null and e.visibility = 'public' and g.pick = a.dealbreaker), 0) * $4)::int as dealbreaker_guesses,
        (coalesce((select count(*) from matchmaker_proposals mp
                   where mp.proposer_id = $1 and ${matchmakerHitSql()}), 0) * $5)::int as matchmaking,
        (coalesce((select count(*) from character_ratings cr
                    join characters c on c.id = cr.character_id
                   where c.owner_id = $1 and not ${isHouseBotSql("cr.rater_id")}), 0) * $6)::int as ratings_received,
        (coalesce((select count(*) from arc_predictions ap
                   where ap.user_id = $1 and ap.resolved_at is not null and ap.pick = ap.outcome), 0) * $7)::int as arc_calls,
        (coalesce((select count(*) from cast_backings cb
                   where cb.user_id = $1 and cb.won), 0) * $8)::int as backings,
        coalesce((select sum(dv.points) from dare_votes dv
                   where dv.user_id = $1 and dv.settled_at is not null), 0)::int as dares`,
    [userId, POINTS_PER_CORRECT_PICK, POINTS_PER_DRAMA_PICK, POINTS_PER_DEALBREAKER_PICK, POINTS_PER_MATCHMAKER, POINTS_PER_RATING_RECEIVED, POINTS_PER_ARC, POINTS_PER_BACKING],
  );
  return rows[0] ?? { predictions: 0, dealbreaker_guesses: 0, matchmaking: 0, ratings_received: 0, arc_calls: 0, backings: 0, dares: 0 };
}

export async function getPoints(db: Db, userId: string): Promise<number> {
  const b = await getPointsBreakdown(db, userId);
  return b.predictions + b.dealbreaker_guesses + b.matchmaking + b.ratings_received + b.arc_calls + b.backings + b.dares;
}
