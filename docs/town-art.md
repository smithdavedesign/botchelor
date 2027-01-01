# The town's art

_2026-12-13. For the next person or agent changing or adding a picture in the walkable town
([docs/PRDs/walkable-heartsease.md](PRDs/walkable-heartsease.md))._

**What it is:** the town's pictures are original pixel art on a 16-pixel grid, drawn by code and baked into two PNG
files the game loads. **Never edit a PNG by hand:** change the code that draws it and bake again (the same rule as the
app icon, [brand.md](brand.md)). People are not in those files: the game draws each from their look, in the browser
(`lib/town-sprite.ts`).

## Change or add something

1. Read the rules of the look: `scripts/town-art/STYLE.md`. Buildings are made of shared parts:
   `scripts/town-art/buildings/KIT.md` lists them.
2. Find what draws it:
   - **a building:** `scripts/town-art/buildings/<key>.mjs`, one file each. A new one also gets a line in
     `scripts/town-art/buildings/index.mjs`;
   - **a tree, a lamp, a bench, a boat:** one of `scripts/town-art/props/*.mjs`;
   - **the ground, the sea, the shore:** `scripts/town-art/ground.mjs` and `scripts/town-art/ground/`;
   - **a room you walk into:** its plan of letters is `lib/town-rooms.ts`, its floor and walls
     `scripts/town-art/room.mjs` (a look for each room), and what stands in it `scripts/town-art/props/rooms.mjs`
     (each named `in.<thing>`);
   - **a marker, a ring, rain, a leaf:** `scripts/town-art/marks.mjs`, `scripts/town-art/weather.mjs`;
   - **a person, a hairstyle, a hat:** `lib/town-sprite.ts`. Who wears what: `lib/town-cast-looks.ts` for the cast and
     the locals, `lib/town-looks.ts` for everyone else, part by part in this order: the look picked for them, then the
     words that describe them (`lib/town-look-words.ts`, with `lib/town-look-tongues.ts` for a line in one of the site's
     other languages), then a deal from their id that never argues with what is known. A new thing to wear needs its name
     in `lib/town-sprite.ts` before the words can say it.
3. Look at it in the town, by day and at night, without baking anything:

   ```sh
   node scripts/town-art/closeup.mjs /tmp/town b.retro_arcade lamp   # cut out of the real town, with what it breaks
   node scripts/town-art/map.mjs /tmp/town neon-mile                 # a whole neighbourhood, and the whole town
   node scripts/town-art/people.mjs /tmp/town                        # the cast, every hairstyle, a crowd
   node scripts/town-art/preview.mjs /tmp/town ui. fx.               # one picture on a checker, for marks and weather
   node scripts/town-art/rooms.mjs /tmp/town villa                   # a room you walk into: its ground, its things, a crowd
   ```

4. Bake, and commit everything it wrote together with the code: `npm run town:art`.

Where something stands, and how big its plot is, is the map's business: `lib/town-world.ts`. Which picture goes on which
tile is `lib/town-things.ts`; the game and the previews draw the same list, so what you look at is what the game shows.
One exception, held by a test: while Bot Island's villa stands, the lawn's plants are gone from its plot, and a plant
beside it may get its other picture, never one that needs other shade on the ground.

## A second version of something

No street should look stamped, so most things that stand more than once have more than one picture. A new one has to be
asked for by the map, or the test fails with "a picture nothing asks for":

- **Something placed by hand** (a café table, a beach parasol, a boat): give it the kind and a number (`parasol.1`,
  `boat.2`) and write that name where it stands, in `STANDING` or `SHORE` in `lib/town-world.ts`. Some modules only draw
  a spare version when the map names it.
- **A tree, a bush, a lamp, a piece of fence**: the map only says that something grows or a lamp stands there (the
  letters `t`, `L`, `h`). `lib/town-things.ts` deals the picture: a tree from the list of its neighbourhood (`GREEN`),
  low things where a lane or a road lies one or two rows above it, willows on the bank of the lake, the woods' own
  lists round the map. Add the name to the list it belongs in. A list deals each of its pictures once, in its own
  order, before any of them twice, so even a neighbourhood with three trees shows three kinds; after that it deals by
  the tile, and never the same picture again within six tiles along a row or in the three rows above while it has
  another.
