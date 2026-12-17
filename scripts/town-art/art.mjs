/**
 * The walkable town's art: the one module the bake reads (scripts/town-art/bake.mjs). It draws with the kit
 * (scripts/town-art/pix.mjs) and hands back pictures; the bake turns them into the PNG files the game loads. The whole
 * contract, every name the game asks for and how to look at a picture are in docs/town-art.md.
 *
 * Today every picture is a stand-in (scripts/town-art/standins.mjs), so the game can be built against a real bake.
 * Real art takes their place a name at a time: see `REAL` below. Change the art here and bake again
 * (`npm run town:art`), never a PNG by hand.
 *
 * Plain JS on purpose: `node scripts/town-art/preview.mjs` runs it with no build step. Keep it pure (no clock, no
 * Math.random, nothing read from disk), so the same world always gives the same pixels.
 */
import { standInGround, standInSprites } from "./standins.mjs";

/**
 * Real pictures, as `(world) => sprites` functions: each sprite they return takes the place of the stand-in of the
 * same name. Empty until the real art lands. (A new module is named in tests/town-art.test.ts too, at the top.)
 *
 * @type {Array<(world: import("../../lib/town-world").World) => import("./art.mjs").TownSprite[]>}
 */
const REAL = [];

/**
 * The whole ground of the town, one image, 16 art pixels a tile: world.cols*16 by world.rows*16. Sea tiles ("~") are
 * left EMPTY (transparent): the game moves the water underneath. Every other tile is solid all over. The villa is in
 * `world.buildings` but stands only while Bot Island runs, so its tiles are grass like the rest: paint nothing for it.
 *
 * @param {import("../../lib/town-world").World} world
 * @returns {import("./pix.mjs").Pix}
 */
export function drawGround(world) {
  return standInGround(world);
}

/**
 * Every other picture, by name. `anchor` is the point of the picture (pixels from its top-left) that sits on the
 * thing's own top-left ground point: for something standing on tiles, the top-left corner of its footprint (so a
 * building 64 wide by 48 deep whose roof rises 20 above it is 64x68 with anchor [0, 20]); for a person or a mark,
 * the point between the feet. `lights`, when present, is a picture of the same size laid on top at night (lit
 * windows, neon), and is packed as "<name>.lights"; `spill` is the colour they throw on the ground. `sign` is the
 * blank board on a building where the page writes its name, with the `ink` it is written in (docs/town-art.md).
 *
 * Throws when two real pictures have one name: the second would take the first one's place without a word. `real` is
 * the list above; a test hands in its own to try the rule.
 *
 * @param {import("../../lib/town-world").World} world
 * @returns {import("./art.mjs").TownSprite[]}
 */
export function drawSprites(world, real = REAL) {
  const byName = new Map(standInSprites(world).map((sprite) => [sprite.name, sprite]));
  const drawn = new Set();
  for (const draw of real) {
    for (const sprite of draw(world)) {
      if (drawn.has(sprite.name)) throw new Error(`town art: two pictures are named "${sprite.name}"`);
      drawn.add(sprite.name);
      byName.set(sprite.name, sprite);
    }
  }
  return [...byName.values()];
}
