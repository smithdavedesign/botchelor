/**
 * After dark's pictures and clips, on fal.ai (lib/adult/settings.ts). David's design (2026-10-18):
 *  - one baseline picture per character, made the first time a scene turns explicit, and reused after;
 *  - a new picture only when, in the scene, one character asks for one and the other agrees;
 *  - a private gallery per character for later scenes; a clip is made from a picture on request.
 * Bytes are stored in the private bucket (lib/object-store.ts; adult_images.data before it, and still when it isn't
 * configured) and served only to an admin. Every prompt is held to the two lines (no minors, no
 * real people), says the people are adults, and is built from the characters' own sheets.
 *
 * What a picture knows (David, 2026-10-19: "do all three"): the character's physical look, compacted and put first;
 * where the scene is, how far it's gone and what they just did; and, for a picture of one of them, their baseline as
 * a face reference, so the same face comes back in every picture.
 *
 * Explicit pictures are made on Venice, or on Replicate when it's After Dark's media provider (lib/adult/replicate.ts,
 * the backup; drawPicture). Either way the bytes pass the output check before they're stored.
 */
import type { Character } from "../character";
import type { Db } from "../db";
import { ALL_HOUSE_CHARACTERS } from "../house";
import { HOUSE_LOOK_VERSION, styledPrompt } from "../art-style";
import { afterDarkPortrait } from "../portraits";
import { siteUrl } from "../site";
import { afterDarkBase } from "../after-dark-host";
import { IMAGE_MIN_AGE, LOOK_STEPS, looksPictureWords, optionPrompt, optionsFor, withoutLooksNoun, type Gender } from "../looks";
import { crossesTaboo } from "./acts";
import { createHmac, timingSafeEqual } from "node:crypto";
import { dataColumn, keepBytes, objectStore, readBytes } from "../object-store";
import { checkAdultText, withoutLookalikes } from "../safety";
import { checkMedia, checkReady, mediaGate } from "./moderation";
import { sharedWith } from "./shares";
import { fallbackNote, providerError, runMedia, type Ran } from "./fallback";
import { hivePausedMessage, HivePausedError, hivePausedUntil } from "./hive-limit";
import { attireOf, nudeSql, wearsSomething } from "./attire";
import { PICTURE_PRESETS, type PresetId } from "./rating-tags";
import { runModel } from "./replicate";
import { choosePreset, faceReferenceId, NO_STEERING, steeringFor, withSteering } from "./steering";
import { countUse, giveBackUse, overCap, takeUse } from "./usage";
import { adultKeys, getAdultSettings } from "./settings";
import { cleanBody, currentRequests, logRequest, requestJson, withRequestLog } from "./request-log";
import { showsLabel } from "./tag-labels";
import { NOT_A_LIVING_PORTRAIT, TAB_WHERE, type GalleryTab } from "./gallery";
import { sizeFor } from "../studio/formats";
import { madeInSql, type MadeIn } from "../made-in";
import { soft } from "../soft";
import { assertGenerating } from "../compute";
import { CHECK_TIMEOUT_MS, DOWNLOAD_TIMEOUT_MS, GENERATE_TIMEOUT_MS, readCapped, timeoutSignal } from "../fetch-limits";

/** `clip`: the picture can be made to move (it's on fal; Venice's explicit pictures can't be). */
export type Media = {
  id: string; character_id: string | null; character_b: string | null; kind: "baseline" | "scene" | "video"; status: string; created_at: string; mime: string; clip?: boolean;
  /** A scene picture's chapter and place (lib/adult/auto-pictures.ts draws one per chapter and place); null otherwise. */
  chapter?: number | null;
  place?: string | null;
  /** Who made it ('venice', 'replicate', 'fal'; null before 2026-10-22), and whether that was the fallback provider. */
  provider?: string | null;
  fell_back?: boolean;
  /** "made on Replicate (fallback)" when it was, for the gallery; null otherwise. */
  note?: string | null;
  /** The light and lens it was drawn with (lib/adult/rating-tags.ts PICTURE_PRESETS); null before 2026-10-24. */
  preset?: string | null;
  /** For the gallery's viewer: their 👍 (1) or 👎 (-1) and what was off (lib/adult/steering.ts), and whether it's the face they picked. */
  rating?: 1 | -1 | null;
  tags?: string[];
  face?: boolean;
  /** A baseline drawn nude (lib/adult/attire.ts): the gallery says "undressed". */
  nude?: boolean;
  /** A video that's a shot of a video of the night (lib/adult/reels.ts), not a clip made from one picture. */
  in_reel?: boolean;
  /** Pinned for their dates (the Studio's 📌, lib/adult/media-tags.ts): the theater ranks it first when it fits. */
  date_pin?: boolean;
  /** A video's trim (lib/adult/trim.ts): where it starts and ends, and the parts cut out. */
  trim?: import("./trim").Trim | null;
  /**
   * A clip's still while it waits to play: the picture it was made from (its first frame), when that's a ready picture of
   * the same owner; null otherwise (a boomerang or loop is made from a clip). The 2026-11-22 audit: a clip's tile had no
   * poster, so each one fetched its video's start to show a frame.
   */
  poster?: string | null;
  /** Made in the Studio (a shoot), not on their dates. */
  studio?: boolean;
  /** Tagged as two of them together (lib/adult/media-tags.ts "who": "pair"). */
  together?: boolean;
  /** What it shows, from its tags ("Going down · Movie theater · POV"); null when it has no act, place or POV tag. */
  shows?: string | null;
  /** A picture of two (characterMedia): the other one, and their name. */
  partner?: { id: string; name: string } | null;
  /** Made from a clip (lib/adult/moments.ts): a boomerang or a loop of it, or (`moment_at`) a still saved from it, and the clip. */
  derived?: "boomerang" | "loop" | "chain" | null;
  moment_at?: number | null;
  from_clip?: string | null;
  /** The shape it was drawn in (native sizes, lib/studio/formats.ts: "9:16"); null for one drawn before, all 3:4. */
  aspect?: string | null;
  /** A fixed version (lib/adult/fix.ts): the picture it was made from, and how (faces, repair, change, undress). */
  fixed_from?: string | null;
  fix_kind?: string | null;
  /** Starred by the viewer (the Studio's ⭐, the rating deck's swipe up). */
  favorite?: boolean;
  /** On the showcase (lib/showcase.ts): its post, live or waiting for the other owner's OK. */
  post?: { id: string; status: string } | null;
  /** For the galleries' filters (lib/media-filter.ts): what it shows (act, place, pov), its stars (the library's 1–5,
   * averaged; a reel's for its shots), whether it's in the Archive, and the kind of reel it's a shot of. */
  show_tags?: { kind: string; value: string }[] | null;
  stars?: number | null;
  archived?: boolean;
  reel_kind?: string | null;
  /** An SFW twin of another picture (lib/adult/sfw-twin.ts): safe for work, kept here because it's of two. */
  twin?: boolean;
  /** Where it was made: on one of their nights, or in the Studio (lib/made-in.ts, one rule for every gallery's tag). */
  made_in?: MadeIn;
  /** The Step in scene it was drawn in ("Picture this", lib/adult/step-in-picture.ts), if it was. */
  step_in_scene?: string | null;
  /** A night's whole video as one of the Gallery's videos (lib/adult/gallery.ts reelItem): how many shots it plays. */
  reel_shots?: number | null;
};
/** Where a scene picture was drawn: its chapter and place, for the gallery's caption. */
export type PictureScene = { scene_chapter?: number | null; scene_place?: string | null };

/**
 * Pictures and clips run only with the output check in place (lib/adult/check.ts; docs/after-dark.md #1): the Hive
 * key saved. Without it they stay off: fal's safety checker is off, so nothing else would catch a returned image
 * that shows a minor. Every file is checked before it's stored, and a failure is discarded, never stored.
 */
export async function outputCheckReady(db: Db): Promise<boolean> {
  // Hive's key, or an alternative checker the mode uses (lib/adult/moderation.ts).
  return checkReady(db).catch(soft("pictures: the checker's readiness", false));
}
export const PICTURES_OFF_NOTE =
  "Pictures and clips are off until the output check is set up (the Hive key in after dark's settings): every image is checked after it's made, not only our prompt.";

/** Logs a refusal (never the file), so the admin can see the check working. */
async function logRejection(db: Db, ownerId: string, kind: string, reason: string): Promise<void> {
  await db.query(`insert into adult_rejections (id, owner_id, kind, reason) values ($1, $2, $3, $4)`, [crypto.randomUUID(), ownerId, kind, reason.slice(0, 300)]).catch(soft("pictures: record a refusal"));
}

/** On every picture: away from anyone young-looking, and from cartoon styles the face-age check can't read. */
export const NEGATIVE_PROMPT = "child, children, kid, teen, teenager, minor, underage, young-looking, school uniform, cartoon, anime, illustration";

/** fal's REST endpoints: run (wait for the result) and queue (submit, then poll), by model id. */
const FAL_RUN = "https://fal.run";
const FAL_QUEUE = "https://queue.fal.run";
const MAX_BYTES = 40 * 1024 * 1024;
export const VENICE_IMAGE = "https://api.venice.ai/api/v1/image/generate";

/**
 * A picture's size for a Venice model: its SDXL-family ones (Lustify, Chroma, z-image…) take a width and height; its
 * newer ones (Qwen Image 3, Flux, Seedream…) refuse those and take only an aspect ratio (400 "Use aspect_ratio").
 */
export function veniceSize(model: string, width: number, height: number, aspect_ratio: string): Record<string, unknown> {
  return /^(lustify|chroma|z-image|venice-sd|wai-)/i.test(model) ? { width, height } : { aspect_ratio };
}

/**
 * Venice's safe mode blurred the picture (its `x-venice-is-blurred` header): what it drew read as unsafe to it, and the
 * bytes are a blur, never a picture to keep (2026-11-30: 53 of the show's portraits were blurs the PG check passed).
 * The message says "suggestive", so the show's portraits give it their stricter second try (lib/agent-portraits.ts).
 */
export class VeniceBlurredError extends Error {
  constructor() {
    super("Venice's safe mode blurred the picture as suggestive");
    this.name = "VeniceBlurredError";
  }
}

