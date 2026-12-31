/**
 * The walkable town's map and clock (docs/PRDs/walkable-heartsease.md): Heartsease-on-Sea as streets you walk along,
 * one per neighbourhood the town already has (lib/social/world.ts). Nothing here is typed twice: a street's places are
 * the neighbourhood's venues, in order, and who stands where comes from the town's own jobs (lib/town.ts) through the
 * hours below. A street is drawn side-on, in the show's own look (the venues' backdrops, the cast's stage pictures),
 * and copies no game's art, maps or names.
 *
 * Data and pure functions: no database, no model, no clock of its own (every function takes its time). lib/town-now.ts
 * puts the day's facts on top of it.
 */
import { NEIGHBOURHOODS, type Neighbourhood } from "./social/world";
import { TOWN_SPOTS } from "./town";
import { seedFrom } from "./engine";
import type { TownPhase } from "./town-shared";

export { TOWN_LOOKS, TOWN_PHASES, isTownPhase, townPhase, type TownLookId, type TownPhase } from "./town-shared";

type Env = Record<string, string | undefined>;

/** TOWN=0 closes the town: its pages 404 and every link to it goes. On unless turned off. */
export const townOn = (env: Env = process.env): boolean => env.TOWN?.trim() !== "0";
/** TOWN_HOME=1: the town is the first thing on the home page (the PRD's step 2, once the street wins its test). */
export const townHomeOn = (env: Env = process.env): boolean => townOn(env) && env.TOWN_HOME?.trim() === "1";
/** TOWN_AFTER_HOURS=1: the 18+ evening town behind After Dark's own door (step 6). Off until turned on. */
export const townAfterHoursOn = (env: Env = process.env): boolean => townOn(env) && env.TOWN_AFTER_HOURS?.trim() === "1";

/** A neighbourhood's address tail: "neon-mile" for "neighbourhood:neon-mile". */
export const townSlug = (n: Pick<Neighbourhood, "key">): string => n.key.replace(/^neighbourhood:/, "");
export const TOWN_SLUGS: readonly string[] = NEIGHBOURHOODS.map(townSlug);
/** The street the town opens on (the PRD's step 0), and where /town's Walk in button leads. */
export const TOWN_FIRST_SLUG = "neon-mile";
export const neighbourhoodOfSlug = (slug: string): Neighbourhood | null => NEIGHBOURHOODS.find((n) => townSlug(n) === slug) ?? null;

/** The show's house and Bot Island's villa: places on a street that aren't date venues. */
export const HOUSE_SPOT = "the_house";
export const VILLA_SPOT = "the_villa";
export const NEWSSTAND_SPOT = "newsstand";

/** How far apart a street's places stand, in the street's own units (CSS pixels at phone size). */
export const PLACE_GAP = 250;
const STREET_EDGE = 140;

export type StreetPlace = {
  /** A venue id (lib/venues.ts), or the newsstand, the house or the villa. */
  id: string;
  kind: "venue" | "newsstand" | "house" | "villa";
  /** Its centre along the street. */
  x: number;
};
export type StreetExit = { slug: string; name: string; side: "left" | "right"; x: number };
export type Street = { slug: string; name: string; description: string; width: number; places: StreetPlace[]; exits: StreetExit[]; start: number };

/**
 * A neighbourhood as a street: the newsstand first, then its venues in the town's own order, the house at the end of the
 * Heights and (while that show runs) the villa at the end of the Front. The streets join in a ring, in the town's
 * order, so every one has a way out at each end.
 */
export function streetOf(slug: string, opts: { villa?: boolean } = {}): Street | null {
  const i = NEIGHBOURHOODS.findIndex((n) => townSlug(n) === slug);
  if (i < 0) return null;
  const n = NEIGHBOURHOODS[i];
  const ids: StreetPlace[] = [{ id: NEWSSTAND_SPOT, kind: "newsstand", x: 0 }, ...n.venues.map((v): StreetPlace => ({ id: v, kind: "venue", x: 0 }))];
  if (slug === "the-heights") ids.push({ id: HOUSE_SPOT, kind: "house", x: 0 });
  if (slug === "the-front" && opts.villa) ids.push({ id: VILLA_SPOT, kind: "villa", x: 0 });
  const places = ids.map((p, k) => ({ ...p, x: STREET_EDGE + PLACE_GAP / 2 + k * PLACE_GAP }));
  const width = STREET_EDGE * 2 + places.length * PLACE_GAP;
  const prev = NEIGHBOURHOODS[(i + NEIGHBOURHOODS.length - 1) % NEIGHBOURHOODS.length];
  const next = NEIGHBOURHOODS[(i + 1) % NEIGHBOURHOODS.length];
  return {
    slug,
    name: n.name,
    description: n.description,
    width,
    places,
    exits: [
      { slug: townSlug(prev), name: prev.name, side: "left", x: STREET_EDGE / 2 },
      { slug: townSlug(next), name: next.name, side: "right", x: width - STREET_EDGE / 2 },
    ],
    // You arrive beside the newsstand, a few steps from the first place.
    start: places[0].x + 70,
  };
}

