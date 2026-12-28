/**
 * The curated, human-reviewed first-party art: the house-cast portraits and venue backdrops committed to
 * `public/cast/*.webp` in PR #25 ("25 images, reviewed"). These are vetted assets in version control, so
 * they render directly from `/cast/...` — no per-render database read.
 *
 * The `character_assets` provenance ledger (`lib/assets.ts`) stays the approval gate for any DYNAMIC or
 * user-supplied image: nothing generated or uploaded reaches a page without a human approving it there.
 * This module is only for the fixed house cast and the venue library, which are reviewed by definition.
 *
 * Client-safe: pure constants and functions, no server imports, so `app/Avatar.tsx` can use it on both the
 * server and the client, and a visitor's own OC (not in these sets) simply keeps its gradient avatar.
 */
import { artStyleOf, type ArtStyle } from "./art-style";
import { placeParts, type PlaceId } from "./venues";

/**
 * v5 (PRD styles-and-storylines phase 3): the house look, every house character redrawn in 2.5D from their own portrait
 * (look A of the pilot, drawn free on the Workers AI Worker, David's pick). Before it, v3 for most and v4 for three.
 */
export const PORTRAIT_VERSION = "v5";
const BACKDROP_VERSION = "v2";

export { HOUSE_PORTRAIT_IDS } from "./house-portrait-ids";
import { HOUSE_PORTRAIT_IDS, houseLookInAfterDarkOn } from "./house-portrait-ids";

/** Each house character's photographed portrait before the house look: v3 for most; v4 for the three redrawn in photoreal on 2026-11-08. After Dark drew them from it until 2026-11-30. */
const BEFORE_HOUSE_LOOK: Readonly<Record<string, string>> = { "house-nell": "v4", "house-juniper": "v4", "house-sable": "v4" };

/** The portrait path for a character, or null when it has none — every visitor OC, so they keep the gradient. */
export function characterPortrait(characterId: string | null | undefined): string | null {
  return characterId && HOUSE_PORTRAIT_IDS.has(characterId) ? `/cast/${characterId}-${PORTRAIT_VERSION}.webp` : null;
}

/** The widths of the small copies of every house-look portrait (scripts/portrait-thumbs.mjs): `/cast/house-<name>-v5-<w>.webp`. */
export const PORTRAIT_WIDTHS = [128, 256, 384] as const;

/**
 * A house-look portrait (`/cast/house-<name>-v5.webp`, 768×1024) at about twice the size it's drawn, for sharp screens:
 * the smallest small copy at least that wide, else the full file. Any other picture comes back as it is. A face drawn
 * at 22-173 px loaded the whole 41-77 KB portrait on every list.
 */
export function portraitAt(path: string | null | undefined, drawnPx: number): string | null {
  if (!path) return null;
  const m = /^\/cast\/(house-[a-z]+-v5)\.webp$/.exec(path);
  if (!m) return path;
  const want = Math.ceil(drawnPx * 2);
  const width = PORTRAIT_WIDTHS.find((w) => w >= want);
  return width ? `/cast/${m[1]}-${width}.webp` : path;
}

/** How a small copy is cut out of a made portrait: a square with the whole head in it, or the whole picture. */
export type PictureCut = "head" | "none";

/** The widths the squares come in. Every address names one of them, so a face drawn at 36, 40 and 44 px is one download. */
const SQUARE_WIDTHS = [64, 128, 256, 384, 640] as const;
/** The one width the whole picture comes in: none of the squares', since a kept copy is found by its width (character_asset_thumbs). */
const WHOLE_WIDTH = 768;

/** The width of the copy sent to whoever wants one `wanted` pixels wide: the next one up, else the widest. */
export function copyWidth(wanted: number, cut: PictureCut): number {
  if (cut === "none") return WHOLE_WIDTH;
  return SQUARE_WIDTHS.find((w) => w >= wanted) ?? SQUARE_WIDTHS[SQUARE_WIDTHS.length - 1];
}