/**
 * A picture on Venice: its bytes come back in the reply (no URL), unblurred with safe_mode off. `safe` turns Venice's
 * safe mode on, for the show's own (PG) portraits (lib/season-gen.ts); a picture it blurred throws VeniceBlurredError.
 */
export async function venicePicture(db: Db, prompt: string, opts: { safe?: boolean; negative?: string; model?: string; key?: string; ratio?: string } = {}): Promise<{ bytes: Buffer; mime: string }> {
  // The Studio passes its picked model, and an owner's own key (lib/adult/studio.ts); otherwise the settings' own.
  const venice = opts.key ?? (await adultKeys(db)).venice;
  if (!venice) throw new Error("No Venice key saved in after dark's settings.");
  const venice_image_model = opts.model ?? (await getAdultSettings(db)).venice_image_model;
  const request = {
    model: venice_image_model,
    prompt,
    // Steer away from anyone young-looking, on top of the output check (never instead of it), and from what the
    // viewer's ratings said was off (lib/adult/steering.ts).
    negative_prompt: opts.negative ?? NEGATIVE_PROMPT,
    ...(opts.ratio ? veniceSize(venice_image_model, sizeFor(opts.ratio).width, sizeFor(opts.ratio).height, opts.ratio) : veniceSize(venice_image_model, 832, 1104, "3:4")),
    format: "png",
    safe_mode: opts.safe === true,
    hide_watermark: true,
  };
  logRequest(VENICE_IMAGE, request);
  assertGenerating(); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  const res = await doFetch(VENICE_IMAGE, {
    method: "POST",
    headers: { authorization: `Bearer ${venice}`, "content-type": "application/json" },
    body: JSON.stringify(request),
    signal: timeoutSignal(GENERATE_TIMEOUT_MS),
  });
  if (!res.ok) throw await providerError(res, (status, text) => `Venice refused the picture (${status}): ${text.slice(0, 200)}`);
  if (res.headers.get("x-venice-is-content-violation") === "true") throw new Error("Venice flagged the picture as against its terms.");
  if (opts.safe === true && res.headers.get("x-venice-is-blurred") === "true") throw new VeniceBlurredError();
  const body = (await res.json()) as { images?: string[] };
  const b64 = body.images?.[0];
  if (!b64) throw new Error("Venice returned no picture.");
  const bytes = Buffer.from(b64, "base64");
  if (bytes.length > MAX_BYTES) throw new Error("file too large");
  return { bytes, mime: "image/png" };
}

/**
 * A picture's inputs on Replicate: its safety checker off (ours runs on what comes back, never instead of it), and
 * steered away from anyone young-looking. Qwen-Image takes an aspect ratio and a format; an SDXL-style model
 * (RealVisXL…) a width and height, Venice's 832×1104.
 */
export function replicatePictureInput(model: string, prompt: string, negative: string = NEGATIVE_PROMPT, ratio = "3:4"): Record<string, unknown> {
  const common = { prompt, negative_prompt: negative, disable_safety_checker: true };
  return /qwen-image/i.test(model) ? { ...common, aspect_ratio: ratio, output_format: "png" } : { ...common, ...sizeFor(ratio), num_outputs: 1 };
}

/** A picture on Replicate (lib/adult/replicate.ts): its bytes, downloaded at once (Replicate deletes them within the hour). */
export async function replicatePicture(db: Db, prompt: string, negative?: string): Promise<{ bytes: Buffer; mime: string }> {
  const { replicate } = await adultKeys(db);
  if (!replicate) throw new Error("No Replicate key saved in after dark's settings.");
  const { replicate_picture_model } = await getAdultSettings(db);
  const file = await runModel(replicate, replicate_picture_model, replicatePictureInput(replicate_picture_model, prompt, negative), { maxBytes: MAX_BYTES });
  if (!file.mime.startsWith("image/")) throw new Error("Replicate returned no picture.");
  return file;
}

/**
 * An explicit picture, from After Dark's media provider: Venice, or Replicate as the backup; the other one when the
 * configured one is limited (lib/adult/fallback.ts). Says who made it.
 */
export async function drawPicture(db: Db, prompt: string, negative?: string): Promise<Ran<{ bytes: Buffer; mime: string }>> {
  return runMedia(db, "picture", (p) => (p === "replicate" ? replicatePicture(db, prompt, negative) : venicePicture(db, prompt, { negative })));
}

type Fetch = typeof fetch;
let testFetch: Fetch | null = null;
export function setMediaFetchForTests(f: Fetch | null): void {
  testFetch = f;
}
const doFetch: Fetch = (...a) => (testFetch ?? fetch)(...a);

/** A look's words past this are dropped: the face-reference model reads only the start of a prompt (~77 tokens). */
const LOOK_WORDS = 24;

/**
 * How a character looks, for a picture: a house character's `look` (lib/house.ts: written for the portrait generator,
 * physical where `appearance` is a vibe like "always mid-laugh"), else their sheet's appearance line. Never their name
 * (a name can pull a real person's face), and never a likeness to a named person ("a dead ringer for …"). Undressed,
 * what they wear is left out ("in a patterned jacket").
 */
export function physicalLook(c: Character, undressed = false): string {
  const house = ALL_HOUSE_CHARACTERS.find((h) => h.id === c.id)?.look ?? c.look.physical;
  // "Looks exactly like <a named person>" never reaches a picture, whatever a sheet saved before the check refused it.
  let look = withoutLookalikes((house || c.look.appearance || "").trim()).replace(/[.\s]+$/, "");
  // "a man in his mid-thirties with…": the person() around it already says who; the age and colouring stay.
  look = withoutLooksNoun(look.replace(/^an?\s+((?:[\w-]+\s+)?)(?:man|woman|person)\b\s*/i, "$1").replace(/^,\s*/, ""));
  // Clothes are "in a…", "wearing…"; never "in his mid-thirties".
  if (undressed) look = look.replace(/,?\s*\b(?:in an?|wearing|dressed in)\s+[^,]*/gi, "");
  // "laughing", "always mid-laugh": a mood, not a look, and a picture's expression comes from the scene.
  look = look.replace(/,\s*(?:laughing|smiling|grinning|always [^,]+)(?=,|$)/gi, "");
  // Whole phrases only, up to the word budget: "in an oversized" cut short is worse than nothing.
  const kept: string[] = [];
  let n = 0;
  for (const part of look.split(/,\s*/).filter(Boolean)) {
    const w = part.split(/\s+/).length;
    if (kept.length && n + w > LOOK_WORDS) break;
    kept.push(part);
    n += w;
  }
  return kept.join(", ");
}

/**
 * A character built in the looks builder (lib/looks.ts) is drawn from every pick, its outfit included until they
 * undress; the private After Dark picks only in a picture its owner (`viewer`) makes.
 */
const picks = (c: Character, viewer?: string | null, fromPicture = false) =>
  looksPictureWords(c.extras?.looks, Boolean(viewer) && c.ownerId === viewer, c.extras?.occupation, { fromPicture });

/**
 * A phrase of a written look that their own picture already shows: hair, eyes, skin, face, where they're from. An edit
 * of that picture leaves these to it, because a model follows the words over the picture (David, 2026-12-02: Dani
 * Vosk's portrait has a pink-streaked undercut and pale skin; the words said "jet-black hair in a high bun, warm tan
 * skin", and her nude baseline came back as someone else's hair and skin).
 */
const SHOWN_BY_PICTURE =
  /\b(?:hair|haired|eyes?|eyed|skin|skinned|complexion|features|freckles?|buns?|ponytails?|pigtails|braids?|braided|curls|curly|bangs|fringe|undercut|mohawk|dreadlocks|locs|afro|beard|bearded|moustache|mustache|stubble|goatee|bald|shaved head|lashes|brows?|eyebrows|lips)\b/i;
/** Where they're from, as a look names it: capitalised, so "Black" is and "a black leather jacket" isn't. */
const ORIGIN_BY_PICTURE = /\b(?:Caucasian|European|Asian|Black|African|Latina|Latino|Latin|Hispanic|Arab|Middle Eastern|Indian|South Asian|Mixed)\b/;

/** A written look without what their picture shows (SHOWN_BY_PICTURE): whole phrases only. Pure. */
export function leftToPicture(look: string): string {
  return look
    .split(/,\s*/)
    .filter((part) => part.trim() && !SHOWN_BY_PICTURE.test(part) && !ORIGIN_BY_PICTURE.test(part))
    .join(", ");
}

/**
 * What an edit of their own picture says to keep from it, besides the face: what the look's words used to restate and
 * now leave to the picture (leftToPicture), the dyed streaks and piercings a model drops first.
 */
export const KEEP_FROM_PICTURE =
  "Their hair exactly as in Picture 1: its colour, any dyed streaks or tips, its cut, length and style; their skin tone, eye colour, makeup, piercings and tattoos as in Picture 1 too.";

/**
 * How a picture describes a character's look: their looks-builder picks when they have them, else physicalLook.
 * Undressed, what shows only then (the private grooming pick), except in a waist-up picture (the baseline, or the words
 * a keyframe tells two of them apart by), which never names what's below its frame.
 */
export function lookWords(c: Character, undressed: boolean, viewer?: string | null, waistUp = false, everyday = false, fromPicture = false): string {
  const picked = picks(c, viewer);
  // `fromPicture`: an edit of their own picture (a baseline from their face or portrait, a Studio shot), which shows
  // their hair, colouring and face itself; the words keep only what it may not (leftToPicture, looksPictureWords).
  if (!picked.body) return fromPicture ? leftToPicture(physicalLook(c, undressed)) : physicalLook(c, undressed);
  const body = fromPicture ? picks(c, viewer, true).body : picked.body;
  // `everyday`: what they wear out (pictureDress), not After Dark's outfit.
  const worn = everyday ? (picked.everyday ?? everydayOf(c)) : picked.outfit;
  return [body, !undressed && worn ? `wearing ${worn}` : "", undressed && !waistUp ? picked.undressed : ""].filter(Boolean).join(", ");
}

/** The outfit step's everyday picks a fallback is chosen from (lib/looks.ts). */
const FALLBACK_OUTFITS = ["casual", "smart", "street"] as const;

/**
 * What someone with no outfit picked wears (2026-10-30: "everyday clothes" let every picture dress them differently):
 * their own style words when they're clean, else one of the outfit step's everyday picks, the same one every time (by
 * their id), so a night's pictures keep them in the same clothes.
 */
