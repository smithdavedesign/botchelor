# The town's art

_2026-12-13. For the next person or agent adding art to the walkable town
([docs/PRDs/walkable-heartsease.md](PRDs/walkable-heartsease.md))._

**What it is:** the town's pictures are original pixel art on a 16-pixel grid, drawn by code and baked into two PNG
files the game loads. **Never edit a PNG by hand:** change the code that draws it and bake again (the same rule as the
app icon, [brand.md](brand.md)). Today every picture is a stand-in, so the game can be built against a real bake; the
real art replaces them a name at a time.

## Where it lives

| Piece | Where |
|---|---|
| The drawing kit (`Pix`: rect, ellipse, stamp, outline, text, save…; curves: `isin`, `icos`, `wave`) | `scripts/town-art/pix.mjs` |
| The art: the one module the bake reads | `scripts/town-art/art.mjs` |
| Today's stand-ins | `scripts/town-art/standins.mjs` |
| The style bible | `scripts/town-art/STYLE.md` (arrives with the real art) |
| Looking at a picture | `scripts/town-art/preview.mjs` |
| The bake, and the atlas's layout | `scripts/town-art/bake.mjs`, `scripts/town-art/atlas.mjs` |
| The map the previews draw for (a snapshot the bake writes) | `scripts/town-art/world.sample.json` |
| What the game loads | `public/town/art/ground-<hash>.png`, `public/town/art/atlas-<hash>.png` |
| What is in those two files | `lib/town-art.json` |
| The test that bakes and pins | `tests/town-art.test.ts` |

## The contract

`scripts/town-art/art.mjs` exports two functions. Each takes the map (`buildWorld` in `lib/town-world.ts`: `cols`,
`rows`, `grid` as rows of letters, `buildings`, `decor`) and returns pictures drawn with the kit. Every building is on
it, Bot Island's villa too, because each needs its picture. Types: `scripts/town-art/art.d.mts`.

```js
/** The whole ground, one image, 16 art pixels a tile: world.cols*16 by world.rows*16. */
export function drawGround(world) -> Pix

/** Every other picture, by name. */
export function drawSprites(world) -> Array<{ name, pix, anchor: [x, y], lights? }>
```

- **The ground.** Sea tiles (`~`) are left empty: the game moves the water underneath. Every other tile is solid all
  over, whatever stands on it (the tile under a tree, a lamp or a building is ground too). The letters are in
  `lib/town-walk.ts`.
- **The villa's plot.** The villa stands only while Bot Island runs, and the game keeps this one ground all year. So
  its 6x3 plot has the letters of the lawn that is there without it: paint it as grass that looks right with nothing
  on it, with no path, bed or shadow for the villa.
- **`name`**: lower-case letters and digits in parts joined by dots, as listed below (`_` and `-` are fine inside a
  part: `b.retro_arcade`). A number at the end is a frame of an animation or one of several variants.
- **`anchor`**: the point of the picture, in pixels from its top-left, that sits on the thing's own ground point. It
  is two whole numbers, inside the picture or on its edge.
  - Something standing on tiles: the top-left corner of its footprint. The picture's bottom edge is the footprint's
    bottom edge, and it reaches at least the footprint's right edge (empty pixels cost nothing in the file). A
    building 64 wide by 48 deep whose roof rises 20 above it is 64x68 with anchor `[0, 20]`; a tree that overhangs its
    tile by 4 on each side and stands a tile taller is 24x32 with anchor `[4, 16]`.
  - A mark on the ground (`ui.ring.*`, `ui.goal`, `ui.shadow`): its middle, which the game puts between the feet.
  - A mark over a head: the bottom middle of the picture, between the feet too. The mark is at the top, with 40 pixels
    of clear space under it (a figure is about 34 tall, in a 24x40 cell), so the game puts every mark on the same point
    and never needs to know how tall a figure is.
  - Weather and light (`fx.*`): its middle.
- **A building is exactly as wide as its footprint.** Only its roof leaves it, upward: on today's map by 28 pixels at
  most, or it hides the people standing in the lane behind. A tree or the crane may be wider.
- **`lights`**: a picture of the same size laid on top at night (lit windows, neon). Every building and old house has
  one; anything else may. It is packed as `<name>.lights` with the same anchor.
- **Nothing empty.** A picture or a lights layer with nothing drawn on it is an error.
- **Pure.** No clock, no `Math.random`, nothing read from disk: the same map gives the same pixels. Use the kit's
  `seeded("a name")` for anything random. Keep to plain arithmetic (`+ - * /`) and the kit's own shapes:
  `Math.sin`, `Math.pow` and `**` can differ in the last digit between machines, and one flipped pixel fails the pin
  on CI. For curves use the kit's `isin`, `icos` and `wave`: whole numbers from a table, the same everywhere.

**To replace a stand-in,** add a function that returns your sprites to `REAL` in `art.mjs`: a sprite with a stand-in's
name takes its place. The ground is one function: `drawGround` there calls the stand-in until it calls yours. Two real
pictures of one name is an error, and a name the game doesn't ask for fails the test, so a slip can't leave a stand-in
in the town unnoticed.

**A new art file** has to be named, in full, in the comment at the top of `tests/town-art.test.ts`: that is how
`npm run gate` knows to run the test when the file changes. The test fails until it is.