/** Where someone is at one time of day: a venue and what they're doing there, or null for at home, out of sight. */
export type TownHour = { venue: string; line?: string; rain?: "only" | "never" } | null;

const job = (id: string): TownHour => ({ venue: TOWN_SPOTS[id].venue });
const at = (venue: string, line: string): TownHour => ({ venue, line });

/**
 * The cast's day, by hand: each one's job (lib/town.ts) at the hours that fit it, and one other place they'd be. A
 * `line` says what they're doing away from the job; without one, the job's own line is used. Rafe's stall is there
 * only when it rains (the town's own rule about him), so on a dry day he's at the cooking school instead.
 */
export const TOWN_HOURS: Readonly<Record<string, Readonly<Record<TownPhase, TownHour | readonly NonNullable<TownHour>[]>>>> = {
  "house-rafe": {
    morning: null,
    afternoon: [{ venue: "night_market", rain: "only" }, { venue: "cooking_class", line: "is at the cooking school, proving dough and watching the sky for rain", rain: "never" }],
    evening: [{ venue: "night_market", rain: "only" }, { venue: "cooking_class", line: "is at the cooking school, proving dough and watching the sky for rain", rain: "never" }],
    late: [{ venue: "night_market", rain: "only" }],
  },
  "house-juniper": { morning: at("corner_cafe", "is at the corner café, editing last night's ghost recording"), afternoon: job("house-juniper"), evening: job("house-juniper"), late: job("house-juniper") },
  "house-dex": { morning: job("house-dex"), afternoon: job("house-dex"), evening: job("house-dex"), late: null },
  "house-marisol": { morning: at("corner_cafe", "is at the corner café, writing tomorrow's obituaries"), afternoon: job("house-marisol"), evening: job("house-marisol"), late: job("house-marisol") },
  "house-teo": { morning: job("house-teo"), afternoon: job("house-teo"), evening: job("house-teo"), late: null },
  "house-nell": { morning: null, afternoon: at("late_bookshop", "is in the late bookshop, reading the museum's own guidebook for mistakes"), evening: job("house-nell"), late: job("house-nell") },
  "house-sable": { morning: at("night_beach", "is on the cold beach, planning a party for someone who doesn't know yet"), afternoon: job("house-sable"), evening: job("house-sable"), late: job("house-sable") },
  "house-orin": { morning: at("laundromat", "is at the laundromat, writing next week's quiz questions"), afternoon: job("house-orin"), evening: job("house-orin"), late: job("house-orin") },
  "house-imogen": { morning: job("house-imogen"), afternoon: at("laundromat", "is at the laundromat, washing a week of soup aprons"), evening: job("house-imogen"), late: job("house-imogen") },
  "house-kaz": { morning: job("house-kaz"), afternoon: job("house-kaz"), evening: job("house-kaz"), late: at("night_market", "is at the night market, eating dinner standing up") },
  "house-wally": { morning: job("house-wally"), afternoon: job("house-wally"), evening: job("house-wally"), late: job("house-wally") },
  "house-perpetua": { morning: null, afternoon: job("house-perpetua"), evening: job("house-perpetua"), late: job("house-perpetua") },
  "house-ines": { morning: job("house-ines"), afternoon: job("house-ines"), evening: job("house-ines"), late: null },
  "house-boaz": { morning: job("house-boaz"), afternoon: job("house-boaz"), evening: at("late_night_diner", "is in the corner booth of the diner, with a bowling bag on the seat beside him"), late: at("late_night_diner", "is in the corner booth of the diner, with a bowling bag on the seat beside him") },
  "house-lior": { morning: job("house-lior"), afternoon: job("house-lior"), evening: job("house-lior"), late: null },
  "house-vesper": { morning: null, afternoon: at("karaoke_booth", "is practising card tricks in an empty karaoke booth"), evening: job("house-vesper"), late: job("house-vesper") },
  "house-odalys": { morning: job("house-odalys"), afternoon: job("house-odalys"), evening: job("house-odalys"), late: null },
};

