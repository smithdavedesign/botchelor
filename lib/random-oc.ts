/**
 * The random OC generator (app/tools/random-oc-generator): whole original characters, six at a time. Each has a name, an
 * age, pronouns, a role in their world, a quirk, three traits, the partner they want, a dealbreaker and a secret.
 *
 * Pure and deterministic, like the other free tools (lib/oc-names.ts, lib/ship-names.ts): no model, no randomness, no
 * database. A genre, a kind and a batch always give the same six characters, so every page is a link anyone can share,
 * and it works with no model key at all. Names come from the OC name generator in the same genre; everything else is
 * hand-written lists, all PG and all adults, and every character is checked with the show's content filter
 * (lib/safety.ts checkSheetText) before it is shown.
 *
 * Each character is the fields a character starts with on /create (an OcSheet: name, three traits, a want, a
 * dealbreaker), so it goes on into the builder as one sentence (/create?say=…, the one-sentence box drafts the rest) and
 * into the OC chemistry test beside the next character on the page.
 *
 * A character is made in English, whatever the page is read in: the filter, the date engine and agents (lib/mcp/oc-tools.ts)
 * read English. tellOc says one in another language, and the page, the sentence for /create and the link to the chemistry
 * test are written from that: the test knows the lines in every language (lib/chemistry-words.ts).
 */
import type { OcSheet } from "./chemistry-test";
import { DEALBREAKER_MAX, TRAIT_MAX, WANT_MAX } from "./field-limits";
import { EXPRESS_TEXT_MAX } from "./express-create";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { msg } from "./i18n/translate";
import { formFor, IN_ENGLISH, listIn, midSentence, openSentence, type Gender, type Words } from "./i18n/words";
import { drawOcName, OC_NAME_STYLES, pick, seeded, type OcNameKind, type OcNameStyle } from "./oc-names";
import { checkSheetText } from "./safety";
import { RANDOM_OC_PATH } from "./tool-paths";

export { RANDOM_OC_PATH };

/** How many characters one page shows. */
export const RANDOM_OCS_SHOWN = 6;

/** The highest batch an address takes; past it the batch number wraps around. */
export const RANDOM_OC_MAX_BATCH = 999;

/** Every character is an adult: ages from here up to RANDOM_OC_AGE_MAX. */
export const RANDOM_OC_AGE_MIN = 21;
export const RANDOM_OC_AGE_MAX = 49;

/** The genres are the name generator's styles, so a genre's names are its names. */
export const RANDOM_OC_GENRES = OC_NAME_STYLES;

export type RandomOcGenre = OcNameStyle;

export const RANDOM_OC_GENRE_INFO: Record<RandomOcGenre, { label: string; world: string }> = {
  fantasy: { label: msg("Fantasy"), world: msg("elves, mages, knights and wanderers") },
  modern: { label: msg("Modern"), world: msg("people you could meet today") },
  scifi: { label: msg("Sci-fi"), world: msg("pilots, androids, colonists and station crews") },
  gothic: { label: msg("Gothic"), world: msg("old houses and older secrets") },
  cozy: { label: msg("Cozy"), world: msg("bakers, cottage witches and small towns") },
};

/** Who they are in their world: "a hedge witch who names every houseplant" (roleLine). */
const ROLES: Record<RandomOcGenre, readonly string[]> = {
  fantasy: [msg("hedge witch"), msg("disgraced knight"), msg("court bard"), msg("dragon's bookkeeper"), msg("innkeeper and retired adventurer"), msg("royal food taster"), msg("runaway heir"), msg("potion tester"), msg("monster hunter"), msg("temple archivist"), msg("map maker"), msg("lighthouse mage"), msg("travelling blacksmith"), msg("fae diplomat")],
  modern: [msg("night-shift nurse"), msg("wedding photographer"), msg("food truck chef"), msg("public defender"), msg("tattoo artist"), msg("chemistry teacher"), msg("session musician"), msg("florist"), msg("paramedic"), msg("podcast producer"), msg("architect"), msg("dog walker"), msg("radio DJ"), msg("pastry chef")],
  scifi: [msg("freighter pilot"), msg("station botanist"), msg("terraforming engineer"), msg("salvage diver"), msg("colony doctor"), msg("comms officer"), msg("former smuggler"), msg("xenolinguist"), msg("orbital chef"), msg("mech mechanic"), msg("deep-space map maker"), msg("android negotiator"), msg("asteroid miner"), msg("dock inspector")],
  gothic: [msg("governess"), msg("gravedigger"), msg("portrait painter"), msg("lighthouse keeper"), msg("heir to a crumbling manor"), msg("spirit medium"), msg("apothecary"), msg("church organist"), msg("night-watch constable"), msg("clockmaker"), msg("keeper of a private library"), msg("travelling photographer"), msg("undertaker's apprentice"), msg("boarding-house landlady")],
  cozy: [msg("cottage baker"), msg("bookshop owner"), msg("beekeeper"), msg("village vet"), msg("tea shop owner"), msg("knitwear designer"), msg("postmaster"), msg("community gardener"), msg("candle maker"), msg("ferry captain"), msg("cat café owner"), msg("pie contest judge"), msg("flower farmer"), msg("village librarian")],
};

