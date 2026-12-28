/**
 * The relationship trope generator (app/tools/relationship-trope-generator): romance tropes for a ship, six at a time,
 * by mood.
 *
 * Pure and deterministic, like the place and OC name generators (lib/place-names.ts, lib/oc-names.ts): no model, no
 * randomness, no database. A mood and a batch number always give the same six tropes, so every page is a link anyone
 * can share. Each trope is hand-written: its name (a generic genre term, never one book's, show's, film's, game's or
 * fandom's), how it goes in a line, its mood, and a first scene with {A} and {B} where the two characters go.
 *
 * Two names are optional. With them, every first scene reads with the names in; a name the content filter refuses
 * (lib/safety.ts), or one that isn't a name, is "A" or "B" instead and never shown back.
 *
 * Added 2026-11-23: the ship tools are the only pages search sends people to, and people who ship characters also
 * search for "relationship trope generator", "romance trope generator" and "random trope generator".
 *
 * English here, as agents read them (lib/mcp/oc-tools.ts); the page translates each where it shows it.
 */
import { english, msg, type T } from "./i18n/translate";
import { listIn, midSentence, openSentence, type Words } from "./i18n/words";
import { seeded } from "./oc-name-pools";
import { checkFields } from "./safety";
import { readName, SHIP_NAME_MAX, shipHref } from "./ship-names";
import { normalized } from "./text";
import { TROPE_MOODS, TROPES_PATH, type TropeMood } from "./tool-paths";

export { TROPE_MOODS, TROPES_PATH };

export type { TropeMood };

/** How many tropes one page shows. */
export const TROPES_SHOWN = 6;

/** The highest batch an address takes; past it the batch number wraps around. */
export const TROPES_MAX_BATCH = 999;

/** The longest name the form takes (the ship name generator's, so a name carries over to its ship names). */
export const TROPE_NAME_MAX = SHIP_NAME_MAX;

export type Trope = {
  /** Its address-safe name, unique across the pool. */
  id: string;
  name: string;
  /** How it goes, in a line. */
  how: string;
  mood: TropeMood;
  /** The first scene, with {A} and {B} where the two characters go. */
  scene: string;
};

export const TROPE_MOOD_INFO: Record<TropeMood, { label: string; title: string; blurb: string }> = {
  sweet: {
    label: msg("Sweet"),
    title: msg("Sweet romance trope generator"),
    blurb: msg("Soft, warm tropes for a ship that makes people smile: childhood friends, meet-cutes, pen pals and small towns."),
  },
  "slow-burn": {
    label: msg("Slow burn"),
    title: msg("Slow burn trope generator"),
    blurb: msg("Tropes that take their time: enemies to lovers, mutual pining, forced proximity and a great deal of almost."),
  },
  angsty: {
    label: msg("Angsty"),
    title: msg("Angst trope generator"),
    blurb: msg("Tropes that hurt in the best way: second chances, star-crossed lovers, hurt/comfort and the things left unsaid."),
  },
  funny: {
    label: msg("Funny"),
    title: msg("Rom-com trope generator"),
    blurb: msg("Tropes for a ship that bickers: fake dating, grumpy/sunshine, rival shops and a text sent to the wrong number."),
  },
  flirty: {
    label: msg("Flirty"),
    title: msg("Flirty romance trope generator"),
    blurb: msg("Spicy, but PG: only one bed, a cover kiss, a slow dance and a jealous look across a crowded room."),
  },
};

const trope = (mood: TropeMood, name: string, how: string, scene: string): Trope => ({
  id: name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, ""),
  name,
  how,
  mood,
  scene,
});

