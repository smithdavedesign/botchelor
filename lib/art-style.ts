/**
 * How a character is drawn (PRD styles-and-storylines, phase 2): photographed (realistic), anime, or 2.5D, a painterly
 * semi-realistic illustration and the show's house look (the pilot, 2026-11-17). It's kept in extras.looks.style, the
 * looks builder's style step (lib/looks.ts). A character with no style, or one this file doesn't know, is realistic.
 *
 * Every picture of a character follows its style: the portrait, the recast, PG Studio, the identity views and the
 * face kit, and After Dark too since 2026-11-30 (styledPrompt; drawn styles were kept out of it from 2026-11-13): a
 * character made in a drawn style on purpose is never drawn as a real-looking person.
 *
 * Pure data, no server imports: the builder, the companions browser and the API share it.
 */

import { HOUSE_PORTRAIT_IDS, houseLookInAfterDarkOn } from "./house-portrait-ids";
import { clientMsg } from "./i18n/translate";

/**
 * The first three are the builder's style tiles (lib/looks.ts). The rest (David, 2026-11-18: "feel free to expand art
 * styles") came with the catalog of 5,000 house pictures, whose top styles reach past anime and 2.5D: an agent, the API
 * and the house cast can pick them now; the builder shows them once their tiles are drawn. Every one but realistic is
 * drawn, and After Dark draws each in its own style (styledPrompt).
 *
 * The last three (David, 2026-12-01: "if there are more styles that came from our characters generated let's add them")
 * are the GPU catalog's own looks that none of the others drew: detailed anime (an anime face with painterly cinematic
 * light, a full background and grain; Dani Vosk's portrait), ink and watercolour on paper, and flat minimalist 2D. Their
 * words are the catalog templates' own (~/Research/prompt-mining/templates), so a catalog character's next picture
 * matches the portrait it came with.
 */
export const ART_STYLES = ["realistic", "anime", "semi_real", "oil_painting", "render_3d", "comic", "ink", "pixel", "anime_detailed", "watercolor", "flat"] as const;
/** The styles the builder has tiles for. */
export const BUILDER_ART_STYLES = ["realistic", "anime", "semi_real"] as const;
export type ArtStyle = (typeof ART_STYLES)[number];

/** The drawn styles: anything but a photograph. */
export type DrawnStyle = Exclude<ArtStyle, "realistic">;
// Detailed anime comes before anime: pictureStyleOf takes the first whose words a prompt has, and "anime illustration" is
// in both.
export const DRAWN_STYLES: readonly DrawnStyle[] = ["anime_detailed", "anime", "semi_real", "oil_painting", "render_3d", "comic", "ink", "pixel", "watercolor", "flat"];

/** Each style's name on a page, translated where it's shown (2.5D and 3D are the same everywhere). */
export const ART_STYLE_LABEL: Record<ArtStyle, string> = {
  realistic: clientMsg("Realistic"),
  anime: clientMsg("Anime"),
  semi_real: "2.5D",
  oil_painting: clientMsg("Oil painting"),
  render_3d: "3D",
  comic: clientMsg("Comic"),
  ink: clientMsg("Ink"),
  pixel: clientMsg("Pixel art"),
  anime_detailed: clientMsg("Detailed anime"),
  watercolor: clientMsg("Watercolour"),
  flat: clientMsg("Flat illustration"),
};

export const isArtStyle = (v: unknown): v is ArtStyle => typeof v === "string" && (ART_STYLES as readonly string[]).includes(v);

/** The style a stored value names; realistic for anything else. */
export const artStyleFrom = (v: unknown): ArtStyle => (isArtStyle(v) ? v : "realistic");

/** A character's style, from its looks. */
export const artStyleOf = (c: { extras?: { looks?: { style?: string } | null } | null } | null | undefined): ArtStyle => artStyleFrom(c?.extras?.looks?.style);

/** Drawn rather than photographed: every style but realistic. */
export const isDrawnStyle = (s: ArtStyle): s is DrawnStyle => s !== "realistic";

/** SQL on `alias`: the character's style, realistic when unset or unknown. */
export const artStyleSql = (alias: string): string =>
  `(case when ${alias}.extras->'looks'->>'style' in (${DRAWN_STYLES.map((s) => `'${s}'`).join(", ")}) then ${alias}.extras->'looks'->>'style' else 'realistic' end)`;