## The names the game asks for

Sizes are the footprint on the map, in tiles of 16 pixels. A new name goes in the lists in the test (`NAMES`), and here.

| Names | What | Footprint |
|---|---|---|
| `water.0` … `water.3` | Open sea, a looping animation. Exactly 16x16 and solid, so it repeats | 1x1 |
| `tree.0` … `tree.2` | Three trees to choose between (map letter `t`) | 1x1 |
| `lamp`, `lamp.lit` | A street lamp by day and lit (`L`); the same size | 1x1 |
| `fence.h`, `fence.v` | A fence running across a tile and down one (`h`); each meets the next tile's | 1x1 |
| `gate`, `crate`, `bench` | The house's gate (`G`): two stand side by side, so they must join; a crate (`k`); a bench (`b`) | 1x1 |
| `fountain.0`, `fountain.1` | The square's fountain, the whole of it, two frames (`F`) | 2x2 |
| `home.0`, `home.1`, `home.small.0`, each with `lights` | Old houses on the hill (`world.decor`, kind `home`): two to choose between, and a smaller one | 4x3, 4x3, 3x3 |
| `shed.0`, `shed.1` | Warehouses on the docks (`shed`): two to choose between | 4x3 |
| `crane`, `boat`, `bandstand` | The docks' crane, the boat at the jetty, the park's bandstand (`world.decor` too) | 2x3, 3x2, 2x2 |
| `b.<key>`, each with `lights` | One for every `world.buildings[].key`: venues, `b.the_house`, `b.the_villa`. The six newsstands share `b.newsstand`. The door is on the bottom edge, on tile `door.tx - tx` from the left, counting from 0 | the building's `w` x `h` in `scripts/town-art/world.sample.json`. Today a venue is 4x3 except `b.night_beach`, 3x2; `b.newsstand` is 2x2, `b.the_house` 8x4, `b.the_villa` 6x3 |
| `ui.ring.0`, `ui.ring.1` | The talk ring under someone in reach, two frames | on the ground |
| `ui.goal`, `ui.shadow` | Where you tapped; the soft shadow under a person, about 14x5 pixels | on the ground |
| `ui.you.0`, `ui.you.1` | The bobbing "this is you" marker, two frames | over a head |
| `ui.talk.0`, `ui.talk.1` | A speech mark: someone has something to say, two frames | over a head |
| `ui.news`, `ui.date` | Today's paper is about them; their date airs tonight | over a head |
| `fx.rain`, `fx.leaf.0` … `fx.leaf.2` | A streak of rain; three leaves for the wind | |
| `fx.glow`, `fx.window` | A round light in three or four stepped rings of see-through white, about 48 pixels across, for the game to tint; a small warm window light | |

## Looking at a picture

```sh
node scripts/town-art/preview.mjs /tmp/town b.retro tree ui.
```

Plain node, about a second, no bake. It writes each sprite whose name starts with one of the prefixes (all of them
with none) into the folder, six times its size, on a checker of half-tile squares that starts at the anchor, with a
cross on the anchor. A sprite with lights also gets `<name>.lights.png`: how it looks late on a clear night, in the
game's own light. The prefix `ground` writes the whole ground over the water. A sprite that breaks the contract is
named and skipped.

## Baking

```sh
npm run town:art
```

This runs `tests/town-art.test.ts` with `TOWN_ART=1`: it bakes, rewrites the two PNGs (removing the old ones),
`lib/town-art.json` and the sample map, then checks them. Commit all of it with the art's code.

- **`lib/town-art.json`**: `{ tile: 16, ground: { file, w, h, hash }, atlas: { file, w, h, hash }, frames }`, where
  `frames["<name>"]` is `[x, y, w, h, ax, ay]`: where the picture is on the atlas, its size, and its anchor.
- **The names carry a hash.** `hash` is the sha256 of the picture's size and RGBA pixels, and its first ten letters
  are in the file's name. New art is a new address, so `/town/art/*` is kept for a year (`next.config.ts`). Never add
  a `?v=`: this site's CDN skips its cache for any address with a query.
- **The atlas** is laid out the same way on every machine: tallest first, then by name, a clear pixel round each
  picture, 1024 wide (2048 if it must be) and never more than 2048 on a side.
- The bake itself (`bake(world)`) writes nothing; the test does the writing.

## What the test guards

Without `TOWN_ART=1` the same test runs on every machine and on CI, and fails with "the town's art is stale: run npm
run town:art" when the committed files are not what the code draws. It also checks that:

- the two files are the only PNGs in `public/town/art`, decode to the pixels their hashes name (pixels, never a PNG's
  bytes: encoders differ between machines), and stay under 1.5 MB together;
- every name above is there and no other, and every building and old house has its lights;
- each frame holds its own picture, pixel for pixel, inside the atlas and clear of its neighbours;
- everything that stands on tiles is anchored on its footprint, and a building is exactly as wide as its own;
- the ground is `cols*16` by `rows*16`, empty over the sea, solid everywhere else, with nothing on it for the villa;
- a second bake gives the same result, the kit's cuts, slopes, colours and curves do what they say, and every art file
  is named where the gate looks.

`public/town/art` is for code-drawn art only: its files go out without the "AI-generated" mark and headers that a
picture drawn by a model must carry (`public/cast`, `lib/ai-mark.ts`).