- **The ground knows what grows by its name** (`scripts/town-art/ground/plan.mjs`, `shadeOf` and `isTree`): the shade on
  the lawn under it, its reflection in the lake, the pit it stands in on Neon Mile. A new family of plant needs a line
  there, and the test says so.

The map keeps what is there to be seen in sight, by rule: no tree in the two rows below a bench, a stall, a door or
somewhere people stand, none beside something low, none right behind a roof or behind something tall (`HIDES`), no lamp
squeezed against something wide, and nobody stood in front of a hatch (`KEPT_CLEAR`), not even the ones who find every
place taken: they stand where they are seen (`inSight`), near the door if there is room, else on their own street, never
in the next neighbourhood's block. You arrive in front of a newsstand, two rows out, where no roof on the next street
reaches your legs (`ARRIVES`: in Old Town and on Neon Mile a tile further west, on the Front a row nearer, and in the
Heights four tiles further east and a row nearer, in sight of the House), and whoever steps over to greet you stands at
the stand's far place, clear of the lamp at its corner and with their name clear of you. `tests/town-things.test.ts`
measures the result on the pictures themselves: what share of a sign, a door, a lamp post or a person is behind
something drawn later (a tenth at most of whoever has just arrived).

## A picture

Every module hands back pictures of this shape (types: `scripts/town-art/art.d.mts`):

```js
{ name: "b.retro_arcade",
  pix,                       // the day picture, drawn with the kit: every pixel solid or empty
  anchor: [ax, ay],          // the point of the picture that sits on the thing's own ground point
  lights,                    // optional: the same size, laid on top at night (lit windows, neon)
  sign: { x, y, w, h, ink }, // a building's blank board: the page writes the name on it, so it can be translated
  spill: "#ffb3d6" }         // optional: the colour its lights throw on the ground by the door
```

- **The anchor of something standing on tiles** is the top-left corner of its footprint. The picture's bottom edge is the
  footprint's bottom edge. A venue 80 wide and 64 deep whose roof rises 40 above it is 80x104 with anchor `[0, 40]`. A
  bench smaller than its two tiles may have an anchor up to 24 pixels outside its picture.
- **A mark on the ground** (`ui.ring.*`, `ui.goal`, `ui.shadow`) and **weather and light** (`fx.*`) are anchored in their
  middle. **A mark over a head** (`ui.you.*`, `ui.talk.*`, `ui.news`, `ui.date`) is drawn at the top of its picture with 40
  clear pixels under it (the marker over you bobs three lower on its second frame), anchored at the bottom middle, so the
  game never needs to know how tall a figure is.
- **A building is exactly as wide as its footprint.** Only its roof leaves it, upward, by the rise its row of the town allows
  (`closeup.mjs` says when it is too much), or it hides the people in the lane behind.
- **Nothing is written on a sign's board.** It is 72 pixels wide or more on a five-tile front, 92 or more on a wider one
  (28 on a newsstand), and 11 tall or more: names in other languages are longer.
- **Nothing empty.** A picture or a lights layer with nothing drawn on it is an error.

**The ground** is one picture of the whole map. Sea tiles (`~`) are left empty: the game moves `water.0` to `water.3`
(64x64 each, so they repeat) underneath. Every other tile is solid all over, whatever stands on it. The villa stands only
while Bot Island runs and the game keeps this one ground all year, so its plot is plain lawn.

**The same pixels on every machine.** No clock, no `Math.random`, nothing read from disk. Use the kit's
`seeded("a name")` for anything random. Keep to plain arithmetic (`+ - * /`), `Math.floor`, `Math.sqrt` and the kit's own
curves (`isin`, `icos`, `wave`): `Math.sin`, `Math.pow` and `**` can differ in the last digit between machines, and one
flipped pixel fails the test on CI.

