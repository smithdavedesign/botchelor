/**
 * How each person looks as a small figure in the walkable town (docs/town-art.md). The cast and the locals have looks
 * of their own, drawn from their portraits (lib/town-cast-looks.ts). Anyone else gets one from what their sheet already
 * says: the look picked for them (extras.looks), then the words of their appearance line, then a pleasant one dealt
 * from their id and colour. So the little person on the street is the one in the picture.
 *
 * Only what anyone may see is read: the After Dark picks never are (lib/looks.ts publicLooks), and of the appearance
 * line only the words listed here count for anything. Every name is checked against what the figures can wear
 * (lib/town-sprite.ts), so a name the art doesn't know falls back instead of breaking. Pure.
 */
import { SILVER_FROM } from "./express-create";
import { publicLooks, type Looks } from "./looks";
import { CAST_LOOKS, LOCAL_LOOKS } from "./town-cast-looks";
import { BEARDS, BOTTOM_STYLES, BUILDS, CLOTH_COLOURS, EXTRAS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, TOP_STYLES, lookFromSeed, type Look } from "./town-sprite";
import { voiceSide } from "./voice-side";

/** What the town knows of somebody, all but the id optional. */
export type LookSource = {
  id: string;
  hue?: number | null;
  pronouns?: string | null;
  appearance?: string | null;
  looks?: Looks | null;
  age?: number | null;
  /** What they are when it isn't a person (extras.kind: a robot, a ghost, a talking animal). */
  kind?: string | null;
  /** The words their portrait was drawn from (characters.look): they're for pictures, and this is one. */
  physical?: string | null;
};

/** The first of these names the art knows. */
const known = (list: readonly string[], ...names: (string | null | undefined)[]): string | undefined => names.find((n): n is string => typeof n === "string" && list.includes(n));

type Presents = "woman" | "man" | null;

// ---- From the picks (lib/looks.ts) ----

/** Skin by ethnicity: a shade lighter, as picked, a shade deeper. */
const SKIN: Record<string, readonly [lighter: string, usual: string, deeper: string]> = {
  caucasian: ["pale", "fair", "olive"],
  asian: ["pale", "light", "tan"],
  latina: ["olive", "tan", "brown"],
  arab: ["light", "olive", "tan"],
  black: ["brown", "deep", "ebony"],
};
/** The same with nothing else to go by: the middle of the range, never a throw of the dice beside their own portrait. */
const SKIN_UNSAID = ["fair", "tan", "deep"] as const;
const HAIR_PICK: Record<"woman" | "man", Record<string, string>> = {
  woman: { straight: "long", bangs: "fringe", curly: "curls", bun: "bun", short: "bob", ponytail: "ponytail" },
  man: { short: "crop", buzz: "buzz", slicked: "slick", curly: "curls", long: "shag", bun: "manbun" },
};
const HAIR_COLOUR_PICK: Record<string, string> = { brunette: "brown", blonde: "blonde", black: "black", red: "copper", silver: "silver", pink: "pink", blue: "blue" };
const BUILD_PICK: Record<string, string> = { slim: "slim", athletic: "athletic", average: "average", curvy: "curvy", plus: "stout", muscular: "broad", stocky: "stout" };
const BEARD_PICK: Record<string, string> = { stubble: "stubble", short_beard: "beard", full_beard: "fullbeard", moustache: "moustache" };

