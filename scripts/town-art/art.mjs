/**
 * The walkable town's art: the one module the bake reads (scripts/town-art/bake.mjs). It gathers every picture the town
 * has, each drawn by code with the kit (scripts/town-art/pix.mjs), from the files beside this one; the bake turns them
 * into the two PNG files the game loads. The contract, every name and how to look at a picture: docs/town-art.md.
 *
 * Change the art and bake again (`npm run town:art`), never a PNG by hand. Plain JS on purpose: plain node draws the
 * previews with no build step. Keep it pure (no clock, no Math.random, nothing read from disk), so the same map always
 * gives the same pixels.
 */
import { BUILDINGS } from "./buildings/index.mjs";
import { drawGround, sprites as sea } from "./ground.mjs";
import { sprites as marks } from "./marks.mjs";
import { sprites as docks } from "./props/docks.mjs";
import { sprites as front } from "./props/front.mjs";
import { sprites as hill } from "./props/hill.mjs";
import { sprites as homes } from "./props/homes.mjs";
import { sprites as neon } from "./props/neon.mjs";
import { sprites as old } from "./props/old.mjs";
import { sprites as park } from "./props/park.mjs";
import { sprites as rooms } from "./props/rooms.mjs";
import { sprites as sheds } from "./props/sheds.mjs";
import { sprites as square } from "./props/square.mjs";
import { sprites as street } from "./props/street.mjs";
import { sprites as trees } from "./props/trees.mjs";
import { sprites as weather } from "./weather.mjs";

/** @type {Array<(world: import("../../lib/town-world").World) => import("./art.mjs").TownSprite[]>} */
const PARTS = [sea, marks, weather, trees, street, front, square, park, neon, old, hill, homes, docks, sheds, rooms, () => Object.entries(BUILDINGS).map(([key, draw]) => ({ name: `b.${key}`, ...draw() }))];

/**
 * The whole ground of the town, one image, 16 art pixels a tile: world.cols*16 by world.rows*16. Sea tiles ("~") are
 * left EMPTY (transparent): the game moves the water underneath. Every other tile is solid all over. The villa is in
 * `world.buildings` but stands only while Bot Island runs, so its tiles are grass like the rest: nothing is painted for it.
 */
export { drawGround };

/** The ground of a room you walk into (lib/town-rooms.ts), at 16 art pixels a tile: its floor, its walls and its doorway. */
export { drawRoomGround } from "./room.mjs";

/**
 * Every other picture, by name (docs/town-art.md, "A picture"). Throws when two have one name: the second would take the
 * first one's place without a word. `parts` is the list above; a test hands in its own to try the rule.
 *
 * @param {import("../../lib/town-world").World} world
 * @returns {import("./art.mjs").TownSprite[]}
 */
export function drawSprites(world, parts = PARTS) {
  const all = parts.flatMap((draw) => draw(world));
  const seen = new Set();
  for (const { name } of all) {
    if (seen.has(name)) throw new Error(`town art: two pictures are named "${name}"`);
    seen.add(name);
  }
  return all;
}