/** After "who": a habit anyone in any genre could have. */
const QUIRKS: readonly string[] = [
  msg("names every houseplant"),
  msg("hums when nervous"),
  msg("keeps a list of every compliment ever received"),
  msg("can't walk past a dog without saying hello"),
  msg("collects postcards from places never visited"),
  msg("always has a snack in a pocket"),
  msg("rearranges other people's shelves"),
  msg("laughs before the punchline"),
  msg("writes letters that never get sent"),
  msg("knows every bird by its call"),
  msg("brings a book to every party"),
  msg("can't keep a present secret"),
  msg("keeps receipts as souvenirs"),
  msg("cooks when sad"),
  msg("remembers everyone's coffee order"),
  msg("has never once been on time"),
  msg("always sits facing the door"),
  msg("doodles on every napkin"),
  msg("quotes films nobody else has seen"),
  msg("counts stairs"),
  msg("sings in the car with the windows down"),
  msg("apologises to furniture"),
  msg("can fall asleep anywhere"),
  msg("tells the same three jokes"),
];

/** Three of these, never two alike. Short words, as /create's trait fields take them. */
const TRAITS: readonly string[] = [
  msg("curious"), msg("stubborn"), msg("warm"), msg("guarded"), msg("funny"), msg("loyal"), msg("anxious"), msg("bold"), msg("dreamy"), msg("practical"), msg("sarcastic"),
  msg("gentle"), msg("restless"), msg("proud"), msg("shy"), msg("charming"), msg("blunt"), msg("patient"), msg("impulsive"), msg("thoughtful"), msg("competitive"),
  msg("romantic"), msg("cautious"), msg("generous"), msg("dry-witted"), msg("earnest"), msg("moody"), msg("calm"), msg("chaotic"), msg("tender"), msg("ambitious"),
  msg("nosy"), msg("brave"), msg("secretive"), msg("playful"), msg("honest"),
];

/** The partner they're after, as the chemistry test and /create take a want: "Someone who…". */
const WANTS: readonly string[] = [
  msg("Someone who laughs at the same things"),
  msg("Someone who chooses them first, for once"),
  msg("Someone who won't try to fix them"),
  msg("Someone who falls in love slowly"),
  msg("Someone to cook for"),
  msg("Someone who can keep up"),
  msg("Someone who gets lost on purpose"),
  msg("Someone braver than they are"),
  msg("Someone who plans the evening for once"),
  msg("Someone who reads the same books"),
  msg("A partner in crime"),
  msg("Someone who listens more than they talk"),
  msg("Someone who is good at quiet"),
  msg("Someone who still writes letters"),
  msg("Someone who isn't afraid of a little mess"),
  msg("Someone who sees through the act"),
  msg("Someone with a terrible sense of direction and a good sense of humour"),
  msg("Someone who will dance badly in the kitchen"),
];

/** Who they can't stand, as /create takes a dealbreaker. */
const DEALBREAKERS: readonly string[] = [
  msg("People who are rude to waiters"),
  msg("People who never ask a question back"),
  msg("Being late without a message"),
  msg("People who talk over others"),
  msg("People who don't like dogs"),
  msg("People who can't laugh at themselves"),
  msg("Lying about small things"),
  msg("People who are always on their phone"),
  msg("Anyone who can't say sorry"),
  msg("Food snobs"),
  msg("People with no curiosity"),
  msg("Show-offs"),
  msg("Jealousy"),
  msg("Keeping score"),
  msg("Cynics"),
  msg("People who never finish a story"),
];

