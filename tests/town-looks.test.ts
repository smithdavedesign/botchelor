// How somebody looks as a town figure (lib/town-looks.ts), what the words of a description say of it
// (lib/town-look-words.ts, lib/town-look-tongues.ts), the figures anyone can pick (app/town/TownLooks.tsx) and a look on
// its way to the page (lib/town-now.ts). Lines marked "the review's" are the ones a review ran (2026-12-13, and the final
// one of 2026-12-18), with what it found each of them drawn as.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import TownLooks, { VISITOR_LOOK_NAMES } from "@/app/town/TownLooks";
import type { TownMe } from "@/app/town/TownStreet";
import { ALL_HOUSE_CHARACTERS, HOUSE_CHARACTERS } from "@/lib/house";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { LOOK_DETAILS, looksAppearance, optionPrompt, optionsFor, stepsFor, type Looks } from "@/lib/looks";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { clearSharedCache } from "@/lib/shared-cache";
import { lookFor, type LookSource } from "@/lib/town-looks";
import { inEnglish } from "@/lib/town-look-tongues";
import { lookWords } from "@/lib/town-look-words";
import { TOWN_LOCALS } from "@/lib/town-map";
import { townFacts, townWorld } from "@/lib/town-now";
import { BEARDS, BOTTOM_STYLES, BUILDS, CLOTH_COLOURS, EXTRAS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, SPRITE_H, SPRITE_W, STANCES, TOP_STYLES, VISITOR_LOOKS, drawSheet, type Look } from "@/lib/town-sprite";
import { CAST_LOOKS, LOCAL_LOOKS } from "@/lib/town-cast-looks";
import { startTestDb } from "./helpers";

/** Every name in a look the art doesn't know. */
function unknown(l: Look): string[] {
  const out: string[] = [];
  const has = (list: readonly string[], name: string | undefined, what: string) => name !== undefined && !list.includes(name) && out.push(`${what}: ${name}`);
  has(BUILDS, l.build, "build");
  has(STANCES, l.stance, "stance");
  has(SKIN_TONES, l.skin, "skin");
  has(HAIR_STYLES, l.hair.style, "hair");
  for (const c of [l.hair.colour, l.hair.second, l.faceColour]) has(HAIR_COLOURS, c, "hair colour");
  has(BEARDS, l.face, "beard");
  has(TOP_STYLES, l.top.style, "top");
  has(BOTTOM_STYLES, l.bottom.style, "bottom");
  for (const c of [l.top.colour, l.top.under, l.top.trim, l.bottom.colour, l.shoes, ...(l.extras ?? []).map((e) => e.colour)]) has(CLOTH_COLOURS, c, "cloth");
  for (const e of l.extras ?? []) has(EXTRAS, e.kind, "extra");
  return out;
}

type Somebody = Omit<LookSource, "id">;
/** The same sheet under many ids: whatever isn't the same for all of them was dealt, not said. */
const people = (who: Somebody, n = 60): Look[] => Array.from({ length: n }, (_, i) => lookFor({ id: `somebody-${i}`, hue: (i * 37) % 360, ...who }));
const wears = (l: Look, kind: string): boolean => (l.extras ?? []).some((e) => e.kind === kind.split(":")[0] && (!kind.includes(":") || e.colour === kind.split(":")[1]));
/** How many different things a part of them is, over those ids: one when it was said, several when it was dealt. */
const ways = (looks: Look[], part: (l: Look) => unknown): number => new Set(looks.map((l) => JSON.stringify(part(l)))).size;

/** What a figure must be, part by part; `has` and `hasnt` are small things worn ("hijab:teal" names its colour too). */
type Want = { skin?: string; build?: string; height?: number; hair?: string; colour?: string; second?: string; face?: string; faceColour?: string; top?: string; topColour?: string; under?: string; bottom?: string; bottomColour?: string; shoes?: string; has?: string[]; hasnt?: string[] };
const PARTS: Record<Exclude<keyof Want, "has" | "hasnt">, (l: Look) => unknown> = {
  skin: (l) => l.skin,
  build: (l) => l.build,
  height: (l) => l.height ?? 0,
  hair: (l) => l.hair.style,
  colour: (l) => l.hair.colour,
  second: (l) => l.hair.second,
  face: (l) => l.face ?? "none",
  faceColour: (l) => l.faceColour,
  top: (l) => l.top.style,
  topColour: (l) => l.top.colour,
  under: (l) => l.top.under,
  bottom: (l) => l.bottom.style,
  bottomColour: (l) => l.bottom.colour,
  shoes: (l) => l.shoes,
};
/** Whoever has this sheet is drawn so, every one of them, in names the art knows. */
function drawn(who: Somebody, want: Want, n = 60): Look[] {
  const label = `${who.pronouns ?? "no pronouns"}: ${who.appearance ?? who.physical ?? who.bio ?? JSON.stringify(who.looks ?? who)}`;
  const looks = people(who, n);
  for (const l of looks) {
    expect(unknown(l), label).toEqual([]);
    for (const [part, value] of Object.entries(want)) {
      if (part === "has") for (const kind of value as string[]) expect(wears(l, kind), `${label}: wears ${kind} (has ${JSON.stringify(l.extras ?? [])})`).toBe(true);
      else if (part === "hasnt") for (const kind of value as string[]) expect(wears(l, kind), `${label}: no ${kind}`).toBe(false);
      else expect(PARTS[part as keyof typeof PARTS](l), `${label}: ${part}`).toBe(value);
    }
  }
  return looks;
}
const she = (appearance: string, more: Somebody = {}): Somebody => ({ pronouns: "she/her", appearance, ...more });
const he = (appearance: string, more: Somebody = {}): Somebody => ({ pronouns: "he/him", appearance, ...more });
const any = (appearance: string, more: Somebody = {}): Somebody => ({ appearance, ...more });
/** A line that says nothing of how somebody looks draws exactly who would be drawn without it. */
function saysNothing(line: string): void {
  expect(lookWords(line), line).toEqual({ extras: [] });
  for (const id of ["ann", "bo", "cy"]) expect(lookFor({ id, appearance: line }), line).toEqual(lookFor({ id }));
}

const HEADWEAR = ["cap", "baseballcap", "beanie", "flatcap", "sunhat", "cookcap", "captaincap", "partyhat", "cowboyhat", "headscarf", "hijab", "headband", "flower", "headphones"];

describe("how somebody looks in town (lib/town-looks.ts)", () => {
  it("knows every one of the cast and the locals, in words the art knows", () => {
    expect(HOUSE_CHARACTERS.filter((c) => !CAST_LOOKS[c.id]).map((c) => c.id)).toEqual([]);
    expect(TOWN_LOCALS.filter((l) => !LOCAL_LOOKS[l.id]).map((l) => l.id)).toEqual([]);
    for (const [id, look] of Object.entries({ ...CAST_LOOKS, ...LOCAL_LOOKS })) {
      expect(unknown(look), id).toEqual([]);
      // Whatever else their sheet says: the look drawn from their portrait is theirs.
      expect(lookFor({ id, hue: 10, pronouns: "she/her", appearance: "Bald, in a red dress" }), id).toBe(look);
    }
  });

  it("dresses anyone else from what they picked: every pick there is decides its part of the figure, whoever they are", () => {
    const part: Record<string, (l: Look) => unknown> = {
      ethnicity: (l) => l.skin,
      hair_style: (l) => l.hair.style,
      hair_color: (l) => l.hair.colour,
      body: (l) => l.build,
      facial_hair: (l) => l.face ?? "none",
      outfit: (l) => [l.top, l.bottom, l.shoes],
    };
    for (const gender of ["woman", "man"] as const) {
      for (const step of stepsFor(gender, false).filter((s) => part[s.id])) {
        const drawnAs = optionsFor(step, gender).map((o) => {
          const looks = { gender, [step.id]: o.id } as Looks;
          const all = ["ann", "bo", "cy", "dee", "eli"].map((id) => lookFor({ id, looks }));
          for (const l of all) expect(unknown(l), `${gender}, ${step.id}: ${o.id}`).toEqual([]);
          expect(new Set(all.map((l) => JSON.stringify(part[step.id](l)))).size, `${gender}, ${step.id}: ${o.id} is left to chance`).toBe(1);
          return JSON.stringify(part[step.id](all[0]));
        });
        // Two builds may share a figure (there are fewer small bodies than tiles); otherwise no two picks look the same.
        if (step.id !== "body") expect(new Set(drawnAs).size, `${gender}, ${step.id}`).toBe(drawnAs.length);
      }
    }
    // The finer details that show at this size: glasses, freckles, make-up, earrings, the colour of an eye.
    const picked = (looks: Record<string, string>) => people({ looks: { gender: "woman", ...looks } as Looks }, 20);
    for (const l of picked({ glasses: "wire" })) expect(wears(l, "glasses")).toBe(true);
    for (const l of picked({ glasses: "thick" })) expect(wears(l, "glasses:black")).toBe(true);
    for (const l of picked({ marks: "freckles" })) expect(wears(l, "freckles")).toBe(true);
    for (const l of picked({ makeup: "glam" })) expect(wears(l, "lipstick:red") && wears(l, "lashes")).toBe(true);
    for (const l of picked({ makeup: "smoky" })) expect(wears(l, "lashes") && !wears(l, "lipstick")).toBe(true);
    for (const l of picked({ piercings: "ears" })) expect(wears(l, "earrings")).toBe(true);
    for (const l of picked({ eyes: "green" })) expect(wears(l, "eyes:green")).toBe(true);
    for (const l of picked({ eyes: "brown" })) expect(wears(l, "eyes")).toBe(false);
    // An outfit comes with what belongs to it, and with nothing somebody was dealt before they chose it.
    const outfit = (gender: string, o: string) => people({ looks: { gender, outfit: o } as unknown as Looks }, 60).map((l) => (l.extras ?? []).map((e) => e.kind + (e.colour ? `:${e.colour}` : "")));
    for (const worn of outfit("man", "western")) expect(worn).toEqual(["cowboyhat:brown"]);
    for (const worn of outfit("man", "evening")) expect(worn).toEqual(["necktie:black"]);
    for (const worn of outfit("woman", "boho")) expect(worn).toEqual(["necklace"]);
    for (const worn of outfit("woman", "casual")) expect(worn).toEqual([]);
    // Nothing picked for it is not there: no glasses, no hat and no beard by chance beside the look somebody chose.
    for (const l of people({ looks: { gender: "man", hair_style: "short" } as Looks }, 80)) expect([l.face, ...HEADWEAR.filter((k) => wears(l, k)), wears(l, "glasses"), wears(l, "shades")]).toEqual([undefined, false, false]);
  });

  it("puts what was picked before what is written, and what is written before what is dealt", () => {
    const picks = { gender: "woman", ethnicity: "black", hair_style: "bun", hair_color: "pink", body: "slim", outfit: "cozy" } as Looks;
    // The words say otherwise on every count, and lose; where the picks say nothing, the words are heard.
    drawn({ looks: picks, appearance: "Pale skin, long blonde hair, heavy-set, a red coat, round glasses, a flat cap" }, { skin: "deep", hair: "bun", colour: "pink", build: "slim", top: "jumper", topColour: "cream", has: ["glasses", "flatcap"] });
    // The words their portrait was drawn from come before the line on their sheet, which fills in what those leave out.
    drawn({ physical: "a woman in her thirties with olive skin and a sleek black bob, in a green coat", appearance: "Long blonde hair, pale, a red coat, round glasses" }, { skin: "olive", hair: "bob", colour: "black", top: "coat", topColour: "green", has: ["glasses"] });
    // What they wear is one line's or the other's, never half of each: her coat has no trousers from the other line's suit.
    expect(ways(drawn({ physical: "a woman in a green coat", appearance: "a navy suit, a flat cap" }, { top: "coat", topColour: "green", has: ["flatcap"] }), (l) => l.bottom)).toBeGreaterThan(3);
    drawn({ physical: "a woman with a sleek black bob", appearance: "a navy suit" }, { hair: "bob", top: "blazer", topColour: "navy", bottom: "trousers", bottomColour: "navy" });
    // A hat in each line is one hat, the portrait's, and so with a face and a scarf; what the other line adds beside them stays.
    drawn({ physical: "a woman in a flat cap", appearance: "a red beanie, a wide grin" }, { has: ["flatcap", "grin"], hasnt: ["beanie"] });
    drawn({ physical: "a woman with a wide grin, in a red scarf", appearance: "a permanent scowl, a blue scarf, freckles" }, { has: ["grin", "scarf:red", "freckles"], hasnt: ["stern"] });
    // A face picked shaven is shaven, whatever the line says.
    drawn({ looks: { gender: "man", facial_hair: "clean" } as Looks, appearance: "a full black beard" }, { face: "none" });
    // A garment that is said has none of the lining or trim of the one dealt in its place.
    const dealt = people({}, 80);
    expect(dealt.filter((l) => l.top.style !== "hoodie" && (l.top.under || l.top.trim)).length).toBeGreaterThan(10);
    people(any("a red hoodie"), 80).forEach((l, i) => {
      expect([l.top.style, l.top.colour]).toEqual(["hoodie", "red"]);
      if (dealt[i].top.style !== "hoodie") expect([l.top.under, l.top.trim], `somebody-${i}`).toEqual([undefined, undefined]);
    });
  });

  it("never reads what is private to After Dark", () => {
    const open: Looks = { gender: "man", hair_style: "long" };
    const own = { ...open, after_dark: { butt: "big", grooming: "natural", outfit: "nude" } } as unknown as Looks;
    expect(lookFor({ id: "x", looks: own })).toEqual(lookFor({ id: "x", looks: open }));
    // A sheet with nothing but private picks is a sheet with no picks: as its owner stored it, and as the town's own read
    // hands it over, with the private ones taken out and nothing left (lib/town-now.ts lookSql).
    for (let i = 0; i < 60; i++) {
      const who = { id: `private-${i}`, pronouns: "he/him" };
      expect(lookFor({ ...who, looks: { after_dark: { outfit: "lingerie" } } as unknown as Looks })).toEqual(lookFor(who));
      expect(lookFor({ ...who, looks: {} as Looks })).toEqual(lookFor(who));
    }
  });

  it("never throws and never names what the art can't draw, whatever a sheet holds", () => {
    const odd: Somebody[] = [
      { looks: "tall" as unknown as Looks },
      { looks: { gender: "robot", hair_style: "constructor", hair_color: "__proto__", outfit: "toString", body: "valueOf", ethnicity: "hasOwnProperty", facial_hair: "constructor", eyes: "constructor" } as unknown as Looks },
      { looks: [] as unknown as Looks, appearance: "" },
      { appearance: "🧛‍♀️🦇 ✨✨✨ —— ??? ..., , ,", pronouns: "xe/xem", age: -3, kind: "constructor", hue: Number.NaN },
      { appearance: "red ".repeat(50_000), physical: "hair ".repeat(50_000), bio: "a ".repeat(50_000) },
      { appearance: "no not never without n't, and and and with in on", age: 1e9 },
    ];
    for (const who of odd) for (const l of people(who, 5)) expect(unknown(l)).toEqual([]);
    // A pick that is the name of something every object has is no pick: no eye colour, no hair, no outfit comes of it.
    for (const l of people(odd[1], 40)) expect([wears(l, "eyes"), l.skin]).toEqual([false, "tan"]);
    expect(people(odd[1], 40)).toEqual(people({ looks: { gender: "robot" } as unknown as Looks }, 40));
    // And a list is no set of picks, whatever is in it.
    expect(people({ looks: ["tall", "bald"] as unknown as Looks }, 40)).toEqual(people({}, 40));
    // A line is read only as far as its first 1200 characters, which is what bounds the time a long one takes: a "bald"
    // after them says nothing.
    const long = "A tall woman with ".concat("long red hair and a green coat, ".repeat(40), ", bald");
    expect(long.length).toBeGreaterThan(1200);
    expect(lookWords(long)).toEqual(lookWords(long.slice(0, 1200)));
  });

  it("draws the cast, from their own words, as nearly the people drawn by hand from their portraits", () => {
    // What each of their lines says outright (lib/house.ts), which is what their hand-drawn look has too. A reader that
    // loses one of these has lost it for everybody who writes the same way.
    const SAID: Record<string, Want> = {
      "house-rafe": { skin: "olive", hair: "tousled", colour: "espresso", face: "stubble", top: "tee", has: ["apron:black", "grin", "smudges:white"] },
      "house-juniper": { skin: "pale", hair: "long", colour: "auburn", top: "stormcoat", topColour: "charcoal", has: ["freckles", "calm"] },
      "house-dex": { skin: "deep", build: "heavy", hair: "buzz", second: "grey", top: "shirt", has: ["smudges:terracotta"] },
      "house-marisol": { skin: "brown", hair: "bob", colour: "black", top: "turtleneck", has: ["lashes", "pen", "calm"] },
      "house-teo": { colour: "blonde", face: "none", top: "shirt", topColour: "white" },
      "house-nell": { skin: "deep", hair: "coils", top: "ziptop", topColour: "navy", has: ["glasses"] },
      "house-sable": { hair: "curls", colour: "copper", has: ["grin"] },
      "house-orin": { skin: "pale", hair: "horseshoe", face: "beard", top: "jumper", topColour: "grey", has: ["glasses"] },
      "house-imogen": { skin: "fair", hair: "ponytail", colour: "sandy", has: ["apron", "blush"] },
      "house-kaz": { skin: "fair", build: "athletic", hair: "pixie", colour: "platinum", top: "jacket", has: ["boots"] },
      "house-wally": { skin: "deep", second: "grey", top: "shirt", has: ["cap"] },
      "house-perpetua": { skin: "fair", hair: "updo", second: "silver", has: ["lipstick:red", "neckerchief"] },
      "house-ines": { skin: "olive", hair: "waves", colour: "espresso", top: "shirt", topColour: "cream", has: ["tote"] },
      "house-boaz": { skin: "tan", face: "beard", colour: "black", top: "track", has: ["stern"] },
      "house-lior": { hair: "shag", colour: "black", second: "grey", face: "stubble", top: "jacket" },
      "house-vesper": { skin: "pale", hair: "slick", face: "moustache", top: "waistcoat" },
      "house-odalys": { skin: "tan", hair: "ponytail", second: "grey", top: "greatcoat", topColour: "navy", has: ["stern"] },
    };
    for (const [id, want] of Object.entries(SAID)) {
      const c = ALL_HOUSE_CHARACTERS.find((h) => h.id === id)!;
      drawn({ pronouns: c.pronouns, appearance: c.appearance, physical: c.look, age: c.age }, want, 12);
    }
  });
});

