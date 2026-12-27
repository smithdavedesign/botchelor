/** Types for scripts/town-art/bake.mjs, which stays plain JS like the art it bakes (docs/town-art.md). */
import type { Room } from "../../lib/town-rooms";
import type { World } from "../../lib/town-world";
import type { TownSprite } from "./art.mjs";
import type { Pix } from "./pix.mjs";

/** A picture's place on the atlas: its top-left corner, its size, and its anchor measured from that corner. */
export type TownFrame = [x: number, y: number, w: number, h: number, ax: number, ay: number];
/** The blank board on a building's picture, where the page writes its name: a box in the picture's own pixels, and the words' colour. */
export type TownSign = [x: number, y: number, w: number, h: number, ink: string];
/** One baked file: its name (which carries the first ten letters of the hash), its size, and the hash of its pixels. */
export type TownArtImage = { file: string; w: number; h: number; hash: string };
/** What lib/town-art.json holds: everything the game needs to find a picture, write on it and light the ground by it. */
export type TownArtManifest = { tile: number; ground: TownArtImage; atlas: TownArtImage; frames: Record<string, TownFrame>; signs: Record<string, TownSign>; spills: Record<string, string>; rooms?: Record<string, TownArtImage> };
/** The two functions the bake reads from the art (scripts/town-art/art.mjs). */
export type TownArt = { drawGround(world: World): Pix; drawSprites(world: World): TownSprite[]; drawRoomGround?(room: Room): Pix };

/** One ground tile's side, in art pixels. */
export const TILE: 16;
/** The sha256, as hex, of a picture's size and RGBA pixels: the same on every machine, whatever wrote the PNG. */
export function pixelHash(w: number, h: number, rgba: Uint8Array | Uint8ClampedArray): string;
/** RGBA pixels as a PNG, every pixel kept: with a palette when there are 256 colours or fewer, in full colour otherwise. */
export function encodePng(w: number, h: number, rgba: Uint8Array | Uint8ClampedArray): Buffer;
/** Throws, saying what to fix, when a sprite breaks the contract. */
export function checkSprite(sprite: TownSprite): void;
/** Bake the art for a world: the manifest, and the PNG files by name. Pure: it writes nothing. */
export function bake(world: World, art?: TownArt, rooms?: readonly Room[]): { manifest: TownArtManifest; files: Record<string, Buffer> };