/**
 * The house look's portraits (PRD styles-and-storylines phase 3, look A of the pilot, David's pick): a house character
 * redrawn in 2.5D from their own portrait, kept in the asset ledger with this prompt_version. Their own style
 * (extras.looks.style) stays unset, so After Dark keeps them and keeps drawing them from the portrait before
 * (lib/adult/media.ts showPortrait), until phase 8's gates let drawn styles in.
 */
export const HOUSE_LOOK_VERSION = "house-look-a";

/**
 * The 2.5D house look, in words (look A of the pilot: the brief's style tokens). Every 2.5D picture carries them, so
 * the cast reads as one show.
 */
export const HOUSE_LOOK_WORDS =
  "semi-realistic digital illustration, painterly 2.5D, soft cinematic rim light, warm key light, shallow depth of field, rich but controlled colour, clean linework on faces, expressive eyes";

/**
 * What every drawn picture says about age. Drawings read young (anime most of all), and the PG checks refuse anyone who
 * might be under 18, so a drawn style asks for an adult's face and proportions outright.
 */
export const DRAWN_ADULT_WORDS = "a clearly grown adult with mature adult features and proportions";

/** The words that make a picture one style or another. */
export type StyleWords = {
  /** What a new picture is, leading its prompt: "Photorealistic studio photograph". */
  medium: string;
  /** What an edit makes, after "Make one": "photograph", "anime illustration". */
  noun: string;
  /** How a new picture is finished: lens and skin for a photograph, line and light for a drawing (with the age words). */
  finish: string;
  /** The style in one sentence, closing an edit's or a shoot's prompt: "Photorealistic." */
  short: string;
  /** How a face edit is finished, in the drawing style of the picture it starts from (lib/face-kit.ts); null for a photograph. */
  editFinish: string | null;
  /** The style in a character's appearance line (lib/looks.ts looksAppearance): "" for a photograph. */
  appearance: string;
};