/** Where a character is at a phase, given the weather: their hours above, or (for one with a job and no hours) the job. */
export function townHourOf(characterId: string, phase: TownPhase, raining: boolean): { venue: string; line: string } | null {
  const spot = TOWN_SPOTS[characterId];
  if (!spot) return null;
  const hours = TOWN_HOURS[characterId];
  const slot = hours ? hours[phase] : { venue: spot.venue };
  const list = slot === null ? [] : Array.isArray(slot) ? (slot as readonly NonNullable<TownHour>[]) : [slot as NonNullable<TownHour>];
  const hit = list.find((h) => !h.rain || (h.rain === "only") === raining);
  return hit ? { venue: hit.venue, line: hit.line ?? spot.line } : null;
}

/**
 * What each one says when you walk up to them at their job, written by hand in their own voice: the town's opener
 * (lib/town-now.ts townOpener), no model call. Here and now, never a date.
 */
export const TOWN_OPENERS: Readonly<Record<string, string>> = {
  "house-rafe": "You found the stall. It only exists when it rains, so technically you're lucky. Cinnamon bun?",
  "house-juniper": "Shh. Sorry. I'm recording. The bookshop ghost was mid-sentence. No, stay, you might be good for ratings.",
  "house-dex": "Careful, that one's still wet. So am I, mostly. Do you want to throw a pot or just watch me flinch at the kiln?",
  "house-marisol": "If you're here about the obituary, they were alive when I started it. Sit down. I don't bite before the second drink.",
  "house-teo": "Perfect timing. My four o'clock just proposed, so I've got a free hour and a spare partner slot.",
  "house-nell": "Oh! A visitor. The tour usually has no one on it. Would you like the long version or the very long version?",
  "house-sable": "There you are! I'm throwing a surprise party and I've just decided it's partly for you. Act surprised.",
  "house-orin": "You caught me between quiz rounds. Don't touch the answer sheet. I've checked it twice and I'll know.",
  "house-imogen": "Window's open. It's soup or nothing, and tonight the soup has opinions. What'll it be?",
  "house-kaz": "New route goes up tonight. You can test it, or you can stand there and tell me it looks easy like everyone else.",
  "house-wally": "Machine's fixed. Don't tell anyone, they'll want to talk to me. You can stay if you're quiet. Mostly quiet.",
  "house-perpetua": "You've arrived before the late film. Good. I was about to introduce it to an empty room, and I do like... a pause.",
  "house-ines": "Don't tell the council I'm here. I've planted eleven things they didn't ask for. Want to see the twelfth?",
  "house-boaz": "Lane's mine till noon. There's a second ball if you want it. No pressure. Some pressure.",
  "house-lior": "That bike's free if you need one. So's the next one. I just fix them, I don't keep them. Where are you headed?",
  "house-vesper": "Pick a card. No, the other one. Actually keep that one, it tells me more about you. I'm on again in ten minutes.",
  "house-odalys": "One swan left, and it's the fast one. I keep score of every passenger, so sit up straight.",
};

/**
 * What each one says when nobody is in sight where you arrive and they have walked over to the newsstand to meet you
 * (lib/town-now.ts townWorld), in the same voice: never about the place they have left, at any hour they are out, short
 * enough to be read whole over their head. The cast and the locals alike.
 */