/** What nobody knows yet: one per genre, said without a pronoun ("once stole…"). */
const SECRETS: Record<RandomOcGenre, readonly string[]> = {
  fantasy: [msg("once stole a dragon's egg and gave it back"), msg("is the true heir and hopes nobody checks"), msg("faked the prophecy everyone quotes"), msg("is afraid of horses"), msg("keeps a letter from a rival under the pillow"), msg("lost a duel on purpose"), msg("talks to a ghost every night"), msg("has never actually seen the sea")],
  modern: [msg("still has a key to an ex's flat"), msg("wrote a hit song under a fake name"), msg("can't swim"), msg("was once on a reality show"), msg("has never seen the film everyone quotes"), msg("secretly hates brunch"), msg("dropped out of medical school"), msg("is the anonymous reviewer everyone in town fears")],
  scifi: [msg("isn't from the colony on the papers"), msg("was grown, not born"), msg("is on three planets' wanted lists, for parking"), msg("has never stood on a planet"), msg("keeps a seed from Earth in a locket"), msg("deleted a memory on purpose"), msg("taught the station's AI to tell jokes"), msg("can't actually fly the ship on manual")],
  gothic: [msg("hears the house at night"), msg("is the ghost's only friend"), msg("burned the will"), msg("writes the anonymous letters the town fears"), msg("has never been photographed"), msg("keeps the key to the locked east wing"), msg("sleeps all day and nobody has asked why"), msg("owes a debt to someone long dead")],
  cozy: [msg("wins every fair with the neighbour's pies"), msg("won the pie contest under a fake name"), msg("is allergic to the village's favourite cat"), msg("reads everyone's postcards"), msg("moved here to hide from a big-city past"), msg("has a crush on the baker across the square"), msg("has never left the village"), msg("secretly writes the town's gossip column")],
};

const PRONOUNS: Record<Exclude<OcNameKind, "any">, string> = { feminine: msg("she/her"), masculine: msg("he/him"), neutral: msg("they/them") };

/**
 * Every line above that says something of the character, so a translation may give it in three forms, "feminine |
 * masculine | neutral" (lib/i18n/words.ts formFor). Of the site's other strings only the cast's traits may
 * (lib/cast-words.ts; tests/i18n.test.ts).
 */
export const GENDERED: ReadonlySet<string> = new Set([...Object.values(ROLES).flat(), ...QUIRKS, ...TRAITS, ...WANTS, ...DEALBREAKERS, ...Object.values(SECRETS).flat()]);

export type RandomOc = OcSheet & {
  genre: RandomOcGenre;
  kind: Exclude<OcNameKind, "any">;
  pronouns: string;
  age: number;
  role: string;
  quirk: string;
  secret: string;
};

/** What a character starts with, in the words' language: each line translated, in the form that fits who has it. A name stays a name. */
export function tellSheet({ name, traits: [first, second, third], want, dealbreaker }: OcSheet, gender: Gender, { t }: Words): OcSheet {
  const say = (line: string) => formFor(gender, t(line));

  return { name, traits: [say(first), say(second), say(third)], want: say(want), dealbreaker: say(dealbreaker) };
}

/** The whole character the same way, by their kind. */
export function tellOc(oc: RandomOc, words: Words): RandomOc {
  const { t } = words;
  const say = (line: string) => formFor(oc.kind, t(line));

  return { ...oc, ...tellSheet(oc, oc.kind, words), pronouns: t(oc.pronouns), role: say(oc.role), quirk: say(oc.quirk), secret: say(oc.secret) };
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/** "a hedge witch who names every houseplant", of a character as it's told (tellOc). */
export function roleLine({ role, quirk }: Pick<RandomOc, "role" | "quirk">, { t, locale }: Words = IN_ENGLISH): string {
  // Elsewhere an article has a gender, so a translated role comes with its own.
  return t("{role} who {quirk}", { role: locale === DEFAULT_LOCALE ? `${article(role)} ${role}` : role, quirk });
}

/**
 * The character in a sentence or two for the one-sentence box on /create (lib/express-create.ts), within its limit in
 * every language: the secret goes first if it doesn't fit, then the dealbreaker.
 */
export function ocSentence(oc: RandomOc, words: Words = IN_ENGLISH): string {
  const { t, locale } = words;
  const told = tellOc(oc, words);

  const who = t("{name} ({pronouns}), {age}, {who}. {traits}.", {
    name: told.name,
    pronouns: told.pronouns,
    age: told.age,
    who: roleLine(told, words),
    traits: openSentence(listIn(locale, told.traits)),
  });

  const want = t("Wants: {want}.", { want: midSentence(locale, told.want) });
  const deal = t("Can't stand: {dealbreaker}.", { dealbreaker: midSentence(locale, told.dealbreaker) });
  const secret = t("Secret: {secret}.", { secret: told.secret });
  const fits = [[who, want, deal, secret], [who, want, deal], [who, want]].map((parts) => parts.join(" ")).find((text) => text.length <= EXPRESS_TEXT_MAX);

  return fits ?? who.slice(0, EXPRESS_TEXT_MAX);
}

/** Draws `n` different items from a list. */
function drawDistinct<T>(rand: () => number, list: readonly T[], n: number): T[] {
  const pool = [...list];
  const out: T[] = [];

  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);

  return out;
}