type Dressed = { top: Look["top"]; bottom: Look["bottom"]; shoes: string; extras?: NonNullable<Look["extras"]> };
const worn = (top: string, colour: string, bottom: string, below: string, shoes: string, more: { under?: string; trim?: string; extras?: Dressed["extras"] } = {}): Dressed => ({
  top: { style: top, colour, ...(more.under ? { under: more.under } : {}), ...(more.trim ? { trim: more.trim } : {}) },
  bottom: { style: bottom, colour: below },
  shoes,
  extras: more.extras,
});
/** The outfits, as street clothes: the town is for everyone, so swimwear is what you'd put on over it. */
const OUTFIT: Record<string, { woman: Dressed; man: Dressed }> = {
  casual: { woman: worn("tee", "white", "jeans", "denim", "white"), man: worn("tee", "white", "jeans", "denim", "white") },
  smart: { woman: worn("blazer", "navy", "trousers", "grey", "brown", { under: "cream" }), man: worn("blazer", "navy", "trousers", "navy", "brown", { under: "white" }) },
  sporty: { woman: worn("tank", "teal", "trousers", "black", "white"), man: worn("tee", "grey", "trousers", "black", "white") },
  evening: { woman: worn("dress", "burgundy", "midi", "burgundy", "black"), man: worn("blazer", "black", "trousers", "black", "black", { under: "white", extras: [{ kind: "necktie", colour: "black" }] }) },
  street: { woman: worn("bomber", "olive", "trousers", "khaki", "white", { under: "white" }), man: worn("hoodie", "grey", "trousers", "olive", "white") },
  swim: { woman: worn("sundress", "aqua", "midi", "aqua", "tan"), man: worn("tank", "aqua", "shorts", "navy", "tan") },
  cocktail: { woman: worn("dress", "black", "skirt", "black", "black"), man: worn("blazer", "plum", "trousers", "black", "black", { under: "black" }) },
  summer: { woman: worn("sundress", "blush", "midi", "blush", "tan"), man: worn("rolled", "cream", "shorts", "khaki", "brown") },
  cozy: { woman: worn("jumper", "cream", "jeans", "denim", "brown"), man: worn("jumper", "cream", "jeans", "denim", "brown") },
  rocker: { woman: worn("jacket", "black", "jeans", "black", "black", { under: "red" }), man: worn("jacket", "black", "jeans", "denim", "black", { under: "grey" }) },
  boho: { woman: worn("tunic", "terracotta", "midi", "mustard", "brown", { extras: [{ kind: "necklace" }] }), man: worn("rolled", "cream", "trousers", "tan", "brown", { extras: [{ kind: "necklace" }] }) },
  gothic: { woman: worn("tunic", "black", "midi", "black", "black"), man: worn("coat", "black", "trousers", "black", "black", { under: "grey" }) },
  preppy: { woman: worn("cardigan", "pink", "trousers", "khaki", "brown", { under: "white" }), man: worn("jumper", "green", "trousers", "khaki", "brown", { trim: "white" }) },
  vintage: { woman: worn("dress", "red", "midi", "red", "red", { trim: "white" }), man: worn("waistcoat", "brown", "trousers", "brown", "black", { under: "white", extras: [{ kind: "flatcap", colour: "brown" }] }) },
  western: { woman: worn("shirt", "denim", "jeans", "navy", "brown", { extras: [{ kind: "cowboyhat", colour: "tan" }] }), man: worn("shirt", "denim", "jeans", "navy", "brown", { extras: [{ kind: "cowboyhat", colour: "brown" }] }) },
  work: { woman: worn("shirt", "white", "trousers", "navy", "black"), man: worn("shirt", "white", "trousers", "navy", "black") },
};

// ---- From the words of an appearance line ----

type Names = readonly (readonly [RegExp, string])[];

/** The first of a list of [words, name] whose words are in the text. */
const said = (text: string, list: Names): string | undefined => list.find(([re]) => re.test(text))?.[1];

/**
 * What the three words before a noun say of it, the noun itself counting too ("blonde"). The closest word wins, so "a red
 * scarf in her brown hair" has brown hair and "greying black hair" is black; of two that end together, the first listed.
 */
function before(part: string, noun: RegExp, list: Names): string | undefined {
  const at = noun.exec(part);
  if (!at) return undefined;
  const words = [...part.slice(0, at.index).trim().split(" ").slice(-3), at[0]].join(" ");
  let name: string | undefined;
  let end = -1;
  for (const [re, n] of list) {
    const m = re.exec(words);
    if (m && m.index + m[0].length > end) [name, end] = [n, m.index + m[0].length];
  }
  return name;
}

const set = (words: string): ReadonlySet<string> => new Set(words.split(" "));
const only = (part: string, words: ReadonlySet<string>): boolean => part.split(" ").every((w) => words.has(w));

/** Where a sentence says what somebody isn't, hasn't or won't wear. "No-nonsense" says nothing of the kind. */
const NOT = /\b(?:not?|never|without|nor|hates?|used to)\b(?! nonsense)|\b\w+n't\b/;

/** A line in lower case and in parts that each speak of one thing, without what it says somebody isn't. */
const partsOf = (text: string): string[] =>
  text
    .split(/[,;.()!?]|\bbut\b|\band\b(?! pepper)/)
    .flatMap((p) => p.split(NOT)[0].split(/\b(?:with|in|over|under|on|against|beneath)\b/))
    .map((p) => p.trim())
    .filter(Boolean);

