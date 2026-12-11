/**
 * Pawchelor (2026-12-11, the expansion ideas doc, idea 22, joined with alterpaw): a visitor's pet goes on a playdate
 * with one of the house cast's pets, the owner calls it from the sofa, and the result is a page made to be sent.
 * A playdate, never a date: these are animals, it is PG, and nothing here touches the dating show's engine.
 *
 * Pure, no model and no database, like the quiz (lib/type-quiz.ts): the same answers always tell the same story, so a
 * result's link is the result. The form asks what alterpaw asks (a name, dog/cat/other, up to three traits, an alter
 * ego from alterpaw's six), so one set of answers works in both places and each links to the other.
 *
 * What keeps it safe: the only free text is the pet's name, which passes the show's text checks before it is shown
 * (readPaw); traits are picked from a list here, never typed; a pet is not a character (it has no row anywhere, so it
 * can never reach the swipe deck, companions, Studio or After Dark); and the result page is never indexed.
 */
import { HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import { msg } from "./i18n/translate";
import { checkSheetText, checkShowText } from "./safety";

export const PAWCHELOR_PATH = "/pawchelor";
export const PAWCHELOR_RESULT_PATH = `${PAWCHELOR_PATH}/result`;
export const PAW_NAME_MAX = 30;
export const PAW_TRAITS_MAX = 3;

/** alterpaw's own three (its form's `species`). */
export const PAW_SPECIES = ["dog", "cat", "other"] as const;
export type PawSpecies = (typeof PAW_SPECIES)[number];
export const PAW_SPECIES_LABELS: Record<PawSpecies, string> = { dog: msg("Dog"), cat: msg("Cat"), other: msg("Something else") };

/** alterpaw's six alter egos, by its ids, so a link carries one both ways. */
export const PAW_EGOS = ["crime-boss", "corrupt-ceo", "washed-up-rock-star", "celebrity-chef", "retired-spy", "reality-tv-villain"] as const;
export type PawEgo = (typeof PAW_EGOS)[number];
export const PAW_EGO_LABELS: Record<PawEgo, string> = {
  "crime-boss": msg("Crime boss"),
  "corrupt-ceo": msg("Corrupt CEO"),
  "washed-up-rock-star": msg("Washed-up rock star"),
  "celebrity-chef": msg("Celebrity chef"),
  "retired-spy": msg("Retired spy"),
  "reality-tv-villain": msg("Reality TV villain"),
};

/** How each alter ego walks in. `{name}` is the visitor's pet. */
const ARRIVALS: Record<PawEgo, string> = {
  "crime-boss": msg("{name} arrives eleven minutes late, on purpose, and sniffs the doormat like it owes money."),
  "corrupt-ceo": msg("{name} walks in like someone who bought the building this morning and is here to announce changes."),
  "washed-up-rock-star": msg("{name} arrives late, blames the tour bus, and knocks over a plant as an encore nobody asked for."),
  "celebrity-chef": msg("{name} arrives, inspects the food bowl, and makes it clear the kitchen will be hearing about this."),
  "retired-spy": msg("{name} is already inside. Nobody saw how. The exits have been counted twice."),
  "reality-tv-villain": msg("{name} arrives, looks straight at the nearest phone camera, and makes one thing clear: not here to make friends."),
};

export const PAW_TRAITS = ["zoomies", "food", "dramatic", "lazy", "thief", "loud", "clingy", "snob", "scared", "escape", "charmer", "stubborn"] as const;
export type PawTrait = (typeof PAW_TRAITS)[number];
export const PAW_TRAIT_LABELS: Record<PawTrait, string> = {
  zoomies: msg("Gets the zoomies"),
  food: msg("Would do anything for food"),
  dramatic: msg("Dramatic about everything"),
  lazy: msg("Professional napper"),
  thief: msg("Steals socks"),
  loud: msg("Has opinions, loudly"),
  clingy: msg("Never leaves your side"),
  snob: msg("Judges everyone"),
  scared: msg("Afraid of the vacuum"),
  escape: msg("Escape artist"),
  charmer: msg("Loves every stranger"),
  stubborn: msg("Does not take orders"),
};

/** What each trait does to the afternoon. */
const TRAIT_BEATS: Record<PawTrait, string> = {
  zoomies: msg("Then the zoomies hit. {name} does nine laps of the sofa, and the coffee table is no longer where it was."),
  food: msg("{name} finds the treat jar within a minute and sits beside it, staring, like a negotiator with all day."),
  dramatic: msg("A paw gets lightly stepped on. {name} falls over, slowly, and stays down until someone has said sorry twice."),
  lazy: msg("Halfway through, {name} falls asleep in the only sunbeam in the room and cannot be reached for comment."),
  thief: msg("A sock goes missing. {name} has never seen that sock, and is sitting on it."),
  loud: msg("{name} has a lot to say about the doorbell, the neighbour, a leaf, and then the doorbell again."),
  clingy: msg("{name} sits exactly on top of the host and treats any gap between them as an emergency."),
  snob: msg("{name} looks at the offered toy the way a critic looks at a set menu, and walks around it."),
  scared: msg("Someone opens the cupboard with the vacuum in it. {name} leaves the room without touching the floor."),
  escape: msg("For four minutes {name} is simply gone. The back gate is open. The latch is on the inside."),
  charmer: msg("{name} greets the delivery driver, the neighbour and a passing jogger as if each were the love of a lifetime."),
  stubborn: msg("Asked to come inside, {name} sits down in the garden and studies the horizon. It takes a while."),
};

export type PawOutcome = "second" | "friends" | "disaster";
export const PAW_OUTCOME_LABELS: Record<PawOutcome, string> = {
  second: msg("A second playdate"),
  friends: msg("Friends at the park"),
  disaster: msg("A beautiful disaster"),
};
/** How it ends, whoever the host was. `{name}` and `{pet}`. */
const ENDINGS: Record<PawOutcome, string> = {
  second: msg("By the end, {name} and {pet} are sharing one bed built for half a pet, and neither will be told to move."),
  friends: msg("{name} and {pet} part on good terms: one polite sniff each, and a look that means same park, different benches."),
  disaster: msg("It ends with a lamp on the floor, {name} and {pet} each looking at the other, and one very fast goodbye."),
};

/**
 * The house cast's pets: written here by hand, each owned by one of the show's characters, who watches from the sofa
 * and says how it went in their own voice. Authoring decisions about fictional animals.
 */
export type HousePet = {
  id: string;
  name: string;
  /** Shown beside the name; no picture is drawn or stored. */
  emoji: string;
  kind: string;
  about: string;
  owner: string;
  opening: string;
  loves: readonly PawTrait[];
  hates: readonly PawTrait[];
  /** The alter ego this pet falls for, and the one it can't stand. */
  fallsFor: PawEgo;
  cantStand: PawEgo;
  says: Record<PawOutcome, string>;
};

export const HOUSE_PETS: readonly HousePet[] = [
  {
    id: "souffle",
    name: "Soufflé",
    emoji: "🐕",
    kind: msg("Pomeranian"),
    about: msg("Rises to every occasion. Collapses at the first loud noise."),
    owner: "house-rafe",
    opening: msg("Soufflé, Rafe's Pomeranian, greets the guest like a standing ovation, then waits to hear it was the best greeting of the day."),
    loves: ["dramatic", "food", "charmer"],
    hates: ["lazy", "snob"],
    fallsFor: "celebrity-chef",
    cantStand: "reality-tv-villain",
    says: {
      second: msg("That, my friends, is a perfect rise. Same time next week, and I'm baking for both of them."),
      friends: msg("A solid bake. No soggy bottom, no fireworks. They'll nod at each other in the park."),
      disaster: msg("I've been banned from three baking competitions, and not one of them ended like that."),
    },
  },
  {
    id: "footnote",
    name: "Footnote",
    emoji: "🐈",
    kind: msg("Grey cat"),
    about: msg("Sits on whichever book is being read. Has finished none of them."),
    owner: "house-nell",
    opening: msg("Footnote, Nell's grey cat, looks up from the book currently being sat on, blinks once, and files the guest under 'pending'."),
    loves: ["lazy", "snob", "scared"],
    hates: ["zoomies", "loud"],
    fallsFor: "retired-spy",
    cantStand: "washed-up-rock-star",
    says: {
      second: msg("Footnote shared the windowsill. I've been asking for a corner of that windowsill for six years."),
      friends: msg("One hiss in an hour. I checked, and that is well within the normal range."),
      disaster: msg("I have read about this. I did not expect to see it on my own carpet."),
    },
  },
  {
    id: "mayhem",
    name: "Mayhem",
    emoji: "🐾",
    kind: msg("Ferret"),
    about: msg("Has never finished a thought. Owns one of every guest's socks."),
    owner: "house-sable",
    opening: msg("Mayhem, Sable's ferret, has already stolen one of the guest's toys and come back to see if there are more."),
    loves: ["zoomies", "thief", "escape"],
    hates: ["stubborn", "snob", "lazy"],
    fallsFor: "crime-boss",
    cantStand: "corrupt-ceo",
    says: {
      second: msg("They broke two things and fell asleep in a party hat. Best guests I've ever had, and I throw parties for strangers."),
      friends: msg("Nobody bit anybody! Honestly, quieter than my last three parties."),
      disaster: msg("Okay, the lamp was already like that. Mostly. We are not talking about the lamp."),
    },
  },
  {
    id: "dowager",
    name: "The Dowager",
    emoji: "🐩",
    kind: msg("Elderly poodle"),
    about: msg("Has never hurried. Owns the chaise and lets people borrow it."),
    owner: "house-perpetua",
    opening: msg("The Dowager, Perpetua's elderly poodle, does not get up. One eyebrow rises, and that is the greeting."),
    loves: ["snob", "stubborn", "dramatic"],
    hates: ["thief", "clingy", "zoomies"],
    fallsFor: "corrupt-ceo",
    cantStand: "crime-boss",
    says: {
      second: msg("The Dowager moved over on the chaise. In this house, darling, that is a standing ovation."),
      friends: msg("Perfectly civil. A scene with no villain in it. Pleasant, and I shall have forgotten it by Thursday."),
      disaster: msg("I was killed off twice, darling, and neither exit was as dramatic as that one."),
    },
  },
];

export type Paw = { name: string; species: PawSpecies; ego: PawEgo; traits: PawTrait[]; with: string | null };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const isOf = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);