describe("real sheets", () => {
  it("draws Bot Island's eight from the lines on their own public pages (read 2026-12-17)", () => {
    // The review found each of them a stranger to their portrait: Greta curvy with black braids, Brig broad with an auburn
    // undercut, Dax with blue side-parted hair, Felix with a bun, lashes and earrings. None of that is on their sheets.
    const ISLAND: [string, Somebody, Want][] = [
      ["Greta Harlow", she("Tall, lean-muscled build with a composed, sharp-featured face. Dark brown hair in a severe, flawless bun.", { age: 34 }), { height: 1, build: "athletic", hair: "bun", colour: "espresso", face: "none" }],
      ["Genevieve Tiercel", she("Athletic build with an elegant, straight-backed posture. Sharp green eyes and a knowing smile. Usually seen in a modernized white fencing jacket worn like a casual blazer.", { age: 34 }), { build: "athletic", top: "jacket", topColour: "white", has: ["eyes:green"] }],
      ["Brig Ransom", she("A tall, lean woman in a thick cable-knit sweater, wind-tousled dark hair falling to her shoulders,", { age: 34 }), { height: 1, build: "slim", hair: "tousled", colour: "espresso", top: "jumper" }],
      ["Marlo Sable", she("Slender and wiry, with a sharp grin. Dark pixie-cut hair. Wears head-to-toe black technical gear that looks expensive and utterly silent.", { age: 34 }), { build: "slim", hair: "pixie", colour: "espresso", topColour: "black", bottomColour: "black", has: ["grin"] }],
      ["Callan Skye", he("Lean, wiry build with a dancer's grace. Sharp, focused blue eyes, sun-weathered face, tousled sandy hair.", { age: 34 }), { build: "slim", hair: "tousled", colour: "sandy", face: "none", has: ["eyes:sky"] }],
      ["Felix DeVere", he("A lean man in a sharp, but slightly too-neutral grey suit. His face is alert, eyes scanning constantly. His hair is a precisely cut brown that defies the wind.", { age: 34 }), { build: "slim", hair: "sidepart", colour: "brown", face: "none", top: "blazer", topColour: "grey", bottom: "trousers", bottomColour: "grey", hasnt: ["lashes", "earrings", "lipstick"] }],
      ["Carson Vallis", he("A lean man, often seen adjusting a wire frame on his lap. His hands are expressive, his gaze thoughtful. He wears practical clothes, but a leather tool belt hints at his craft.", { age: 38 }), { build: "slim", face: "none", has: ["toolbelt"] }],
      ["Dax Veer", he("Tall, lean build moves with predatory grace. His face is handsome but etched with faint, luminous scars. White-silver hair is buzzed short.", { age: 35 }), { height: 1, build: "slim", hair: "buzz", colour: "silver", face: "none" }],
    ];
    for (const [name, sheet, want] of ISLAND) {
      // Whatever else their id deals them, none wears a hat or glasses their sheet doesn't mention.
      for (const l of drawn(sheet, want, 40)) expect([...HEADWEAR, "glasses", "shades"].filter((k) => wears(l, k)), name).toEqual([]);
    }
  });
});