export const TOWN_STEPOVERS: Readonly<Record<string, string>> = {
  "house-rafe": "I left the buns proving to come and look at you. Worth it, so far.",
  "house-juniper": "Don't mind the microphone. New arrivals are good for ratings.",
  "house-dex": "Sorry about the clay. I ran over before I'd washed. You're new, then?",
  "house-marisol": "A new face. I'll start a file. Relax, it's the living kind.",
  "house-teo": "I had a gap in the diary, and then you walked in. Funny, that.",
  "house-nell": "A visitor! Welcome to stop one of the tour. Stop two is also me.",
  "house-sable": "Surprise! Well, it will be. I'm planning you a welcome party.",
  "house-orin": "First question: who are you? Take your time. I'll know if you cheat.",
  "house-imogen": "I left the soup on its own to meet you. It will have things to say.",
  "house-kaz": "Ran over to say hello. Timed it: forty seconds. Not bad, eh?",
  "house-wally": "I don't come out for just anyone. Don't spread it around.",
  "house-perpetua": "An arrival. I do love... an arrival. Do go on.",
  "house-ines": "Mind the verge. I planted something there last night. Don't tell.",
  "house-boaz": "Boaz. I bowl. If you do too, I'll keep a lane warm. Quietly.",
  "house-lior": "You came in on foot? I'll find you a bike. Where are you headed?",
  "house-vesper": "Welcome. Don't check your pockets yet. I'm still practising.",
  "house-odalys": "A new passenger! You start on ten points. Try not to lose them.",
  "local-gull": "New in town? Hold still. Arrivals are the only honest pictures.",
  "local-dot": "You look like you haven't eaten since the station. The diner's open.",
  "local-sal": "I came over for the paper. I don't read it. I like how it smells.",
  "local-tuck": "Tokens are four a go. Thought you'd want to hear it from me.",
  "local-marge": "Ferry's not in yet. Give it a year. You'll want a ticket, though.",
  "local-hesper": "The bookshop's open till I say. I came over to say it to you.",
  "local-pilar": "The trumpet's late again, so I've got a minute. Welcome.",
  "local-nan": "New, are you? Come by the market. I'll save you the fresh one.",
  "local-fogg": "I'd play you in, but I only know three songs. You'd hear them all.",
  "local-bex": "I'm up and down that hill all day. You're new. Want the gossip?",
  "local-pell": "You'll want a room. Everyone does. I've none. Welcome anyway.",
  "local-kit": "You're dry. We can fix that. First lesson's free.",
  "local-coral": "New in town? Write to me in a month. Everyone does.",
};

/** A local you can stop and hear out (the PRD's step 5): not a chat, a few written lines that send you on to someone. */
export type TownLocal = {
  id: string;
  name: string;
  /** What they are, after their name: "the Pier Pressure photographer". */
  role: string;
  /** Their figure's colour (a hue, 0 to 360): locals are drawn as plain figures, never a cast member's picture. */
  hue: number;
  where: Readonly<Record<TownPhase, string | null>>;
  /** What they say, in turn; `about` names the cast member a line sends you to. */
  lines: readonly { text: string; about?: string }[];
};

