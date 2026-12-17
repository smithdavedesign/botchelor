/**
 * What the previews draw with (map.mjs, closeup.mjs, people.mjs): the town's art as the bake reads it (art.mjs), and its
 * people (lib/town-sprite.ts, which plain node runs as it is).
 */
import { drawGround, drawSprites } from "./art.mjs";

/** Every picture there is: { sprites: Map of name -> sprite, drawn: Set of their names, ground }. */
export async function loadArt(world) {
  const sprites = new Map(drawSprites(world).map((s) => [s.name, s]));
  return { sprites, drawn: new Set(sprites.keys()), ground: drawGround };
}

/** The people: { sheet(look), W, H, cast, locals, visitors, seed, module }. */
export async function loadPeople() {
  const m = await import("../../lib/town-sprite.ts");
  const looks = await import("../../lib/town-cast-looks.ts");
  return { sheet: m.drawSheet, W: m.SPRITE_W, H: m.SPRITE_H, cast: looks.CAST_LOOKS, locals: looks.LOCAL_LOOKS, visitors: m.VISITOR_LOOKS, seed: m.lookFromSeed, module: m };
}
