/**
 * How each person looks as a small figure in the walkable town (docs/town-art.md). The cast and the locals have looks
 * of their own, drawn from their portraits (lib/town-cast-looks.ts). Anyone else gets one from what their sheet already
 * says, in this order for every part of them: the look picked for them (extras.looks), then the words that describe
 * them (lib/town-look-words.ts), then a pleasant one dealt from their id and colour. So the little person on the street
 * is the one in the picture.
 *
 * What is dealt never argues with what is known. Skin nobody has said is one middle tone, never a throw of the dice
 * beside their own portrait; somebody spoken of as "she" is dealt nothing only men are dealt, and the other way round;
 * hair is grey from the age the pictures go grey at and never by chance on the young; nobody is very big, or has hair
 * out of a bottle, by chance; and somebody who is described at all is dealt no beard, no glasses and no hat they didn't
 * mention.
 *
 * Only what anyone may see is read: how they are spoken of, how they are described, who their bio says they are, how
 * old and what they are, and the look picked for them. The After Dark picks never are (lib/looks.ts publicLooks). Every
 * name is checked against what the figures can wear (lib/town-sprite.ts), so a name the art doesn't know falls back
 * instead of breaking. Pure.
 */
import { SILVER_FROM } from "./express-create";
import { publicLooks, type Looks } from "./looks";
import { CAST_LOOKS, LOCAL_LOOKS } from "./town-cast-looks";
import { lookWords, type LookWords } from "./town-look-words";
import { inEnglish } from "./town-look-tongues";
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
  /** The words their portrait was drawn from (characters.look): written for pictures, and this is one. */
  physical?: string | null;
  /** Who they are, in their own words: read for the one thing it may say of how they look, their skin. */
  bio?: string | null;
};

type Extra = { kind: string; colour?: string };

/** The first of these names the art knows. */
const known = (list: readonly string[], ...names: (string | null | undefined)[]): string | undefined => names.find((n): n is string => typeof n === "string" && list.includes(n));
/** A table's own entry for a pick: never something every object has ("constructor"). */
const from = <T>(table: Record<string, T>, key: string | undefined): T | undefined => (key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined);

// ---- From the picks (lib/looks.ts) ----

/** Skin by ethnicity: a shade lighter, as picked, a shade deeper. */
const SKIN: Record<string, readonly [lighter: string, usual: string, deeper: string]> = {
  caucasian: ["pale", "fair", "olive"],
  asian: ["pale", "light", "tan"],
  south_asian: ["tan", "brown", "deep"],
  latina: ["olive", "tan", "brown"],
  arab: ["light", "olive", "tan"],
  black: ["brown", "deep", "ebony"],
};
/** The same with nothing else to go by: the middle of the range. */
const SKIN_UNSAID = ["fair", "tan", "deep"] as const;
/** Lightest to deepest, for a step from a tone the words gave. */
const SKIN_LADDER = ["pale", "fair", "olive", "tan", "brown", "deep", "ebony"];
const HAIR_PICK: Record<"woman" | "man", Record<string, string>> = {
  woman: { straight: "long", bangs: "fringe", curly: "curls", bun: "bun", short: "bob", ponytail: "ponytail" },
  man: { short: "crop", buzz: "buzz", slicked: "slick", curly: "cropcurls", long: "shag", bun: "manbun" },
};
const HAIR_COLOUR_PICK: Record<string, string> = { brunette: "brown", blonde: "blonde", black: "black", red: "copper", silver: "silver", pink: "pink", blue: "blue" };
const BUILD_PICK: Record<string, string> = { slim: "slim", athletic: "athletic", average: "average", curvy: "curvy", plus: "stout", muscular: "broad", stocky: "stout" };
const BEARD_PICK: Record<string, string> = { stubble: "stubble", short_beard: "beard", full_beard: "fullbeard", moustache: "moustache" };
const EYES_PICK: Record<string, string> = { blue: "sky", green: "green", grey: "grey", hazel: "khaki" };

