/**
 * The interruption: one thing the world does late in a date, to both of them (2026-12-21; "a twist at line 8" and
 * "settings that push back").
 *
 * Everything that happens on a date so far comes from the two characters: the producer's event is a theme for the
 * middle act and the venue is a sentence of scenery, so two agreeable people can talk past both. The interruption is
 * the place itself acting, once, a little past halfway (line 8 of 12): the bill lands between them, the karaoke machine
 * starts on its own, the rain arrives. Both of them are told it on two consecutive lines (the one it happens on, and the
 * other's answer), as `just_now`. A venue with a trouble of its own (VENUE_EVENTS) usually uses it; any venue can draw
 * one from ANYWHERE.
 *
 * What it never does: decide anything, or add anything to anyone's sheet. An event is about the place or a stranger,
 * never about either character's past, and its prompt says it is not a sign and settles nothing. It is placed after the
 * turn (lib/date-turn.ts) and at least two lines before the last, so the decided ending still has its act. No model
 * call: the event is dealt from the date's own seed, so a replay draws the same one.
 *
 * DATE_INTERRUPTIONS=1 turns it on. Off by default: it changes what every classic date is asked to write, so it goes
 * on only after the blind eval (docs/date-quality.md, "Round: the interruption") says dates read better with it.
 */
import type { DatePlan } from "./beats";
import { turnStart } from "./date-turn";
import { seedFrom } from "./engine";
import { DEFAULT_FORMAT, format, type FormatId } from "./formats";
import type { PlaceId, VenueId } from "./venues";

type Env = Record<string, string | undefined>;

/** DATE_INTERRUPTIONS: "1" on; anything else (unset included) off. */
export const dateInterruptionsOn = (env: Env = process.env): boolean => env.DATE_INTERRUPTIONS?.trim() === "1";

export type DateInterruption = {
  /** "venue": the place's own trouble, which only happens there; "anywhere": one that fits any place. */
  kind: "venue" | "anywhere";
  /** What happens, as a plain fact both of them see. */
  event: string;
};

/**
 * What each place does when it pushes back: its own built-in trouble (lib/venues.ts prompts), coming to a head. One
 * sentence, present tense, about the place or the strangers in it.
 */
export const VENUE_EVENTS = {
  rooftop_bar: ["A gust takes the napkins and one of the menus clean off the table and over the edge.", "The bill arrives in a little leather folder and is set down exactly halfway between them."],
  corner_cafe: ["The owner flips the last chair onto the table next to theirs and starts mopping, pointedly, around their feet."],
  retro_arcade: ["The broken machine announces a winner again, louder than before, and feeds a long ribbon of prize tickets across the floor to their feet."],
  botanic_park: ["The rain finally starts, all at once, and the nearest shelter is one small tree."],
  tasting_menu: ["The waiter arrives with a course nobody ordered, lifts the cloche with ceremony, and under it is a single grape."],
  night_beach: ["A wave runs further up the sand than any before it and takes one corner of the blanket."],
  karaoke_booth: ["The queued song starts by itself at full volume, and the microphone on the table will not switch off."],
  dive_bar: ["The quizmaster stops at their table and asks, into the microphone, for their team name."],
  nightclub: ["The DJ dedicates the next song to the couple by the pillar, and the spotlight swings round and finds the two of them instead."],
  escape_room: ["The speaker crackles: the game master says time is nearly up and offers one last hint, which is no help at all."],
  bowling_alley: ["A ball from the next lane rolls slowly into their gutter, and the retired couple both turn and wait for it to be handed back."],
  laundromat: ["The one working dryer buzzes and stops, and its door swings open on somebody else's washing."],
  cooking_class: ["The smoke alarm goes off again, and this time the chef hands the two of them the tea towel to wave at it."],
  museum_night: ["The lights go down for closing, one gallery at a time, until only the dinosaur is lit."],
  goat_yoga: ["The goat with a favourite climbs onto one of their backs and settles down for a rest."],
  swan_pedalo: ["The goose boards the boat."],
  silent_disco: ["Both sets of headphones cut out at once, and for a moment the whole rooftop is dancing in silence."],
  hot_air_balloon: ["The pilot announces, cheerfully, that they will be landing in a different field from the one planned."],
  late_night_diner: ["The waitress sets the bill down between them, calls them both trouble, and stands there to see who reaches for it."],
  old_cinema: ["The film snaps, the house lights come up, and the only other person in the audience turns round to ask what they thought of it."],
  stargazing_hill: ["The sprinklers on the hill come on."],
  city_walk: ["The street musician catches them up from two streets back and starts his one song again, walking alongside."],
  pier_at_night: ["The last ride shuts down behind them, the lights go with it, and the gull makes its move on the chips."],
} satisfies Partial<Record<VenueId, readonly string[]>>;

/** A venue's own events by its id as stored (a string), or none. */
const eventsAt = (id: string): readonly string[] => Object.entries(VENUE_EVENTS).find(([venueId]) => venueId === id)?.[1] ?? [];