/** Every trope, twelve a mood. Generic genre terms only. */
export const TROPES: readonly Trope[] = [
  // Sweet
  trope("sweet", msg("Childhood friends to lovers"), msg("They've known each other forever, and one day it's suddenly different."), msg("{A} finds the friendship bracelet {B} made them when they were nine, still in a drawer, and doesn't say a word.")),
  trope("sweet", msg("Friends to lovers"), msg("The person who knows them best was right there the whole time."), msg("{B} falls asleep on {A}'s shoulder during movie night, and {A} doesn't move for two hours.")),
  trope("sweet", msg("Meet-cute"), msg("A chance collision neither of them can stop thinking about."), msg("{A} and {B} reach for the last copy of the same book at the same second.")),
  trope("sweet", msg("Small-town romance"), msg("A slower life, a nosy town, and someone worth staying for."), msg("{A} is new in town, and {B} is the only one at the bakery who doesn't already know their whole story.")),
  trope("sweet", msg("Secret admirer"), msg("Someone has been leaving notes, and the handwriting looks familiar."), msg("{B} finds a third unsigned note in their locker and starts comparing handwriting, beginning with {A}'s.")),
  trope("sweet", msg("Found family"), msg("A group of misfits who chose each other, and two of them falling for each other inside it."), msg("{A} and {B} are the last two awake after the group's holiday dinner, doing the dishes and not hurrying.")),
  trope("sweet", msg("Pen pals"), msg("They fell for each other's words before they ever met."), msg("{A} finally meets their pen pal at the station, and it's {B}, who they already know and can't stand.")),
  trope("sweet", msg("Next-door neighbours"), msg("They share a wall, then a hallway, then slowly everything else."), msg("{A}'s parcels keep turning up at {B}'s door, and {B} keeps bringing them over with two coffees.")),
  trope("sweet", msg("Holiday romance"), msg("A festive season, one shared tradition, and a reason to stay."), msg("{A} and {B} are stuck judging the town's holiday cookie contest together, and they disagree on every cookie.")),
  trope("sweet", msg("Soft only for them"), msg("Cold to the whole world, except the one person they're gentle with."), msg("Everyone is a little scared of {A}, right up until they watch {A} save the last slice of cake for {B}.")),
  trope("sweet", msg("Teach me"), msg("One teaches the other a skill, and they both learn something else."), msg("{A} agrees to teach {B} to cook before {B}'s family visits, with three weeks to go and no talent at all.")),
  trope("sweet", msg("Soulmates"), msg("The world keeps putting them in the same place until they notice."), msg("{A} and {B} keep turning up at the same places all week, until it stops looking like a coincidence.")),
  // Slow burn
  trope("slow-burn", msg("Slow burn"), msg("A hundred small moments before anyone says a word."), msg("{A} and {B} have worked side by side for a year, and today {A} notices that {B} remembered how they take their tea.")),
  trope("slow-burn", msg("Mutual pining"), msg("Both are hopelessly in love, and each is sure the other isn't."), msg("{A} and {B} each ask the same friend, on the same day, whether the other one is seeing anyone.")),
  trope("slow-burn", msg("Enemies to lovers"), msg("They can't stand each other, until they can't stand being apart."), msg("{A} and {B} are made to share an office after years of trying to beat each other at everything.")),
  trope("slow-burn", msg("Coworkers to lovers"), msg("They share a desk, a deadline and a growing problem."), msg("{A} and {B} are the last two left in the office the night before the big launch.")),
  trope("slow-burn", msg("Forced proximity"), msg("Stuck together, with nowhere to go and nothing to do but talk."), msg("A storm closes the roads, and {A} and {B} are stranded at the same tiny inn for three days.")),
  trope("slow-burn", msg("Road trip"), msg("A long drive, one shared playlist, and too many hours to avoid the truth."), msg("{A} needs a ride across the country, and {B} is the only one they know with a car.")),
  trope("slow-burn", msg("Bodyguard romance"), msg("Keeping someone safe means never leaving their side."), msg("{B} is hired to protect {A}, who has made it very clear they don't want protecting.")),
  trope("slow-burn", msg("Will they, won't they"), msg("Everyone can see it except the two of them."), msg("{A} and {B}'s friends start a betting pool on when the two of them will finally admit it.")),
  trope("slow-burn", msg("Long distance"), msg("Miles apart, holding on through messages and late-night calls."), msg("{A} and {B} keep a call going across six time zones while one of them falls asleep.")),
  trope("slow-burn", msg("Marriage of convenience"), msg("They said yes for practical reasons, and feelings were never part of the deal."), msg("{A} and {B} sign the papers on Monday and argue about the thermostat on Tuesday.")),
  trope("slow-burn", msg("Royal and commoner"), msg("A crown on one side, an ordinary life on the other."), msg("{A} is a royal in disguise, spending one summer working at {B}'s family café.")),
  trope("slow-burn", msg("Secret identity"), msg("One of them is hiding who they really are, and it's getting harder."), msg("{B} keeps getting rescued by a masked stranger who laughs exactly like {A}.")),
  // Angsty
  trope("angsty", msg("Second chance romance"), msg("They loved each other once, it fell apart, and now they meet again."), msg("{A} walks into a friend's wedding and sees {B}, five years after they stopped calling each other.")),
  trope("angsty", msg("Star-crossed lovers"), msg("Their families, sides or worlds say no."), msg("{A} and {B} meet at the peace talks between their two feuding families.")),
  trope("angsty", msg("Hurt/comfort"), msg("One of them is hurting, and the other refuses to leave."), msg("{B} turns up at {A}'s door at two in the morning, soaked from the rain, and says they didn't know where else to go.")),
  trope("angsty", msg("Unrequited love"), msg("One of them has loved the other for years without a word."), msg("{A} helps {B} plan a date with someone else, and smiles the whole way through.")),
  trope("angsty", msg("Secret relationship"), msg("They're together, and nobody can know."), msg("{A} and {B} act like strangers at the company party, then meet on the fire escape.")),
  trope("angsty", msg("Amnesia"), msg("One of them forgot everything, including the two of them."), msg("{A} wakes up in hospital and politely asks {B} who they are.")),
  trope("angsty", msg("Love triangle"), msg("Two people, one heart, and a choice nobody wants to make."), msg("{A} has two tickets to the festival, and both {B} and {B}'s best friend think one of them is theirs.")),
  trope("angsty", msg("Noble sacrifice"), msg("One of them walks away, sure it's the only way to keep the other safe."), msg("{B} leaves {A} a letter that says goodbye and doesn't say why.")),
  trope("angsty", msg("Misunderstanding"), msg("One overheard sentence, taken the wrong way, and months of silence."), msg("{A} overhears half of {B}'s phone call and draws exactly the wrong conclusion.")),
  trope("angsty", msg("Redemption arc"), msg("One of them did something hard to forgive, and is trying to earn the way back."), msg("{A} comes home to help rebuild the town {B} swore they'd never forgive them for leaving.")),
  trope("angsty", msg("Running out of time"), msg("They meet with a deadline: someone has to leave at the end of summer."), msg("{A} and {B} count down the last week before {B}'s flight, and neither says what they want to.")),
  trope("angsty", msg("Right person, wrong time"), msg("They keep meeting at the wrong moment, again and again."), msg("{A} and {B} meet on the day one of them moves away, for the third time in ten years.")),
  // Funny
  trope("funny", msg("Grumpy/sunshine"), msg("One scowls at everything, the other is pure sunshine, and somehow it works."), msg("{B} cheerfully decorates {A}'s desk for the fifth time this week, and {A} hates decorations.")),
  trope("funny", msg("Fake dating"), msg("They pretend to be a couple for a good reason, and it gets out of hand."), msg("{A} needs a date for their sister's wedding, and {B} owes them a favour.")),
  trope("funny", msg("Rivals to lovers"), msg("Always competing, always keeping score, and slowly losing their heads."), msg("{A} and {B} enter the same baking competition, and both swear they're going to win.")),
  trope("funny", msg("Mistaken identity"), msg("One of them is taken for someone else, and plays along."), msg("{A} is mistaken for {B}'s blind date, and decides not to correct anyone.")),
  trope("funny", msg("The bet"), msg("It started as a bet. It was never supposed to be real."), msg("{A}'s friends bet them they can't get {B} to say yes to a date, and {B} says yes on the first try.")),
  trope("funny", msg("Opposites attract"), msg("Night owl and early bird, chaos and order, and no reason it should work."), msg("{A} the planner and {B} the walking disaster are put in charge of the office party together.")),
  trope("funny", msg("Roommates"), msg("Shared rent, shared kitchen, shared tension."), msg("{A} and {B} answer the same flat advert, and both refuse to back out.")),
  trope("funny", msg("Sworn off love"), msg("One of them is done with dating. Completely. Absolutely."), msg("{A} has just announced they're finished with romance forever, and then {B} walks in.")),
  trope("funny", msg("Matchmaker in love"), msg("Setting the other one up, and quietly making sure it never works."), msg("{A} keeps arranging dates for {B}, and keeps finding a reason each one is wrong.")),
  trope("funny", msg("Rival shops"), msg("Two shops on the same street, and a feud the whole town follows."), msg("{A}'s coffee shop and {B}'s tea shop open on the same street on the same day.")),
  trope("funny", msg("Wrong number"), msg("A message sent to the wrong person, and a conversation that won't stop."), msg("{A} texts a wrong number to complain about their awful day, and {B} texts back.")),
  trope("funny", msg("Bickering couple"), msg("They argue about everything, and everyone else knows why."), msg("{A} and {B} spend the whole quiz night arguing about every answer, and somehow win.")),
  // Flirty
  trope("flirty", msg("Only one bed"), msg("The hotel made a mistake, and there's exactly one bed."), msg("{A} offers to sleep in the armchair, and {B} says that's ridiculous.")),
  trope("flirty", msg("Jealousy"), msg("One sees the other flirting with someone else, and suddenly understands."), msg("{A} watches someone flirt with {B} at the party, and has to leave the room.")),
  trope("flirty", msg("The cover kiss"), msg("A kiss to blend in or sell a story. Just the one. It means nothing."), msg("{A} and {B} are about to be spotted, so {A} pulls {B} into a kiss to hide their faces.")),
  trope("flirty", msg("Undercover couple"), msg("Two agents posing as a couple, and the cover is getting very convincing."), msg("{A} and {B} go undercover as newlyweds at a grand hotel, and the staff keep sending champagne.")),
  trope("flirty", msg("Banter"), msg("Every insult they trade sounds a lot like flirting."), msg("{A} and {B} keep score of their best lines on a napkin across the bar.")),
  trope("flirty", msg("Summer fling"), msg("A beach town, one summer, and a promise not to fall for each other."), msg("{A} and {B} agree to a summer fling with one rule: nobody falls in love.")),
  trope("flirty", msg("Who did this to you"), msg("One look at the other one hurt, and they're ready to take on the world."), msg("{B} comes back with a scraped knee, and {A} goes very quiet: \"Who did this?\"")),
  trope("flirty", msg("First touch"), msg("One small touch, and neither of them can think about anything else."), msg("{A}'s hand brushes {B}'s as they both reach for the popcorn, and neither of them moves.")),
  trope("flirty", msg("The rescue"), msg("One saves the other, and the thank-you takes a while."), msg("{A} pulls {B} out of the lake after the boat tips over, and they're both laughing too hard to swim.")),
  trope("flirty", msg("Famous meets normal"), msg("One of them is famous, and the other has no idea who they are."), msg("{A} asks the stranger at the coffee shop for help with the crossword, not knowing {B} is a famous actor.")),
  trope("flirty", msg("Stuck in a lift"), msg("A broken lift, two strangers and a very long wait."), msg("{A} and {B} are stuck in a lift for two hours with one granola bar between them.")),
  trope("flirty", msg("One dance"), msg("One slow dance, and nothing is quite the same afterwards."), msg("{A} needs a partner for the dance competition, and {B} is the only one who knows the steps.")),
];