describe("what is dealt to somebody, where their sheet doesn't say", () => {
  it("is the same person every time, and somebody else for somebody else", () => {
    for (let i = 0; i < 100; i++) {
      // At every age: hair that has gone grey is the same grey each time.
      const who = { id: `character-${i}`, hue: (i * 37) % 360, pronouns: "she/her", age: 20 + i };
      expect(lookFor(who)).toEqual(lookFor({ ...who }));
    }
    expect(ways(people({}, 100), (l) => l)).toBeGreaterThan(90);
  });

  it("gives skin nobody has said one middle tone, never a throw of the dice beside their portrait (the review's)", () => {
    // Nothing known at all, and the quick builder's picks, which never include an ethnicity.
    const quick = { gender: "man", eyes: "brown", hair_color: "black", hair_style: "short", body: "athletic", outfit: "work", facial_hair: "clean" } as Looks;
    for (const who of [{}, { pronouns: "she/her" }, { looks: quick }, { appearance: "Always cold, carries a thermos" }]) drawn(who, { skin: "tan" }, 200);
    // The builder's "Lighter" and "Deeper" count without an ethnicity too, as they do for the pictures.
    drawn({ looks: { gender: "woman", skin_tone: "lighter" } as Looks }, { skin: "fair" });
    drawn({ looks: { gender: "woman", skin_tone: "deeper" } as Looks }, { skin: "deep" });
    const shades = (["lighter", undefined, "deeper"] as const).map((skin_tone) => lookFor({ id: "someone", looks: { gender: "woman", ethnicity: "black", ...(skin_tone ? { skin_tone } : {}) } as Looks }).skin);
    expect(shades).toEqual(["brown", "deep", "ebony"]);
    // The builder says the shade in words on the sheet too ("a deeper skin tone"): a step, never a tone of its own.
    expect(lookWords("Black woman, a deeper skin tone, long voluminous curly copper-red hair")).toMatchObject({ skin: "deep", shade: 1 });
    expect(lookWords("a lighter skin tone")).toEqual({ shade: -1, extras: [] });
    drawn(any("olive skin, a darker skin tone"), { skin: "tan" });
    // Their bio may say who they are where no line about their looks does: their portrait was drawn from it too.
    drawn({ looks: quick, bio: "A Black firefighter from Atlanta who bakes wedding cakes" }, { skin: "deep" }, 200);
    drawn({ bio: "A light-skinned Black firefighter from Atlanta." }, { skin: "brown" });
    // It is the last thing asked: it shifts no ethnicity that was picked, and a shade with no skin to it shifts nothing.
    drawn({ looks: { gender: "man", ethnicity: "black" } as Looks, bio: "A light-skinned Black firefighter from Atlanta." }, { skin: "deep" });
    drawn({ bio: "Darker-skinned than his brother, and funnier." }, { skin: "tan" });
    drawn({ bio: "Restores old radios. Collects black coffee mugs, pale ales and red coats." }, { skin: "tan" });
    // A bio isn't about looks, so only what it says of somebody outright counts: a word standing loose in it is as
    // likely a language as a person.
    drawn({ bio: "A Korean woman who restores pianos." }, { skin: "light" });
    drawn({ bio: "Black, queer and tired." }, { skin: "deep" });
    for (const bio of ["A linguist who speaks Korean and Japanese.", "Translator. Speaks Japanese, Korean and Mandarin.", "Korean. Tall. Tired.", "Pale, serious, allergic to small talk"]) {
      drawn({ bio }, { skin: "tan" });
      expect(lookWords(bio, true).skin, bio).toBeUndefined();
    }
    expect(["Korean. Tall. Tired.", "Pale, serious, allergic to small talk"].map((line) => lookWords(line).skin)).toEqual(["light", "pale"]);
    // And only their skin: nobody is dressed from their bio.
    expect(ways(people({ bio: "A Black firefighter in a red coat with a long white beard" }), (l) => [l.top, l.face])).toBeGreaterThan(5);
  });

  it("deals a she nothing only men are dealt, a he nothing only women are, and anybody else whatever comes (the review's)", () => {
    const hers = ["lashes", "lipstick", "blush", "tights", "earrings", "necklace"];
    const women = people({ pronouns: "she/her" }, 400);
    const men = people({ pronouns: "he/him" }, 400);
    for (const l of women) expect([l.face, ["crop", "quiff", "buzz", "fade", "slick", "manbun", "bald", "horseshoe", "mohawk"].includes(l.hair.style)]).toEqual([undefined, false]);
    for (const l of men) {
      expect(["dress", "sundress", "sheath", "tunic"].includes(l.top.style) || ["skirt", "midi"].includes(l.bottom.style) || l.build === "curvy", JSON.stringify(l)).toBe(false);
      expect(hers.filter((k) => wears(l, k))).toEqual([]);
      expect(["bob", "fringe", "ponytail", "plait", "bun", "updo", "pixie", "waves"]).not.toContain(l.hair.style);
    }
    // A tunic or a long cardigan over trousers is the rarest of what only women are dealt: one man in 250 would get one.
    for (const l of people({ pronouns: "he/him" }, 1500)) expect(["dress", "sundress", "sheath", "tunic", "longcardigan"], JSON.stringify(l)).not.toContain(l.top.style);
    // They still are who they'd be: some men have beards and some don't, some women wear dresses and some trousers.
    expect(ways(men, (l) => l.face)).toBeGreaterThan(3);
    expect(ways(women, (l) => l.top.style)).toBeGreaterThan(10);
    expect(women.some((l) => wears(l, "lashes")) && women.some((l) => wears(l, "earrings")) && women.some((l) => l.top.style === "dress")).toBe(true);
    // They/them, or nothing said: a beard here, a dress there, as the figures come.
    for (const who of [{ pronouns: "they/them" }, {}]) {
      const anyone = people(who, 400);
      expect(anyone.some((l) => l.face) && anyone.some((l) => l.top.style === "dress") && anyone.some((l) => wears(l, "lashes"))).toBe(true);
    }
    // With no pronouns, the words of how they look say it, by the rule their voice goes by (lib/voice-side.ts).
    for (const l of drawn(any("a tall woman in a red coat"), { face: "none", height: 1, top: "coat", topColour: "red" }, 300)) expect(l.hair.style).not.toBe("buzz");
    drawn(any("a lady of few words"), { face: "none" }, 300);
    for (const l of drawn(any("a man in a grey jumper"), { top: "jumper", topColour: "grey" }, 300)) expect([["skirt", "midi"].includes(l.bottom.style), hers.filter((k) => wears(l, k))]).toEqual([false, []]);
    // The picked gender counts before the words, and pronouns before both.
    drawn({ looks: { gender: "woman" } as Looks, appearance: "a man's man" }, { face: "none" }, 100);
    for (const l of people({ pronouns: "he/him", appearance: "moves like a woman twice his size" }, 100)) expect(hers.filter((k) => wears(l, k))).toEqual([]);
    // What a he is said to wear, he wears.
    drawn(he("wears a red dress"), { top: "dress", topColour: "red", bottom: "skirt", bottomColour: "red" });
    drawn(he("in a sequin gown"), { top: "sheath", bottom: "skirt" });
    drawn(he("bright red lipstick, always"), { has: ["lipstick:red"] });
    drawn(she("a full grey beard, and proud of it"), { face: "fullbeard" });
  });

  it("goes grey at the age the pictures do, and never by chance before forty (the review's)", () => {
    const grey = (l: Look) => ["grey", "silver"].includes(l.hair.colour);
    for (const l of people(she("a woman in her eighties", { age: 84 }), 300)) expect(grey(l)).toBe(true);
    for (const l of people({ pronouns: "he/him", age: 55 }, 300)) expect(grey(l)).toBe(true);
    for (const l of people({ age: 25 }, 300)) expect(grey(l) || l.hair.second === "grey" || l.hair.second === "silver").toBe(false);
    for (const l of people({ pronouns: "she/her", age: 39 }, 300)) expect(grey(l)).toBe(false);
    // Between the two it is as the figures come: some are, most aren't.
    const between = people({ age: 47 }, 400).filter(grey).length;
    expect(between).toBeGreaterThan(20);
    expect(between).toBeLessThan(200);
    // A colour that was said or picked is theirs at any age.
    drawn(he("jet black hair", { age: 70 }), { colour: "black" });
    drawn({ age: 70, looks: { gender: "woman", hair_color: "pink" } as Looks }, { colour: "pink" });
    drawn(any("silver hair", { age: 22 }), { colour: "silver" });
  });

  it("deals nobody a build or a head of hair their portrait would never show by chance", () => {
    for (const who of [{}, { pronouns: "she/her" }, { pronouns: "he/him" }, any("pale skin")]) {
      for (const l of people(who, 400)) {
        expect(["heavy", "stout"]).not.toContain(l.build);
        expect(["pink", "blue", "cyan", "violet"].filter((c) => c === l.hair.colour || c === l.hair.second)).toEqual([]);
      }
    }
    // Fair hair goes with light skin, here as in the figures' own dealing.
    expect(people(any("pale skin"), 300).some((l) => l.hair.colour === "blonde")).toBe(true);
    for (const l of people(any("dark skin"), 300)) expect(["black", "espresso", "brown", "grey", "silver"]).toContain(l.hair.colour);
    // Said or picked, they are who they say.
    drawn(any("heavy-set, bright blue hair"), { build: "heavy", colour: "blue" });
    drawn({ looks: { gender: "man", body: "stocky", hair_color: "pink" } as Looks }, { build: "stout", colour: "pink" });
  });

  it("deals a beard, glasses or a hat only to somebody whose sheet says nothing of how they look", () => {
    const chance = (l: Look) => [l.face !== undefined, wears(l, "glasses") || wears(l, "shades"), HEADWEAR.some((k) => wears(l, k))];
    const unknownMen = people({ pronouns: "he/him" }, 400);
    for (const which of [0, 1, 2]) expect(unknownMen.some((l) => chance(l)[which]), `${["a beard", "glasses", "a hat"][which]} by chance`).toBe(true);
    for (const who of [he("short brown hair"), he("a red coat"), he("tall"), { pronouns: "he/him", looks: { gender: "man" } as Looks }]) for (const l of people(who, 200)) expect(chance(l)).toEqual([false, false, false]);
    // What they mention, they have, and only that.
    for (const l of drawn(he("a neat beard, wire glasses, a flat cap, short hair"), { face: "beard", has: ["glasses", "flatcap"] })) expect(HEADWEAR.filter((k) => wears(l, k))).toEqual(["flatcap"]);
  });

  it("gives nothing but people a beard only when their sheet says so (the review's)", () => {
    for (const kind of ["robot", "ghost", "animal", "alien", "monster", "other"]) for (const l of people({ kind }, 200)) expect(l.face, kind).toBeUndefined();
    expect(people({ kind: "human" }, 200).some((l) => l.face)).toBe(true);
    drawn(any("a robot with a magnificent moustache", { kind: "robot" }), { face: "moustache" });
  });
});