/** The parts about a noun, and the bare words on either side of them: "her hair is long, wavy and jet black" is three. */
function about(parts: readonly string[], noun: RegExp, bare: ReadonlySet<string>): string[] {
  const is = parts.map((p) => noun.test(p));
  for (let i = 1; i < is.length; i++) is[i] ||= is[i - 1] && only(parts[i], bare);
  for (let i = is.length - 2; i >= 0; i--) is[i] ||= is[i + 1] && only(parts[i], bare);
  return parts.filter((_, i) => is[i]);
}

const PERSON = "wom[ae]n|m[ae]n|girl|boy|guy|gal|lady|gentleman|person|lad|bloke|blonde?|brunette|redhead";
const SOMEBODY = new RegExp(`\\b(?:${PERSON})\\b`);
const BODY = new RegExp(`\\b(?:${PERSON}|build|built|frame|figure|body|physique|shoulders?|shouldered)\\b`);

const HAIR = new RegExp(
  [
    "(?<!\\b(?:facial|chest|body) )\\bhair(?:ed|cut)?\\b",
    "\\bbob\\b|\\bcurls?\\b(?! up)|\\bbraids?\\b|\\bplaits?\\b|\\blocs\\b|\\bdreadlocks|\\bponytail|\\bpigtails|\\bupdo\\b|\\btop ?knot",
    "\\b(?:man|messy|high|low|neat|tight|loose|sleek) ?buns?\\b|\\bafro\\b(?! (?:caribbean|latin|american))|\\b(?:buzz|crew) ?cut|\\bpixie\\b|\\bfringe\\b|\\bbangs\\b|\\bmohawk|\\bquiff|\\bundercut|\\bmullet",
    `\\bblondes?\\b|\\bblond\\b|\\bbrunette|\\bred ?head(?:ed)?\\b|\\bginger(?=$| (?:${PERSON})\\b)`,
    // Bald is a German word too ("soon"): it counts first in its part, last, or of a head or a person.
    `^bald|\\bbald(?:ing)?(?=$| (?:head|on top|${PERSON})\\b)|\\bsha(?:ved|ven) head|\\bhead (?:is )?sha(?:ved|ven)|\\bhairless$`,
  ].join("|"),
);
const HAIR_BARE = set(
  "a an her his their is very quite mostly always naturally natural half long short medium length wavy curly straight kinky coily messy tousled wild unruly slick slicked sleek shaggy cropped thick frizzy loose tight neat bun buns waves layers tied pulled swept back up down dyed bleached streaked greying jet black brown dark light blonde blond red auburn ginger copper chestnut silver grey gray white platinum golden sandy pink blue green teal purple violet lilac orange",
);
const HAIR_STYLE_SAID: Names = [
  [/\bbald|\bsha(?:ved|ven) head|\bhead (?:is )?sha(?:ved|ven)|\bhairless/, "bald"],
  [/\bmohawk/, "mohawk"],
  [/\bbuzz/, "buzz"],
  [/\bafro\b/, "afro"],
  [/\blocs\b|\bdreadlocks/, "locs"],
  [/\bbraid/, "braids"],
  [/\bplait|\bpigtails/, "plait"],
  [/\bponytail|\b(?:tied|pulled) back/, "ponytail"],
  [/\bupdo\b/, "updo"],
  [/\bbuns?\b|\btop ?knot/, "bun"],
  [/\bpixie\b/, "pixie"],
  [/\bbob\b/, "bob"],
  [/\bfringe\b|\bbangs\b/, "fringe"],
  [/\bundercut/, "undercut"],
  [/\bquiff/, "quiff"],
  [/\bslick|\bswept back/, "slick"],
  [/\bcoil|\bkinky/, "coils"],
  [/\bcurl/, "curls"],
  [/\bshag|\bmullet/, "shag"],
  [/\btousled|\bmessy|\bwild|\bunruly/, "tousled"],
  [/\bwav[ey]/, "waves"],
  [/\blong\b/, "long"],
  [/\bcropped|\bshort\b|\bcrew ?cut/, "crop"],
];
const HAIR_COLOUR_SAID: Names = [
  [/\bplatinum(?: blonde?)?|\bbleached(?: blonde?)?/, "platinum"],
  [/\bstrawberry(?: blonde?)?|\bcopper(?: red)?|\bginger|\borange/, "copper"],
  [/\bsandy(?: blonde?)?|\b(?:dark|dirty|honey) blonde?|\blight brown/, "sandy"],
  [/\bdark brown|\bespresso/, "espresso"],
  [/\bauburn|\bred(?: ?head(?:ed)?)?\b|\bcrimson|\bscarlet/, "auburn"],
  [/\bchestnut|\bmahogany/, "chestnut"],
  [/\bsilver/, "silver"],
  [/\bsalt and pepper|\bgr[ea]y|\bwhite\b/, "grey"],
  [/\bblonde?|\bgolden|\bflaxen/, "blonde"],
  [/\bjet(?: black)?\b|\bblack|\braven|\binky/, "black"],
  [/\bpink|\bmagenta|\brose\b/, "pink"],
  [/\bblue|\bindigo/, "blue"],
  [/\bteal|\bcyan|\bturquoise|\bgreen|\bmint/, "cyan"],
  [/\bpurple|\bviolet|\blavender|\blilac/, "violet"],
  [/\bbrown|\bbrunette|\bchocolate|\bhazel/, "brown"],
  [/\bdark\b/, "espresso"],
];