/** A trope's first scene with the two names in, in `t`'s language. */
export function firstScene({ scene }: Trope, names: { a: string; b: string }, t: T = english): string {
  return t(scene, { A: names.a, B: names.b });
}

/** The pool a mood draws from (every trope, moods taking turns, when there's no mood). */
function pool(mood: TropeMood | null): readonly Trope[] {
  return mood ? TROPES.filter((tr) => tr.mood === mood) : TROPES;
}

/** One round through the pool in a seeded order; with no mood, the moods take turns so a page mixes them. */
function round(mood: TropeMood | null, n: number): Trope[] {
  const rand = seeded(`tropes|${mood ?? "mixed"}|${n}`);

  const shuffle = <T,>(list: readonly T[]): T[] => {
    const out = [...list];

    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }

    return out;
  };

  if (mood) return shuffle(pool(mood));
  const byMood = TROPE_MOODS.map((m) => shuffle(pool(m)));
  const out: Trope[] = [];

  for (let i = 0; out.length < TROPES.length; i++) for (const list of byMood) if (list[i]) out.push(list[i]);

  return out;
}

/**
 * A page of tropes: TROPES_SHOWN of them, none twice. Batches walk through the pool in rounds (each round its own
 * order), so "Six more tropes" shows new ones until the pool runs out, then starts a fresh round. The same mood and
 * batch always give the same page.
 */