export const STYLE_WORDS: Record<ArtStyle, StyleWords> = {
  realistic: {
    medium: "Photorealistic studio photograph",
    noun: "photograph",
    finish: "85mm lens, sharp focus, natural skin texture",
    short: "Photorealistic.",
    editFinish: null,
    appearance: "",
  },
  anime: {
    medium: "Clean modern anime illustration",
    noun: "anime illustration",
    finish: "Cel shading, a clearly grown adult character with mature adult proportions",
    short: "Clean modern anime illustration, cel shading, mature adult proportions.",
    editFinish: "Clean modern anime illustration in the same drawing style as Picture 1: cel shading, clean linework, a clearly grown adult with mature adult proportions.",
    appearance: "anime-style",
  },
  semi_real: {
    medium: "Semi-realistic painterly 2.5D digital illustration",
    noun: "2.5D illustration",
    finish: `Soft cinematic rim light, warm key light, shallow depth of field, rich but controlled colour, clean linework on faces, expressive eyes, ${DRAWN_ADULT_WORDS}`,
    short: "Semi-realistic painterly 2.5D digital illustration, soft cinematic light, clean linework on the face, mature adult features and proportions.",
    editFinish: `Semi-realistic painterly 2.5D digital illustration in the same style as Picture 1: soft cinematic light, clean linework on the face, ${DRAWN_ADULT_WORDS}.`,
    appearance: "painterly 2.5D-style",
  },
  oil_painting: {
    medium: "Classical oil painting portrait",
    noun: "oil painting",
    finish: `Visible brushwork, rich glazed colour, soft chiaroscuro light, ${DRAWN_ADULT_WORDS}`,
    short: "Classical oil painting, visible brushwork, soft chiaroscuro light, mature adult features and proportions.",
    editFinish: `Classical oil painting in the same style as Picture 1: visible brushwork, rich glazed colour, ${DRAWN_ADULT_WORDS}.`,
    appearance: "oil-painted",
  },
  render_3d: {
    medium: "Stylised 3D character render",
    noun: "3D render",
    finish: `Soft global illumination, subsurface skin shading, clean studio backdrop, ${DRAWN_ADULT_WORDS}`,
    short: "Stylised 3D character render, soft global illumination, mature adult features and proportions.",
    editFinish: `Stylised 3D character render in the same style as Picture 1: soft global illumination, ${DRAWN_ADULT_WORDS}.`,
    appearance: "3D-rendered",
  },
  comic: {
    medium: "Bold comic-book illustration",
    noun: "comic illustration",
    finish: `Confident ink outlines, flat bold colour, halftone shading, ${DRAWN_ADULT_WORDS}`,
    short: "Bold comic-book illustration, ink outlines, flat colour, mature adult features and proportions.",
    editFinish: `Bold comic-book illustration in the same style as Picture 1: ink outlines, flat bold colour, ${DRAWN_ADULT_WORDS}.`,
    appearance: "comic-style",
  },
  ink: {
    medium: "Black-and-white ink illustration",
    noun: "ink illustration",
    finish: `Fine pen linework, cross-hatching and ink wash, high contrast, ${DRAWN_ADULT_WORDS}`,
    short: "Black-and-white ink illustration, fine linework and ink wash, mature adult features and proportions.",
    editFinish: `Black-and-white ink illustration in the same style as Picture 1: fine linework and ink wash, ${DRAWN_ADULT_WORDS}.`,
    appearance: "ink-drawn",
  },
  pixel: {
    medium: "Detailed pixel-art character portrait",
    noun: "pixel art",
    finish: `Crisp pixels, a limited palette, clean dithering, ${DRAWN_ADULT_WORDS}`,
    short: "Detailed pixel art, crisp pixels and a limited palette, mature adult features and proportions.",
    editFinish: `Detailed pixel art in the same style as Picture 1: crisp pixels, a limited palette, ${DRAWN_ADULT_WORDS}.`,
    appearance: "pixel-art",
  },
  anime_detailed: {
    medium: "Detailed anime illustration",
    noun: "detailed anime illustration",
    finish: `Painterly cinematic lighting with glowing light sources, a rich detailed background, soft volumetric haze, subtle film grain, anime eyes and face, ${DRAWN_ADULT_WORDS}`,
    short: "Detailed anime illustration, painterly cinematic light, a rich background, subtle grain, mature adult features and proportions.",
    editFinish: `Detailed anime illustration in the same style as Picture 1: painterly cinematic light, a rich detailed background, subtle grain, ${DRAWN_ADULT_WORDS}.`,
    appearance: "detailed anime-style",
  },
  watercolor: {
    medium: "Ink and watercolour painting on textured paper",
    noun: "watercolour painting",
    finish: `Soft watercolour washes, loose expressive ink linework, ink splashes, visible paper texture, ${DRAWN_ADULT_WORDS}`,
    short: "Ink and watercolour painting, soft washes, loose ink linework, paper texture, mature adult features and proportions.",
    editFinish: `Ink and watercolour painting in the same style as Picture 1: soft washes, loose ink linework, paper texture, ${DRAWN_ADULT_WORDS}.`,
    appearance: "watercolour-painted",
  },
  flat: {
    medium: "Flat minimalist 2D illustration",
    noun: "flat illustration",
    finish: `Clean solid shapes, smooth gentle gradients, soft shading, minimal outlines, generous empty space, ${DRAWN_ADULT_WORDS}`,
    short: "Flat minimalist 2D illustration, clean solid shapes, smooth gradients, mature adult features and proportions.",
    editFinish: `Flat minimalist 2D illustration in the same style as Picture 1: clean solid shapes, smooth gradients, soft shading, ${DRAWN_ADULT_WORDS}.`,
    appearance: "flat-illustrated",
  },
};

/**
 * After Dark's closing line for a picture of someone drawn in a drawn style (David, 2026-11-30: "I want any style to be
 * open in after dark"): it's drawn in their style, never turned into a real-looking person, and holds them to grown
 * adult features (DRAWN_ADULT_WORDS, in every editFinish). The first drawn one of `people` sets the style; "" when all
 * are photographed. The output check still asks its age question of every picture.
 */
/** Someone in a picture, as After Dark's prompts read their style: their id (the house cast) and their looks. */
type StyleSource = { id?: string; extras?: { looks?: { style?: string } | null } | null } | null | undefined;

/**
 * The style After Dark draws someone in: the house cast in their 2.5D house look (David, 2026-11-30: "Yes, 2.5D house
 * look"), everyone else in their own style.
 */
export const promptStyleOf = (c: StyleSource): ArtStyle => (c?.id && houseLookInAfterDarkOn() && HOUSE_PORTRAIT_IDS.has(c.id) ? "semi_real" : artStyleOf(c));

export function drawnStyleLine(people: readonly StyleSource[]): string {
  return styleLine(people.map((c) => promptStyleOf(c)).find(isDrawnStyle));
}

const styleLine = (style: DrawnStyle | undefined): string =>
  style ? ` ${STYLE_WORDS[style].editFinish} The whole picture is drawn in that style: not photographic, never a real-looking person.` : "";