const ASSET_PATH = /^\/api\/assets\/[^/?.]+$/;

/**
 * A character's picture at about twice the size it's drawn, for sharp screens, instead of the 1024px original: a made
 * portrait (/api/assets/<id>) as a square around the head, or whole for a box about its own shape (3:4, 4:5); a house-look
 * one (/cast) by its own small copies.
 *
 * The address ends in .webp so Cloudflare keeps it at the edge: it caches by file extension, and with no extension every
 * thumbnail for every visitor reached the one replica (2026-11-01 audit, R3). It says how the copy is cut because
 * browsers keep one for a year. A gated picture still answers private, so it's never kept for everyone.
 */
export function sized(src: string | null | undefined, drawnPx: number, cut: PictureCut = "head"): string | null {
  if (!src || !ASSET_PATH.test(src)) return portraitAt(src, drawnPx);
  return `${src}.webp?w=${copyWidth(drawnPx * 2, cut)}&cut=${cut}`;
}

/**
 * How the show draws a character, where only the row is at hand: the house look (2.5D) for the fixed house cast, whose
 * committed file is their house-look portrait, else their own style. showStyleSql (lib/art-style.ts) is the same in SQL,
 * read from the face itself, so it also covers a newcomer's ledger portrait.
 */
export const showStyleOf = (c: { id: string; extras?: { looks?: { style?: string } | null } | null }): ArtStyle =>
  HOUSE_PORTRAIT_IDS.has(c.id) ? "semi_real" : artStyleOf(c);

/**
 * The face After Dark starts a house character's pictures from: their house-look portrait, the same as the show's
 * (David, 2026-11-30: "Yes, 2.5D house look"; until then their photographed v3/v4 portrait before the house look), or
 * null. Every picture of them is drawn in 2.5D from it (lib/art-style.ts promptStyleOf).
 */
export function afterDarkPortrait(characterId: string | null | undefined): string | null {
  if (houseLookInAfterDarkOn()) return characterPortrait(characterId);
  return characterId && HOUSE_PORTRAIT_IDS.has(characterId) ? `/cast/${characterId}-${BEFORE_HOUSE_LOOK[characterId] ?? "v3"}.webp` : null;
}

/**
 * The house-look portraits that have a stage picture: the same person taken down to three-quarter length, already cut
 * out of the background, for a figure that stands beside a scene (app/stage/CharacterFigure.tsx, Step in). The
 * portraits are head and shoulders, so cut out they ended at the shoulders, at the frame's edges. Each was made on
 * 2026-11-20: FLUX Fill Pro (Replicate, ~$0.05 each) kept the portrait pixel for pixel at the top of a 2:3 canvas and
 * painted the body, arms and hips below and beside it in the same style and outfit; BiRefNet (the model behind the
 * zone's segment=foreground) took the background out; each was reviewed (dressed, PG, hands whole) before it was
 * committed as `public/cast/house-<name>-v5-stage.webp`, a transparent WebP. One that failed review isn't listed, and
 * its figure stays the portrait. Keyed by the portrait's file, not the character, because a season newcomer's house
 * look (Barnaby's) comes through the ledger.
 */
export const HOUSE_STAGE_PICTURES: ReadonlySet<string> = new Set([
  "house-barnaby", "house-boaz", "house-dex", "house-imogen", "house-ines", "house-juniper", "house-kaz", "house-lior",
  "house-marisol", "house-nell", "house-odalys", "house-orin", "house-perpetua", "house-rafe", "house-sable",
  "house-teo", "house-vesper", "house-wally",
  // Seven failed the first review (2026-11-20); a redraw that named what was wrong (trousers, a plain top, no one else
  // in the picture) passed for five. Juniper's also needed the fake signature FLUX wrote across her trouser leg painted
  // out. Wally (tattoos twice) and Teo (heads, photos, then a floral band round each arm, all on his sleeves) passed
  // once the prompt only described the sleeves (plain long sleeves to the wrist; for Teo "smooth solid white from
  // shoulder to cuff") and never named what to leave out: FLUX has no negative prompt, so a named thing gets drawn.
  // Teo took four draws.
]);