describe("what the words of a description say (lib/town-look-words.ts)", () => {
  it("reads the words of an appearance line when nothing was picked", () => {
    drawn(she("Silver-haired, short curly hair, round glasses, a navy cardigan"), { colour: "silver", hair: "cropcurls", top: "cardigan", topColour: "navy", has: ["glasses"] });
    drawn(he("Bald with a full ginger beard and dark brown skin, broad shoulders, an olive jacket"), { build: "broad", hair: "bald", face: "fullbeard", skin: "deep", top: "jacket", topColour: "olive" });
    // The form's own example (app/create/CreateWizard.tsx).
    drawn(any("tall, freckled, always in a yellow raincoat"), { height: 1, top: "stormcoat", topColour: "yellow", has: ["freckles"] });
    // What says nothing of how they look, says nothing.
    for (const line of ["Always cold, carries a thermos", "", "   ", "Restores old radios.", "uses a wheelchair covered in stickers", "Kind. Late. Hungry."]) saysNothing(line);
    // The builder's colour line is their avatar's colours, not how they look (lib/avatar.ts).
    for (const line of ["a calm navy palette, crisp and steady", "a warm red palette, dark and vivid", "a dark, neutral palette", "a fresh green palette, pale and muted"]) saysNothing(line);
  });

  it("reads skin where it is said and of whom, and never off a word that only sounds like it (the review's)", () => {
    // Drawn pale, every time: "freckled" was a tone, and "Black" counted for nothing.
    drawn(any("Black woman, freckled, short curls"), { skin: "deep", hair: "cropcurls", face: "none", has: ["freckles"] });
    drawn(any("Black man, freckled, with a warm smile"), { skin: "deep", has: ["freckles"] });
    // All eight tones by chance.
    drawn(any("Black woman in a yellow raincoat"), { skin: "deep", top: "stormcoat", topColour: "yellow" });
    drawn(any("Korean, short black hair"), { skin: "light", hair: "crop", colour: "black" });
    drawn(any("white woman with red hair"), { skin: "fair", colour: "copper" });
    drawn(any("A Black firefighter from Atlanta who bakes wedding cakes"), { skin: "deep" });
    // Drawn dark, every time: the eyeliner's "dark" was the skin's.
    expect(ways(drawn(any("dark eyeliner on pale skin"), { skin: "pale", has: ["lashes"] }), (l) => l.hair.colour)).toBeGreaterThan(2);
    drawn(any("pale skin under dark makeup"), { skin: "pale" });

    const skin = (line: string) => lookWords(line).skin;
    // The words at "skin" itself, the nearest first.
    expect(["deep dark brown skin", "dark-skinned", "rich brown skin", "a dark complexion", "skin like mahogany", "her skin is dark"].map(skin)).toEqual(Array(6).fill("deep"));
    expect(["very dark skin", "ebony skin", "blue-black skin"].map(skin)).toEqual(Array(3).fill("ebony"));
    expect(["warm brown skin", "brown-skinned"].map(skin)).toEqual(["brown", "brown"]);
    expect(["medium-brown skin", "tan weathered skin", "bronzed skin", "sun-weathered skin"].map(skin)).toEqual(Array(4).fill("tan"));
    expect(["olive skin", "light olive skin", "light tan skin", "light-medium skin", "golden skin"].map(skin)).toEqual(Array(5).fill("olive"));
    expect(["fair skin", "fair windburnt skin", "rosy skin"].map(skin)).toEqual(Array(3).fill("fair"));
    expect(["pale skin", "pale freckled skin", "porcelain skin", "skin like alabaster"].map(skin)).toEqual(Array(4).fill("pale"));
    expect(skin("light skin")).toBe("light");
    // Of a person: named for it, or from somewhere, or just said to be pale.
    expect(["a Black woman", "a tall Black man", "a large black woman with a booming laugh", "African-American, sharp suit", "a Nigerian prince with time on his hands", "A young Jamaican nurse"].map(skin)).toEqual(Array(6).fill("deep"));
    expect(["a white man", "an Irish poet", "Swedish, improbably cheerful"].map(skin)).toEqual(Array(3).fill("fair"));
    expect(["a South Asian woman in a green sari", "Indian, mid-fifties"].map(skin)).toEqual(["brown", "brown"]);
    expect(["half Korean, half chaos", "an East Asian man", "Japanese woman with a quiet voice"].map(skin)).toEqual(Array(3).fill("light"));
    expect(["Latina, loud laugh", "a Mexican man in a suit"].map(skin)).toEqual(["tan", "tan"]);
    expect(["Middle Eastern, mid-thirties", "an Arab woman"].map(skin)).toEqual(["olive", "olive"]);
    expect(["Pale, serious, allergic to small talk", "pale as milk", "a pale young woman"].map(skin)).toEqual(Array(3).fill("pale"));
    expect(["Tan, surfer-blond hair", "tanned and tired"].map(skin)).toEqual(["tan", "tan"]);
    // Never of anything else: somebody's hair, their eyes, their coat, their dinner, their cat.
    for (const line of [
      "freckled",
      "black-haired man in a white suit",
      "a black-clad woman",
      "black hair, white teeth",
      "pale blue eyes, a quiet voice",
      "dark eyes and a dark coat",
      "a white coat, brown boots",
      "Japanese denim jacket, white tee",
      "A Thai restaurant owner with opinions",
      "A Korean barbecue chef in Queens",
      "Runs a Jamaican rum bar. Irish whiskey on the side.",
      "A Black hoodie and grey joggers",
      "A black cat who learned to talk",
      "drinks black coffee, wears white trainers",
      "thin-skinned and short-tempered",
      "tall, dark and handsome",
      "a tan trench coat",
    ])
      expect(skin(line), line).toBeUndefined();
    // A colour no person has is no skin to draw: it is left to the middle, not read as "light" or "dark".
    expect(["green skin and a tail", "pale blue skin", "silver skin, chrome joints"].map(skin)).toEqual([undefined, undefined, undefined]);

    // "Light-skinned" and "dark-skinned" of somebody who is also said to be Black, or Korean, are a shade of that, as the
    // builder's own "Lighter" and "Deeper" are. A light-skinned Black woman was drawn in the lightest skin there is.
    expect(lookWords("a light-skinned Black woman")).toEqual({ skin: "deep", shade: -1, extras: [] });
    drawn(any("a light-skinned Black woman"), { skin: "brown" });
    drawn(any("a dark-skinned Black man"), { skin: "ebony" });
    drawn(any("light-skinned Latina, long dark hair"), { skin: "olive" });
    drawn(any("a dark-skinned Indian man"), { skin: "deep" });
    drawn(any("a light-skinned Korean man"), { skin: "pale" });
    drawn(any("A light-skinned Black firefighter from Atlanta"), { skin: "brown" });
    // With nobody said to be anything, light and dark are tones themselves; and a tone said outright is that tone.
    expect(["light-skinned", "a light skinned woman", "dark-skinned and tall"].map(skin)).toEqual(["light", "light", "deep"]);
    expect(["Black woman with light brown skin", "light brown skin", "East Asian woman with light golden skin"].map(skin)).toEqual(["tan", "tan", "light"]);
    // What sun and wind do to a skin is its tone only when nothing else is known of it.
    expect(["a Black fisherman with weathered skin", "weathered skin", "a Nigerian sailor with sunburnt skin", "sunburnt skin"].map(skin)).toEqual(["deep", "tan", "deep", "fair"]);
    // A face has the skin's colour; what is put on one hasn't, and a face gone red is no skin there is.
    expect(["a weathered brown face", "a tanned face", "dark eyes in a pale face", "a Black man with a weathered face"].map(skin)).toEqual(["brown", "tan", "pale", "deep"]);
    for (const line of ["a black face mask", "white face paint", "his face is red from the cold", "a kind face", "baby-faced and red-faced"]) expect(skin(line), line).toBeUndefined();
    // "Black" said of somebody outright, with its capital: after "is", or on its own.
    expect(["She is Black and proud", "Black, queer and tired", "Black. 34. Poet.", "tall, Black, bearded"].map(skin)).toEqual(Array(4).fill("deep"));
    // Never of a name, of what only comes from somewhere, or of a colour that stands alone.
    for (const line of [
      "A Jack Black fan who collects vinyl",
      "A Jack Black impersonator from Leeds",
      "She married a Jack Black impersonator.",
      "Loves Jack Black films",
      "Dressed as Black Widow",
      "the dress code is Black tie",
      "An Irish accent and a mischievous grin",
      "A Thai restaurant on the corner is her second home",
      "A Japanese teacher from Leeds",
      "Speaks fluent Korean and terrible French",
      "learning Arabic, badly",
      "cooks Thai, eats Indian, sleeps late",
      "Black, curly hair",
      "Black, white and red all over",
      "black, mostly",
      "her hair is black",
    ])
      expect(skin(line), line).toBeUndefined();
  });

  it("draws what covers a head, and no loose hair under what hides it (the review's)", () => {
    // All three walked the town bareheaded, with whatever hair they were dealt.
    drawn(any("a teal hijab and a long coat"), { hair: "crop", top: "greatcoat", has: ["hijab:teal"] });
    drawn(any("Wears a hijab, always perfectly pinned"), { hair: "crop", has: ["hijab"] });
    drawn(any("navy turban, grey beard"), { hair: "crop", colour: "grey", face: "beard", has: ["headscarf:navy"] });
    // Whatever was picked or said for the hair, and no second thing on the head.
    for (const l of drawn({ looks: { gender: "woman", hair_style: "curly", outfit: "western" } as Looks, appearance: "a navy hijab" }, { hair: "crop", has: ["hijab:navy"] })) expect(HEADWEAR.filter((k) => wears(l, k))).toEqual(["hijab"]);
    for (const line of ["a khimar", "a black niqab", "a silk durag", "her head wrap", "a dastar"]) expect(lookWords(line).covered, line).toBe(true);
    // The art hides all hair under a hijab: long hair or cropped, the same picture.
    const veiled = (style: string) => drawSheet({ ...people(any("a teal hijab"), 1)[0], hair: { style, colour: "black" } }).data;
    expect(veiled("long")).toEqual(veiled("crop"));
    // A scarf or a bandana over the hair is on it, not instead of it; round a neck it is not on a head at all.
    drawn(any("a red bandana over short brown hair"), { hair: "crop", colour: "brown", has: ["headscarf:red"] });
    drawn(any("a pink scarf in her brown hair"), { colour: "brown", has: ["headscarf:pink"] });
    drawn(any("long black hair under a red headscarf"), { hair: "long", colour: "black", has: ["headscarf:red"] });
    drawn(any("a red bandana round his neck"), { has: ["neckerchief:red"], hasnt: ["headscarf"] });
    // One thing on a head: the first that is named.
    expect(lookWords("a flat cap, sometimes a beanie").extras.map((e) => e.kind)).toEqual(["flatcap"]);
  });

  it("reads each word off the noun it is said of (the review's)", () => {
    // A red dress; grey hair and a black suit; black; black; navy; pink hair; auburn hair.
    drawn(any("red-haired woman in a green dress"), { colour: "copper", top: "dress", topColour: "green" });
    drawn(any("black-haired man in a white suit"), { colour: "black", skin: "tan", top: "blazer", topColour: "white", bottom: "trousers", bottomColour: "white" });
    drawn(any("dark blue suit"), { top: "blazer", topColour: "navy", bottom: "trousers", bottomColour: "navy" });
    drawn(any("dark green coat"), { top: "coat", topColour: "bottle" });
    drawn(any("a light blue dress"), { top: "dress", topColour: "sky" });
    expect(lookWords("a pink scarf in her brown hair").hairColour).toBe("brown");
    expect(lookWords("a red bandana over short brown hair")).toMatchObject({ hairColour: "brown", hair: "crop" });
    // A dress, three times over.
    for (const who of [{ pronouns: "they/them" }, { pronouns: "she/her" }]) drawn({ ...who, appearance: "a crisp white dress shirt" }, { top: "shirt", topColour: "white" });
    expect(ways(drawn(any("black dress shoes, jeans"), { bottom: "jeans", shoes: "black" }), (l) => l.top.style)).toBeGreaterThan(5);
    saysNothing("has never once met a dress code");
    // A broad body; a slim one, twice; a man bun.
    expect(lookWords("broad smile, small hands")).toEqual({ extras: [{ kind: "grin" }] });
    expect(lookWords("a thin gold chain")).toEqual({ extras: [{ kind: "necklace", colour: "mustard" }] });
    drawn(any("heavy-set, thin wire glasses"), { build: "heavy", has: ["glasses"] });
    saysNothing("always holding a cinnamon bun");

    // The rule behind them: the words before a thing are that thing's, back to the thing before it.
    const says = (line: string) => lookWords(line);
    expect(says("her red scarf matches her hair").hairColour).toBeUndefined();
    expect(says("blue eyes, black hair, a green coat")).toMatchObject({ hairColour: "black", top: { style: "coat", colour: "green" }, extras: [{ kind: "eyes", colour: "sky" }] });
    expect(says("grey beard, black hair")).toMatchObject({ beardColour: "grey", hairColour: "black" });
    expect(says("white t-shirt under a leather jacket").top).toEqual({ style: "jacket", colour: "black", under: "white" });
    expect(says("a tall dark-haired woman in a red coat")).toMatchObject({ height: 1, hairColour: "espresso", top: { colour: "red" } });
    // A describing word takes only its own: "short" there is the woman's height, and nobody thin-skinned is thin.
    expect(says("a short, black-haired woman")).toMatchObject({ height: -1, hairColour: "black" });
    expect(says("a short, black-haired woman").hair).toBeUndefined();
    expect(says("a short-tempered man, thin-skinned and big-hearted")).toEqual({ extras: [] });
    expect(says("a thin-skinned man with a broad-brimmed hat")).toEqual({ extras: [] });
    // Who it is said of may stand after it with no "woman" or "man" to hold the words; a noun the reader doesn't know holds none.
    expect(says("a dark-haired Latina")).toEqual({ skin: "tan", hairColour: "espresso", extras: [] });
    expect(says("Tall dark-haired, quick to laugh")).toEqual({ height: 1, hairColour: "espresso", extras: [] });
    expect(says("a tall dark-haired stranger")).toEqual({ hairColour: "espresso", extras: [] });
    // "Bald" and "pale-faced" are said of somebody the same way: what stands before them is the person's.
    expect(says("a tall bald man")).toEqual({ height: 1, hair: "bald", extras: [] });
    expect(says("A stocky bald man with a bushy ginger beard")).toMatchObject({ build: "stout", hair: "bald", beard: "fullbeard" });
    expect(says("a tall pale-faced man")).toEqual({ skin: "pale", height: 1, extras: [] });
    // The words after the last thing are its own too.
    expect(says("Her hair is long, wavy and jet black")).toMatchObject({ hair: "waves", hairColour: "black" });
    expect(says("hair dyed blue")).toMatchObject({ hairColour: "blue" });
    expect(says("a captain's coat worn open").top).toEqual({ style: "opencoat" });
    expect(says("a dress in red").top).toEqual({ style: "dress", colour: "red" });
    // "Short, dark hair" is short hair; "short, with dark hair" and "short, dark-haired" are short people.
    expect(says("Short, dark hair")).toEqual({ hair: "crop", hairColour: "espresso", extras: [] });
    expect(says("Short, with dark hair")).toEqual({ height: -1, hairColour: "espresso", extras: [] });
    expect(says("Short, dark-haired, quick to laugh")).toEqual({ height: -1, hairColour: "espresso", extras: [] });
    // And after it: a word that could as well be the person's goes on about the hair only when the hair "is" something.
    expect(says("black hair, short and stocky")).toEqual({ hairColour: "black", height: -1, build: "stout", extras: [] });
    expect(says("her hair is black, short and neat")).toEqual({ hair: "crop", hairColour: "black", extras: [] });
  });

  it("counts a word of somebody's size only when it is about them (the review's)", () => {
    // Every one of these had the heights everybody has, a third of the very tall under the average.
    drawn(any("Very tall, all elbows"), { height: 2 });
    drawn(any("Tall and broad-shouldered"), { height: 1, build: "broad" });
    drawn(any("Tiny, loud, unstoppable"), { height: -1 });
    drawn(any("a short man with a booming laugh"), { height: -1 });
    const size = (line: string) => [lookWords(line).height, lookWords(line).build];
    expect(["tall for her age", "tall as a lamppost", "a tall woman", "stands six foot one", "183 cm"].map((l) => size(l)[0])).toEqual([1, 1, 1, 1, 1]);
    expect(["6'4\" and built like a wardrobe", "a towering man", "1,95 m"].map((l) => size(l)[0])).toEqual([2, 2, 2]);
    expect(["five foot nothing, fierce", "petite", "a small woman", "5'2\""].map((l) => size(l)[0])).toEqual([-1, -1, -1, -1]);
    expect(size("5'9\", unremarkable")[0]).toBe(0);
    expect(["slim build", "a wiry old man", "lean as a whippet", "built like a rake"].map((l) => size(l)[1])).toEqual(Array(4).fill("slim"));
    expect(["broad shoulders", "muscular", "built like a fridge", "a burly man"].map((l) => size(l)[1])).toEqual(Array(4).fill("broad"));
    expect(["heavyset with a booming laugh", "a large man", "a big guy"].map((l) => size(l)[1])).toEqual(Array(3).fill("heavy"));
    expect(["stocky", "plus-size, pastel goth", "a soft middle", "a plump woman"].map((l) => size(l)[1])).toEqual(Array(4).fill("stout"));
    expect(["a climber's strong shoulders", "athletic build", "a dancer's frame", "a lean-muscled build"].map((l) => size(l)[1])).toEqual(Array(4).fill("athletic"));
    expect(size("a curvy hourglass figure")[1]).toBe("curvy");
    expect(["full-figured", "well-built", "barrel-chested and loud"].map((l) => size(l)[1])).toEqual(["stout", "broad", "broad"]);
    // A word that some other noun follows is that noun's.
    for (const line of ["broad smile, small hands", "a thin gold chain", "a tall glass of water in one hand", "small hands, big laugh, short temper", "heavy boots", "tall tales, short stories", "round glasses, all year round", "thick accent, thin patience", "long legs"])
      expect(size(line), line).toEqual([undefined, undefined]);
  });

  it("takes no, not, never and without for what they say (the review's)", () => {
    // Glasses, three times; blonde; a beard; a beard one time in three, and neither long nor blonde.
    drawn(any("Never wears glasses"), { hasnt: ["glasses", "shades"] }, 300);
    drawn(any("short brown hair, no glasses"), { hair: "crop", colour: "brown", hasnt: ["glasses", "shades"] }, 300);
    for (const line of ["two wine glasses in one hand", "wine glasses on every shelf", "raised glasses and a speech", "a glass of red"]) saysNothing(line);
    for (const l of people(any("fair skin, hair that is definitely not blonde"), 300)) expect(l.hair.colour).not.toBe("blonde");
    expect(lookWords("hair that is definitely not blonde").hairColour).toBeUndefined();
    drawn(any("a jaw without a beard"), { face: "none" }, 300);
    drawn(he("no facial hair, long blonde hair"), { face: "none", hair: "long", colour: "blonde" }, 300);
    // A full head of hair, both times.
    drawn(any("hairy forearms, bald head, black beard"), { hair: "bald", face: "beard" });
    drawn(any("no hair at all"), { hair: "bald" });

    const says = (line: string) => lookWords(line);
    expect(says("clean-shaven and confident").beard).toBe("none");
    expect(says("a groomed moustache and no beard").beard).toBe("moustache");
    expect(says("doesn't own a coat, hates hats, won't wear a tie")).toEqual({ extras: [] });
    expect(says("not tall, not short")).toEqual({ extras: [] });
    // What they used to have they haven't now: no colour is read, and the one that is gone is never dealt back.
    expect(says("used to have long red hair")).toEqual({ hairNot: "copper", extras: [] });
    expect(says("no longer a blonde").hairNot).toBe("blonde");
    expect(says("black hair, not grey yet").hairNot).toBeUndefined();
    expect(says("not a hair out of place").hair).toBeUndefined();
    // What is denied ends at the comma, and "never without" is always with.
    expect(says("no glasses, a red coat").top).toEqual({ style: "coat", colour: "red" });
    expect(says("never seen without his flat cap").extras).toEqual([{ kind: "flatcap" }]);
    expect(says("not without his glasses").glasses).toBe("glasses");
    expect(says("a no-nonsense bun").hair).toBeUndefined();
    expect(says("grey hair in a no-nonsense bun")).toMatchObject({ hair: "bun", hairColour: "grey" });
    expect(says("Dark brown hair in a severe, flawless bun")).toEqual({ hair: "bun", hairColour: "espresso", extras: [] });
  });

  it("reads hair by what it is called, how it is worn and how it is, in that order (the review's)", () => {
    // Colour by chance, all four.
    drawn(any("A blonde with a quick laugh"), { colour: "blonde" });
    drawn(any("a redhead in dungarees"), { colour: "copper" });
    drawn(any("brunette, sharp cheekbones"), { colour: "brown" });
    drawn(any("ginger, loud, covered in flour"), { colour: "copper", has: ["smudges:white"] });
    expect(lookWords("a ginger cat on her shoulder").hairColour).toBeUndefined();

    const hair = (line: string) => lookWords(line).hair;
    const colour = (line: string) => lookWords(line).hairColour;
    expect(["a sleek black bob", "a silver pixie cut", "long hair in braids", "a blonde ponytail", "an afro", "locs to his waist", "a grey mohawk", "hair in a messy bun", "an elegant updo", "a blunt fringe", "a buzz cut"].map(hair)).toEqual(["bob", "pixie", "braids", "ponytail", "afro", "locs", "mohawk", "bun", "updo", "fringe", "buzz"]);
    expect(["hair tied back fast", "dark hair pulled back", "swept-back blond hair", "slicked-back hair", "a receding hairline", "close-cropped hair", "hair shaved at the sides"].map(hair)).toEqual(["ponytail", "ponytail", "slick", "slick", "horseshoe", "buzz", "undercut"]);
    expect(["short hair", "long straight hair", "long wavy hair", "short curly hair", "long curly hair", "coily natural hair", "messy hair", "shaggy hair", "shoulder-length hair", "medium-length hair slicked back neatly", "neat hair", "short neat hair"].map(hair)).toEqual(["crop", "long", "waves", "cropcurls", "curls", "coils", "tousled", "shag", "shag", "slick", "sidepart", "crop"]);
    expect(["long messy hair", "short wavy hair", "hair down to her shoulders", "hair to his waist"].map(hair)).toEqual(["long", "tousled", "shag", "long"]);
    expect(["bald", "shaved head", "balding", "bald on top with a grey ponytail", "hairless, pale and thin"].map(hair)).toEqual(["bald", "bald", "horseshoe", "horseshoe", "bald"]);
    // Hair that is called waves or coils, after a word that hair has; and curls that are the tight kind.
    expect(["shoulder-length auburn waves", "long dark waves", "a halo of tight coils", "tight curls", "a cloud of natural curls", "tight ringlets"].map(hair)).toEqual(["waves", "waves", "coils", "coils", "curls", "curls"]);
    for (const line of ["waves at everyone", "surfs big waves", "a tattoo of blue waves", "coils of rope over one shoulder", "a bald eagle tattoo on one arm"]) expect([hair(line), colour(line)], line).toEqual([undefined, undefined]);
    // A chest or a cat without hair is no head without it.
    expect(["a smooth hairless chest", "his chest is hairless", "a hairless cat on her lap"].map(hair)).toEqual([undefined, undefined, undefined]);
    for (const line of ["a mane of red hair", "auburn locks", "long tresses"]) expect(hair(line) ?? colour(line), line).toBeDefined();
    for (const line of ["door locks", "curls up with a book", "a bun in the oven", "a hot cross bun"]) expect([hair(line), colour(line)], line).toEqual([undefined, undefined]);
    expect(["jet-black hair", "raven hair", "dark brown hair", "light brown hair", "dirty blonde hair", "strawberry blonde hair", "auburn hair", "red hair", "platinum hair", "salt-and-pepper hair", "white hair", "silver-grey hair", "pink hair", "teal hair", "purple hair", "chestnut hair"].map(colour)).toEqual(
      ["black", "black", "espresso", "sandy", "sandy", "copper", "auburn", "copper", "platinum", "grey", "silver", "silver", "pink", "cyan", "violet", "chestnut"],
    );
    // The colour nearest the hair is its colour; what is only in part of it is its second.
    expect(lookWords("greying black hair")).toMatchObject({ hairColour: "black", hairSecond: "grey" });
    expect(lookWords("silver-streaked dark hair in an elegant updo")).toMatchObject({ hair: "updo", hairColour: "espresso", hairSecond: "silver" });
    expect(lookWords("dark hair with grey streaks pulled back")).toMatchObject({ hair: "ponytail", hairColour: "espresso", hairSecond: "grey" });
    expect(lookWords("black hair with pink tips")).toMatchObject({ hairColour: "black", hairSecond: "pink" });
    expect(lookWords("jet black hair with a streak of white")).toMatchObject({ hairColour: "black", hairSecond: "silver" });
    expect(lookWords("Grey at the temples, sharp suit").hairSecond).toBe("grey");
    expect(lookWords("a shock of white hair")).toEqual({ hairColour: "silver", extras: [] });
    // What the sun does to hair is not what a bottle does.
    expect([colour("sun-bleached hair"), colour("bleached hair")]).toEqual(["sandy", "platinum"]);
    expect(lookWords("hazel eyes, green-gold with brown flecks")).toEqual({ extras: [{ kind: "eyes", colour: "khaki" }] });
    // On the figure: a man's bun and a woman's short hair are the art's own, and a beard's colour is the hair's.
    drawn(he("long hair in a bun"), { hair: "manbun" });
    drawn(she("short hair"), { hair: "pixie" });
    drawn(he("a neat grey beard"), { face: "beard", colour: "grey" });
    drawn(he("black hair, a red beard"), { colour: "black", face: "beard", faceColour: "copper" });
    // "Light" stubble is how little there is of it: no colour, for the beard or for the hair above it.
    expect(lookWords("short black hair, light stubble")).toEqual({ hair: "crop", hairColour: "black", beard: "stubble", extras: [] });
    expect(lookWords("a light beard").beardColour).toBeUndefined();
    expect([lookWords("light brown stubble").beardColour, lookWords("dark stubble").beardColour]).toEqual(["sandy", "espresso"]);
  });

  it("reads the builder's own line as the picks that wrote it (lib/looks.ts looksAppearance)", () => {
    const part: Record<string, (l: Look) => unknown> = {
      ethnicity: (l) => l.skin,
      skin_tone: (l) => l.skin,
      hair_style: (l) => l.hair.style,
      hair_color: (l) => l.hair.colour,
      body: (l) => l.build,
      facial_hair: (l) => l.face ?? "none",
      eyes: (l) => (l.extras ?? []).find((e) => e.kind === "eyes")?.colour ?? "none",
      marks: (l) => wears(l, "freckles"),
      // What the make-up puts on: a line can say there is lipstick, never that there is none.
      makeup: (l) => ["lashes", "lipstick"].filter((k) => wears(l, k)),
      glasses: (l) => wears(l, "glasses"),
      piercings: (l) => wears(l, "earrings"),
    };
    let read = 0;
    for (const gender of ["woman", "man"] as const) {
      const steps = [...stepsFor(gender, false).map((s) => ({ id: s.id as string, options: optionsFor(s, gender) })), ...LOOK_DETAILS.filter((d) => !d.afterDark && (!d.only || d.only === gender)).map((d) => ({ id: d.id as string, options: d.options }))];
      for (const step of steps.filter((s) => part[s.id])) {
        // "Natural barely-there makeup" says only that there is next to none, which is nothing a line can show.
        for (const o of step.options.filter((x) => !(step.id === "makeup" && x.id === "natural"))) {
          const looks = { gender, [step.id]: o.id } as Looks;
          const line = looksAppearance(looks);
          const who = { id: "ann", pronouns: gender === "woman" ? "she/her" : "he/him" };
          const [written, picked] = [part[step.id](lookFor({ ...who, appearance: line })), part[step.id](lookFor({ ...who, looks }))];
          if (step.id === "makeup") expect(written, `${gender}, ${step.id}: ${o.id}, written "${line}"`).toEqual(expect.arrayContaining(picked as string[]));
          else expect(written, `${gender}, ${step.id}: ${o.id}, written "${line}"`).toEqual(picked);
          read++;
        }
      }
    }
    expect(read).toBeGreaterThan(80);
  });

  it("takes each of the builder's tiles for its own part and no other, so the line never argues with the picks that wrote it", () => {
    // What each tile's words may say. A tile not listed (the art style, the age, a tattoo, a chest) says nothing a figure shows.
    const OWN: Record<string, string[]> = {
      ethnicity: ["skin"],
      skin_tone: ["shade"],
      eyes: ["extras"],
      hair_style: ["hair"],
      hair_color: ["hairColour"],
      body: ["build"],
      facial_hair: ["beard"],
      outfit: ["top", "suit", "bottom", "clothes", "shoes", "extras"],
      marks: ["extras"],
      makeup: ["extras"],
      glasses: ["glasses", "glassesColour"],
      piercings: ["extras"],
    };
    const tiles = (gender: "woman" | "man") => [
      ...stepsFor(gender, false).map((s) => ({ id: s.id as string, options: optionsFor(s, gender) })),
      ...LOOK_DETAILS.filter((d) => !d.afterDark && (!d.only || d.only === gender)).map((d) => ({ id: d.id as string, options: d.options })),
    ];
    let read = 0;
    for (const gender of ["woman", "man"] as const) {
      for (const step of tiles(gender)) {
        for (const o of step.options) {
          // Stubble was "light", and so was his hair, sandy on a man picked black-haired; a smooth chest was a bald head.
          const line = optionPrompt(o, gender);
          const said = lookWords(line);
          const beyond = Object.keys(said).filter((k) => !(OWN[step.id] ?? []).includes(k) && !(k === "extras" && !said.extras.length));
          expect(beyond, `${gender}, ${step.id}: ${o.id}, "${line}"`).toEqual([]);
          read++;
        }
      }
    }
    expect(read).toBeGreaterThan(130);

    // A sheet as the builder leaves it holds the picks and the line they wrote. Together they are the figure the picks give.
    const both = (looks: Looks, label: string) => {
      const who = { pronouns: looks.gender === "woman" ? "she/her" : "he/him", looks };
      for (const id of ["ann", "bo"]) expect(lookFor({ id, ...who, appearance: looksAppearance(looks) }), `${label}: "${looksAppearance(looks)}"`).toEqual(lookFor({ id, ...who }));
    };
    for (const gender of ["woman", "man"] as const) {
      const steps = tiles(gender).filter((s) => s.id !== "gender" && s.id !== "age");
      for (const step of steps) for (const o of step.options) both({ gender, [step.id]: o.id } as Looks, `${gender}, ${step.id}: ${o.id}`);
      // And whole sets of picks, each a different mix of what there is to pick.
      for (let i = 0; i < 150; i++) {
        const mix = steps.filter((_, at) => (i * 7 + at * 3) % 4 !== 0).map((s, at) => [s.id, s.options[(i * 5 + at * 11) % s.options.length].id]);
        both({ gender, ...Object.fromEntries(mix) } as Looks, `${gender}, set ${i}`);
      }
    }
    drawn({ pronouns: "he/him", looks: { gender: "man", hair_color: "black", facial_hair: "stubble" } as Looks, appearance: "glossy jet-black hair, light even stubble" }, { colour: "black", face: "stubble", faceColour: undefined });
  });

  it("dresses them in what they are said to wear, the outermost thing on top", () => {
    const says = (line: string) => lookWords(line);
    // Every garment the figures have, by a name somebody would write.
    const tops: [string, string][] = [
      ["a band tee", "tee"], ["a black tank top", "tank"], ["a linen shirt", "shirt"], ["a silk blouse", "shirt"], ["a cable-knit sweater", "jumper"], ["a mustard turtleneck", "turtleneck"], ["an oversized grey hoodie", "hoodie"],
      ["a cardigan older than he is", "cardigan"], ["a long cardigan", "longcardigan"], ["a velvet waistcoat", "waistcoat"], ["a denim jacket", "jacket"], ["a bomber", "bomber"], ["a navy blazer", "blazer"], ["a sharp suit", "blazer"],
      ["a grey overcoat", "coat"], ["a navy peacoat", "peacoat"], ["a long dark coat", "greatcoat"], ["a yellow raincoat", "stormcoat"], ["an oversized dark storm coat", "stormcoat"], ["a duster", "duster"], ["a white lab coat", "opencoat"],
      ["a red dress", "dress"], ["a floral sundress", "sundress"], ["an evening gown", "sheath"], ["a long black dress", "sheath"], ["a kaftan", "tunic"], ["a puffer vest", "gilet"], ["a striped jumper", "banded"], ["a Hawaiian shirt", "patterned"],
      ["a navy zip-up", "ziptop"], ["a track jacket zipped to the chin", "track"], ["a hooded jacket", "hooded"], ["flannel shirts", "shirt"], ["floral dresses", "dress"],
      ["a white shirt, sleeves rolled to the elbow", "rolled"], ["a rolled-sleeve shirt", "rolled"], ["a striped shirt", "banded"], ["a summer dress", "sundress"], ["a boiler suit", "shirt"],
    ];
    for (const [line, style] of tops) expect(says(line).top?.style, line).toBe(style);
    expect(new Set(tops.map(([, style]) => style)).size).toBeGreaterThan(26);
    for (const line of ["dresses well", "to dress like that", "a strict dress code", "good dress sense", "her birthday suit", "a swimsuit", "follows suit", "on top of things", "a top hat", "a top she borrowed", "a petticoat", "a nightgown"]) expect(says(line).top, line).toBeUndefined();
    expect([says("a striped top").top, says("a black top").top]).toEqual([{ style: "banded" }, { style: "tee", colour: "black" }]);
    // Colours: the nearest to the garment, the darker and lighter of a colour its own, a hint where none is said.
    const colours: [string, string][] = [["a dark blue suit", "navy"], ["a light blue dress", "sky"], ["a dark green coat", "bottle"], ["a dark red jumper", "burgundy"], ["a pale pink blouse", "blush"], ["a hot pink jacket", "magenta"], ["a mustard turtleneck", "mustard"], ["an olive jacket", "olive"]];
    for (const [line, colour] of colours) expect(says(line).top?.colour, line).toBe(colour);
    expect([says("a leather jacket").top?.colour, says("a brown leather jacket").top?.colour, says("a denim jacket").top?.colour, says("a crisp shirt").top?.colour, says("a dark t-shirt").top?.colour]).toEqual(["black", "brown", "denim", "white", "charcoal"]);
    expect([says("a wine-stained shirt").top, says("a wine-red shirt").top]).toEqual([{ style: "shirt" }, { style: "shirt", colour: "burgundy" }]);
    // A coat is the top whatever is named first; what is under it shows at the neck, and a dress under it keeps its skirt.
    expect(says("a navy blazer over a white shirt, grey trousers")).toMatchObject({ top: { style: "blazer", colour: "navy", under: "white" }, bottom: { style: "trousers", colour: "grey" } });
    expect(says("a red dress under a denim jacket")).toMatchObject({ top: { style: "jacket", colour: "denim", under: "red" }, bottom: { style: "skirt", colour: "red" } });
    drawn(any("a navy blazer over a white shirt"), { top: "blazer", topColour: "navy", under: "white" });
    expect(says("floral dresses and a denim jacket").bottom).toEqual({ style: "skirt" });
    // A suit has its trousers, in its own cloth, said or dealt; a dress is its own skirt.
    for (const l of people(any("a tailored suit"), 60)) expect([l.top.style, l.bottom.style, l.bottom.colour]).toEqual(["blazer", "trousers", l.top.colour]);
    drawn(any("a grey tracksuit"), { top: "track", topColour: "grey", bottom: "trousers", bottomColour: "grey" });
    drawn(any("a navy boiler suit"), { top: "shirt", topColour: "navy", bottom: "trousers", bottomColour: "navy" });
    for (const l of people(she("a sundress"), 60)) expect([l.top.style, l.bottom.style]).toEqual(["sundress", "skirt"]);
    // Bottoms and shoes.
    expect([says("ripped black jeans").bottom, says("blue jeans").bottom, says("board shorts").bottom, says("a tweed skirt").bottom, says("a long flowing skirt").bottom, says("khakis").bottom, says("grey joggers").bottom]).toEqual([
      { style: "jeans", colour: "black" }, { style: "jeans", colour: "denim" }, { style: "shorts" }, { style: "skirt", colour: "brown" }, { style: "midi" }, { style: "trousers", colour: "khaki" }, { style: "trousers", colour: "grey" },
    ]);
    expect([says("red trainers").shoes, says("black boots").shoes, says("combat boots").extras]).toEqual(["red", "black", [{ kind: "boots" }]]);
    // "All in black" is the colour of whatever they wear.
    expect(says("all in black")).toEqual({ clothes: "black", extras: [] });
    for (const l of people(any("always dresses in black"), 60)) expect([l.top.colour, l.bottom.colour]).toEqual(["black", "black"]);
    expect(["a woman in red", "in faded black", "wears black", "wears head-to-toe black technical gear that looks expensive"].map((l) => says(l).clothes)).toEqual(["red", "black", "black", "black"]);
    for (const line of ["a woman in her eighties", "in blue light", "in tan lines", "wears practical clothes", "wears it well", "in a hurry"]) expect(says(line).clothes, line).toBeUndefined();
    // Clothes called clothes need no "in" before them; cloth and money do.
    expect(["All-black clothes, silver rings", "plain white clothing"].map((l) => says(l).clothes)).toEqual(["black", "white"]);
    for (const line of ["red velvet and champagne", "always in the red", "practical clothes", "red, loud and late"]) expect(says(line), line).toEqual({ extras: [] });
  });

  it("puts on the small things somebody would be known by", () => {
    const kinds = (line: string) => lookWords(line).extras.map((e) => e.kind + (e.colour ? `:${e.colour}` : ""));
    expect(kinds("a worn cap")).toEqual(["cap"]);
    expect(kinds("a red beanie")).toEqual(["beanie:red"]);
    expect(kinds("a straw hat")).toEqual(["sunhat"]);
    expect(kinds("a cowboy hat")).toEqual(["cowboyhat"]);
    expect(kinds("headphones round his neck")).toEqual(["neckphones"]);
    expect(kinds("big headphones")).toEqual(["headphones"]);
    expect(kinds("a flower in her hair")).toEqual(["flower"]);
    expect(kinds("a silk scarf at her throat")).toEqual(["neckerchief"]);
    expect(kinds("a long red scarf")).toEqual(["scarf:red"]);
    expect(kinds("a black chef's apron over a dark t-shirt")).toEqual(["apron:black"]);
    expect(kinds("a bow tie")).toEqual(["necktie"]);
    expect(kinds("gold hoops, a thin gold chain")).toEqual(["earrings:mustard", "necklace:mustard"]);
    expect(kinds("a pen behind one ear")).toEqual(["pen"]);
    expect(kinds("a pencil behind each ear")).toEqual(["pen"]);
    expect(kinds("a peaked cap")).toEqual(["captaincap"]);
    expect(kinds("a silk scarf")).toEqual(["neckerchief"]);
    expect(kinds("a flower crown")).toEqual(["flower"]);
    expect(kinds("a guitar on his back")).toEqual(["guitar"]);
    expect(kinds("freckles across her nose, bold red lipstick, sharp eyeliner")).toEqual(["freckles", "lipstick:red", "lashes"]);
    expect(kinds("rosy cheeks and a wide grin")).toEqual(["blush", "grin"]);
    expect(kinds("a permanent scowl")).toEqual(["stern"]);
    expect(kinds("calm grey eyes")).toEqual(["calm", "eyes:grey"]);
    expect(kinds("flour down a black apron")).toEqual(["apron:black", "smudges:white"]);
    expect(kinds("clay to the elbows")).toEqual(["smudges:terracotta"]);
    // Glasses are glasses, dark ones are shades, and what is drunk from is neither.
    expect([lookWords("round tortoiseshell glasses"), lookWords("thick black-framed glasses"), lookWords("aviators"), lookWords("fifty shades of grey"), lookWords("a pint glass in each hand")].map((w) => [w.glasses, w.glassesColour])).toEqual([
      ["glasses", "brown"], ["glasses", "black"], ["shades", undefined], [undefined, undefined], [undefined, undefined],
    ]);
    drawn(any("round tortoiseshell glasses"), { has: ["glasses:brown"] });
    // What they are said to hold is what they hold, not what they were dealt to.
    for (const l of drawn(any("never without her guitar"), { has: ["guitar"] }, 200)) expect(["cards", "paper", "drink", "icecream", "book", "bag", "parcel"].filter((k) => wears(l, k))).toEqual([]);
  });
});