/** What can happen in any place: a stranger or a phone, never either of their pasts. */
export const ANYWHERE_EVENTS: readonly string[] = [
  "A phone starts ringing close by, loudly, with a ringtone nobody would own up to, and it takes far too long to find.",
  "A stranger stops to tell them they make a lovely couple, and waits for an answer.",
  "Someone nearby calls out a name that isn't either of theirs, twice, looking straight at one of them.",
  "Someone offers to take a picture of the two of them, and already has a phone up.",
  "Whoever is in charge here announces that there are ten minutes left.",
];

/** How many lines the interruption is told on: the one it happens on, and the other's answer. */
export const INTERRUPTION_LINES = 2;

/** Lines kept after it, so the decided ending still has room to land. */
export const INTERRUPTION_TAIL = 2;

/** Where it's aimed, as a share of the date's planned lines: line 8 of 12, the last line of the middle act. */
export const INTERRUPTION_AT = 7 / 12;

/** Places the pair chose or own (lib/venues.ts EXTRA_VENUES): no interruption there. */
const OWN_PLACES: ReadonlySet<string> = new Set(["home", "elsewhere"]);

/** The venue's base id: "karaoke_booth@x" (a venue in someone's town) is still a karaoke booth. */
const baseVenue = (id: PlaceId | string): string => String(id).split("@")[0];

/**
 * The interruption a date draws (pure), or null: only the classic format (a speed date is too short, and the other
 * formats bring an interruption of their own), about every second date, and its own venue's trouble two times in three
 * when it has one. Dealt from the date's seed, so the same date draws the same event.
 */
export function interruptionFor(seed: number, venueId: PlaceId | string, formatId: FormatId = DEFAULT_FORMAT): DateInterruption | null {
  // Classic dates only, and never a place of their own ("home", "elsewhere@the observatory"): that one is theirs to
  // describe, and the show adds nothing to it. Then about every second date, by its seed.
  const drawn = format(formatId).id === DEFAULT_FORMAT && !OWN_PLACES.has(baseVenue(venueId)) && seedFrom("interruption", seed) % 2 === 0;
  if (!drawn) return null;

  const own = eventsAt(baseVenue(venueId));
  const pick = seedFrom("interruption-event", seed);

  if (own.length && pick % 3 !== 0) return { kind: "venue", event: own[pick % own.length] };

  return { kind: "anywhere", event: ANYWHERE_EVENTS[pick % ANYWHERE_EVENTS.length] };
}

/** The plan with this date's interruption on it, or the plan as it is when the date draws none. */
export function withInterruption(plan: DatePlan, seed: number, venueId: PlaceId | string, formatId: FormatId = DEFAULT_FORMAT): DatePlan {
  const interruption = interruptionFor(seed, venueId, formatId);

  return interruption ? { ...plan, interruption } : plan;
}

/**
 * The line it happens on, in a date planned for `total` lines (pure): INTERRUPTION_AT of the way in, after the turn's last
 * line when the plan has one, and early enough that INTERRUPTION_TAIL lines follow its two. Null when the date is too
 * short to hold it.
 */
export function interruptionStart(plan: Pick<DatePlan, "interruption" | "turn">, total: number): number | null {
  if (!plan.interruption) return null;

  const turnAt = plan.turn ? turnStart(plan.turn, total) : null;
  const afterTurn = plan.turn && turnAt !== null ? turnAt + plan.turn.steps.length : 0;
  const at = Math.max(Math.round(total * INTERRUPTION_AT), afterTurn);

  return at + INTERRUPTION_LINES + INTERRUPTION_TAIL <= total ? at : null;
}

export type InterruptionWhere = {
  /** Where the date is on this line, and where it was booked: a venue's own trouble only happens there. */
  place: PlaceId | string;
  venueId: PlaceId | string;
  /** The date is being wrapped up early (lib/moves.ts dateShape, a deadline): nothing interrupts a hurried goodbye. */
  wrapping: boolean;
};

/** The block a line's prompt gains: what just happened, in the same words for both sides. */
export type InterruptionNote = { just_now?: string };

/**
 * What the interruption adds to one line's prompt: `just_now` on its two lines, the same event for both sides, and
 * nothing on any other line. A venue's own trouble is dropped if they've moved on from that venue.
 */
export function interruptionNote(plan: Pick<DatePlan, "interruption" | "turn">, index: number, total: number, where: InterruptionWhere): InterruptionNote {
  const start = interruptionStart(plan, total);
  if (start === null || !plan.interruption || where.wrapping) return {};
  if (plan.interruption.kind === "venue" && baseVenue(where.place) !== baseVenue(where.venueId)) return {};

  const { event } = plan.interruption;
  if (index === start) return { just_now: `${event} It is happening right now, in front of both of you, as you speak.` };
  if (index === start + 1) return { just_now: `${event} That was a moment ago. You both saw it, and they have just reacted to it.` };

  return {};
}