/** A pet's name as the page will show it: letters, digits, spaces and a few marks, one line, 30 at most. */
export function cleanPawName(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} .'’-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PAW_NAME_MAX)
    .trim();
}

export type PawRead = { ok: true; paw: Paw } | { ok: false; reason: "missing" | "name" };

/**
 * The form's answers from a result's address (`?name=Biscuit&species=dog&ego=retired-spy&t=food&t=thief&with=mayhem`).
 * `traits=food,thief` is read too, which is how a link from alterpaw can carry them. A name the show's text checks
 * refuse is turned away here, so no page or card ever shows it.
 */
export function readPaw(params: Record<string, string | string[] | undefined>): PawRead {
  const name = cleanPawName(one(params.name));
  const species = one(params.species);
  const ego = one(params.ego);
  if (!name || !isOf(PAW_SPECIES, species) || !isOf(PAW_EGOS, ego)) return { ok: false, reason: "missing" };
  if (!checkSheetText({ name }).ok || !checkShowText({ name }).ok) return { ok: false, reason: "name" };
  const picked = [...many(params.t), ...one(params.traits).split(",")].map((x) => x.trim());
  const traits = [...new Set(picked.filter((x): x is PawTrait => isOf(PAW_TRAITS, x)))].slice(0, PAW_TRAITS_MAX);
  const withRaw = one(params.with);
  return { ok: true, paw: { name, species, ego, traits, with: HOUSE_PETS.some((p) => p.id === withRaw) ? withRaw : null } };
}