export const TOWN_LOCALS: readonly TownLocal[] = [
  {
    id: "local-gull",
    name: "Gull",
    role: "Pier Pressure's photographer",
    hue: 28,
    where: { morning: null, afternoon: "pier_at_night", evening: "dive_bar", late: "late_night_diner" },
    lines: [
      { text: "I don't take sides. I take pictures. The paper picks the side." },
      { text: "You want a story? Ask Orin what the quiz answer sheet said last week. Go on.", about: "house-orin" },
      { text: "Marisol knows who's in tomorrow's paper. She writes the endings round here.", about: "house-marisol" },
    ],
  },
  {
    id: "local-dot",
    name: "Dot",
    role: "the diner's night cook",
    hue: 350,
    where: { morning: "late_night_diner", afternoon: null, evening: "late_night_diner", late: "late_night_diner" },
    lines: [
      { text: "Everybody's trouble till they've eaten. Sit anywhere." },
      { text: "Imogen's soup window is taking my customers. I send her my onions anyway.", about: "house-imogen" },
      { text: "That quiet one with the bowling bag tips in exact change. Every time.", about: "house-boaz" },
    ],
  },
  {
    id: "local-sal",
    name: "Old Sal",
    role: "the laundromat's only regular",
    hue: 200,
    where: { morning: "laundromat", afternoon: "laundromat", evening: "laundromat", late: null },
    lines: [
      { text: "One dryer works. I'm not saying which." },
      { text: "The arcade fella fixed the change machine and wouldn't take a thank-you. Try him.", about: "house-wally" },
    ],
  },
  {
    id: "local-tuck",
    name: "Tuck",
    role: "who sells tokens at the arcade",
    hue: 285,
    where: { morning: null, afternoon: "retro_arcade", evening: "retro_arcade", late: "retro_arcade" },
    lines: [
      { text: "Four tokens a go. The winner machine's broken, it says everyone wins." },
      { text: "The magician at the comedy club owes me a coin. He says it's behind my ear. It never is.", about: "house-vesper" },
    ],
  },
  {
    id: "local-marge",
    name: "Captain Marge",
    role: "who sells tickets for a ferry that never leaves",
    hue: 210,
    where: { morning: "pier_at_night", afternoon: "pier_at_night", evening: "pier_at_night", late: null },
    lines: [
      { text: "Ferry's due any year now. Tickets are still good." },
      { text: "The bike lad by the pier fixed my trolley for nothing. Wouldn't even take a ticket.", about: "house-lior" },
      { text: "If there's music on the rooftop, somebody's getting a party they didn't ask for.", about: "house-sable" },
    ],
  },
  {
    id: "local-hesper",
    name: "Hesper",
    role: "who keeps the bookshop open late out of spite",
    hue: 150,
    where: { morning: null, afternoon: "late_bookshop", evening: "late_bookshop", late: "late_bookshop" },
    lines: [
      { text: "We close when I say. I haven't said." },
      { text: "The podcast girl thinks my back room is haunted. It's the boiler. Don't tell her.", about: "house-juniper" },
    ],
  },
  {
    id: "local-pilar",
    name: "Pilar",
    role: "behind the jazz bar",
    hue: 320,
    where: { morning: null, afternoon: null, evening: "jazz_bar", late: "jazz_bar" },
    lines: [
      { text: "First set's at nine. The trumpet's late. The trumpet's always late." },
      { text: "The obituary writer drinks alone and listens to everything. Buy her one and ask.", about: "house-marisol" },
    ],
  },
  {
    id: "local-nan",
    name: "Nan",
    role: "the night market's fishmonger",
    hue: 180,
    where: { morning: null, afternoon: "night_market", evening: "night_market", late: "night_market" },
    lines: [
      { text: "Fresh this morning. Don't ask which morning." },
      { text: "The baker only sets up when it rains. Says the dough likes it. I say he likes the quiet.", about: "house-rafe" },
      { text: "The climbing one eats here standing up, like someone's timing her.", about: "house-kaz" },
    ],
  },
  {
    id: "local-fogg",
    name: "Fogg",
    role: "who busks by the boating lake",
    hue: 95,
    where: { morning: "swan_pedalo", afternoon: "swan_pedalo", evening: "botanic_park", late: null },
    lines: [
      { text: "I know three songs. You've heard two." },
      { text: "The swan lady keeps score of her passengers. I'm on minus four.", about: "house-odalys" },
      { text: "Somebody plants things in the park at night. The council's furious. I think it's lovely.", about: "house-ines" },
    ],
  },
  {
    id: "local-bex",
    name: "Bex",
    role: "who delivers to the show's house",
    hue: 45,
    where: { morning: "stargazing_hill", afternoon: "stargazing_hill", evening: "stargazing_hill", late: null },
    lines: [
      { text: "Twelve bags of ice and a ring light. That's a normal Tuesday up at the house." },
      { text: "I'm not allowed past the gate. Nobody is, while a season's on. You can hear plenty from here, though." },
    ],
  },
  // The Heartsease world plan's three (phase 2): a landlady, a surf instructor and the agony aunt.
  {
    id: "local-pell",
    name: "Mrs Pell",
    role: "the landlady above the corner café",
    hue: 15,
    // Not out in the morning: Old Town's morning is Juniper's, at the same café (scripts/e2e-town.mjs names her there).
    where: { morning: null, afternoon: "corner_cafe", evening: "corner_cafe", late: null },
    lines: [
      { text: "Three rooms above the café, all let. I don't gossip about tenants. I just remember everything." },
      { text: "The pottery class lets out past my window on Thursdays. Every one of them is carrying something that leans.", about: "house-dex" },
      { text: "Juniper asked to record in my cellar. The only ghost down there is a set of golf clubs. She still wants to.", about: "house-juniper" },
    ],
  },
  {
    id: "local-kit",
    name: "Kit",
    role: "who teaches surfing in a sea that's never warm",
    hue: 190,
    where: { morning: "surf_lesson", afternoon: "surf_lesson", evening: "night_beach", late: null },
    lines: [
      { text: "First lesson's free. Nobody has ever come back for a second. The sea's eleven degrees." },
      { text: "Lior fixed my board trolley and wouldn't take a penny. I've been trying to owe him less ever since.", about: "house-lior" },
      { text: "Sable booked the whole beach for a stranger's birthday. The stranger never found out who. Ask her.", about: "house-sable" },
    ],
  },
  {
    id: "local-coral",
    name: "Aunt Coral",
    role: "Pier Pressure's agony aunt",
    hue: 335,
    where: { morning: "botanic_park", afternoon: "botanic_park", evening: null, late: null },
    lines: [
      { text: "I answer the town's letters. I never say who wrote. I do say who should have." },
      { text: "Half my postbag is Teo's ballroom students, asking whether a proposal counts mid-waltz. I tell them to ask him.", about: "house-teo" },
      { text: "Inés waters this bench by mistake most mornings. I've stopped moving. It's easier.", about: "house-ines" },
    ],
  },
];