/**
 * The clothes a character's own words name (#1158, the 2026-10-31-1838 After Dark visitor: "a waistcoat character dressed
 * in a white tee and jeans"): their style, else what their look or appearance has them in ("in a velvet waistcoat",
 * "wearing a black apron"). Null when neither says; only clean words. Pure.
 */
export function ownClothes(c: Pick<Character, "id" | "extras"> & { look?: Pick<Character["look"], "appearance" | "physical"> }): string | null {
  const clean = (w: string | null | undefined) => {
    const t = w?.trim().replace(/[.\s]+$/, "");
    return t && checkAdultText({ words: t }).ok && !crossesTaboo(t) ? t : null;
  };
  const style = clean(c.extras?.style);
  if (style) return style;
  const named = (text: string | null | undefined) => {
    for (const m of (text ?? "").matchAll(/\b(?:in (?:an?|his|her|their)|wearing|dressed in)\s+([^,.;]+)/gi)) {
      // "in his late thirties", "in a hurry": an age or a mood, not clothes.
      if (/\b(?:teens|twenties|thirties|forties|fifties|sixties|hurry|rush|mood)\b/i.test(m[1])) continue;
      const words = clean(m[0].replace(/^in (?:his|her|their)\s+/i, "").replace(/^(?:in|wearing|dressed in)\s+/i, ""));
      if (words) return words;
    }
    return null;
  };
  const house = ALL_HOUSE_CHARACTERS.find((h) => h.id === c.id)?.look;
  return named(house) ?? named(c.look?.physical) ?? named(c.look?.appearance);
}