const BEARD = /\bbeard|\bstubble|\bgoatee|\bmou?stache|\bfive o'clock shadow|\bunshaven|\b(?:clean|freshly|smooth) ?sha(?:ven|ved)/;
const BEARD_SAID: Names = [
  [/\b(?:clean|freshly|smooth) ?sha(?:ven|ved)|\bbeardless/, "none"],
  [/\bgoatee/, "goatee"],
  [/\bhandlebar/, "handlebar"],
  [/\bwalrus/, "walrus"],
  [/\b(?:full|thick|bushy|long|big|wild) (?:\w+ )?beard/, "fullbeard"],
  [/\bbeard/, "beard"],
  [/\bstubble|\bfive o'clock shadow|\bunshaven/, "stubble"],
  [/\bmou?stache/, "moustache"],
];

const SKIN_WORD = /\bskin(?:ned)?\b|\bcomplexion/;
const SKIN_SAID: Names = [
  [/\bebony|\bjet black|\bvery dark/, "ebony"],
  [/\b(?:deep|dark|rich)(?: \w+)? brown|\bdeep|\bdark|\bblack/, "deep"],
  [/\bolive/, "olive"],
  [/\b(?:light|pale)(?: \w+)? brown|\btan|\bmedium$|\bbronze|\bgolden|\bsun ?kissed|\bweathered/, "tan"],
  [/\bbrown/, "brown"],
  [/\bpale|\bporcelain|\bivory|\bwhite/, "pale"],
  [/\bfair|\blight|\brosy/, "fair"],
  // A colour no person has: there's no such skin to draw, so it is left unsaid rather than read as "deep" or "light".
  [/\b(?:blue|green|gr[ea]y|purple|violet|red|silver|gold)\b/, "none"],
];
/** "Pale" by itself or of somebody: pale blue eyes are no skin. */
const PALE = new RegExp(`\\b(?:pale|tanned)(?=$|,| (?:as|${PERSON})\\b)`);
/** Skin from where somebody says they come from, in the builder's own tones (SKIN, above). */
const ORIGIN_SAID: Names = [
  [/\bsouth asian|\bindian|\bpakistani|\bbangladeshi|\bsri lankan|\btamil|\bpunjabi/, "brown"],
  [/\bafrican|\bafro (?:caribbean|latin|american)|\bcaribbean|\bjamaican|\bhaitian|\bnigerian|\bghanaian|\bkenyan|\bethiopian|\bsomali/, "deep"],
  [/\basian|\bkorean|\bjapanese|\bchinese|\bvietnamese|\bthai\b|\bfilipin[ao]/, "light"],
  [/\blatin[aox]\b|\bhispanic|\bmexican|\bcolombian|\bperuvian|\bpuerto rican/, "tan"],
  [/\barab|\bmiddle eastern|\bpersian|\biranian|\begyptian|\blebanese|\bmoroccan|\bturkish/, "olive"],
  [/\bcaucasian|\bscandinavian|\bnorwegian|\bswedish|\bdanish|\birish|\bscottish/, "fair"],
];
/** The same of a person only: a Black woman, never a black-haired one. */
const PEOPLE_SAID: Names = [...ORIGIN_SAID, [/\bblack\b(?! (?:hair|eye|clad|beard))/, "deep"], [/\bwhite\b(?! (?:hair|eye|clad|beard))/, "fair"]];
/** Words an origin may stand beside and still be all a part says: "half Korean", "South Asian". */
const ORIGIN_BARE = /\b(?:an?|half|part|mixed|south|east|middle|puerto|sri|american|british)\b/g;

const BUILD_SAID: Names = [
  [/\bheavy ?set|\bplus size|\bstocky|\bstout|\bportly|\bround(?:ed)? (?:body|build|figure)/, "stout"],
  [/\bbroad|\bmuscular|\bburly|\bpowerful/, "broad"],
  [/\bcurvy|\bhourglass|\bfull figured/, "curvy"],
  [/\bathletic|\btoned|\bfit\b/, "athletic"],
  [/\bslim|\bslender|\bthin\b|\blean\b|\bwiry|\blanky|\bwillowy|\bpetite/, "slim"],
];
/** Of these, the ones nobody says of a smile, a gold chain or a pint. */
const BUILD_PLAIN = /\b(?:heavy ?set|plus size|stocky|portly|burly|muscular|curvy|hourglass|full figured|lanky|willowy|petite)\b/g;
const HEIGHT_SAID: Names = [
  [/\b(?:very|extremely|incredibly) tall/, "2"],
  [/\btall\b(?! (?:boots|hat|heels|glass|order|tale|stor|drink))/, "1"],
  [/\bshort\b(?!.*\bhair)|\bsmall|\btiny|\bpetite/, "-1"],
];
const BODY_BARE = set("a an is very quite rather really extremely incredibly tall short small tiny petite slim slender thin lean wiry lanky willowy broad powerful muscular burly athletic toned fit stocky stout portly curvy heavy set heavyset plus size");

/** Clothes worth recognising somebody by: the garment's words and what it is here. A coat is named before what's under it. */
const TOP_SAID: Names = [
  [/\bturtle ?neck|\bpolo ?neck/, "turtleneck"],
  [/\bhoodie|\bhooded(?! (?:eyes|lids|gaze))/, "hoodie"],
  [/\bcardigan/, "cardigan"],
  [/\bwaistcoat|\bvest\b/, "waistcoat"],
  [/\bgilet|\bpuffer vest/, "gilet"],
  [/\bbomber/, "bomber"],
  [/\bblazer|\bsuit\b|\btuxedo|\bdinner jacket/, "blazer"],
  [/\b(?:rain|storm) ?coat|\boilskin|\banorak/, "stormcoat"],
  [/\bpea ?coat/, "peacoat"],
  [/\b(?:over|great|trench)? ?coat\b|\btrench|\bparka/, "coat"],
  [/\bjacket/, "jacket"],
  [/\bdress shirt/, "shirt"],
  [/\btunic|\bkaftan|\bkimono|\brobes?\b|\bdressing gown/, "tunic"],
  [/\bsundress/, "sundress"],
  [/(?<!\bto )\bdress\b(?! (?:shoes|boots|code|sense|up|down|for|like))|\bgown/, "dress"],
  [/\bjumper|\bsweater|\bpullover|\bknit\b/, "jumper"],
  [/\btank top|\bsinglet/, "tank"],
  [/\btee\b|\bt ?shirt/, "tee"],
  [/\bshirt|\bblouse/, "shirt"],
];
const CLOTH_SAID: Names = [
  [/\bnavy|\bmidnight|\bdark blue/, "navy"],
  [/\b(?:sky|light|pale|baby) blue/, "sky"],
  [/\b(?:dark|bottle|forest) green/, "bottle"],
  [/\bburgundy|\bmaroon|\bwine\b(?! stained)|\bdark red/, "burgundy"],
  [/\bblack/, "black"],
  [/\bwhite/, "white"],
  [/\bcream|\bivory|\bbeige/, "cream"],
  [/\bcharcoal/, "charcoal"],
  [/\bgr[ea]y|\bsilver/, "grey"],
  [/\bred\b|\bcrimson|\bscarlet/, "red"],
  [/\bblush|\bpeach/, "blush"],
  [/\bpink|\brose\b/, "pink"],
  [/\borange|\brust|\bterracotta/, "terracotta"],
  [/\byellow/, "yellow"],
  [/\bmustard|\bgold/, "mustard"],
  [/\bolive|\bkhaki|\bmilitary/, "olive"],
  [/\bemerald|\bgreen/, "green"],
  [/\bteal|\bturquoise/, "teal"],
  [/\baqua/, "aqua"],
  [/\bblue/, "blue"],
  [/\bplum|\bpurple/, "plum"],
  [/\blilac|\blavender/, "lilac"],
  [/\bviolet/, "violet"],
  [/\bbrown|\btan\b|\bcamel|\btweed/, "brown"],
];
/** Words that only hint at a colour, for when none is said. */
const CLOTH_HINT: Names = [
  [/\bdenim/, "denim"],
  [/\bleather|\bdark\b/, "black"],
  [/\bcrisp/, "white"],
  [/\blinen/, "cream"],
];
/** Smaller things, each with what it is here: the art's newer name for one, then the one it always had. */
const WORN_SAID: readonly (readonly [RegExp, ...string[]])[] = [
  [/\bfreckle/, "freckles"],
  [/\blipstick/, "lipstick"],
  [/\beyeliner|\bmascara|\blashes/, "lashes"],
  [/\btights|\bstockings/, "tights"],
  [/\bhijab|\bkhimar|\bniqab/, "hijab", "headscarf"],
  [/\bhead ?(?:scarf|wrap)|\bturban|\bdu ?rag/, "headscarf"],
];
const COVERS = ["hijab", "headscarf"];
/** What can't be worn with one of those. */
const ON_HEAD = ["cap", "baseballcap", "beanie", "flatcap", "sunhat", "cowboyhat", "flower", "headband", "headphones", "earrings"];

const SHADES = /\bsunglasses|\bshades\b(?! of)|\baviators\b/;
const GLASSES = /(?<!\b(?:wine|beer|champagne|cocktail|martini|shot|pint|empty|magnifying) )\bglasses\b(?! of)|\bspectacles\b/;
/** Whether a line says there is none of something. */
const without = (text: string, what: string): boolean => new RegExp(`(?:\\b(?:no|not|never|without)\\b|n't\\b)[^,;.!?]*\\b(?:${what})`).test(text);

type Extra = { kind: string; colour?: string };
type Words = { skin?: string; build?: string; height?: number; hairStyle?: string; hairColour?: string; beard?: string; beardColour?: string; top?: string; topColour?: string; suit?: boolean; glasses?: string; worn: Extra[] };

/** What an appearance line says: only the words listed above, each read off its own noun. */
function fromWords(line: string): Words {
  const text = line
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\s+[-–—]+\s+|—/g, ", ")
    .replace(/[-–\s]+/g, " ")
    .replace(/\bnever(?: \w+){0,3} without\b/g, "always with");
  const parts = partsOf(text);
  const of = (noun: RegExp, list: Names): string | undefined => parts.map((p) => before(p, noun, list)).find(Boolean);

  const hair = about(parts, HAIR, HAIR_BARE);
  const beards = parts.filter((p) => BEARD.test(p)).join(", ");
  const sizes = parts.filter((p) => only(p, BODY_BARE) && !hair.includes(p)).join(", ");
  const height = of(BODY, HEIGHT_SAID) ?? said(sizes, HEIGHT_SAID) ?? said(parts.join(", "), HEIGHT_SAID.slice(0, 2));

  const at = parts.findIndex((p) => said(p, TOP_SAID));
  const [garment, top] = TOP_SAID.find(([re]) => re.test(parts[at] ?? "")) ?? [];
  // "A dress in red": a colour that is a part of its own.
  const after = /^(?:(?:all|dark|light|pale|bright) )?\w+$/.test(parts[at + 1] ?? "") ? parts[at + 1] : "";

  const worn: Extra[] = [];
  for (const [re, ...names] of WORN_SAID) {
    const kind = parts.some((p) => re.test(p)) ? known(EXTRAS, ...names) : undefined;
    const colour = known(CLOTH_COLOURS, of(re, CLOTH_SAID));
    if (kind) worn.push({ kind, ...(colour ? { colour } : {}) });
  }

  return {
    skin:
      of(SKIN_WORD, SKIN_SAID) ??
      said(parts.filter((p) => SKIN_WORD.test(p)).join(", "), SKIN_SAID) ??
      said(PALE.exec(parts.join(", "))?.[0] ?? "", SKIN_SAID) ??
      of(SOMEBODY, PEOPLE_SAID) ??
      // An origin counts by itself ("Korean, ...") or first in the line ("a Nigerian prince"): nobody is their Japanese denim.
      said(parts.map((p, i) => (i ? (/^\S+$/.test(p.replace(ORIGIN_BARE, "").trim()) ? p : "") : p.split(" ").slice(0, 3).join(" "))).join(", "), ORIGIN_SAID) ??
      // With a capital in the middle of a sentence it's a person: "A Black firefighter from Atlanta".
      (/\b[Aa]n? (?:\w+ )?Black (?!hair|leather)[a-z]/.test(line) ? "deep" : undefined),
    build: of(BODY, BUILD_SAID) ?? said(sizes, BUILD_SAID) ?? said(parts.join(", ").match(BUILD_PLAIN)?.join(", ") ?? "", BUILD_SAID),
    ...(height ? { height: Number(height) } : {}),
    hairStyle: worn.some((e) => COVERS.includes(e.kind)) ? "crop" : (said(hair.join(", "), HAIR_STYLE_SAID) ?? (!hair.length && /\b(?:no|without(?: any)?) hair\b(?! out)/.test(text) ? "bald" : undefined)),
    hairColour: of(HAIR, HAIR_COLOUR_SAID) ?? said(hair.join(", "), HAIR_COLOUR_SAID),
    beard: said(beards, BEARD_SAID) ?? (without(text, "beard|facial hair|stubble|mou?stache") ? "none" : undefined),
    beardColour: of(BEARD, HAIR_COLOUR_SAID),
    ...(garment
      ? { top, suit: /\bsuit\b|\btuxedo/.test(parts[at]), topColour: before(parts[at], garment, CLOTH_SAID) ?? said(parts[at], CLOTH_SAID) ?? said(after, CLOTH_SAID) ?? said(parts[at], CLOTH_HINT) }
      : {}),
    glasses: parts.some((p) => SHADES.test(p)) ? "shades" : parts.some((p) => GLASSES.test(p)) ? "glasses" : without(text, "glasses|spectacles") ? "none" : undefined,
    worn,
  };
}