/** The stage picture for a portrait's file (`/cast/house-<name>-v5.webp`), or null for any other picture. */
export function stagePicture(path: string | null | undefined): string | null {
  const m = /^\/cast\/(house-[a-z]+)-v5\.webp$/.exec((path ?? "").split("?")[0]);
  return m && HOUSE_STAGE_PICTURES.has(m[1]) ? `/cast/${m[1]}-v5-stage.webp` : null;
}

/**
 * The venues with a reviewed backdrop photo: the first eight on 2026-10-13, the twenty-five added on 2026-10-18, and
 * then the "phase two" places a move or a plan goes to (2026-10-18): eight more dealt venues plus the two EXTRA_VENUES,
 * `home` (one of their places) and `elsewhere` (the generic placeholder). Listed explicitly, like the portraits, so a
 * venue added later without a committed, reviewed image paints its gradient (and the stage names it) instead of a broken
 * background. `tests/portraits.test.ts` checks the files are on disk.
 */
export const VENUES_WITH_BACKDROPS: ReadonlySet<string> = new Set([
  "rooftop_bar", "corner_cafe", "retro_arcade", "botanic_park", "tasting_menu", "night_beach", "double_date", "karaoke_booth",
  "skydive", "surf_lesson", "dive_bar", "nightclub", "safari", "escape_room", "flat_pack", "pottery_class", "hot_air_balloon",
  "bowling_alley", "laundromat", "ice_rink", "cooking_class", "haunted_house", "silent_disco", "museum_night", "rainy_campsite",
  "goat_yoga", "swan_pedalo", "murder_mystery", "ballroom_lesson", "paintball", "trail_ride", "comedy_club", "climbing_wall",
  "late_night_diner", "night_market", "old_cinema", "stargazing_hill", "city_walk", "pier_at_night", "jazz_bar", "late_bookshop",
  "home", "elsewhere",
  // The themed nights (2026-11-17), drawn free on Workers AI with the backdrop-v3 prompt (scripts/prompts.mjs).
  "gothic_manor", "countryside_picnic", "space_lounge", "cavern_lounge",
]);

/** The venues whose backdrop is a later version than BACKDROP_VERSION, and its version. */
const BACKDROP_VERSIONS: Readonly<Record<string, string>> = { gothic_manor: "v3", countryside_picnic: "v3", space_lounge: "v3", cavern_lounge: "v3" };

/**
 * The backdrop image path for a venue or a place (a place with its own name uses its venue's backdrop), or null when
 * it has none yet (it paints its gradient) or isn't a venue.
 */
export function venueBackdrop(id: PlaceId | string | null | undefined): string | null {
  const base = placeParts(id).id;
  return base && VENUES_WITH_BACKDROPS.has(base) ? `/cast/venue-${base}-${BACKDROP_VERSIONS[base] ?? BACKDROP_VERSION}.webp` : null;
}

/**
 * A backdrop at the size it's drawn behind a character's card, blurred: 768 wide and lighter (the 2026-12-20 SEO audit:
 * it's the page's largest paint, and the full 1024-wide file was ~50 KB of detail the blur throws away). Beside each
 * backdrop as <name>-card.webp, made by scripts/card-backdrops.mjs; a backdrop's other places (the date's own scene, the
 * share cards) keep the full file. CARD_BACKDROP_SIZE is the file's size, for the <img>.
 */
export const cardBackdrop = (path: string): string => path.replace(/\.webp$/, "-card.webp");
export const CARD_BACKDROP_SIZE = { width: 768, height: 432 } as const;
