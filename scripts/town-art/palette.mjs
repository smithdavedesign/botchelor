/**
 * Heartsease-on-Sea's master palette: every pixel of the world comes from P (people have their own skin, hair and
 * cloth in lib/town-sprite.ts). STYLE.md says how it is used.
 *
 * Colours live on ramps that run dark to light, and every ramp is hue-shifted: shadows lean cool (plum, navy, teal),
 * lights lean warm (peach, honey, cream). Nothing is pure black: the darkest colour is the brand plum `ink`. A shadow
 * is never a see-through overlay: a shadowed pixel is the next colour down its own ramp (`shade`), so the colour count
 * never grows.
 */
import { hex, rgba } from "./pix.mjs";

export const P = {
  // Plum: the brand dark. Outlines, painted woodwork, mauve trim.
  ink: "#2a1a2b",
  plum1: "#45294a",
  plum2: "#6c3d68",
  plum3: "#99588a",
  plum4: "#c78db0",
  // Pink: the brand accent. Signs, awnings, flowers, blossom, marks.
  wine: "#6a1f33",
  berry: "#a02c52",
  pink: "#e0447a",
  pinkL: "#f58ba8",
  pinkP: "#fbcbd2",
  // Violet: slate roofs, heartsease petals, screens, cool neon.
  violet: "#6e5bb0",
  lilac: "#a99ce0",
  lilacP: "#d8cff4",
  // Terracotta: roof tiles, brick, flowerpots.
  terra1: "#8f3b48",
  terra2: "#c95a4c",
  terra3: "#ee916c",
  // Brown to peach: timber, rope, cardboard, boardwalk.
  s0: "#3a2420",
  s1: "#5a3a2a",
  s2: "#7d5035",
  s3: "#a46e43",
  s4: "#c58f62",
  s5: "#dcb08a",
  s7: "#f6d6ba",
  // Honey and orange: brass, bulbs, straw, lifebuoys.
  orange: "#ee8138",
  honey: "#dfa548",
  yellow: "#f8d364",
  // Sand: the beach (wet, dry, sunlit).
  sand1: "#e0b878",
  sand2: "#f4da9c",
  sand3: "#fdeec0",
  // Stone to cream: paving, kerbs, plaster, whitewash, foam. Mauve shadow, warm light.
  stone0: "#7f6f82",
  stone1: "#a18e9a",
  stone2: "#cfbab1",
  stone3: "#eedfca",
  cream: "#faf0dd",
  white: "#fffaf0",
  // Grass: teal in the shadow, yellow-green in the light.
  g0: "#2a5a55",
  g1: "#37835a",
  g2: "#57a85a",
  g3: "#82c868",
  g4: "#bde47e",
  // Leaves: the trees' own greens, cooler and deeper than the grass, so a crown stands off the lawn.
  leaf0: "#1f4d4d",
  leaf1: "#2a7660",
  leaf2: "#3d9e74",
  leaf3: "#72c98c",
  leaf4: "#b2e6a0",
  // Sea: water, glass, enamel. Navy shadow to pale aqua.
  navy: "#2a3350",
  sea1: "#2b7ba3",
  sea2: "#36aab8",
  sea3: "#79d5ca",
  sea4: "#c6f3e5",
  // Blue: containers, deckchairs, postcards.
  blue: "#3f6cc0",
  blueL: "#86aef0",
  // Road: the lilac asphalt, the town's own.
  road0: "#716a90",
  road1: "#918aad",
  road2: "#b3acca",
  // Slate: iron, machinery, grey paint.
  coal: "#39363f",
  slate1: "#474c60",
  slate2: "#646a7c",
  slate3: "#8a8f9c",
  slate4: "#bdbfc6",
  // Olive: canvas.
  olive1: "#6f6a55",
  olive2: "#948e6e",
};

