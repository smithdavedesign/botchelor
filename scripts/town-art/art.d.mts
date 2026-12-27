/**
 * Types for scripts/town-art/art.mjs: the contract between the walkable town's art and the bake (docs/town-art.md).
 * The art stays plain JS so plain node draws the previews with no build step.
 */
import type { Room } from "../../lib/town-rooms";
import type { World } from "../../lib/town-world";
import type { Pix } from "./pix.mjs";

/**
 * One picture by name. `anchor` is the point of the picture (pixels from its top-left) that sits on the thing's own
 * top-left ground point: the top-left corner of the footprint for something standing on tiles, the marked point for a
 * mark. `lights` is a picture of the same size laid on top at night; it is packed as "<name>.lights", and `spill` is
 * the colour those lights throw on the ground ("#rrggbb"; left out, warm window light). `sign` is the blank board on a
 * building, in the picture's own pixels: the page writes the name there, in `ink`, so it can be translated.
 */
export type TownSprite = { name: string; pix: Pix; anchor: [x: number, y: number]; lights?: Pix; spill?: string; sign?: { x: number; y: number; w: number; h: number; ink: string } };

/** The whole ground in one picture, 16 art pixels a tile (world.cols*16 by world.rows*16), the sea ("~") left empty. */
export function drawGround(world: World): Pix;
/** The ground of a room you walk into, its cols*16 by rows*16. */
export function drawRoomGround(room: Room): Pix;
/** Every other picture, by name, from the files the module gathers (or `parts`, a test's own). Throws when two share a name. */
export function drawSprites(world: World, parts?: ReadonlyArray<(world: World) => TownSprite[]>): TownSprite[];