export function tropes({ mood = null, batch = 1 }: { mood?: TropeMood | null; batch?: number }): Trope[] {
  const size = pool(mood).length;
  const rounds = new Map<number, Trope[]>();
  const out: Trope[] = [];
  const seen = new Set<string>();

  for (let i = (batch - 1) * TROPES_SHOWN; out.length < Math.min(TROPES_SHOWN, size); i++) {
    const r = Math.floor(i / size);

    if (!rounds.has(r)) rounds.set(r, round(mood, r));
    const tr = rounds.get(r)![i % size];

    if (seen.has(tr.id)) continue;
    seen.add(tr.id);
    out.push(tr);
  }

  return out;
}

/** A mood from an address segment ("slow-burn", "Slow burn" and "slowburn" all read as slow burn), or null. */
export function readTropeMood(raw: unknown): TropeMood | null {
  if (typeof raw !== "string") return null;
  const s = raw.toLowerCase().replace(/[^a-z]/g, "");

  return TROPE_MOODS.find((m) => m.replace(/-/g, "") === s) ?? null;
}

/** A batch number from an address: a whole number from 1 to TROPES_MAX_BATCH, otherwise 1. */
export function readTropeBatch(raw: unknown): number {
  const n = typeof raw === "string" && /^\d{1,6}$/.test(raw) ? Number(raw) : 1;

  return n >= 1 ? ((n - 1) % TROPES_MAX_BATCH) + 1 : 1;
}