describe("a description in another language (lib/town-look-tongues.ts)", () => {
  // The review's sentence, "short black hair, dark brown skin, glasses, a red coat", in each language the site is in:
  // all seven were drawn by pure chance, as if nothing had been written.
  const SAME: Record<string, string> = {
    es: "Pelo negro corto, piel morena oscura, gafas, un abrigo rojo.",
    pt: "Cabelo preto curto, pele morena escura, óculos, um casaco vermelho.",
    fr: "Cheveux noirs courts, peau brun foncé, lunettes, un manteau rouge.",
    de: "Kurze schwarze Haare, dunkelbraune Haut, Brille, ein roter Mantel.",
    ja: "短い黒髪、濃い褐色の肌、眼鏡、赤いコート。",
    ko: "짧은 검은 머리, 짙은 갈색 피부, 안경, 빨간 코트.",
    id: "Rambut hitam pendek, kulit cokelat gelap, kacamata, mantel merah.",
  };

  it("reads the same sentence in every language the site is in (the review's)", () => {
    expect(Object.keys(SAME).sort()).toEqual(Object.keys(CATALOGS).sort());
    const english = lookWords("Short black hair, dark brown skin, glasses, a red coat.");
    expect(english).toEqual({ skin: "deep", hair: "crop", hairColour: "black", top: { style: "coat", colour: "red" }, glasses: "glasses", extras: [] });
    for (const [lang, line] of Object.entries(SAME)) {
      expect(lookWords(line), lang).toEqual(english);
      drawn(any(line), { skin: "deep", hair: "crop", colour: "black", top: "coat", topColour: "red", has: ["glasses"] }, 20);
    }
  });

  it("reads a line only through its own language's words: German \"bald\" is \"soon\" (the review's)", () => {
    saysNothing("Kommt bald wieder");
    saysNothing("Bis bald, und immer mit Hut");
    expect(lookWords("Bald, with a beard")).toMatchObject({ hair: "bald", beard: "beard" });
    // Words the languages share with English stay English in an English line.
    expect(lookWords("a noir detective in a trench coat").top).toEqual({ style: "coat" });
    expect(lookWords("petite brunette in a little black dress")).toMatchObject({ hairColour: "brown", top: { style: "dress", colour: "black" } });
    expect(lookWords("a grande dame in a long robe")).toEqual({ top: { style: "greatcoat" }, extras: [] });
    expect(inEnglish("tall, freckled, always in a yellow raincoat")).toEqual({ text: "tall, freckled, always in a yellow raincoat", after: false });
    // And a word English shares with them is theirs in their own line: French "court", German "Rock", Spanish "largo".
    expect(lookWords("cheveux courts et roux").hair).toBe("crop");
    expect(lookWords("ein roter Rock und eine weiße Bluse").bottom).toEqual({ style: "skirt", colour: "red" });
    expect(lookWords("pelo largo y rizado").hair).toBe("curls");
  });

  it("reads each language the way it is written: what describes a thing after it, long words by their parts, no spaces at all", () => {
    const says = (line: string) => lookWords(line);
    // Spanish, Portuguese, French and Indonesian: the describing word follows its noun.
    expect(says("Una mujer alta de pelo rizado pelirrojo, pecosa, con un vestido verde")).toMatchObject({ height: 1, hair: "curls", hairColour: "copper", top: { style: "dress", colour: "green" }, extras: [{ kind: "freckles" }] });
    expect(says("Hombre calvo con barba canosa y gafas de sol, chaqueta de cuero negra")).toMatchObject({ hair: "bald", beard: "beard", beardColour: "grey", glasses: "shades", top: { style: "jacket", colour: "black" } });
    expect(says("Mulher baixa e magra, cabelo loiro comprido preso num rabo de cavalo, óculos")).toMatchObject({ height: -1, build: "slim", hair: "ponytail", hairColour: "blonde", glasses: "glasses" });
    expect(says("Une grande femme rousse aux yeux verts, taches de rousseur, robe bleu marine")).toMatchObject({ height: 1, hairColour: "copper", top: { style: "dress", colour: "navy" } });
    expect(says("Wanita tinggi berhijab biru, berkacamata, memakai gaun panjang hijau")).toMatchObject({ height: 1, covered: true, glasses: "glasses", top: { style: "sheath", colour: "green" }, extras: [{ kind: "hijab", colour: "blue" }] });
    expect(says("Botak, berjenggot tebal, jaket kulit hitam")).toMatchObject({ hair: "bald", beard: "fullbeard", top: { style: "jacket", colour: "black" } });
    expect(says("Botak, berjenggot tebal, jaket kulit hitam").skin).toBeUndefined();
    expect(says("Rambutnya panjang dan hitam, tanpa kacamata")).toMatchObject({ hair: "long", hairColour: "black", glasses: "none" });
    // There too a word belongs to the noun it stands by: a round face is no round person.
    expect(says("lunettes rondes, visage rond").build).toBeUndefined();
    expect(says("una pequeña mujer de piel clara")).toMatchObject({ height: -1, skin: "light" });
    // German: the describing word first, and long words by their parts.
    expect(says("Großer, breitschultriger Mann mit Vollbart und Glatze, trägt eine schwarze Lederjacke")).toMatchObject({ height: 1, build: "broad", hair: "bald", beard: "fullbeard", top: { style: "jacket", colour: "black" } });
    expect(says("Rothaarige Frau mit Sommersprossen, grünes Kleid, keine Brille")).toMatchObject({ hairColour: "copper", glasses: "none", top: { style: "dress", colour: "green" } });
    expect(says("Kurze blonde Locken, blasse Haut, blaue Augen, ein gelber Regenmantel")).toMatchObject({ hair: "cropcurls", hairColour: "blonde", skin: "pale", top: { style: "stormcoat", colour: "yellow" } });
    expect(says("Sie trägt ein Kopftuch und einen langen Mantel")).toMatchObject({ top: { style: "greatcoat" }, extras: [{ kind: "headscarf" }] });
    // A long word counts only when every part of it is known: a "Bartender" has no beard for it.
    expect(says("Bartender mit ruhigen Augen").beard).toBeUndefined();
    // Japanese and Korean: no spaces to go by, endings that say nothing, and "none" at the end of what it denies.
    expect(says("背が高く、長い金髪、青い目、黒いスーツ")).toMatchObject({ height: 1, hair: "long", hairColour: "blonde", top: { style: "blazer", colour: "black" }, suit: true });
    expect(says("色白で小柄、黒髪のボブ、赤いワンピース")).toMatchObject({ skin: "pale", height: -1, hair: "bob", hairColour: "black", top: { style: "dress", colour: "red" } });
    expect(says("眼鏡はかけていない。ひげはない。")).toEqual({ beard: "none", glasses: "none", extras: [] });
    expect(says("黒い服の女")).toEqual({ extras: [] });
    // The longest word at each place: a "ニット帽" is no jumper, "ショートパンツ" no short trousers, "赤毛" red hair.
    expect(says("赤毛にニット帽、ショートパンツ")).toEqual({ hairColour: "copper", bottom: { style: "shorts" }, extras: [{ kind: "beanie" }] });
    expect(says("키가 크고 마른 남자, 짧은 갈색 머리, 안경, 회색 후드티")).toMatchObject({ height: 1, build: "slim", hair: "crop", hairColour: "brown", glasses: "glasses", top: { style: "hoodie", colour: "grey" } });
    expect(says("수염이 없다. 안경은 쓰지 않는다.")).toEqual({ beard: "none", glasses: "none", extras: [] });
    expect(says("대머리에 턱수염, 검은 정장")).toMatchObject({ hair: "bald", beard: "beard", top: { style: "blazer", colour: "black" } });
    expect(says("검은 옷을 입은 여자")).toEqual({ extras: [] });
    // Who they are spoken of as is read the same way, so nobody's "mujer" is dealt a beard.
    for (const line of ["una mujer con un abrigo rojo", "une femme en manteau rouge", "eine Frau im roten Mantel", "赤いコートの女性", "빨간 코트를 입은 여자", "seorang wanita bermantel merah"]) for (const l of people(any(line), 150)) expect(l.face, line).toBeUndefined();
  });

  it("takes \"une femme brune\", \"una chica castaña\" and \"uma mulher morena\" for a brunette, never for brown skin (the review's)", () => {
    // Each was drawn brown-skinned with black coils, from the line or from a bio that opens with it.
    for (const line of ["Une femme brune aux yeux verts", "Un homme châtain aux yeux marron", "Una chica castaña con gafas", "Una mujer morena de ojos verdes", "Uma mulher morena de olhos verdes", "Uma mulher castanha de olhos verdes", "Un grand homme brun aux yeux bleus"]) {
      expect(lookWords(line).hairColour, line).toBe("brown");
      expect(lookWords(line).skin, line).toBeUndefined();
    }
    for (const bio of ["Une femme brune, libraire à Lyon.", "Un homme châtain, prof de maths, fan de jazz.", "Una chica castaña que trabaja en una librería.", "Uma mulher morena que trabalha numa livraria."]) drawn({ bio }, { skin: "tan" });
    // Brown eyes stay eyes, and skin said to be brown stays skin, "morena de piel" too.
    for (const line of ["Una mujer de ojos castaños", "Uma mulher de olhos castanhos", "Une femme aux yeux marron"]) expect(lookWords(line).hairColour, line).toBeUndefined();
    expect(["piel morena oscura", "peau brun foncé", "Une femme à la peau brune", "Una mujer de piel morena", "Una mujer morena de piel", "Un homme brun de peau"].map((line) => lookWords(line).skin)).toEqual(["deep", "deep", "brown", "brown", "brown", "brown"]);
  });

  it("takes \"un hombre de negro\" and \"uma mulher de branco\" for what they wear, never for their skin (the review's)", () => {
    // A man in black was drawn deep-skinned in whatever he was dealt, and a woman in white fair-skinned.
    expect(lookWords("Un hombre de negro")).toEqual({ clothes: "black", extras: [] });
    expect(lookWords("Uma mulher de branco")).toEqual({ clothes: "white", extras: [] });
    for (const bio of ["Un hombre de negro que vende discos en Madrid.", "Uma mulher de branco que dá aulas de piano."]) drawn({ bio }, { skin: "tan" });
    drawn(any("Una chica de negro, pelo largo"), { skin: "tan", hair: "long", topColour: "black", bottomColour: "black" });
    // With a word of them between, her hair said there too, or all of her in it.
    expect(lookWords("Una mujer morena de negro")).toEqual({ hairColour: "brown", clothes: "black", extras: [] });
    expect(lookWords("Un hombre alto de negro")).toEqual({ height: 1, clothes: "black", extras: [] });
    expect(lookWords("Uma mulher toda de branco")).toEqual({ clothes: "white", extras: [] });
    // What is no colour they wear is read as it was: her hair, her skin, a dress, hair that was dyed.
    expect([lookWords("Una mujer de pelo negro").hairColour, lookWords("Una mujer negra con gafas").skin, lookWords("Una mujer de piel negra").skin, lookWords("Una mujer vestida de negro").clothes, lookWords("Pelo teñido de rojo").hairColour]).toEqual(["black", "deep", "deep", "black", "copper"]);
  });
});