/** What the form can be opened with (a link from alterpaw, or "change my answers"): never checked, only prefilled. */
export function pawPrefill(params: Record<string, string | string[] | undefined>): { name: string; species: PawSpecies | null; ego: PawEgo | null; traits: PawTrait[] } {
  const species = one(params.species);
  const ego = one(params.ego);
  const picked = [...many(params.t), ...one(params.traits).split(",")].map((x) => x.trim());
  return {
    name: cleanPawName(one(params.name)),
    species: isOf(PAW_SPECIES, species) ? species : null,
    ego: isOf(PAW_EGOS, ego) ? ego : null,
    traits: [...new Set(picked.filter((x): x is PawTrait => isOf(PAW_TRAITS, x)))].slice(0, PAW_TRAITS_MAX),
  };
}

export function pawQuery(p: Paw, withId: string | null = p.with): string {
  const q = new URLSearchParams({ name: p.name, species: p.species, ego: p.ego });
  for (const t of p.traits) q.append("t", t);
  if (withId) q.set("with", withId);
  return q.toString();
}
export const pawResultHref = (p: Paw, withId: string | null = p.with) => `${PAWCHELOR_RESULT_PATH}?${pawQuery(p, withId)}`;
export const pawCardPath = (p: Paw, withId: string) => `/api/og/pawchelor?${pawQuery(p, withId)}`;