/**
 * The two names from the form: `typed` is what's shown back (empty when it wasn't a name, was too long, or the content
 * filter refused it, alone or read as a pair), `a`/`b` what the scenes use ("A" and "B" in place of an empty one).
 */
export type TropeNames = { a: string; b: string; typedA: string; typedB: string };

export function readTropeNames(rawA: unknown, rawB: unknown): TropeNames {
  const clean = (raw: unknown) => {
    if (typeof raw !== "string") return "";
    const text = normalized(raw, "NFC").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

    if (!text || text.length > TROPE_NAME_MAX || !readName(text)) return "";

    return checkFields({ name: text }).ok ? text : "";
  };

  let typedA = clean(rawA);
  let typedB = clean(rawB);

  // Two names fine apart can be a real person's together ("Taylor" and "Swift"): then neither is shown.
  if (typedA && typedB && !checkFields({ pair: `${typedA} ${typedB}` }).ok) typedA = typedB = "";

  return { a: typedA || "A", b: typedB || "B", typedA, typedB };
}

/** The ship name generator's page for the two typed names, or null without both. */
export function shipHrefFor(names: TropeNames): string | null {
  return names.typedA && names.typedB ? shipHref(names.typedA, names.typedB) : null;
}

/** The address of a page of tropes: the plain mood page is its first batch with no names. */
export function tropesHref(mood: TropeMood | null, batch = 1, names?: Pick<TropeNames, "typedA" | "typedB">): string {
  const base = mood ? `${TROPES_PATH}/${mood}` : TROPES_PATH;
  const q = new URLSearchParams();

  if (names?.typedA) q.set("a", names.typedA);

  if (names?.typedB) q.set("b", names.typedB);

  if (batch !== 1) q.set("batch", String(batch));
  const qs = q.toString();

  return qs ? `${base}?${qs}` : base;
}

/** The tropes the FAQ names as the most popular, each one in the pool (tests/relationship-tropes.test.ts holds them there). */
export const POPULAR_TROPES = ["Enemies to lovers", "Friends to lovers", "Fake dating", "Forced proximity", "Grumpy/sunshine", "Slow burn", "Second chance romance", "Only one bed"] as const;

/** What people ask about tropes, answered once in the page's language: the page shows these words and its FAQPage data says the same. */
export function tropeFaq({ t, locale }: Words): { q: string; a: string }[] {
  const inSentence = (names: readonly string[]) => listIn(locale, names.map((name) => midSentence(locale, t(name))));

  return [
    {
      q: t("What is a relationship trope?"),
      a: t("A relationship trope is a familiar pattern a love story follows, one readers recognise from a few words: enemies to lovers, fake dating, only one bed. A trope isn't a cliché on its own. It's a promise about the kind of story it will be, and the fun is in how your two characters keep it or break it."),
    },
    {
      q: t("What are the most popular romance tropes?"),
      a: openSentence(
        t("{popular} are the ones readers name most often, with mutual pining, rivals to lovers and childhood friends close behind. This generator has {count} of them, in {moods} moods: {list}.", {
          popular: inSentence(POPULAR_TROPES),
          count: TROPES.length,
          moods: TROPE_MOODS.length,
          list: inSentence(TROPE_MOODS.map((mood) => TROPE_MOOD_INFO[mood].label)),
        }),
      ),
    },
    {
      q: t("How do I pick a trope for my ship?"),
      a: t("Start with who they are. Two characters who argue about everything suit enemies to lovers or rivals; two who would never admit a feeling suit mutual pining or a slow burn; a ship with history suits a second chance. Pick a mood, put your characters' names in to read each first scene with them in it, and keep the one you can't stop picturing. Tropes stack, too: fake dating and only one bed is a classic."),
    },
  ];
}