describe("the figures anyone can pick (app/town/TownLooks.tsx)", () => {
  it("names every one of them in words, for somebody who can't see the pictures (the review's)", () => {
    // "Look 1" to "Look 12" said nothing to choose by.
    expect(Object.keys(VISITOR_LOOK_NAMES).sort()).toEqual(VISITOR_LOOKS.map((v) => v.id).sort());
    expect(new Set(Object.values(VISITOR_LOOK_NAMES)).size).toBe(VISITOR_LOOKS.length);
    const SKIN: Record<string, string> = { light: "light skin", pale: "light skin", fair: "light skin", olive: "olive skin", tan: "tan skin", brown: "brown skin", deep: "dark skin", ebony: "dark skin" };
    const COLOUR: Record<string, string> = { coral: "coral", teal: "teal", violet: "violet", mustard: "mustard", sky: "blue", blue: "blue", denim: "denim", cream: "cream", plum: "plum", bottle: "green", red: "red", moss: "green", magenta: "pink", navy: "navy", aqua: "aqua", white: "white", lilac: "lilac", black: "black" };
    for (const { id, look } of VISITOR_LOOKS) {
      const name = VISITOR_LOOK_NAMES[id];
      // The words are the picture's: its skin, the colour of what it wears, and what anybody would notice first.
      expect(name.endsWith(`, ${SKIN[look.skin]}`), `${id}: "${name}" for ${look.skin} skin`).toBe(true);
      expect(name, `${id}: ${look.top.colour} ${look.top.style}`).toContain(COLOUR[look.top.colour]);
      for (const kind of ["hijab", "glasses"]) expect(name.includes(kind), `${id}: ${kind}`).toBe(wears(look, kind));
      expect(/beard|goatee|moustache/.test(name), `${id}: ${look.face ?? "no beard"}`).toBe(look.face !== undefined && look.face !== "stubble");
      expect(/bald/i.test(name), id).toBe(look.hair.style === "bald");
      expect(name, id).not.toMatch(/—|–/);
    }
    // The sheet names each button by them, and keeps a number only for a look the list hasn't caught up with.
    const sheet = readFileSync(join(__dirname, "..", "app/town/TownLooks.tsx"), "utf8");
    expect(sheet).toMatch(/aria-label=\{name\}/);
    expect(sheet).toMatch(/VISITOR_LOOK_NAMES\[v\.id\] \? t\(VISITOR_LOOK_NAMES\[v\.id\]\) : t\("Look \{n\}"/);
  });

  it("says what is kept and where: your look and where you stand on this device, and with a conversation where you met (the review's)", () => {
    // It said "where you walk isn't kept", and the page kept it; then that both were kept "on this device only", while a
    // conversation started in town keeps where the two of you met and who you walked as (app/town/TownChat.tsx `met`).
    const sheet = readFileSync(join(__dirname, "..", "app/town/TownLooks.tsx"), "utf8");
    const street = readFileSync(join(__dirname, "..", "app/town/TownStreet.tsx"), "utf8");
    const chat = readFileSync(join(__dirname, "..", "app/town/TownChat.tsx"), "utf8");
    const keeps = /localStorage\.setItem\(AT_KEY/.test(street) && /localStorage\.setItem\(LOOK_KEY/.test(street);
    const meets = /\bmet(?:: Met =)? \{[^}]*\b(?:place|as)\b/.test(chat);
    for (const mine of [[], [{ id: "c1", name: "Lukasz Brandt", portrait: null, hue: null, look: VISITOR_LOOKS[1].look }]]) {
      const html = renderToStaticMarkup(createElement(TownLooks, { look: VISITOR_LOOKS[0].id, walkingAs: null, mine, signedIn: true, slug: "neon-mile", onLook: () => {}, onAs: () => {} }));
      expect(html.includes("Your look and where you stand are remembered on this device."), html).toBe(keeps);
      expect(html.includes("A conversation you start keeps where you met and who you walked as."), html).toBe(meets);
      expect(meets && /\bonly\b/.test(html), html).toBe(false);
    }
    expect(sheet).not.toMatch(/isn't kept|is not kept|never kept/);
    // Kept there and sent nowhere: the place goes into the browser's own store, and into no request.
    expect(street).not.toMatch(/fetch\([^)]*AT_KEY|body:[^\n]*AT_KEY/);
  });

  // The sheet opened on eighteen strangers, and somebody's own characters, the reason to have an account, were under
  // them, past the bottom of a phone. Without any, the line that says how to have one was last.
  it("offers your own characters first, then the looks anyone can pick; without any, the way to have one under the title", () => {
    const sheet = (mine: TownMe[], signedIn: boolean) => renderToStaticMarkup(createElement(TownLooks, { look: VISITOR_LOOKS[0].id, walkingAs: null, mine, signedIn, slug: "neon-mile", onLook: () => {}, onAs: () => {} }));
    const html = sheet([{ id: "c1", name: "Lukasz Brandt", portrait: null, hue: null, look: VISITOR_LOOKS[1].look }], true);
    const order = ["Walk as one of your characters", 'class="town-looks town-looks-mine"', "Lukasz Brandt", "Or pick a look", "Pick a look. Nothing to buy.", 'class="town-looks is-waiting"'].map((s) => html.indexOf(s));
    expect(order.every((at) => at >= 0), html).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).not.toContain("town-you-offer");
    for (const signedIn of [true, false]) {
      const bare = sheet([], signedIn);
      expect(bare.indexOf('<p class="town-you-offer">'), `signed in: ${signedIn}`).toBe(bare.indexOf(">") + 1);
      expect(bare.indexOf("town-you-offer")).toBeLessThan(bare.indexOf("Pick a look. Nothing to buy."));
      expect(bare).not.toContain("Or pick a look");
    }
  });

  // On white cards with the browser's smoothing they were blurred little dolls floating on nothing. Each is drawn at three
  // screen pixels to one of its own, standing on the town's paving with its shadow at its feet, and the one chosen has the
  // pink ring the map draws round whoever you reach.
  it("stands every figure on the ground at a whole number of pixels, its shadow under it, the one chosen ringed in the map's pink", () => {
    const src = readFileSync(join(__dirname, "..", "app/town/TownLooks.tsx"), "utf8");
    expect(src.match(/<Figure art=\{art\} look=\{[\w.]+\} walks=\{on\} ground ring=\{on\} \/>/g)).toHaveLength(2);
    const under = Number(src.match(/const UNDER = (\d+);/)?.[1]);
    expect(under).toBeGreaterThan(0);
    expect(src).toContain("const h = art.SPRITE_H + (ground ? UNDER : 0);");
    const css = readFileSync(join(__dirname, "..", "app/ux/town.css"), "utf8");
    // Three of the screen's pixels to one of the picture's, standing or not.
    expect(css).toContain(`.town-person { display: block; width: ${3 * SPRITE_W}px; height: ${3 * SPRITE_H}px; image-rendering: pixelated; }`);
    expect(css).toContain(`.town-person.is-standing { height: ${3 * (SPRITE_H + under)}px; }`);
    // The ring is the pink the town calls its glow, as the slab's frame round the chosen one is.
    const glow = css.match(/--town-glow: ([^;]+);/)?.[1];
    expect(src).toContain(`const RING = "${glow}";`);
    expect(css).toContain(".town-look.is-on, .town-look.is-on:is(:hover, :active):not(:disabled) { border-color: var(--town-glow); box-shadow: 0 0 0 2px var(--town-glow); }");
  });
});

describe("looks on their way to the page (lib/town-now.ts)", () => {
  const NOW = new Date("2026-12-10T20:00:00Z");
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  beforeEach(async () => {
    await t.reset();
    clearSharedCache({ hard: true });
  });
  afterEach(() => setSeasonCastForTests(null));
  afterAll(() => t.close());

  type Sheet = { pronouns?: string; appearance?: string; look?: string; bio?: string; age?: number; house?: boolean; extras?: unknown };
  async function character(id: string, s: Sheet) {
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility, pronouns, appearance, look, extras)
       values ($1, $2, $3, 'Ozzie Vane', $4, $5, '["dry","warm"]'::jsonb, 'Someone who listens', 'Rudeness', 'web', 'public', $6, $7, $8, $9::jsonb)`,
      [id, s.house ? null : "owner-1", Boolean(s.house), s.age ?? 29, s.bio ?? "Restores old radios.", s.pronouns ?? null, s.appearance ?? null, s.look ?? null, JSON.stringify(s.extras ?? {})],
    );
  }
  async function resident(id: string, s: Sheet) {
    await character(id, s);
    await t.db.query(`insert into social_places (id, key, kind, name, venue_id, source) values ('pl-dive', 'venue:dive_bar', 'hangout', 'Dive bar', 'dive_bar', 'house') on conflict (id) do nothing`);
    await t.db.query(`insert into social_place_members (place_id, character_id, role, source, updated_at) values ('pl-dive', $1, 'works', 'owner', $2)`, [id, new Date(NOW.getTime() - 3_600_000).toISOString()]);
  }

  it("draws everyone on the map, a person's own character from what they picked, and shares the look but never the picks", async () => {
    await resident("oc-picked", { pronouns: "he/him", bio: "BIO-WORDS and old radios.", look: "LOOK-WORDS", extras: { looks: { gender: "man", hair_style: "long", hair_color: "red", outfit: "western", after_dark: { grooming: "PRIVATE-PICK" } } } });
    const facts = await townFacts(t.db, NOW);
    expect(facts.residents.map((r) => r.id)).toEqual(["oc-picked"]);
    // Only the finished look travels: none of what it was worked out from, public or not.
    expect(JSON.stringify(facts)).not.toMatch(/PRIVATE-PICK|after_dark|appearance|pronouns|BIO-WORDS|LOOK-WORDS|physical/);
    const view = townWorld(facts, "neon-mile", "evening")!;
    expect(view.figures.find((f) => f.id === "oc-picked")!.look).toMatchObject({ hair: { style: "shag", colour: "copper" }, top: { style: "shirt", colour: "denim" } });
    for (const f of view.figures) {
      expect(unknown(f.look), f.id).toEqual([]);
      expect(drawSheet(f.look).data.some((v) => v > 0), f.id).toBe(true);
    }
  });

  it("doesn't trip over a sheet whose looks aren't a set of picks", async () => {
    await resident("oc-odd", { extras: { looks: "tall", kind: 7 }, appearance: "Curly black hair, olive skin, a green jumper" });
    const facts = await townFacts(t.db, NOW);
    const odd = facts.residents.find((r) => r.id === "oc-odd")!;
    expect(odd.look).toMatchObject({ skin: "olive", hair: { style: "curls", colour: "black" }, top: { style: "jumper", colour: "green" } });
  });

  it("reads all that the figure is drawn from: how old they are, what they are, who their bio says they are", async () => {
    await resident("oc-old", { pronouns: "she/her", age: 81, appearance: "a woman in her eighties, always in a red coat" });
    await resident("oc-android", { pronouns: "he/him", age: 30, extras: { kind: "robot" } });
    await resident("oc-bio", { pronouns: "he/him", age: 36, bio: "A Black firefighter from Atlanta who bakes wedding cakes." });
    const { residents } = await townFacts(t.db, NOW);
    const look = (id: string) => residents.find((r) => r.id === id)!.look!;
    expect(["grey", "silver"]).toContain(look("oc-old").hair.colour);
    expect(look("oc-old").top).toMatchObject({ style: "coat", colour: "red" });
    // Each would be drawn otherwise if that part of the sheet were lost on the way: brown-haired at no age, bearded as a man.
    expect(lookFor({ id: "oc-old", pronouns: "she/her", appearance: "a woman in her eighties, always in a red coat" }).hair.colour).toBe("brown");
    expect(lookFor({ id: "oc-android", pronouns: "he/him", age: 30, bio: "Restores old radios." }).face).toBe("beard");
    expect(look("oc-android")).toEqual(lookFor({ id: "oc-android", pronouns: "he/him", age: 30, kind: "robot", bio: "Restores old radios." }));
    expect(look("oc-android").face).toBeUndefined();
    expect(look("oc-bio").skin).toBe("deep");
  });

  it("draws a newcomer to the season's cast from their own sheet, not as a stranger to their portrait (the review's)", async () => {
    // The review's four: each was drawn as somebody else, one with a goatee on a woman, one with lashes on a man.
    const NEW: [string, Sheet, Want][] = [
      ["house-newcomer-a", { house: true, pronouns: "she/her", appearance: "Slim, long black braids, deep brown skin, a white dress" }, { skin: "deep", build: "slim", hair: "braids", colour: "black", face: "none", top: "dress", topColour: "white" }],
      ["house-newcomer-b", { house: true, pronouns: "she/her", appearance: "Silver bob, olive skin, glasses, a red coat" }, { skin: "olive", hair: "bob", colour: "silver", face: "none", top: "coat", topColour: "red", has: ["glasses"] }],
      ["house-newcomer-c", { house: true, pronouns: "he/him", appearance: "Broad, bald, full black beard, dark brown skin, a navy suit" }, { skin: "deep", build: "broad", hair: "bald", face: "fullbeard", top: "blazer", topColour: "navy", bottom: "trousers", bottomColour: "navy" }],
      ["house-newcomer-d", { house: true, pronouns: "he/him", appearance: "Stocky, ginger beard, short red hair, pale freckled skin" }, { skin: "pale", build: "stout", hair: "crop", colour: "copper", face: "beard", has: ["freckles"], hasnt: ["lashes", "lipstick"] }],
      // As the season writes them (lib/season-gen.ts): a line for the portrait painter, and a vibe others notice.
      ["house-newcomer-e", { house: true, pronouns: "she/her", age: 58, look: "a woman in her late fifties with warm brown skin, cropped silver curls and round glasses, in a mustard cardigan", appearance: "reads the room before she reads the menu" }, { skin: "brown", hair: "cropcurls", colour: "silver", top: "cardigan", topColour: "mustard", has: ["glasses"] }],
    ];
    for (const [id, sheet] of NEW) await character(id, sheet);
    setSeasonCastForTests(NEW.map(([id]) => id));
    const facts = await townFacts(t.db, NOW);
    const house = townWorld(facts, "the-heights", "evening")!;
    for (const [id, , want] of NEW) {
      const look = facts.cast.find((c) => c.id === id)!.look!;
      for (const [part, value] of Object.entries(want)) {
        if (part === "has") for (const kind of value as string[]) expect(wears(look, kind), `${id}: ${kind}`).toBe(true);
        else if (part === "hasnt") for (const kind of value as string[]) expect(wears(look, kind), `${id}: no ${kind}`).toBe(false);
        else expect(PARTS[part as keyof typeof PARTS](look), `${id}: ${part}`).toBe(value);
      }
      // And it is that look that stands on the map.
      expect(house.figures.find((f) => f.id === id)!.look, id).toEqual(look);
    }
    // One of the cast with a look drawn by hand keeps it, whatever the table says of them.
    expect(facts.cast.find((c) => c.id === "house-wally")!.look).toBe(CAST_LOOKS["house-wally"]);
  });
});