type Dressed = { top: Look["top"]; bottom: Look["bottom"]; shoes: string; extras?: Extra[] };
const worn = (top: string, colour: string, bottom: string, below: string, shoes: string, more: { under?: string; trim?: string; extras?: Extra[] } = {}): Dressed => ({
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
  evening: { woman: worn("sheath", "burgundy", "skirt", "burgundy", "black"), man: worn("blazer", "black", "trousers", "black", "black", { under: "white", extras: [{ kind: "necktie", colour: "black" }] }) },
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

// ---- What is dealt ----

type Presents = "woman" | "man" | null;

/** The rule their voice goes by too (lib/voice-side.ts): pronouns, then the picked gender, then the words of how they look. */
const presents = (c: LookSource, picks: Looks | undefined): Presents =>
  ({ she: "woman", he: "man", they: null } as const)[voiceSide({ pronouns: c.pronouns, gender: picks?.gender, appearance: c.appearance ? inEnglish(c.appearance).text : null, look: { physical: c.physical ? inEnglish(c.physical).text : null } })];

/** What the figures' own dealing gives only to women, and only to men: nobody is dealt the other's by chance. */
const HERS = { tops: ["dress", "sundress", "sheath", "tunic", "longcardigan"], bottoms: ["skirt", "midi"], hair: ["bob", "fringe", "waves", "ponytail", "plait", "bun", "updo", "pixie"], extras: ["lashes", "lipstick", "blush", "tights", "earrings", "necklace", "flower", "headband", "sunhat"] };
const HIS = { hair: ["crop", "quiff", "tousled", "fade", "slick", "buzz", "manbun", "undercut", "bald", "horseshoe", "wisps", "mohawk"] };
/** Hats and what covers a head: a figure wears one of them. */
const HATS = ["cap", "baseballcap", "beanie", "flatcap", "sunhat", "cookcap", "captaincap", "partyhat", "cowboyhat", "headscarf", "hijab"];
/** Everything on or round a head: none of it by chance on somebody who has been described. */
const HEADWEAR = [...HATS, "headband", "flower", "headphones"];
const EYEWEAR = ["glasses", "shades"];
/** Builds nobody is by chance: a portrait drawn from no word about it shows somebody of a middling size. */
const BIG = ["heavy", "stout"];
/** Hair nobody has by chance either: a colour out of a bottle, and on skin that isn't light the ones that would be. */
const DYED = ["pink", "blue", "cyan", "violet"];
const BLEACHED = ["platinum", "copper"];
const LIGHT_SKIN = ["light", "pale", "fair"];
const MOODS = ["grin", "stern", "calm"];
/** What a hand holds: one thing, and what somebody is said to carry instead of what they were dealt. */
const HELD = ["cards", "paper", "drink", "icecream", "torch", "ladle", "book", "clipboard", "parcel", "bag", "fish", "guitar"];

const grey = (colour: string | undefined): boolean => colour === "grey" || colour === "silver";

/**
 * A look dealt from somebody's id: the first of the figures' own that has their skin, is nobody they aren't spoken of
 * as, isn't grey before forty, and is nobody a portrait drawn from no word about it would never show (very big, or with
 * hair out of a bottle), and whose hair is no colour theirs is said not to be (`hairNot`). Dealt again and again rather
 * than mended afterwards, since what is dealt along with each of those (the hair that goes with a skin, the clothes that
 * go with a build) goes with them.
 */
function deal(c: LookSource, skin: string, who: Presents, hairNot: readonly (string | undefined)[]): Look {
  const young = typeof c.age === "number" && c.age < 40;
  const dyed = (colour: string | undefined): boolean => colour !== undefined && (DYED.includes(colour) || (BLEACHED.includes(colour) && !LIGHT_SKIN.includes(skin)));
  const fits = (l: Look): boolean =>
    l.skin === skin &&
    !BIG.includes(l.build) &&
    !dyed(l.hair.colour) &&
    !dyed(l.hair.second) &&
    !hairNot.includes(l.hair.colour) &&
    !(young && (grey(l.hair.colour) || grey(l.hair.second))) &&
    !(who === "woman" && (l.face !== undefined || HIS.hair.includes(l.hair.style))) &&
    !(who === "man" && (l.build === "curvy" || HERS.tops.includes(l.top.style) || HERS.bottoms.includes(l.bottom.style) || HERS.hair.includes(l.hair.style) || (l.extras ?? []).some((e) => HERS.extras.includes(e.kind))));
  let look = lookFromSeed(c.id, c.hue ?? null);
  for (let n = 1; n < 4000 && !fits(look); n++) look = lookFromSeed(`${c.id}:${n}`, c.hue ?? null);
  // Never reached with the art as it is; if its dealing changes, the skin at least is still theirs.
  return { ...look, skin };
}

/** One of two, always the same one for the same id. */
const either = (id: string, a: string, b: string): string => ([...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % 2 ? a : b);

// ---- Together ----

/**
 * What both lines say: the words their portrait was drawn from first, then their appearance line for what those leave
 * out. What somebody wears is said by one line or the other, never half by each: a coat from one has no trousers from
 * the other's suit.
 */
function said(c: LookSource): LookWords {
  const first = lookWords(c.physical ?? "");
  const { top, suit, bottom, clothes, ...then } = lookWords(c.appearance ?? "");
  const dressed = first.top || first.bottom || first.clothes ? {} : { top, suit, bottom, clothes };
  const extras = [...first.extras];
  for (const e of then.extras) {
    const clash = (list: readonly string[]): boolean => list.includes(e.kind) && extras.some((x) => list.includes(x.kind));
    if (!extras.some((x) => x.kind === e.kind) && !clash(HATS) && !clash(MOODS)) extras.push(e);
  }
  const all: LookWords = { ...then, ...dressed, ...first, extras };
  for (const k of Object.keys(all) as (keyof LookWords)[]) if (all[k] === undefined) delete all[k];
  return all;
}

/** How somebody looks on the street. Never throws, and only ever names what the art can draw. */
export function lookFor(c: LookSource): Look {
  const own = CAST_LOOKS[c.id] ?? LOCAL_LOOKS[c.id];
  if (own) return own;
  // Picks are a set of them with something in it: a sheet whose only picks are private ones has none, to anybody's eye.
  const open = c.looks && typeof c.looks === "object" && !Array.isArray(c.looks) ? publicLooks(c.looks) : undefined;
  const picks = open && Object.keys(open).length ? open : undefined;
  const words = said(c);
  const who = presents(c, picks);
  const g = picks?.gender === "man" || picks?.gender === "woman" ? picks.gender : (who ?? "woman");
  const cloth = (name: string | undefined): string | undefined => known(CLOTH_COLOURS, name);

  // Skin: the ethnicity picked, then the words, then the middle tone; a picked shade is a step from any of them. Where
  // no line about their looks says it, their bio may ("A light-skinned Black firefighter from Atlanta"): their portrait
  // was drawn from that too.
  const bio = words.skin || picks?.ethnicity ? undefined : lookWords(c.bio ?? "", true);
  const shade = picks?.skin_tone === "lighter" ? -1 : picks?.skin_tone === "deeper" ? 1 : (words.shade ?? (bio?.skin ? bio.shade : undefined) ?? 0);
  const tone = words.skin ?? bio?.skin;
  const rung = SKIN_LADDER.indexOf(tone === "light" ? "fair" : (tone ?? ""));
  const skin = known(SKIN_TONES, from(SKIN, picks?.ethnicity)?.[shade + 1], shade && rung >= 0 ? SKIN_LADDER[Math.max(0, Math.min(SKIN_LADDER.length - 1, rung + shade))] : tone) ?? SKIN_UNSAID[shade + 1];

  // Hair said to be greying isn't grey yet, and hair said not to be blonde isn't dealt blonde.
  const look = deal(c, skin, who, [words.hairNot, ...(grey(words.hairSecond) ? ["grey", "silver"] : [])]);
  look.build = known(BUILDS, from(BUILD_PICK, picks?.body), words.build) ?? look.build;
  if (words.height !== undefined) look.height = words.height;

  // Somebody described at all, by a pick or by one word that was understood, has only the beard, the glasses and the hat
  // they mention.
  const described = Boolean(picks) || words.extras.length > 0 || Object.keys(words).length > 1;

  // Hair. Under a turban there is none loose, whatever was picked for it. The figures have a man's bun and his long waves
  // under names of their own, and "short" on a woman is their pixie cut.
  const worded = from(who === "man" ? { bun: "manbun", waves: "shag" } : who === "woman" ? { crop: "pixie" } : {}, words.hair) ?? words.hair;
  const style = known(HAIR_STYLES, words.covered ? "crop" : undefined, from(HAIR_PICK[g], picks?.hair_style), worded);
  const old = typeof c.age === "number" && c.age >= SILVER_FROM;
  const colour = known(HAIR_COLOURS, from(HAIR_COLOUR_PICK, picks?.hair_color), words.hairColour, words.beardColour, old && !grey(look.hair.colour) ? either(c.id, "grey", "silver") : undefined);
  const second = known(HAIR_COLOURS, words.hairSecond);
  if (style) look.hair = { ...look.hair, style };
  if (colour) look.hair = { style: look.hair.style, colour };
  if (second && second !== look.hair.colour) look.hair = { ...look.hair, second };

  // A beard: the one picked or said. With none said, somebody described has none, and nor has a robot or a cat.
  const beard = picks?.facial_hair ? (from(BEARD_PICK, picks.facial_hair) ?? "none") : words.beard;
  if (beard || described || (c.kind ?? "human") !== "human") {
    delete look.face;
    delete look.faceColour;
    const name = known(BEARDS, beard);
    if (name) look.face = name;
    if (name && words.beardColour && words.beardColour !== look.hair.colour && known(HAIR_COLOURS, words.beardColour)) look.faceColour = words.beardColour;
  }

  // Clothes: the outfit picked, or what the words name, each over what was dealt.
  const outfit = from(OUTFIT, picks?.outfit)?.[g];
  let extras: Extra[] = (look.extras ?? []).filter((e) => !described || (!HEADWEAR.includes(e.kind) && !EYEWEAR.includes(e.kind)));
  if (outfit) {
    look.top = { style: known(TOP_STYLES, outfit.top.style) ?? look.top.style, colour: cloth(outfit.top.colour) ?? look.top.colour, ...(cloth(outfit.top.under) ? { under: outfit.top.under } : {}), ...(cloth(outfit.top.trim) ? { trim: outfit.top.trim } : {}) };
    look.bottom = { style: known(BOTTOM_STYLES, outfit.bottom.style) ?? look.bottom.style, colour: cloth(outfit.bottom.colour) ?? look.bottom.colour };
    look.shoes = cloth(outfit.shoes) ?? look.shoes;
    extras = (outfit.extras ?? []).filter((e) => EXTRAS.includes(e.kind));
  } else {
    if (words.top) {
      const top = known(TOP_STYLES, words.top.style);
      // Another garment than the one dealt has none of that one's lining or trim.
      const kept = top && top !== look.top.style ? { style: top, colour: look.top.colour } : look.top;
      look.top = { ...kept, ...(cloth(words.top.colour) ? { colour: words.top.colour! } : {}), ...(cloth(words.top.under) ? { under: words.top.under } : {}) };
    }
    if (words.bottom) look.bottom = { style: known(BOTTOM_STYLES, words.bottom.style) ?? look.bottom.style, colour: cloth(words.bottom.colour) ?? look.bottom.colour };
    // A suit has its trousers, in its own cloth.
    if (words.suit) look.bottom = { style: known(BOTTOM_STYLES, "trousers") ?? look.bottom.style, colour: look.top.colour };
    // Somebody "all in black" is in black from the neck down, in whatever they were dealt.
    const all = cloth(words.clothes);
    if (all) [look.top, look.bottom] = [{ style: look.top.style, colour: all }, { style: look.bottom.style, colour: all }];
    look.shoes = cloth(words.shoes) ?? look.shoes;
  }

  const wear = (e: Extra, instead: readonly string[] = []): void => {
    if (!EXTRAS.includes(e.kind)) return;
    extras = [...extras.filter((x) => x.kind !== e.kind && !instead.includes(x.kind)), { kind: e.kind, ...(cloth(e.colour) ? { colour: e.colour } : {}) }];
  };
  for (const e of words.extras) wear(e, [HATS, MOODS, HELD].find((group) => group.includes(e.kind)) ?? []);
  if (picks?.marks === "freckles" || picks?.marks === "lots") wear({ kind: "freckles" });
  // The make-up picked is all the make-up there is.
  if (picks?.makeup) extras = extras.filter((e) => e.kind !== "lashes" && e.kind !== "lipstick");
  if (picks?.makeup === "glam") wear({ kind: "lipstick", colour: "red" });
  if (picks?.makeup === "glam" || picks?.makeup === "smoky") wear({ kind: "lashes" });
  if (picks?.piercings === "ears" || picks?.piercings === "several") wear({ kind: "earrings" });
  if (from(EYES_PICK, picks?.eyes)) wear({ kind: "eyes", colour: from(EYES_PICK, picks?.eyes) });
  const glasses = picks?.glasses ? "glasses" : words.glasses;
  if (glasses && glasses !== "none") wear({ kind: glasses, colour: picks?.glasses === "thick" ? "black" : picks?.glasses ? undefined : words.glassesColour });

  if (extras.length) look.extras = extras;
  else delete look.extras;
  return look;
}