// ---- Together ----

const WOMAN_HAIR = ["long", "waves", "bob", "ponytail", "curls", "bun", "shag", "braids", "fringe", "pixie", "updo", "afro"] as const;
const MAN_HAIR = ["crop", "tousled", "sidepart", "fade", "quiff", "curls", "slick", "shag", "undercut", "coils"] as const;
const DRESSES = ["dress", "sundress", "tunic"];
const SKIRTS = ["skirt", "midi"];

/** The rule their voice goes by too: pronouns, then the picked gender, then the words of how they look. */
const presents = (c: LookSource, picks: Looks | undefined): Presents =>
  ({ she: "woman", he: "man", they: null } as const)[voiceSide({ pronouns: c.pronouns, gender: picks?.gender, appearance: c.appearance, look: { physical: c.physical } })];

/** A number from 0 to n - 1 dealt by an id, the same every time. */
function dealt(id: string, n: number): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return h % n;
}

const grey = (colour: string | undefined): boolean => colour === "grey" || colour === "silver";

/**
 * A look dealt from somebody's id: again and again until the skin is theirs and the hair is grey from the age the
 * pictures go grey at and not before forty, since what is dealt along with those (the hair, the blush) goes with them.
 */
function deal(c: LookSource, skin: string): Look {
  const age = c.age ?? 50;
  const fits = (l: Look) => l.skin === skin && (age >= SILVER_FROM ? grey(l.hair.colour) : age >= 40 || !(grey(l.hair.colour) || grey(l.hair.second)));
  let look = lookFromSeed(c.id, c.hue ?? null);
  for (let n = 1; n < 1000 && !fits(look); n++) look = lookFromSeed(`${c.id}:${n}`, c.hue ?? null);
  return { ...look, skin };
}