/** Named ramps, dark to light, each with its job. A building or a prop picks one ramp per material. */
export const RAMPS = {
  plum: ["ink", "plum1", "plum2", "plum3", "plum4"], // brand dark and painted wood
  pink: ["wine", "berry", "pink", "pinkL", "pinkP"], // the brand accent
  violet: ["plum1", "violet", "lilac", "lilacP"], // slate roofs, heartsease, screens
  terracotta: ["wine", "terra1", "terra2", "terra3", "s7"], // clay tiles and brick
  timber: ["s0", "s1", "s2", "s3", "s4", "s5"], // dark timber to sunlit plank
  gold: ["s2", "honey", "yellow", "sand3"], // brass, bulbs, straw
  orange: ["terra1", "orange", "yellow"], // lifebuoys, cones, warm neon
  sand: ["s4", "sand1", "sand2", "sand3"], // the beach
  stone: ["stone0", "stone1", "stone2", "stone3", "cream", "white"], // paving, plaster, cloth, foam
  grass: ["g0", "g1", "g2", "g3", "g4"], // lawns and tufts
  leaf: ["leaf0", "leaf1", "leaf2", "leaf3", "leaf4"], // trees and bushes
  sea: ["navy", "sea1", "sea2", "sea3", "sea4"], // water and glass
  blue: ["navy", "blue", "blueL", "lilacP"], // blue paint and canvas
  road: ["road0", "road1", "road2"], // the lanes
  slate: ["coal", "slate1", "slate2", "slate3", "slate4"], // iron and grey paint
  olive: ["coal", "olive1", "olive2", "sand1"], // canvas
};
export const ramp = (name) => RAMPS[name].map((k) => P[k]);

/**
 * What glows at night. Only a LIGHTS layer may use these: full-strength colour that would look radioactive by day.
 * Each has a core (the tube or the bulb) and a see-through halo for the pixel or two round it.
 */
export const LIGHT = {
  pink: { core: "#ff86b8", hot: "#ffe0ee", halo: "#ff5f9e66" },
  cyan: { core: "#7df3ee", hot: "#e6fffb", halo: "#45d8e066" },
  amber: { core: "#ffcf6b", hot: "#fff4c9", halo: "#ffab4a66" },
  green: { core: "#a6f08c", hot: "#f0ffdc", halo: "#6fdc7a66" },
  violet: { core: "#c4a6ff", hot: "#f3eaff", halo: "#9a78f066" },
  window: { core: "#ffd98a", hot: "#fff1c4", halo: "#ffb85c55" }, // a lit room: the pane itself, the brightest bit, the spill
};

const norm = (c) => hex(rgba(c));
const NAME = new Map(Object.entries(P).map(([k, v]) => [norm(v), k]));
export const nameOf = (c) => NAME.get(norm(c)) ?? null;
export const inPalette = (c) => NAME.has(norm(c));