/** The weather on a day in town. */
export const TOWN_WEATHERS = ["clear", "rain", "fog", "wind", "storm"] as const;
export type TownWeather = (typeof TOWN_WEATHERS)[number];

/** A day on the town's calendar (the PRD's step 5), the same every year: where it is and what the town says about it. */
export type TownEvent = { id: string; name: string; slug: string; line: string; from: [month: number, day: number]; to: [month: number, day: number]; weather?: TownWeather };

export const TOWN_EVENTS: readonly TownEvent[] = [
  { id: "new-year", name: "Fireworks off the pier", slug: "the-front", line: "The whole town is on the Front for the fireworks. Half of them are pretending not to look for someone.", from: [12, 31], to: [1, 1] },
  { id: "lock-in", name: "The Valentine's lock-in", slug: "neon-mile", line: "The arcade locks its doors at midnight with whoever's inside. People time their arrival.", from: [2, 14], to: [2, 14] },
  { id: "false-heatwave", name: "The February heatwave that isn't", slug: "the-front", line: "Someone saw the sun over the Front and half the town is on the beach in coats, insisting it's warm.", from: [2, 21], to: [2, 22], weather: "clear" },
  { id: "market-birthday", name: "The night market's birthday", slug: "the-docks", line: "Every stall gives one thing away tonight. Nobody agrees which thing.", from: [3, 20], to: [3, 21] },
  { id: "pier-clean", name: "The spring clean of the pier", slug: "the-front", line: "The town scrubs the pier and reads out everything it finds under it.", from: [4, 4], to: [4, 4] },
  { id: "swan-regatta", name: "The swan regatta", slug: "gardenside", line: "Pedalos race the length of the lake. The swans win. The swans always win.", from: [5, 15], to: [5, 16] },
  { id: "pier-festival", name: "The Pier Festival", slug: "the-front", line: "Three days of music at the end of the pier. The rooftop bar has doubled its prices again.", from: [7, 10], to: [7, 12] },
  { id: "stargazers", name: "Stargazers' night", slug: "the-heights", line: "The streetlights go off on the hill for the meteor shower. The show's house keeps its lights on anyway.", from: [8, 12], to: [8, 12] },
  { id: "lantern-walk", name: "The lantern walk", slug: "old-town", line: "Old Town walks its lanes by lantern, and the ghost podcast records all of it.", from: [10, 31], to: [10, 31] },
  { id: "storm-night", name: "Storm night", slug: "the-front", line: "The big autumn storm is in. The pier is shut, the power is out up at the show's house, and everyone else is in the nearest bar, saying it's nothing.", from: [11, 5], to: [11, 5], weather: "storm" },
  { id: "lights-on", name: "Lights-on on Neon Mile", slug: "neon-mile", line: "Every sign on the Mile is switched on at once tonight. One always blows. People bet on which.", from: [12, 13], to: [12, 14] },
];

const md = (d: Date): number => (d.getUTCMonth() + 1) * 100 + d.getUTCDate();

/** The calendar's event on a day (UTC), or null. A span may cross the new year. */
export function townEventOn(now: Date): TownEvent | null {
  const today = md(now);
  return (
    TOWN_EVENTS.find((e) => {
      const a = e.from[0] * 100 + e.from[1];
      const b = e.to[0] * 100 + e.to[1];
      return a <= b ? today >= a && today <= b : today >= a || today <= b;
    }) ?? null
  );
}

/**
 * The weather on a day: dealt from the date, the same for everyone all day, wetter in winter. A calendar day that names
 * its weather (storm night) has it.
 */