/** What nobody is dealt who is spoken of as a man: he wears them when his sheet says so. */
const HERS = ["lashes", "lipstick", "blush", "tights"];

/** A dealt look made to suit how somebody is spoken of: nobody's "she" turns up in a walrus moustache by chance. */
function suited(base: Look, who: Presents, id: string): Look {
  if (!who) return base;
  const out: Look = { ...base };
  const styles = who === "woman" ? WOMAN_HAIR : MAN_HAIR;
  if (!(styles as readonly string[]).includes(out.hair.style)) out.hair = { ...out.hair, style: known(HAIR_STYLES, styles[dealt(id, styles.length)], ...styles) ?? out.hair.style };
  if (who === "woman") {
    delete out.face;
    delete out.faceColour;
  } else {
    if (DRESSES.includes(out.top.style)) out.top = { style: known(TOP_STYLES, "shirt") ?? out.top.style, colour: out.top.colour };
    if (SKIRTS.includes(out.bottom.style)) out.bottom = { ...out.bottom, style: known(BOTTOM_STYLES, "trousers") ?? out.bottom.style };
    out.extras = out.extras?.filter((e) => !HERS.includes(e.kind));
  }
  return out;
}

/** How somebody looks on the street. Never throws, and only ever names what the art can draw. */
export function lookFor(c: LookSource): Look {
  const own = CAST_LOOKS[c.id] ?? LOCAL_LOOKS[c.id];
  if (own) return own;
  const picks = publicLooks(c.looks ?? undefined);
  const who = presents(c, picks);
  const line = [c.physical, c.appearance].filter(Boolean).join(". ");
  const words: Partial<Words> = line ? fromWords(line) : {};
  const g = picks?.gender ?? who ?? "woman";

  const shade = picks?.skin_tone === "lighter" ? 0 : picks?.skin_tone === "deeper" ? 2 : 1;
  const look = suited(deal(c, known(SKIN_TONES, picks?.ethnicity && SKIN[picks.ethnicity]?.[shade], words.skin) ?? SKIN_UNSAID[shade]), who, c.id);
  look.build = known(BUILDS, picks?.body && BUILD_PICK[picks.body], words.build) ?? look.build;
  if (words.height) look.height = words.height;

  // Under a hijab or a turban there is no loose hair to see, whatever was picked for it.
  const covered = words.worn?.some((e) => COVERS.includes(e.kind));
  const bun = (style: string | undefined) => (style === "bun" && who === "man" ? "manbun" : style === "crop" && who === "woman" ? "pixie" : style);
  const style = known(HAIR_STYLES, covered ? "crop" : undefined, picks?.hair_style && HAIR_PICK[g]?.[picks.hair_style], bun(words.hairStyle));
  const colour = known(HAIR_COLOURS, picks?.hair_color && HAIR_COLOUR_PICK[picks.hair_color], words.hairColour, words.beardColour);
  if (style || colour) look.hair = { ...look.hair, ...(style ? { style } : {}), ...(colour ? { colour } : {}) };
  if (colour) delete look.hair.second;

  const beard = picks?.facial_hair ? (BEARD_PICK[picks.facial_hair] ?? "none") : words.beard;
  // With none said, somebody who took the trouble to describe their hair has none, and nor has a robot or a cat.
  if (beard || picks || words.hairStyle || covered || (c.kind ?? "human") !== "human") {
    delete look.face;
    delete look.faceColour;
    const name = known(BEARDS, beard);
    if (name) look.face = name;
    if (name && known(HAIR_COLOURS, words.beardColour)) look.faceColour = words.beardColour;
  }

  const outfit = picks?.outfit ? OUTFIT[picks.outfit]?.[g] : undefined;
  let extras = look.extras ?? [];
  if (outfit) {
    const cloth = (name: string | undefined) => known(CLOTH_COLOURS, name);
    look.top = { style: known(TOP_STYLES, outfit.top.style) ?? look.top.style, colour: cloth(outfit.top.colour) ?? look.top.colour, ...(cloth(outfit.top.under) ? { under: outfit.top.under } : {}), ...(cloth(outfit.top.trim) ? { trim: outfit.top.trim } : {}) };
    look.bottom = { style: known(BOTTOM_STYLES, outfit.bottom.style) ?? look.bottom.style, colour: cloth(outfit.bottom.colour) ?? look.bottom.colour };
    look.shoes = cloth(outfit.shoes) ?? look.shoes;
    extras = (outfit.extras ?? []).filter((e) => EXTRAS.includes(e.kind));
  } else if (words.top) {
    const top = known(TOP_STYLES, words.top);
    if (top) {
      const colour = known(CLOTH_COLOURS, words.topColour) ?? look.top.colour;
      look.top = { style: top, colour };
      // A dress is as long as it is whoever wears it, and a suit has its trousers.
      const below = top === "dress" || top === "sundress" ? "midi" : words.suit ? "trousers" : undefined;
      if (below) look.bottom = { style: known(BOTTOM_STYLES, below) ?? look.bottom.style, colour };
    }
  }
  if (covered) extras = extras.filter((e) => !ON_HEAD.includes(e.kind));
  if (words.worn?.length) extras = [...extras.filter((e) => !words.worn!.some((w) => w.kind === e.kind)), ...words.worn];
  const glasses = picks?.glasses ? "glasses" : words.glasses;
  if (glasses) extras = [...extras.filter((e) => e.kind !== "glasses" && e.kind !== "shades"), ...(EXTRAS.includes(glasses) ? [{ kind: glasses }] : [])];
  if ((picks?.piercings === "ears" || picks?.piercings === "several") && EXTRAS.includes("earrings") && !extras.some((e) => e.kind === "earrings")) extras = [...extras, { kind: "earrings" }];
  if (extras.length) look.extras = extras;
  else delete look.extras;
  return look;
}