## The names

A slip in a name fails the test: it compares what is drawn with what the game asks for.

| Names | What |
|---|---|
| `b.<key>` | A building, by its key in `world.buildings` (`lib/town-world.ts`); the six newsstands share `b.newsstand`. The door is in the middle of the bottom edge |
| `<kind>` | Everything else that stands on the map, by its kind in `world.decor`: `bench`, `carousel`, a second version as `parasol.1`, a hedge as `hedge.l`, `hedge.m` (as many as it is long), `hedge.r`, the four old trees as `tree.old` |
| `tree.*`, `pine.*`, `palm.*`, `cypress`, `bush.*`, `fern`, `stump`, `grass.tall` | What grows on a tree's tile, dealt by `lib/town-things.ts` |
| `lamp`, `lamp.left`, `lamp.neon`, `lamp.dock`, `lamp.pier` | A street lamp: the town's with its basket of flowers on the right or on the left, the Mile's ring of bulbs, the quay's with a life ring (on its right), the pier's with a pennant (on its left). Whatever hangs on it hangs where there is room. A new kind is any name that starts `lamp.` (`lib/town-light.ts` `isLamp`) |
| `<lamp>.lit` | That lamp after dark, the same size, with `lights` |
| `fence.h`, `fence.h.leaf`, `fence.h.flower`; `fence.v`, `fence.v.rail`, `fence.v.leaf`, `fence.v.flower` | The house's fence across (plain, and with a climber on two tiles in five) and down (a post on every second tile, bare rail between) |
| `rail.h`, `rail.h.heart`; `gate.l`, `gate.m`, `gate.r` | The sea wall's railing, with a heart on every fourth panel; the house's gate |
| `fountain.1` | The fountain's second frame |
| `water.0` … `water.3` | Open sea, a looping animation |
| `ui.*` | The ring under someone in reach, where you tapped, the marker over you, and the marks over a head: something to say, in today's paper, a date tonight |
| `fx.*` | Rain, leaves, the round glow the game tints for a light |

`<name>.lights` is packed by the bake from a picture's `lights`; don't hand one back yourself.

## Baking

`npm run town:art` runs `tests/town-art.test.ts` with `TOWN_ART=1`: it draws everything, rewrites the two PNGs (removing
the old ones), `lib/town-art.json` and the previews' copy of the map (`scripts/town-art/world.sample.json`), then checks
them.

- **`lib/town-art.json`** says what is in the two files: `frames["<name>"]` is `[x, y, w, h, ax, ay]` (where the picture is on
  the atlas, its size, its anchor), `signs` the boards and their ink, `spills` the colours of the light on the ground.
- **The files' names carry a hash of their pixels.** New art is a new address, so `/town/art/*` is kept for a year
  (`next.config.ts`). Never add a `?v=`: this site's CDN skips its cache for any address with a query.
- **The atlas** is laid out the same way on every machine, with a clear pixel round each picture, 1024 wide (2048 if it must be)
  and never more than 2048 on a side.

## What the test guards

Without `TOWN_ART=1` the same test runs on every machine and on CI, and fails with "the town's art is stale: run npm run
town:art" when the committed files are not what the code draws. It also checks that:

- the two files are the only PNGs in `public/town/art`, decode to the pixels their hashes name (pixels, never a PNG's
  bytes: encoders differ between machines), and stay a small download;
- every name the game asks for is there and no other (so a picture the map never places fails it), every building and
  house has its lights and every venue its board, and the ground knows every plant and lamp the map deals;
- each frame holds its own picture, pixel for pixel, inside the atlas and clear of its neighbours;
- everything that stands on tiles is anchored on its footprint, and a building is exactly as wide as its own;
- the ground is empty over the sea, solid everywhere else, with nothing on it for the villa;
- a second bake gives the same result, and the kit's cuts, slopes, colours and curves do what they say.

`public/town/art` is for code-drawn art only: its files go out without the "AI-generated" mark and headers that a
picture drawn by a model must carry (`public/cast`, `lib/ai-mark.ts`).