// One step down in light for every colour: what a cast shadow turns it into (cooler as well as darker).
const DOWN = {
  ink: "ink", plum1: "ink", plum2: "plum1", plum3: "plum2", plum4: "plum3",
  wine: "plum1", berry: "wine", pink: "berry", pinkL: "pink", pinkP: "pinkL",
  violet: "plum1", lilac: "violet", lilacP: "lilac",
  terra1: "wine", terra2: "terra1", terra3: "terra2",
  s0: "ink", s1: "s0", s2: "s1", s3: "s2", s4: "s3", s5: "s4", s7: "s5",
  orange: "terra2", honey: "s3", yellow: "honey",
  sand1: "s4", sand2: "sand1", sand3: "sand2",
  stone0: "plum1", stone1: "stone0", stone2: "stone1", stone3: "stone2", cream: "stone3", white: "cream",
  g0: "ink", g1: "g0", g2: "g1", g3: "g2", g4: "g3",
  leaf0: "ink", leaf1: "leaf0", leaf2: "leaf1", leaf3: "leaf2", leaf4: "leaf3",
  navy: "ink", sea1: "navy", sea2: "sea1", sea3: "sea2", sea4: "sea3",
  blue: "navy", blueL: "blue",
  road0: "slate1", road1: "road0", road2: "road1",
  coal: "ink", slate1: "coal", slate2: "slate1", slate3: "slate2", slate4: "slate3",
  olive1: "coal", olive2: "olive1",
};
// One step up: what direct light turns it into (warmer as well as lighter).
const UP = {
  ink: "plum1", plum1: "plum2", plum2: "plum3", plum3: "plum4", plum4: "pinkP",
  wine: "berry", berry: "pink", pink: "pinkL", pinkL: "pinkP", pinkP: "white",
  violet: "lilac", lilac: "lilacP", lilacP: "white",
  terra1: "terra2", terra2: "terra3", terra3: "s7",
  s0: "s1", s1: "s2", s2: "s3", s3: "s4", s4: "s5", s5: "s7", s7: "cream",
  orange: "yellow", honey: "yellow", yellow: "sand3",
  sand1: "sand2", sand2: "sand3", sand3: "white",
  stone0: "stone1", stone1: "stone2", stone2: "stone3", stone3: "cream", cream: "white", white: "white",
  g0: "g1", g1: "g2", g2: "g3", g3: "g4", g4: "sand3",
  leaf0: "leaf1", leaf1: "leaf2", leaf2: "leaf3", leaf3: "leaf4", leaf4: "sand3",
  navy: "sea1", sea1: "sea2", sea2: "sea3", sea3: "sea4", sea4: "white",
  blue: "blueL", blueL: "lilacP",
  road0: "road1", road1: "road2", road2: "stone3",
  coal: "slate1", slate1: "slate2", slate2: "slate3", slate3: "slate4", slate4: "white",
  olive1: "olive2", olive2: "sand1",
};
// The outline that goes round a shape of this colour: a dark of its own family, never one flat black.
const EDGE = {
  ink: "ink", plum1: "ink", plum2: "ink", plum3: "plum1", plum4: "plum2",
  wine: "ink", berry: "ink", pink: "wine", pinkL: "berry", pinkP: "berry",
  violet: "plum1", lilac: "plum1", lilacP: "violet",
  terra1: "ink", terra2: "wine", terra3: "terra1",
  s0: "ink", s1: "ink", s2: "s0", s3: "s0", s4: "s1", s5: "s1", s7: "s2",
  orange: "terra1", honey: "s1", yellow: "s2",
  sand1: "s2", sand2: "s2", sand3: "s3",
  stone0: "plum1", stone1: "plum1", stone2: "plum2", stone3: "stone0", cream: "stone0", white: "stone0",
  g0: "ink", g1: "ink", g2: "g0", g3: "g0", g4: "g1",
  leaf0: "ink", leaf1: "ink", leaf2: "leaf0", leaf3: "leaf0", leaf4: "leaf1",
  navy: "ink", sea1: "navy", sea2: "navy", sea3: "navy", sea4: "sea1",
  blue: "navy", blueL: "navy",
  road0: "slate1", road1: "slate1", road2: "road0",
  coal: "ink", slate1: "ink", slate2: "coal", slate3: "coal", slate4: "slate1",
  olive1: "ink", olive2: "coal",
};
const step = (table) => (c, n = 1) => {
  let k = nameOf(c);
  if (!k) return c;
  for (let i = 0; i < n; i++) k = table[k];
  return P[k];
};
/** `n` steps darker and cooler: the colour a shadow turns this one into. */
export const shade = step(DOWN);
/** `n` steps lighter and warmer. */
export const tint = step(UP);
/** The outline colour for a shape of this colour. */
export const edge = (c) => {
  const k = nameOf(c);
  return k ? P[EDGE[k]] : P.ink;
};
/** The selective outline: `pix.outline(selective)` gives every shape an edge in a dark of its own colour. */
export const selective = (x, y, neighbour) => edge(neighbour);

/** Darken everything already drawn where `test(x, y)` is true, one ramp step: a cast shadow with no new colours. */
export function castShadow(pix, test, steps = 1) {
  for (let y = 0; y < pix.h; y++)
    for (let x = 0; x < pix.w; x++) {
      if (!test(x, y)) continue;
      const c = pix.get(x, y);
      if (c) pix.set(x, y, shade(c, steps));
    }
  return pix;
}

/** Colours in a picture that are not in the master palette (there should be none in day art). */
export function strays(pix) {
  return pix.colours().filter(([c]) => !inPalette(c));
}