/**
 * A page of characters: RANDOM_OCS_SHOWN of them, no name, role, quirk, want or secret twice, none the content filter
 * refuses. With no genre the page mixes every genre in turn. The same genre, kind and batch always give the same page.
 */
export function randomOcs({ genre, kind = "any", batch = 1 }: { genre?: RandomOcGenre | null; kind?: OcNameKind; batch?: number }): RandomOc[] {
  const rand = seeded(`random-oc|${genre ?? "mixed"}|${kind}|${batch}`);
  const names = new Set<string>();
  const used = new Set<string>();
  const out: RandomOc[] = [];

  for (let tries = 0; out.length < RANDOM_OCS_SHOWN && tries < RANDOM_OCS_SHOWN * 20; tries++) {
    const g = genre ?? RANDOM_OC_GENRES[(batch + out.length) % RANDOM_OC_GENRES.length];
    const role = pick(rand, ROLES[g]);
    const quirk = pick(rand, QUIRKS);
    const want = pick(rand, WANTS);
    const secret = pick(rand, SECRETS[g]);

    if ([role, quirk, want, secret].some((x) => used.has(x))) continue;
    // The name last, so a draw that's thrown away doesn't use one up.
    const name = drawOcName(rand, g, kind, names);

    if (!name) continue;
    const traits = drawDistinct(rand, TRAITS, 3) as [string, string, string];

    const oc: RandomOc = {
      name: name.name,
      genre: g,
      kind: name.kind,
      pronouns: PRONOUNS[name.kind],
      age: RANDOM_OC_AGE_MIN + Math.floor(rand() * (RANDOM_OC_AGE_MAX - RANDOM_OC_AGE_MIN + 1)),
      role,
      quirk,
      traits,
      want,
      dealbreaker: pick(rand, DEALBREAKERS),
      secret,
    };

    if (!checkSheetText({ name: oc.name, bio: ocSentence(oc), traits: oc.traits, want: oc.want, dealbreaker: oc.dealbreaker }).ok) continue;
    [role, quirk, want, secret].forEach((x) => used.add(x));
    out.push(oc);
  }

  return out;
}

/** A genre from an address ("sci-fi" and "scifi" both read as sci-fi), or null for every genre mixed. */
export function readGenre(raw: unknown): RandomOcGenre | null {
  if (typeof raw !== "string") return null;
  const s = raw.toLowerCase().replace(/[^a-z]/g, "");

  return (RANDOM_OC_GENRES as readonly string[]).includes(s) ? (s as RandomOcGenre) : null;
}

/** A batch number from an address: a whole number from 1 to RANDOM_OC_MAX_BATCH, otherwise 1. */
export function readOcBatch(raw: unknown): number {
  const n = typeof raw === "string" && /^\d{1,6}$/.test(raw) ? Number(raw) : 1;

  return n >= 1 ? ((n - 1) % RANDOM_OC_MAX_BATCH) + 1 : 1;
}

/** The address of a page of characters. The plain page is every genre, any kind, the first batch. */
export function randomOcHref(genre: RandomOcGenre | null, kind: OcNameKind = "any", batch = 1): string {
  const q = new URLSearchParams();

  if (genre) q.set("genre", genre);

  if (kind !== "any") q.set("kind", kind);

  if (batch !== 1) q.set("batch", String(batch));
  const qs = q.toString();

  return qs ? `${RANDOM_OC_PATH}?${qs}` : RANDOM_OC_PATH;
}

/** "Make this character": the one-sentence box on /create, which drafts the rest (and takes the sentence out of the address). */
export function createFromOc(oc: RandomOc, words: Words = IN_ENGLISH): string {
  return `/create?say=${encodeURIComponent(ocSentence(oc, words))}`;
}

/** The fields' limits hold for every list (tests/random-oc.test.ts). */
export const RANDOM_OC_LIMITS = { trait: TRAIT_MAX, want: WANT_MAX, dealbreaker: DEALBREAKER_MAX } as const;