/** FNV-1a: a small, stable number from the answers, so the matchmaker and the score's wobble never change. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export type PawTake = { trait: PawTrait; took: "loved" | "hated" | "missed" };
export type Playdate = {
  pet: HousePet;
  owner: HouseCharacter;
  /** 0 to 100, for the page's meter. */
  score: number;
  outcome: PawOutcome;
  /** The afternoon, in order: each a catalog string with `{name}` and `{pet}` to fill. */
  beats: string[];
  /** The owner's verdict from the sofa, in their voice. */
  says: string;
  takes: PawTake[];
  /** The other three hosts, for "try another". */
  others: HousePet[];
};

const SECOND_AT = 68;
const FRIENDS_AT = 45;

/**
 * The playdate these answers get. The host is the one in the link (`with`), or the show's pick: steady for the same
 * pet, spread across the four. The score starts in the middle, goes up for what the host loves and down for what it
 * can't stand, and wobbles a little by name so two pets with the same answers don't always tie.
 */
export function playdate(p: Paw): Playdate {
  const seed = `${p.name.toLowerCase()}|${p.species}|${p.ego}`;
  const pet = HOUSE_PETS.find((x) => x.id === p.with) ?? HOUSE_PETS[hash(seed) % HOUSE_PETS.length];
  const owner = HOUSE_CHARACTERS.find((c) => c.id === pet.owner)!;
  const takes: PawTake[] = p.traits.map((trait) => ({ trait, took: pet.loves.includes(trait) ? "loved" : pet.hates.includes(trait) ? "hated" : "missed" }));
  const wobble = (hash(`${seed}|${pet.id}`) % 13) - 6;
  const raw =
    56 + takes.filter((x) => x.took === "loved").length * 14 - takes.filter((x) => x.took === "hated").length * 17 + (p.ego === pet.fallsFor ? 12 : p.ego === pet.cantStand ? -12 : 0) + wobble;
  const score = Math.max(4, Math.min(99, raw));
  const outcome: PawOutcome = score >= SECOND_AT ? "second" : score >= FRIENDS_AT ? "friends" : "disaster";
  const beats = [ARRIVALS[p.ego], pet.opening, ...p.traits.map((x) => TRAIT_BEATS[x]), ENDINGS[outcome]];
  return { pet, owner, score, outcome, beats, says: pet.says[outcome], takes, others: HOUSE_PETS.filter((x) => x.id !== pet.id) };
}

/** The owner's page with the visit tagged, opening on a text from them (?text=1, lib/companion-preview.ts). */
export const pawOwnerTextHref = (ownerId: string) => `/characters/${encodeURIComponent(ownerId)}?${new URLSearchParams({ utm_source: "pawchelor", utm_medium: "tool", text: "1" })}`;

/**
 * alterpaw's address (ALTERPAW_URL, e.g. the product's own domain): unset, and no page links to it. It is a setting,
 * not a constant, because the product's address is its owner's to choose and change.
 */
export function alterpawBase(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.ALTERPAW_URL?.trim();
  if (!raw || !URL.canParse(raw)) return null;
  const u = new URL(raw);
  return u.protocol === "https:" ? u.origin : null;
}

/**
 * This pet on alterpaw, with the same answers in the link (name, species, alter ego, and the traits as its form's
 * words) so nothing is typed twice. Null while ALTERPAW_URL is unset.
 */
export function alterpawHref(p: Paw, env: Record<string, string | undefined> = process.env): string | null {
  const base = alterpawBase(env);
  if (!base) return null;
  const q = new URLSearchParams({ name: p.name, species: p.species, ego: p.ego });
  if (p.traits.length) q.set("traits", p.traits.map((x) => PAW_TRAIT_LABELS[x]).join("|"));
  q.set("utm_source", "botchelor");
  q.set("utm_medium", "pawchelor");
  return `${base}/?${q}`;
}