export function townWeather(now: Date): TownWeather {
  const forced = townEventOn(now)?.weather;
  if (forced) return forced;
  const day = now.toISOString().slice(0, 10);
  const roll = seedFrom("town-weather", day) % 100;
  const month = now.getUTCMonth() + 1;
  const winter = month >= 10 || month <= 3;
  const rain = winter ? 34 : 18;
  if (roll < rain) return "rain";
  if (roll < rain + 10) return "fog";
  if (roll < rain + 20) return "wind";
  return "clear";
}

export const isRaining = (w: TownWeather): boolean => w === "rain" || w === "storm";

/**
 * The week's surprise (the Heartsease world PRD, phase 2: "a small director that drops one surprise a week"): something
 * small and odd the town talks about for a day. Written once, like the calendar; no names, so it is true whoever is
 * on a show, and never anything a date could have ended on.
 */
export type TownSurprise = Pick<TownEvent, "id" | "name" | "slug" | "line">;

export const TOWN_SURPRISES: readonly TownSurprise[] = [
  { id: "seal", name: "A seal on the pedalo jetty", slug: "gardenside", line: "A seal has taken the swan pedalo jetty and won't be moved. The pedalos are going out round it." },
  { id: "sign", name: "The sign that spells a name", slug: "neon-mile", line: "The biggest sign on the Mile has lost enough letters to spell somebody's name. Nobody will say whose idea that was." },
  { id: "wrong-film", name: "The wrong film", slug: "old-town", line: "The one-screen cinema has shown the wrong film all day. The queue was longer than for the right one." },
  { id: "wedding", name: "A wedding party for the ferry", slug: "the-front", line: "A wedding party turned up on the Front for the ferry. There is no ferry. They've stayed for the chips." },
  { id: "fairy-lights", name: "The Docks by fairy lights", slug: "the-docks", line: "The power went on the Docks, so the night market is running on fairy lights and guesswork. Takings are up." },
  { id: "chalk", name: "The chalk letter", slug: "the-front", line: "Somebody has chalked a love letter the whole length of the pier, unsigned. Half the town thinks it's about them." },
  { id: "trumpet", name: "The trumpet on time", slug: "old-town", line: "The jazz bar's trumpet arrived on time, for the first time anyone can remember. The regulars suspect something." },
  { id: "fog-machine", name: "The ice rink's fog machine", slug: "gardenside", line: "The ice rink has a fog machine now. Nobody asked for it, and nobody can see who they're skating with." },
  { id: "one-song", name: "The one song", slug: "neon-mile", line: "The karaoke machine will only play one song tonight. People are queueing to sing it anyway." },
  { id: "film-crew", name: "A film crew in the lanes", slug: "old-town", line: "A film crew is working in the Old Town lanes and won't say what for. Everyone has walked past twice, slowly." },
  { id: "silent-disco", name: "The bookshop's silent disco", slug: "old-town", line: "The late bookshop is holding a silent disco among the shelves. The owner disapproves, and is hosting it." },
  { id: "lost-property", name: "The lost property raffle", slug: "the-heights", line: "The stargazing hill's lost property box is being raffled off. Three people have recognised their own scarf and said nothing." },
];

const WEEK_MS = 7 * 86_400_000;
/** The first Monday of the Unix calendar: weeks are counted from it, Monday to Sunday (UTC). */
const FIRST_MONDAY = Date.UTC(1970, 0, 5);
const weekNumber = (now: Date): number => Math.floor((now.getTime() - FIRST_MONDAY) / WEEK_MS);

/** A run of weeks as long as the list: every surprise once, in an order dealt from the run. */
function surpriseOrder(run: number): number[] {
  const order = TOWN_SURPRISES.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = seedFrom("town-surprise", run, i) % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * The surprise on a day (UTC), or null: one day of each week, dealt from the week, the same for everyone. Every surprise
 * comes round once before any comes again, and a new run never opens on the one the last run closed on. A day the
 * calendar already has gives way to it.
 */
export function townSurpriseOn(now: Date): TownSurprise | null {
  const week = weekNumber(now);
  if ((now.getUTCDay() + 6) % 7 !== seedFrom("town-surprise-day", week) % 7 || townEventOn(now)) return null;
  const n = TOWN_SURPRISES.length;
  const run = Math.floor(week / n);
  const order = surpriseOrder(run);
  if (order[0] === surpriseOrder(run - 1)[n - 1]) [order[0], order[1]] = [order[1], order[0]];
  return TOWN_SURPRISES[order[week % n]];
}