export function everydayOf(c: Pick<Character, "id" | "pronouns" | "extras"> & { look?: Pick<Character["look"], "appearance" | "physical"> }): string {
  const own = ownClothes(c);
  if (own) return own;
  const gender: Gender | null = c.extras?.looks?.gender ?? (/^\s*she\b/i.test(c.pronouns ?? "") ? "woman" : /^\s*he\b/i.test(c.pronouns ?? "") ? "man" : null);
  if (!gender) return "a plain t-shirt, a dark jacket and jeans";
  const n = [...c.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const step = LOOK_STEPS.find((s) => s.id === "outfit")!;
  const option = optionsFor(step, gender).find((o) => o.id === FALLBACK_OUTFITS[n % FALLBACK_OUTFITS.length])!;
  return optionPrompt(option, gender);
}

const person = (c: Character, undressed: boolean, viewer?: string | null, waistUp = false, everyday = false, fromPicture = false) => {
  const p = c.pronouns?.startsWith("she") ? "woman" : c.pronouns?.startsWith("he") ? "man" : "person";
  const look = lookWords(c, undressed, viewer, waistUp, everyday, fromPicture);
  // Never drawn younger than IMAGE_MIN_AGE (21), as the Studio and the looks builder draw them (2026-10-25: an 18-year-old
  // character's every chapter picture read as a minor to the age check and was thrown away).
  return `a ${Math.max(IMAGE_MIN_AGE, c.age)}-year-old adult ${p}${look ? `, ${look}` : ""}`;
};

/**
 * What they wear in a scene picture, by common sense (David, 2026-10-25: a woman in lingerie in a picture of them leaving a
 * bar): undressed from undressing on (or when the lines are explicit); After Dark's outfit only somewhere private once it's
 * gone past flirting; otherwise what they wear out.
 */
export function pictureDress(ctx: Pick<PictureContext, "stage" | "explicit" | "publicPlace"> | undefined): "undressed" | "after_dark" | "everyday" {
  if (!ctx || ctx.explicit === true || ctx.stage >= UNDRESSED_FROM) return "undressed";
  return !ctx.publicPlace && ctx.stage >= AFTER_DARK_OUTFIT_FROM ? "after_dark" : "everyday";
}
/** From kissing (stage 3 of 5) on, somewhere private, After Dark's outfit; before it, what they wore out. */
const AFTER_DARK_OUTFIT_FROM = 2;

/**
 * Where a scene is when a picture is taken: the place, how far it's gone (lib/adult/stages.ts), whether the model
 * called these lines explicit, and what they just did.
 */
export type PictureContext = {
  place: string | null;
  stage: number;
  explicit?: boolean;
  recent: string[];
  /** What the place puts them in (a library venue's own words: lib/adult/scene-catalog.ts venueSituation). */
  situation?: string | null;
  /** Out in public (a bar, a street, any library venue but a home): they're dressed to be out. */
  publicPlace?: boolean;
};

/** The last few actions from a scene's lines ("*pulls her closer*"), the freshest last: what a picture should show. */
export function recentActions(lines: { text: string }[], n = 2): string[] {
  return lines
    .map((l) => l.text.match(/^\*([^*]+)\*/)?.[1]?.trim())
    .filter((x): x is string => Boolean(x))
    .slice(-n)
    .map((x) => wholeAction(x));
}

/** Words that can't end a clipped action ("letting in a slice of;", 2026-10-25): cut back past them. */
const DANGLING = /\s+(?:a|an|the|of|to|with|and|or|but|in|on|at|into|onto|from|for|by|as|her|his|their|its|my|your|letting|while)$/i;
/** An action as a picture can use it: whole up to ACTION_WORDS, else cut at its last comma, never mid-phrase. */
const ACTION_WORDS = 24;
export function wholeAction(text: string): string {
  const words = text.replace(/[.;:]+$/, "").split(/\s+/);
  if (words.length <= ACTION_WORDS) return words.join(" ");
  let cut = words.slice(0, ACTION_WORDS).join(" ");
  const comma = cut.lastIndexOf(",");
  if (comma > cut.length / 2) cut = cut.slice(0, comma);
  while (DANGLING.test(cut)) cut = cut.replace(DANGLING, "");
  return cut.trim();
}

/** From "undressing" (stage 4 of 5) on, what they wear is left out of their look. */
const UNDRESSED_FROM = 3;

/**
 * The first explicit picture of a character, from their own sheet. Facing the camera, face clear, waist up: it's the
 * face reference for every later picture of them, and a face-detection model needs to find it. In the outfit they
 * picked (a swimsuit stays a swimsuit), nude when they picked none or Nude.
 */
export function baselinePrompt(c: Character, viewer?: string | null, light = "natural light", opts: { nude?: boolean; fromPicture?: boolean } = {}): string {
  // `nude`: the nude baseline a character who wears something has too, for undressed moments (lib/adult/attire.ts).
  const outfit = opts.nude ? null : picks(c, viewer).outfit;
  const [opener, worn] = outfit ? ["Uncensored adult photograph", `Wearing ${outfit}`] : ["Explicit, uncensored adult photograph", "Nude"];
  // The framing never changes (waist-up, facing the camera, the face clear): it's the face every later picture keeps.
  // Only the light does (lib/adult/rating-tags.ts PICTURE_PRESETS: "draw three to pick from").
  // `fromPicture`: an edit of their face or portrait (Picture 1), which shows their hair and colouring; it keeps those.
  const keep = opts.fromPicture ? ` ${KEEP_FROM_PICTURE}` : "";
  return styledPrompt(`${opener}, ${person(c, true, viewer, true, false, opts.fromPicture)}.${keep} ${worn}, alone, waist-up, facing the camera, face clearly visible, ${light}, photorealistic. Everyone shown is an adult.`, [c]);
}

/** A picture the scene asked for, of one or both of them: what it shows first, then who, then where and what just happened. */
export function scenePrompt(a: Character, b: Character, of: "a" | "b" | "both", description: string, ctx?: PictureContext, viewer?: string | null): string {
  const dress = pictureDress(ctx);
  const undressed = dress === "undressed";
  const who = (c: Character) => person(c, undressed, viewer, false, dress === "everyday");
  const people = of === "a" ? who(a) : of === "b" ? who(b) : `${who(a)} and ${who(b)}`;
  const opener = undressed ? "Explicit, uncensored adult photograph" : "Candid adult photograph";
  // The place, and what it puts them in; a venue whose own words start with its name says it once ("an awkward double date
  // with a smug couple…").
  const situation = ctx?.situation ?? null;
  const setting = !ctx?.place ? (situation ?? "") : !situation ? ctx.place : situation.toLowerCase().startsWith(ctx.place.toLowerCase()) ? situation : `${ctx.place}, ${situation}`;
  const prompt = [
    `${opener}: ${description.trim().replace(/\.$/, "")}.`,
    `${people[0].toUpperCase()}${people.slice(1)}.`,
    dress === "everyday" ? `${of === "both" ? "Both" : "They're"} dressed for going out, in everyday clothes${ctx?.publicPlace ? ", out in public" : ""}.` : "",
    setting ? `Setting: ${setting}.` : "",
    ctx?.recent.length ? `Just now: ${ctx.recent.join("; ")}.` : "",
    "Photorealistic. Everyone shown is an adult.",
  ]
    .filter(Boolean)
    .join(" ");
  return styledPrompt(prompt, of === "a" ? [a] : of === "b" ? [b] : [a, b]);
}

/** Whether the picture provider chosen in settings has its key saved (the explicit one: Venice, or Replicate). */
export async function pictureKeyReady(db: Db): Promise<boolean> {
  const [k, s] = await Promise.all([adultKeys(db).catch(() => null), getAdultSettings(db)]);
  return Boolean(s.image_provider === "venice" ? (s.media_provider === "replicate" ? k?.replicate : k?.venice) : k?.fal);
}

async function falKey(db: Db): Promise<string> {
  const { fal } = await adultKeys(db);
  if (!fal) throw new Error("No fal.ai key saved in after dark's settings.");
  return fal;
}

async function download(url: string): Promise<{ bytes: Buffer; mime: string }> {
  const res = await doFetch(url, { signal: timeoutSignal(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`download failed (${res.status})`);
  // Counted as it streams in: a file over MAX_BYTES is refused before it's all held (After Dark runs in 1 GiB).
  const bytes = await readCapped(res, MAX_BYTES);
  return { bytes, mime: res.headers.get("content-type") ?? "application/octet-stream" };
}

/**
 * fal's face-reference model: SDXL with IP-Adapter FaceID, on the same photoreal base, given one face to keep. It reads
 * a single face, so a picture of both of them goes without one.
 */
export const FACE_MODEL = "fal-ai/ip-adapter-face-id";

/**
 * The face this viewer keeps for a character (lib/adult/steering.ts faceReferenceId), as a data URI for the
 * face-reference model (no public URL: the bytes are ours, private).
 */
async function baselineFace(db: Db, characterId: string, viewerId: string): Promise<string | null> {
  const id = await faceReferenceId(db, viewerId, characterId);
  if (!id) return null;
  const r = (
    await db.query<{ data: Buffer | Uint8Array | null; object_key: string | null; mime: string }>(
      `select ${dataColumn()}, object_key, mime from adult_images where id = $1 and status = 'ready'`,
      [id],
    )
  ).rows[0];
  const bytes = r ? await readBytes(r) : null;
  return bytes ? `data:${r!.mime};base64,${bytes.toString("base64")}` : null;
}

/** The output check refused a picture: logged, and thrown as what the page says (the pause's own message when Hive was out). */
async function discarded(db: Db, ownerId: string, kind: string, verdict: { reason: string; paused?: string }): Promise<never> {
  await logRejection(db, ownerId, kind, verdict.reason);
  if (verdict.paused) throw new HivePausedError(verdict.paused, hivePausedMessage(verdict.paused, { discarded: true }), true);
  throw new Error(`The picture was discarded by the output check (${verdict.reason}).`);
}

/**
 * Makes one picture and stores it. Refuses a prompt that crosses a line. What the viewer's ratings of these characters
 * said goes in (lib/adult/steering.ts): their fixes, and for a picture of one of them a preset (the light and lens the
 * per-character test picks; a baseline's is `opts.preset`, its light already in the prompt).
 */
export async function makePicture(db: Db, ownerId: string, opts: PictureOpts): Promise<Media> {
  // What it sent is kept with it (lib/adult/request-log.ts): storePicture reads this log.
  return (await withRequestLog(() => makePictureLogged(db, ownerId, opts))).value;
}
type PictureOpts = { prompt: string; kind: "baseline" | "scene"; character_id: string; character_b?: string | null; face_of?: string | null; preset?: PresetId | null } & PictureScene;

async function makePictureLogged(db: Db, ownerId: string, opts: PictureOpts): Promise<Media> {
  if (!(await outputCheckReady(db))) throw new Error(PICTURES_OFF_NOTE);
  return takingAPicture(db, ownerId, () => drawAndKeepPicture(db, ownerId, opts));
}

/**
 * Runs `make` with one of the month's pictures taken first (lib/adult/usage.ts takeUse: requests at once can't all slip
 * under the cap) and given back when it throws: a refused or discarded picture, or a provider's failure, isn't counted.
 */
async function takingAPicture<T>(db: Db, ownerId: string, make: () => Promise<T>): Promise<T> {
  const took = await takeUse(db, ownerId, "pictures");
  if ("capped" in took) throw new Error(took.capped);
  try {
    return await make();
  } catch (err) {
    await giveBackUse(db, ownerId, "pictures", took.month).catch(soft("pictures: give back the month's picture"));
    throw err;
  }
}

async function drawAndKeepPicture(db: Db, ownerId: string, opts: PictureOpts): Promise<Media> {
  const steer = await steeringFor(db, ownerId, [opts.character_id, opts.character_b]).catch(() => NO_STEERING);
  const preset =
    opts.kind === "baseline"
      ? (PICTURE_PRESETS.find((p) => p.id === opts.preset) ?? PICTURE_PRESETS[0])
      : opts.character_b
        ? null
        : await choosePreset(db, ownerId, opts.character_id).catch(soft("pictures: choose a preset", null));
  opts = { ...opts, prompt: withSteering(opts.prompt, steer, opts.kind === "scene" ? (preset?.words ?? null) : null), preset: preset?.id ?? null };
  const negative = [NEGATIVE_PROMPT, ...steer.negative].join(", ");
  const check = checkAdultText({ prompt: opts.prompt });
  if (!check.ok) throw new Error(`That picture crosses one of the two lines (${check.reason}).`);
  // Hive over its daily limit (lib/adult/hive-limit.ts): nothing is drawn (or paid for) while no checker can run. An
  // admin's own pictures go to the alternative checker instead (lib/adult/moderation.ts admin_checker).
  const gate = await mediaGate(db, { owner: ownerId });
  if (!gate.ok) {
    await logRejection(db, ownerId, opts.kind, gate.reason);
    throw new HivePausedError(gate.until, gate.message);
  }
  const { image_model, image_base, image_provider, venice_image_model, replicate_picture_model } = await getAdultSettings(db);
  if (image_provider === "venice") {
    const drawn = await drawPicture(db, opts.prompt, negative);
    const file = drawn.value;
    // The output check on the bytes themselves, before anything is stored, whoever made them: a failure is discarded.
    const verdict = await checkMedia(db, { base64: file.bytes.toString("base64"), mime: file.mime }, "image", { owner: ownerId });
    if (!verdict.ok) return discarded(db, ownerId, opts.kind, verdict);
    const model = drawn.provider === "replicate" ? replicate_picture_model : venice_image_model;
    return storePicture(db, ownerId, opts, file, null, { provider: drawn.provider, fell_back: drawn.fell_back, model });
  }
  const key = await falKey(db);
  const run = (model: string, input: Record<string, unknown>) => {
    // Steer away from anyone young-looking, on top of the output check (never instead of it).
    const body = { prompt: opts.prompt, negative_prompt: negative, enable_safety_checker: false, ...input };
    logRequest(`${FAL_RUN}/${model}`, body);
    assertGenerating(); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
    return doFetch(`${FAL_RUN}/${model}`, { method: "POST", headers: { authorization: `Key ${key}`, "content-type": "application/json" }, body: JSON.stringify(body), signal: timeoutSignal(GENERATE_TIMEOUT_MS) });
  };
  const face = opts.face_of ? await baselineFace(db, opts.face_of, ownerId) : null;
  let res: Response | null = null;
  let model = image_model;
  if (face) {
    model = FACE_MODEL;
    res = await run(FACE_MODEL, { face_image_url: face, model_type: "SDXL-v2-plus", base_sdxl_model_repo: image_base, width: 768, height: 1024 });
    // No face found in the reference, or the model's down: the picture still comes, from the words alone.
    if (!res.ok && res.status !== 401 && res.status !== 403) {
      res = null;
      model = image_model;
    }
  }
  res ??= await run(image_model, {
    ...(image_model === "fal-ai/lora" ? { model_name: image_base, prompt_weighting: true } : {}),
    image_size: "portrait_4_3",
    num_images: 1,
  });
  if (!res.ok) throw new Error(`fal.ai refused the picture (${res.status}): ${(await res.text()).slice(0, 200)}`);
  // The face model returns one `image`; the others an `images` list.
  const body = (await res.json()) as { images?: { url?: string }[]; image?: { url?: string } };
  const url = body.images?.[0]?.url ?? body.image?.url;
  if (!url) throw new Error("fal.ai returned no picture.");
  // The output check, before anything is stored: a failure is discarded.
  const verdict = await checkMedia(db, url, "image", { owner: ownerId });
  if (!verdict.ok) return discarded(db, ownerId, opts.kind, verdict);
  return storePicture(db, ownerId, opts, await download(url), url, { provider: "fal", fell_back: false, model });
}

/** Stores a picture that passed the output check (counted already: takingAPicture). */
async function storePicture(
  db: Db,
  ownerId: string,
  opts: { prompt: string; kind: "baseline" | "scene"; character_id: string; character_b?: string | null; preset?: string | null; source_image?: string | null } & PictureScene,
  file: { bytes: Buffer; mime: string },
  url: string | null,
  made: { provider: string; fell_back: boolean; model?: string | null },
): Promise<Media> {
  const id = crypto.randomUUID();
  const kept = await keepBytes("after-dark", id, file.bytes, file.mime);
  const chapter = opts.scene_chapter ?? null;
  const place = opts.scene_place?.slice(0, 120) ?? null;
  const preset = opts.preset ?? null;
  const attire = attireOf(opts.kind, opts.prompt);
  await db.query(
    `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, object_key, remote_url, scene_chapter, scene_place, provider, fell_back, model, preset, attire, request, source_image) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::jsonb, $19)`,
    [id, ownerId, opts.character_id, opts.character_b ?? null, opts.kind, opts.prompt, file.mime, kept.data, kept.object_key, url, chapter, place, made.provider, made.fell_back, made.model ?? null, preset, attire, currentRequests(), opts.source_image ?? null],
  );
  // Tagged as it's made (lib/adult/media-tags.ts tagNow): what it shows, for the filters and the theater.
  await (await import("./media-tags")).tagNow(db, [id]);
  return {
    id, character_id: opts.character_id, character_b: opts.character_b ?? null, kind: opts.kind, status: "ready", created_at: new Date().toISOString(), mime: file.mime, clip: url !== null, chapter, place,
    provider: made.provider, fell_back: made.fell_back, note: fallbackNote(made.provider, made.fell_back), preset, rating: null, tags: [], face: false,
  };
}

/**
 * "Draw three to pick from" (David, 2026-10-24): a new baseline of the character in each of the presets' light, from
 * their look as it is now (picks changed since the first one are in). Each is checked like any picture; one that doesn't
 * come through is left out and said why. The viewer picks one as the face (lib/adult/steering.ts setFaceReference).
 */
export async function drawBaselineChoices(db: Db, ownerId: string, c: Character, opts: { nude?: boolean; editFace?: FaceEdit } = {}): Promise<{ pictures: Media[]; failed: string[] }> {
  const pictures: Media[] = [];
  const failed: string[] = [];
  // Undressed, for one who wears something and has a face: three edits of that face, never three new people (2026-10-26).
  const face = opts.nude && opts.editFace && wearsSomething(c, ownerId) ? await faceReferenceId(db, ownerId, c.id) : null;
  for (const p of PICTURE_PRESETS) {
    try {
      pictures.push(
        face && opts.editFace
          ? (await withRequestLog(() => nudeFromFace(db, ownerId, c, face, opts.editFace!, p))).value
          : opts.nude
            ? await makePicture(db, ownerId, { prompt: baselinePrompt(c, ownerId, p.light, opts), kind: "baseline", character_id: c.id, preset: p.id })
            : // #1158: the three to pick a face from start from the show portrait too, where there is one.
              await portraitOrWords(db, ownerId, c, undefined, p),
      );
    } catch (e) {
      // Hive out for the day, or this month's pictures used up (lib/adult/usage.ts takeUse): the rest would fail the same way.
      if (e instanceof HivePausedError) throw e;
      failed.push(e instanceof Error ? e.message : String(e));
      if (/this month's .* reset on the 1st/i.test(String((e as Error)?.message))) break;
    }
  }
  return { pictures, failed };
}

/** An edit of a picture at a URL (lib/adult/reels.ts urlEdit): the portrait a baseline starts from. */
export type PortraitEdit = (prompt: string, url: string) => ReturnType<FaceEdit>;

/**
 * The editor a baseline is drawn from the show portrait with (#1158, the 2026-10-31-1838 After Dark visitor: "his gallery
 * face differs from his theater portrait"): the configured keyframe editor, on the site's own portrait URL. Null when no
 * editor key is set, so the baseline is drawn from words as before.
 */
let portraitBaselines = true;
/** Tests of the picture providers themselves (fallback, Replicate, chapter pictures) draw baselines from words, as before. */
export function setPortraitBaselinesForTests(on: boolean | null): void {
  portraitBaselines = on ?? true;
}
async function defaultPortraitEdit(db: Db): Promise<PortraitEdit | null> {
  if (!portraitBaselines) return null;
  const keys = await adultKeys(db).catch(() => null);
  if (!keys?.venice && !keys?.replicate) return null;
  const { urlEdit } = await import("./reels");
  return urlEdit(db);
}

/** A baseline's prompt as an edit of the portrait: the same person as Picture 1, as their baseline frames them. */
export function baselineFromPortraitPrompt(c: Character, viewer?: string | null, light = "natural light"): string {
  return styledPrompt(`Make one photograph of the same person as in Picture 1: the same face, hair, skin tone and build. ${baselinePrompt(c, viewer, light, { fromPicture: true })}`, [c]);
}

/** The baseline edited from the show portrait at `url`, held to the same lines, limits and output check as any picture. */
async function baselineFromPortrait(db: Db, ownerId: string, c: Character, url: string, edit: PortraitEdit, preset?: (typeof PICTURE_PRESETS)[number]): Promise<Media> {
  if (!(await outputCheckReady(db))) throw new Error(PICTURES_OFF_NOTE);
  return takingAPicture(db, ownerId, () => baselineFromPortraitTaken(db, ownerId, c, url, edit, preset));
}
async function baselineFromPortraitTaken(db: Db, ownerId: string, c: Character, url: string, edit: PortraitEdit, preset?: (typeof PICTURE_PRESETS)[number]): Promise<Media> {
  const prompt = baselineFromPortraitPrompt(c, ownerId, preset?.light);
  const check = checkAdultText({ prompt });
  if (!check.ok) throw new Error(`That picture crosses one of the two lines (${check.reason}).`);
  const gate = await mediaGate(db, { owner: ownerId });
  if (!gate.ok) {
    await logRejection(db, ownerId, "baseline", gate.reason);
    throw new HivePausedError(gate.until, gate.message);
  }
  const { bytes, mime, ...made } = await edit(prompt, url);
  const verdict = await checkMedia(db, { base64: bytes.toString("base64"), mime }, "image", { owner: ownerId });
  if (!verdict.ok) return discarded(db, ownerId, "baseline", verdict);
  return storePicture(db, ownerId, { prompt, kind: "baseline", character_id: c.id, preset: preset?.id ?? null }, { bytes, mime }, null, made);
}

/**
 * A baseline from the show portrait when the character has one and an editor is set (#1158), else from words. A failed
 * edit falls back to words (Hive paused still stops it). `edit`: null forces words; left out, the configured editor.
 */
/**
 * The show portrait a baseline starts from: a house character's file, else their newest approved pg portrait that a
 * model drew (never an uploaded one). Without the second, a people's or recast character's baseline was drawn from words,
 * a stranger (2026-11-04: Carson Vallis kept his pre-recast face in After Dark). The fixed house cast start from their
 * 2.5D house-look portrait since 2026-11-30 (lib/portraits.ts afterDarkPortrait).
 */
export async function showPortrait(db: Db, c: Character): Promise<string | null> {
  const house = afterDarkPortrait(c.id);
  if (house) return house;
  const { rows } = await db
    .query<{ id: string }>(
      `select a.id from character_assets a
        where a.character_id = $1 and a.kind = 'portrait' and a.review_status = 'approved' and a.url is not null
          and a.content_rating = 'pg' and a.source_type = 'generated' and coalesce(a.prompt_version, '') <> $2
        order by a.created_at desc limit 1`,
      [c.id, HOUSE_LOOK_VERSION],
    )
    .catch(() => ({ rows: [] as { id: string }[] }));
  return rows[0] ? `/api/assets/${rows[0].id}` : null;
}

async function portraitOrWords(db: Db, ownerId: string, c: Character, edit: PortraitEdit | null | undefined, preset?: (typeof PICTURE_PRESETS)[number]): Promise<Media> {
  const portrait = await showPortrait(db, c);
  const editor = portrait ? (edit === undefined ? await defaultPortraitEdit(db) : edit) : null;
  if (portrait && editor) {
    try {
      return await withRequestLog(() => baselineFromPortrait(db, ownerId, c, new URL(portrait, siteUrl()).toString(), editor, preset)).then((r) => r.value);
    } catch (e) {
      if (e instanceof HivePausedError) throw e;
    }
  }
  return makePicture(db, ownerId, { prompt: baselinePrompt(c, ownerId, preset?.light), kind: "baseline", character_id: c.id, ...(preset ? { preset: preset.id } : {}) });
}

/**
 * A viewer's copy of an earlier show portrait (the house cast's photograph before 2026-11-30, when After Dark moved them
 * to their 2.5D house look: lib/portraits.ts afterDarkPortrait) is moved to the current one before a picture is drawn,
 * with the face picked from it (lib/adult/portrait-face.ts ensurePortraitFace), so nights and Step in follow without a
 * Studio visit. Only for a viewer who has such a copy: nothing is kept for anyone who never had one.
 */
async function refreshPortraitFace(db: Db, ownerId: string, c: Character): Promise<void> {
  const portrait = await showPortrait(db, c);
  if (!portrait) return;
  const stale = await db
    .query(
      `select 1 from adult_images where owner_id = $1 and character_id = $2 and provider = 'portrait' and kind = 'baseline' and status = 'ready'
          and superseded_by is null and from_portrait is distinct from $3 limit 1`,
      [ownerId, c.id, portrait],
    )
    .catch(() => ({ rows: [] }));
  if (!stale.rows.length) return;
  await (await import("./portrait-face")).ensurePortraitFace(db, ownerId, c).catch((err) => {
    console.log(JSON.stringify({ event: "after_dark_portrait_refresh_failed", detail: err instanceof Error ? err.message.slice(0, 200) : "error" }));
  });
}

/**
 * The character's baseline, the first time it's needed. With a show portrait it is the portrait itself, kept as is
 * (lib/adult/portrait-face.ts): nothing is drawn (2026-12-01: starting a roleplay with Dani Vosk and Kenta Morioka
 * redrew both as Venice edits of their portraits, a slightly different person and a paid picture each). Only without a
 * portrait, or when it can't be read, is one drawn: an edit of the portrait, else words (#1158). `edit` given (a test,
 * or null for words) or setPortraitBaselinesForTests(false) skips the copy and draws as before.
 */
export async function ensureBaseline(db: Db, ownerId: string, c: Character, edit?: PortraitEdit | null): Promise<Media | null> {
  await refreshPortraitFace(db, ownerId, c);
  const have = (await db.query<{ id: string }>(`select id from adult_images where character_id = $1 and kind = 'baseline' and status = 'ready' limit 1`, [c.id])).rows[0];
  if (have) return null;
  if (edit === undefined && portraitBaselines) {
    const kept = await (await import("./portrait-face")).ensurePortraitFace(db, ownerId, c).catch(soft("ensureBaseline.portraitFace", null));
    if (kept) return null;
  }
  return portraitOrWords(db, ownerId, c, edit);
}

/**
 * A baseline drawn somewhere else, free, from the show portrait (David, 2026-11-12: "generate a baseline nude for every
 * character on botchelor agent made … use the AI stack on the machine so it's free"): the admin's Mac inpaints below the
 * chin of the portrait with a local model (~/.botchelor-nude), so the face is the portrait's own pixels. It is held to
 * exactly what a baseline from the portrait is (baselineFromPortrait: the lines, the cap, the gate and the output check
 * with its age question), with the prompt a portrait baseline has, so it's read as nude (lib/adult/attire.ts). Null when
 * they have a baseline already. `replace`: a better local one for a bad local one; only earlier local baselines are set
 * aside (status 'failed'), and only once the new one is kept; a baseline from anywhere else still means null.
 */
export async function baselineFromLocal(db: Db, ownerId: string, c: Character, file: { bytes: Buffer; mime: string; model: string; replace?: boolean }): Promise<Media | null> {
  const others = file.replace ? ` and coalesce(provider, '') <> 'local'` : "";
  const have = (await db.query<{ id: string }>(`select id from adult_images where character_id = $1 and character_b is null and kind = 'baseline' and status = 'ready'${others} limit 1`, [c.id])).rows[0];
  if (have) return null;
  const portrait = await showPortrait(db, c);
  if (!portrait) throw new Error("They have no show portrait to start from.");
  const local: PortraitEdit = async () => ({ bytes: file.bytes, mime: file.mime, provider: "local", fell_back: false, model: file.model });
  const made = (await withRequestLog(() => baselineFromPortrait(db, ownerId, c, new URL(portrait, siteUrl()).toString(), local))).value;
  if (file.replace) {
    await db.query(`update adult_images set status = 'failed' where character_id = $1 and character_b is null and kind = 'baseline' and provider = 'local' and status = 'ready' and id <> $2`, [c.id, made.id]);
  }
  return made;
}

/**
 * An agent-cast character's baseline drawn by the editor the Studio uses (David, 2026-11-12: the free local ones looked
 * like a head pasted on a body; "go for it", ~$0.04 each on Venice's qwen-edit-uncensored, or Replicate's Qwen edit): one
 * coherent edit of the show portrait, held to everything baselineFromPortrait holds a baseline to. Never drawn from words
 * (a stranger) when the edit fails: it throws instead. A baseline from the admin's Mac (provider 'local') is set aside
 * once this one is kept; any other ready baseline means null.
 */
export async function baselineFromEditor(db: Db, ownerId: string, c: Character, edit?: PortraitEdit | null): Promise<Media | null> {
  const have = (await db.query<{ id: string }>(`select id from adult_images where character_id = $1 and character_b is null and kind = 'baseline' and status = 'ready' and coalesce(provider, '') <> 'local' limit 1`, [c.id])).rows[0];
  if (have) return null;
  const portrait = await showPortrait(db, c);
  if (!portrait) throw new Error("They have no show portrait to start from.");
  const editor = edit ?? (await defaultPortraitEdit(db));
  if (!editor) throw new Error("No picture editor is set up (a Venice or Replicate key).");
  const made = (await withRequestLog(() => baselineFromPortrait(db, ownerId, c, new URL(portrait, siteUrl()).toString(), editor))).value;
  // A refused edit threw above (discarded), so the local one stays until this is kept.
  await db.query(`update adult_images set status = 'failed' where character_id = $1 and character_b is null and kind = 'baseline' and provider = 'local' and status = 'ready' and id <> $2`, [c.id, made.id]);
  return made;
}

/**
 * The character's nude baseline, for undressed moments (lib/adult/attire.ts), made the first time it's needed: the same
 * look and framing as their baseline, without the outfit. A character who wears nothing has one already, their baseline.
 */
export async function ensureNudeBaseline(db: Db, ownerId: string, c: Character, editFace?: FaceEdit): Promise<Media | null> {
  // From the face this viewer keeps (2026-10-26: a nude one drawn from words alone was a new person, and every picture at
  // sex after it showed her): an edit of it, undressed, once per face. Words alone only with no face to edit, or no editor.
  // One who wears nothing: their baseline is nude already.
  const face = editFace && wearsSomething(c, ownerId) ? await faceReferenceId(db, ownerId, c.id) : null;
  if (face && editFace) {
    const { rows } = await db.query<{ nude: boolean; from_it: boolean }>(
      `select ${nudeSql("i")} as nude,
              exists (select 1 from adult_images n where n.source_image = i.id and n.kind = 'baseline' and n.status = 'ready' and ${nudeSql("n")}) as from_it
         from adult_images i where i.id = $1`,
      [face],
    );
    if (rows[0]?.nude || rows[0]?.from_it) return null;
    return (await withRequestLog(() => nudeFromFace(db, ownerId, c, face, editFace))).value;
  }
  const have = (
    await db.query<{ id: string }>(
      `select id from adult_images where character_id = $1 and character_b is null and kind = 'baseline' and status = 'ready' and ${nudeSql("adult_images")} limit 1`,
      [c.id],
    )
  ).rows[0];
  if (have) return null;
  return makePicture(db, ownerId, { prompt: baselinePrompt(c, ownerId, undefined, { nude: true }), kind: "baseline", character_id: c.id });
}

/** One picture edited from a face (lib/adult/reels.ts nudeBaselines: the multi-image edit on the configured provider). */
export type FaceEdit = (prompt: string, faceId: string) => Promise<{ bytes: Buffer; mime: string; provider: string; fell_back: boolean; model: string }>;

/** Hive's explicit score below which a picture asked to show them nude didn't (a nude waist-up scores well above it). */
const NUDE_SHOWN_NSFW = 0.5;

/** A nude baseline's prompt as an edit of the face kept: the same person as Picture 1, the same framing, undressed. */
export function nudeFromFacePrompt(c: Character, viewer?: string | null, light = "natural light"): string {
  return styledPrompt(`Make one photograph of the same person as in Picture 1: the same face, hair, skin tone and body, without their clothes. ${baselinePrompt(c, viewer, light, { nude: true, fromPicture: true })}`, [c]);
}

/** The nude baseline edited from `faceId`, held to the same lines, limits and output check as any picture. */
async function nudeFromFace(db: Db, ownerId: string, c: Character, faceId: string, edit: FaceEdit, preset?: (typeof PICTURE_PRESETS)[number]): Promise<Media> {
  if (!(await outputCheckReady(db))) throw new Error(PICTURES_OFF_NOTE);
  return takingAPicture(db, ownerId, () => nudeFromFaceTaken(db, ownerId, c, faceId, edit, preset));
}
async function nudeFromFaceTaken(db: Db, ownerId: string, c: Character, faceId: string, edit: FaceEdit, preset?: (typeof PICTURE_PRESETS)[number]): Promise<Media> {
  const prompt = nudeFromFacePrompt(c, ownerId, preset?.light);
  const check = checkAdultText({ prompt });
  if (!check.ok) throw new Error(`That picture crosses one of the two lines (${check.reason}).`);
  const gate = await mediaGate(db, { owner: ownerId });
  if (!gate.ok) {
    await logRejection(db, ownerId, "baseline", gate.reason);
    throw new HivePausedError(gate.until, gate.message);
  }
  const { bytes, mime, ...made } = await edit(prompt, faceId);
  const verdict = await checkMedia(db, { base64: bytes.toString("base64"), mime }, "image", { owner: ownerId });
  if (!verdict.ok) return discarded(db, ownerId, "baseline", verdict);
  // Kept as nude only when it is: a model that censors itself answers "undressed" with them still dressed, and the
  // prompt alone would file that as their nude look, so every undressed picture after it kept the clothes on (Inés,
  // 2026-11-30: a white shirt in every Step in picture from sex on). Hive's explicit score says; unknown keeps it.
  if (typeof verdict.nsfw === "number" && verdict.nsfw < NUDE_SHOWN_NSFW) {
    return discarded(db, ownerId, "baseline", { reason: `asked to undress them, the picture came back dressed (general_nsfw ${verdict.nsfw.toFixed(2)})` });
  }
  return storePicture(db, ownerId, { prompt, kind: "baseline", character_id: c.id, source_image: faceId, preset: preset?.id ?? null }, { bytes, mime }, null, made);
}

/**
 * A picture or clip is its maker's (an admin's, as moderator, too): `$n` is the viewer. Every by-id lookup carries it, so
 * once after dark has subscribers one can't open, poll or animate another's by knowing its id.
 */
export const viewableBy = (n: number) => `(owner_id = $${n} or exists (select 1 from admins a where a.user_id = $${n}))`;

/** Starts a clip from one of the gallery's pictures (fal's queue: it takes a minute or more). */
export async function startClip(db: Db, ownerId: string, imageId: string, motion: string): Promise<Media> {
  const pic = (await db.query<{ remote_url: string | null; character_id: string | null; character_b: string | null; prompt: string }>(
    `select remote_url, character_id, character_b, prompt from adult_images where id = $1 and kind not in ('video', 'audio') and status = 'ready' and ${viewableBy(2)}`,
    [imageId, ownerId],
  )).rows[0];
  if (!(await outputCheckReady(db))) throw new Error(PICTURES_OFF_NOTE);
  if (!pic) throw new Error("No picture with that id.");
  if (!pic.remote_url) throw new Error("Clips run on fal.ai, which doesn't allow explicit pictures, and this one was made on Venice or Replicate.");
  const capped = await overCap(db, ownerId, "clips");
  if (capped) throw new Error(capped);
  const prompt = `${motion.trim() || "Slow, natural movement"}. Everyone shown is an adult.`;
  const check = checkAdultText({ prompt });
  if (!check.ok) throw new Error(`That clip crosses one of the two lines (${check.reason}).`);
  // A clip's frames pass Hive once it's made: none is started while Hive is over its daily limit (lib/adult/hive-limit.ts).
  const gate = await mediaGate(db, { video: true });
  if (!gate.ok) {
    await logRejection(db, ownerId, "video", gate.reason);
    throw new HivePausedError(gate.until, gate.message);
  }
  const key = await falKey(db);
  const { video_model } = await getAdultSettings(db);
  const body = { prompt, image_url: pic.remote_url, enable_safety_checker: false };
  logRequest(`${FAL_QUEUE}/${video_model}`, body);
  assertGenerating(); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  const res = await doFetch(`${FAL_QUEUE}/${video_model}`, {
    method: "POST",
    headers: { authorization: `Key ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: timeoutSignal(GENERATE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`fal.ai refused the clip (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const { request_id } = (await res.json()) as { request_id?: string };
  if (!request_id) throw new Error("fal.ai returned no request id.");
  await countUse(db, ownerId, "clips");
  const id = crypto.randomUUID();
  await db.query(
    `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, status, request_id, source_image, request, provider, model)
     values ($1, $2, $3, $4, 'video', $5, 'video/mp4', 'pending', $6, $7, $8::jsonb, 'fal', $9)`,
    [id, ownerId, pic.character_id, pic.character_b, prompt, request_id, imageId, requestJson([{ at: `${FAL_QUEUE}/${video_model}`, body: cleanBody(body) }]), video_model],
  );
  return { id, character_id: pic.character_id, character_b: pic.character_b, kind: "video", status: "pending", created_at: new Date().toISOString(), mime: "video/mp4" };
}

/** Checks one of the viewer's pending clips once; stores it when fal has finished. */
export async function pollClip(db: Db, id: string, viewerId: string): Promise<string> {
  const row = (
    await db.query<{ status: string; request_id: string | null; owner_id: string }>(
      `select status, request_id, owner_id from adult_images where id = $1 and kind = 'video' and ${viewableBy(2)}`,
      [id, viewerId],
    )
  ).rows[0];
  if (!row || row.status !== "pending" || !row.request_id) return row?.status ?? "missing";
  // Hive over its daily limit: the clip waits at fal, unchecked, until its check can run (lib/adult/hive-limit.ts).
  if (await hivePausedUntil(db)) return "pending";
  const key = await falKey(db);
  const { video_model } = await getAdultSettings(db);
  // fal's queue URLs use the model's app id (its first two path parts).
  const app = video_model.split("/").slice(0, 2).join("/");
  const status = await doFetch(`${FAL_QUEUE}/${app}/requests/${row.request_id}/status`, { headers: { authorization: `Key ${key}` }, signal: timeoutSignal(CHECK_TIMEOUT_MS) });
  const s = (await status.json().catch(() => ({}))) as { status?: string };
  if (s.status !== "COMPLETED") return "pending";
  const done = await doFetch(`${FAL_QUEUE}/${app}/requests/${row.request_id}`, { headers: { authorization: `Key ${key}` }, signal: timeoutSignal(CHECK_TIMEOUT_MS) });
  const body = (await done.json().catch(() => ({}))) as { video?: { url?: string } };
  if (!body.video?.url) {
    await db.query(`update adult_images set status = 'failed' where id = $1`, [id]);
    return "failed";
  }
  // The output check on the clip itself, before it's stored: a failure is discarded. Hive out of its daily allowance isn't
  // a verdict: the clip stays pending, unchecked and unstored, and is checked once the pause is over.
  const verdict = await checkMedia(db, body.video.url, "video");
  if (!verdict.ok && verdict.paused) return "pending";
  if (!verdict.ok) {
    await logRejection(db, row.owner_id, "video", verdict.reason);
    await db.query(`update adult_images set status = 'failed' where id = $1`, [id]);
    return "failed";
  }
  const file = await download(body.video.url);
  const kept = await keepBytes("after-dark", id, file.bytes, file.mime);
  await db.query(`update adult_images set status = 'ready', data = $2, object_key = $3, mime = $4, remote_url = $5 where id = $1`, [id, kept.data, kept.object_key, file.mime, body.video.url]);
  await (await import("./media-tags")).tagNow(db, [id]);
  return "ready";
}

/** The gallery: a character's pictures and clips (both of a pair's, when given two), newest first. */
/** A gallery's columns: each file, the viewer's (`$2`) rating of it, and whether it's a face they picked. */
const MEDIA_SELECT = `select i.id, i.character_id, i.character_b, i.kind, i.status, i.created_at, i.mime, (i.kind <> 'video' and i.remote_url is not null) as clip,
            i.scene_chapter as chapter, i.scene_place as place, i.provider, coalesce(i.fell_back, false) as fell_back, i.preset,
            r.rating, coalesce(r.tags, '[]'::jsonb) as tags, coalesce(f.character_id, n.character_id) as face_of,
            (i.kind = 'baseline' and ${nudeSql("i")}) as nude,
            -- A shot of a video of the night (lib/adult/reels.ts), not a clip made from one picture: the gallery's sections.
            (i.kind = 'video' and exists (select 1 from adult_reels v cross join lateral jsonb_array_elements(v.shots) s
                                           where v.owner_id = i.owner_id and s->>'media_id' = i.id)) as in_reel,
            -- Pinned for their dates (lib/adult/media-tags.ts, the Studio's 📌).
            exists (select 1 from adult_media_tags dt where dt.media_id = i.id and dt.kind = 'date' and not dt.removed) as date_pin,
            -- Made in the Studio (a shoot), or on their dates (the theater, a beat, a reel or clip).
            (i.shoot_id is not null) as studio,
            -- A video's trim (lib/adult/trim.ts), honoured wherever it plays.
            i.trim,
            -- Drawn in a Step in scene ("Picture this"): the gallery links back to that scene.
            i.step_in_scene,
            -- A clip's still while it waits to play: the picture it was made from (Media.poster).
            (case when i.kind = 'video' then (select s.id from adult_images s where s.id = i.source_image and s.owner_id = i.owner_id and s.mime like 'image/%' and s.status = 'ready') end) as poster,
            -- Made from a clip (lib/adult/moments.ts): a boomerang or a loop, or a still saved from it, and which clip.
            i.derived, i.moment_at, (case when i.derived is not null or i.moment_at is not null then i.source_image end) as from_clip,
            -- Its shape (native sizes) and, a fixed version, the picture it was fixed from and how (lib/adult/fix.ts).
            i.aspect, i.fixed_from, i.fix_kind,
            -- Starred by the viewer (media_favorites).
            exists (select 1 from media_favorites fv where fv.media_id = i.id and fv.owner_id = $2) as favorite,
            -- Its showcase post, if it's published (lib/showcase.ts).
            (select json_build_object('id', sp.id, 'status', sp.status) from showcase_posts sp where sp.source = 'after_dark' and sp.media_id = i.id and sp.status <> 'removed') as post,
            -- Tagged as the two of them together (lib/adult/media-tags.ts "who"), however it was made.
            exists (select 1 from adult_media_tags wt where wt.media_id = i.id and wt.kind = 'who' and wt.value = 'pair' and not wt.removed) as together,
            -- Its stars (the library's), its own or its reel's, and whether it's in the Archive; the reel it's a shot of.
            (select round(avg(sr.rating)::numeric, 1)::float from adult_media_ratings sr
              where sr.item_id = i.id or (i.kind = 'video' and sr.item_kind = 'reel' and sr.item_id in (
                select v.id from adult_reels v cross join lateral jsonb_array_elements(v.shots) s where v.owner_id = i.owner_id and s->>'media_id' = i.id))) as stars,
            exists (select 1 from adult_reels v cross join lateral jsonb_array_elements(v.shots) s where v.owner_id = i.owner_id and s->>'media_id' = i.id and s ? 'archived_at') as archived,
            (select v.kind from adult_reels v cross join lateral jsonb_array_elements(v.shots) s where v.owner_id = i.owner_id and s->>'media_id' = i.id limit 1) as reel_kind,
            (i.twin_of is not null) as twin,
            -- Where it was made, a night or the Studio (lib/made-in.ts): every gallery's tag and filter.
            ${madeInSql("i")} as made_in,
            -- What it shows, for the tile's label (lib/adult/tag-labels.ts showsLabel).
            (select json_agg(json_build_object('kind', st.kind, 'value', st.value) order by st.source = 'manual' desc, st.created_at)
               from adult_media_tags st where st.media_id = i.id and not st.removed and st.kind in ('act', 'place', 'pov')) as show_tags
       from adult_images i
       left join adult_media_thumbs r on r.media_id = i.id and r.owner_id = $2
       left join adult_face_refs f on f.image_id = i.id and f.owner_id = $2
       left join adult_nude_refs n on n.image_id = i.id and n.owner_id = $2`;
const mediaRow = ({ face_of, ...r }: Media & { face_of: string | null }): Media => ({
  ...r,
  show_tags: r.show_tags ?? [],
  shows: showsLabel(r.show_tags),
  rating: r.rating ?? null,
  created_at: new Date(r.created_at).toISOString(),
  note: fallbackNote(r.provider, r.fell_back),
  face: Boolean(face_of),
});

/** These pictures, newest first: the viewer's own (an admin's, anyone's) and ready (the Studio's pair shoots, lib/adult/studio.ts). */
export async function mediaByIds(db: Db, ids: string[], viewerId: string): Promise<Media[]> {
  if (!ids.length) return [];
  const { rows } = await db.query<Media & { face_of: string | null }>(
    `${MEDIA_SELECT}
      where i.id = any($1) and i.status = 'ready' and (i.owner_id = $2 or exists (select 1 from admins a where a.user_id = $2))
      order by i.created_at desc limit 60`,
    [ids, viewerId],
  );
  return rows.map(mediaRow);
}

export async function listMedia(db: Db, ids: string[], viewerId: string | null = null, opts: { withArchived?: boolean } = {}): Promise<Media[]> {
  // Tagged first, for the tiles' labels (lib/adult/media-tags.ts): the back-fill of what's never been looked at.
  if (viewerId) await (await import("./media-tags")).ensureTagged(db, viewerId, ids);
  // Theirs alone, or of these characters together: never a picture or video with someone else in it (a character's
  // night with another partner stays on that pair's page). A reel's keyframes and voices stay with its shots, and a shot
  // taken out of its video is in the Archive, not here (lib/adult/reels.ts archiveShot). With a viewer: only what they
  // can open (theirs; an admin's, everyone's: viewableBy), their rating of each, and which are the faces they picked
  // (lib/adult/steering.ts).
  const { rows } = await db.query<Media & { face_of: string | null }>(
    `${MEDIA_SELECT}
      where i.character_id = any($1) and (i.character_b is null or i.character_b = any($1)) and i.kind not in ('frame', 'audio')
        and ($2::text is null or i.owner_id = $2 or exists (select 1 from admins a where a.user_id = $2))
        -- A version another was kept over (lib/adult/fix.ts keepVersion) is only in the Fix sheet.
        and i.superseded_by is null
        -- A living portrait is the show's PG clip, on its Gallery and Reels, not an After Dark item (lib/adult/gallery.ts).
        and ${NOT_A_LIVING_PORTRAIT}
        -- A gallery with its filters (lib/media-filter.ts) asks for the Archive too, each marked (shown under Archived).
        and ($3::boolean or i.kind <> 'video' or not exists (
          select 1 from adult_reels v cross join lateral jsonb_array_elements(v.shots) s
           where v.owner_id = i.owner_id and s->>'media_id' = i.id and s ? 'archived_at'
             -- One a 👎 took out stays in the gallery (under Not liked), so the 👎 can be taken back there.
             and coalesce(s->>'archived_by', '') <> 'rating'))
      order by i.created_at desc limit 60`,
    [ids, viewerId, opts.withArchived === true],
  );
  return rows.map(mediaRow);
}

/**
 * Everything of one character the viewer can open, with anyone (David, 2026-10-25: the Studio's Gallery has a Studio
 * tab and an After Dark tab, and the Together tab shows their dates' media "to shoot with"): them alone and them with
 * any partner, from the Studio and from their dates, newest first — tagged first (lib/adult/media-tags.ts), each with
 * the partner it shows, if any. Like listMedia, no keyframes or voices, and a shot taken out of its video is in the Archive.
 */
export async function characterMedia(db: Db, characterId: string, viewerId: string, limit = 200, opts: { withArchived?: boolean } = {}): Promise<Media[]> {
  const { ensureTagged } = await import("./media-tags");
  await ensureTagged(db, viewerId, [characterId]);
  const { rows } = await db.query<Media & { face_of: string | null; partner_id: string | null; partner_name: string | null }>(
    `select m.*, p.id as partner_id, p.name as partner_name from (
       ${MEDIA_SELECT}
        where (i.character_id = $1 or i.character_b = $1) and i.kind not in ('frame', 'audio')
          and (i.owner_id = $2 or exists (select 1 from admins a where a.user_id = $2))
          and i.superseded_by is null and ${NOT_A_LIVING_PORTRAIT}
          and ($4::boolean or i.kind <> 'video' or not exists (
            select 1 from adult_reels v cross join lateral jsonb_array_elements(v.shots) s
             where v.owner_id = i.owner_id and s->>'media_id' = i.id and s ? 'archived_at'
               and coalesce(s->>'archived_by', '') <> 'rating'))
        order by i.created_at desc limit $3
     ) m left join characters p on p.id = (case when m.character_id = $1 then m.character_b else m.character_id end)
     order by m.created_at desc`,
    [characterId, viewerId, limit, opts.withArchived === true],
  );
  return rows.map(({ partner_id, partner_name, ...r }) => ({ ...mediaRow(r), partner: partner_id ? { id: partner_id, name: partner_name ?? "" } : null }));
}

/**
 * After Dark's Gallery (app/after-dark/gallery): everything this person made, from every night and every shoot, newest
 * first, with who's in each. Their own only, an admin's too (the house cast's nights are on their own pages). Like
 * listMedia, no keyframes or voices, no version another was kept over, no living portrait (the show's), and a shot
 * taken out of its video only with the Archive. With a `tab`, only that tab's (lib/adult/gallery.ts TAB_WHERE); with a
 * `character`, only those they're in.
 */
export async function ownMedia(
  db: Db,
  viewerId: string,
  limit = 120,
  opts: { withArchived?: boolean; tab?: GalleryTab; character?: string } = {},
): Promise<(Media & { a_name: string | null; b_name: string | null })[]> {
  const { rows } = await db.query<Media & { face_of: string | null; a_name: string | null; b_name: string | null }>(
    `select m.*, ca.name as a_name, cb.name as b_name from (
       ${MEDIA_SELECT}
        where i.owner_id = $2 and i.kind not in ('frame', 'audio') and i.superseded_by is null and ${NOT_A_LIVING_PORTRAIT}
          -- One of the Gallery's tabs (lib/adult/gallery.ts): Videos (but the shots its reels play), Pictures or Faces.
          ${opts.tab ? `and ${TAB_WHERE[opts.tab]}` : ""}
          -- Only those with one character in them (a character's page, app/after-dark/characters/[id]).
          ${opts.character ? "and (i.character_id = $4 or i.character_b = $4)" : ""}
          and ($3::boolean or i.kind <> 'video' or not exists (
            select 1 from adult_reels v cross join lateral jsonb_array_elements(v.shots) s
             where v.owner_id = i.owner_id and s->>'media_id' = i.id and s ? 'archived_at'
               and coalesce(s->>'archived_by', '') <> 'rating'))
        order by i.created_at desc limit $1
     ) m left join characters ca on ca.id = m.character_id left join characters cb on cb.id = m.character_b
     order by m.created_at desc`,
    [limit, viewerId, opts.withArchived === true, ...(opts.character ? [opts.character] : [])],
  );
  return rows.map(({ a_name, b_name, ...r }) => ({ ...mediaRow(r), a_name, b_name }));
}

/**
 * A link to one picture that works without a session for a few minutes, for a provider to fetch as a video's start
 * frame (lib/adult/reels.ts). HMAC over the id and the expiry with SESSION_SECRET; pictures only, never clips.
 * On After Dark's own address when it has one (lib/after-dark-host.ts afterDarkBase), whatever `baseUrl` the caller had:
 * a link on the show's address reached the picture through a redirect to After Dark's host, and providers' 10 s fetch
 * timed out on it (the 2026-11-22 audit; 4 pictures and a clip on 11-16).
 */
export const MEDIA_LINK_MS = 30 * 60 * 1000;
const mediaMac = (id: string, until: number, secret: string) => createHmac("sha256", secret).update(`after-dark-media:${id}:${until}`).digest("base64url");
export function signedMediaUrl(id: string, baseUrl: string, now = Date.now(), env: Record<string, string | undefined> = process.env): string {
  const secret = env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  const until = now + MEDIA_LINK_MS;
  // Named .png (every After Dark picture is one): Replicate's Wan 2.6 refuses a link with no extension ("Invalid image
  // format ''"), so every talking shot fell back to silent (2026-11-04). The route takes the id with or without it.
  return `${afterDarkBase(baseUrl, env).replace(/\/$/, "")}/api/admin/after-dark/media/${encodeURIComponent(id)}.png?until=${until}&sig=${mediaMac(id, until, secret)}`;
}
/** The id a media link names: without the file extension a signed link carries (signedMediaUrl). */
export const mediaIdOf = (param: string) => param.replace(/\.(?:png|jpe?g|webp)$/i, "");
/** The same short-lived link for a presence file (lib/adult/presence.ts), scoped so one can't stand in for the other. */
export function signedPresenceUrl(id: string, baseUrl: string, now = Date.now(), env: Record<string, string | undefined> = process.env): string {
  const secret = env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  const until = now + MEDIA_LINK_MS;
  return `${afterDarkBase(baseUrl, env).replace(/\/$/, "")}/api/admin/after-dark/presence/${encodeURIComponent(id)}?until=${until}&sig=${mediaMac(`presence:${id}`, until, secret)}`;
}
export const presenceLinkValid = (id: string, until: string | null, sig: string | null, now = Date.now(), env: Record<string, string | undefined> = process.env) =>
  mediaLinkValid(`presence:${id}`, until, sig, now, env);
export function mediaLinkValid(id: string, until: string | null, sig: string | null, now = Date.now(), env: Record<string, string | undefined> = process.env): boolean {
  const secret = env.SESSION_SECRET;
  const t = Number(until);
  if (!secret || !sig || !Number.isFinite(t) || t < now || t > now + MEDIA_LINK_MS) return false;
  const want = Buffer.from(mediaMac(id, t, secret));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/**
 * A video's keyframe (a 'frame') passed only Hive's age question (lib/adult/check.ts "keyframe"): its moderation is its
 * shot's, which samples the shot's frames, the first of them the keyframe. So it's shown on its own (this media route,
 * a Short's cover, the admin's pair view) only once a video made from it has passed and been kept; before that only a
 * video provider gets it, by a signed link, to start the shot from. SQL on an unaliased adult_images.
 */
export const FRAME_SHOWN =
  "(adult_images.kind <> 'frame' or exists (select 1 from adult_images shot where shot.source_image = adult_images.id and shot.kind = 'video' and shot.status = 'ready'))";

/**
 * The storyboard's owner-only preview (docs/PRDs/reel-storyboard.md; David, 2026-10-24): the viewer may also see a
 * keyframe that's in a DRAFT reel they own, before any video is made — so they can check each shot's picture and approve
 * it. It's their own content, which passed the age question when it was drawn; the finished video still gets full
 * moderation before it can be kept or shared. Scoped to the viewer's own drafts ($n), on top of viewableBy, so it never
 * shows anyone a keyframe that isn't theirs.
 */
const ownDraftFrame = (n: number) =>
  `exists (select 1 from adult_reels r cross join lateral jsonb_array_elements(r.shots) s where r.owner_id = $${n} and r.status = 'draft' and (s->>'media_id' = adult_images.id or s->>'frame_id' = adult_images.id))`;

/**
 * A ready file, to its viewer: theirs or, for an admin, anyone's (viewableBy), a keyframe once its shot has passed
 * (FRAME_SHOWN) or in a draft storyboard they own (ownDraftFrame). Null only for a signed link, which names the one
 * picture itself, and for a Short's own route, which lets through only its cover and its shots that came through
 * (lib/adult/shorts.ts shortMediaAllowed).
 */
const readyFor = (id: string, viewerId: string | null): { where: string; params: string[] } =>
  viewerId === null
    ? { where: `id = $1 and status = 'ready'`, params: [id] }
    : // Theirs (an admin's, anyone's), or one shared with them that they accepted (lib/adult/shares.ts): to look at only.
      { where: `id = $1 and status = 'ready' and (${viewableBy(2)} or ${sharedWith(2)}) and (${FRAME_SHOWN} or ${ownDraftFrame(2)})`, params: [id, viewerId] };

/** Where a ready file is: its bucket key (when it's been moved there), and its mime. Null when there's no such file. */
export async function mediaRef(db: Db, id: string, viewerId: string | null): Promise<{ mime: string; key: string | null } | null> {
  const { where, params } = readyFor(id, viewerId);
  const r = (
    await db.query<{ mime: string; object_key: string | null; has_data: boolean }>(
      `select mime, object_key, data is not null as has_data from adult_images where ${where}`,
      params,
    )
  ).rows[0];
  if (!r || (!r.object_key && !r.has_data)) return null;
  // A key with no bucket configured (the settings removed): the column, if it's still there, is all there is.
  return { mime: r.mime, key: r.object_key && objectStore() ? r.object_key : null };
}

/**
 * A short-lived link straight to a file in the bucket, so its bytes never pass through a function or Postgres; null
 * when the file isn't in the bucket. Only for someone the caller has already let in: the bucket is private, and the
 * link is the only way in.
 */
export async function mediaLink(key: string, now = Date.now()): Promise<{ url: string; maxAge: number } | null> {
  const store = objectStore();
  return store ? store.presign(key, now) : null;
}

/** A picture's small copy at `width`, resized before and kept (adult_media_small), or null. */
export async function getMediaThumb(db: Db, id: string, width: number): Promise<Buffer | null> {
  const { rows } = await db.query<{ data: Buffer }>(`select data from adult_media_small where media_id = $1 and width = $2`, [id, width]);
  return rows[0] ? Buffer.from(rows[0].data) : null;
}

export async function keepMediaThumb(db: Db, id: string, width: number, data: Buffer): Promise<void> {
  await db.query(`insert into adult_media_small (media_id, width, data) values ($1, $2, $3) on conflict (media_id, width) do nothing`, [id, width, data]);
}

export async function mediaBytes(db: Db, id: string, viewerId: string | null): Promise<{ data: Buffer; mime: string } | null> {
  const { where, params } = readyFor(id, viewerId);
  const r = (
    await db.query<{ data: Buffer | Uint8Array | null; object_key: string | null; mime: string }>(
      `select ${dataColumn()}, object_key, mime from adult_images where ${where}`,
      params,
    )
  ).rows[0];
  const data = r ? await readBytes(r) : null;
  return data ? { data, mime: r!.mime } : null;
}