/**
 * Any After Dark prompt made for someone drawn in a drawn style (David, 2026-11-30: "use the anime or style as baseline
 * and give them context. So we get consistent results"): its photograph words become the style's (a "photograph" is an
 * "anime illustration", "photorealistic" and skin texture go), and drawnStyleLine closes it, so every picture of them
 * (Studio shoots, clips' keyframes, presence, fixes, baselines) is drawn the same way as their portrait. Unchanged for
 * photographed people. `people`: everyone in the picture; the first drawn one sets the style. `picture`: the style of
 * the picture it's made from (pictureStyleOf), when there is one: it wins, so a photograph stays one.
 */
export function styledPrompt(prompt: string, people: readonly StyleSource[], picture?: ArtStyle | null): string {
  // The picture it's made from, when that's known (pictureStyleOf), else the people's own.
  const style = picture ? (isDrawnStyle(picture) ? picture : undefined) : people.map((c) => promptStyleOf(c)).find(isDrawnStyle);
  if (!style) return prompt;
  const noun = STYLE_WORDS[style].noun;
  const an = /^[aeiou]/i.test(noun) ? "an" : "a";
  const out = prompt
    .replace(/,\s*natural skin texture/gi, "")
    .replace(/,\s*photorealistic\b/gi, "")
    .replace(/\bphotorealistic\b[.,]?\s*/gi, "")
    .replace(/\ba photograph\b/g, `${an} ${noun}`)
    .replace(/\bA photograph\b/g, `${an.charAt(0).toUpperCase()}${an.slice(1)} ${noun}`)
    .replace(/\bphotographs\b/g, `${noun}s`)
    .replace(/\bphotograph\b/g, noun);
  if (out.includes("never a real-looking person")) return out;
  // The style leads too: picture models weigh a prompt's opening words most.
  const lead = `Style: ${STYLE_WORDS[style].medium.toLowerCase()}, drawn exactly like their reference picture: the same linework, shading, palette and face, so every picture of them looks the same.`;
  return `${lead} ${out.trimEnd()}${styleLine(style)}`;
}

/**
 * The style a picture was made in, read from the prompt it was made with (adult_images.prompt; a fix keeps its
 * original's): a drawn style's words, or a photograph. Null when the prompt doesn't say. A fix, a variation, an
 * animation or a twin of a picture is made in this style, not in whatever its people are drawn in today (David,
 * 2026-11-30: a fix turned realistic pictures of Sweet thang and Juniper 2.5D, after the house cast's 2.5D look came in;
 * "prob shouldn't change the style of asset on a fix").
 */
export function pictureStyleOf(prompt: string | null | undefined): ArtStyle | null {
  if (!prompt) return null;
  const p = prompt.toLowerCase();
  if (p.includes("never a real-looking person") || p.startsWith("style: ")) {
    return DRAWN_STYLES.find((s) => p.includes(STYLE_WORDS[s].medium.toLowerCase()) || p.includes(STYLE_WORDS[s].noun.toLowerCase())) ?? null;
  }
  return /\bphotorealistic\b|\bphotograph\b/.test(p) ? "realistic" : null;
}

/** The style some words ask for (a sentence on /create's quick start): anime or manga, 2.5D or semi-realistic, else realistic. */
export function artStyleInWords(words: string): ArtStyle {
  const w = ` ${words.toLowerCase()} `;
  if (/\banime\b|\bmanga\b/.test(w)) return "anime";
  if (/\b2\.5d\b|\bsemi-?realistic\b|\bsemi-?real\b|\bpainterly\b/.test(w)) return "semi_real";
  // The newer styles only on words that ask for a look, never on a job or a hobby ("a tattoo ink artist", "a 3D printing nerd").
  if (/\b(oil[- ]painted|in oils?|oil[- ]painting style)\b/.test(w)) return "oil_painting";
  if (/\b(3d[- ](render(ed)?|style|animated|cgi)|cgi[- ]animated)\b/.test(w)) return "render_3d";
  if (/\b(comic[- ]book style|comic style|drawn like a comic)\b/.test(w)) return "comic";
  if (/\b(pen[- ]and[- ]ink|ink drawing|ink wash|ink[- ]drawn|line art)\b/.test(w)) return "ink";
  if (/\b(pixel[- ]art|8-?bit style|16-?bit style)\b/.test(w)) return "pixel";
  if (/\b(watercolou?r[- ](style|painted|painting of|illustration|portrait)|in watercolou?rs?)\b/.test(w)) return "watercolor";
  if (/\b(flat (2d |minimalist )?illustration|flat design style)\b/.test(w)) return "flat";
  return "realistic";
}
