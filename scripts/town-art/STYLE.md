# How Heartsease-on-Sea is drawn

A storybook seaside town in pixel art: round, generous, sunlit, a little silly, and grown-up enough to go on a date in.
Someone who sees one screenshot should want to walk into it. All of it is our own invention.

## Light and volume

1. **One light, top left.** Left and top faces are lit, right and under faces are in shade. Shadows fall down and right.
2. **Big shapes first.** Model every mass (a roof, a crown, a head of hair, a giant teapot) in 4 or 5 tones as a few
   clean SHAPES: a dark underside, the base, a broad light plane, and one highlight shape (a crescent, a band, a
   cluster) near the top left. Polish is large rounded volumes with crisp light, never texture sprinkled on a flat box.
3. **No confetti.** The smallest mark is a cluster of two or three pixels. Single pixels are only for eyes, bulbs, a
   glint on glass or water, a button.
4. **Outlines** are one pixel, in a dark of the thing's own colour (`selective`), round people, props and buildings.
   Inside a thing, parts meet with a line one step darker than the part, not with the outline. The ground has none.
5. **A shadow is the next colour down the ramp** (`shade`, `castShadow`), never a see-through grey. Everything that
   stands has a contact shadow on its own bottom rows, two or three pixels deep.

## Colour (`palette.mjs`; nothing else by day)

6. Calm ground, rich things, few sparks: about 60% of a picture is quiet grass, lilac road, cream paving; 30% is
   buildings and trees; 10% is the hot accents (pink, yellow, orange, cyan).
7. Pink, plum and violet are the town's own: every street has some. No two neighbours share a roof colour.
8. Shadows lean cool (plum, teal, navy), lights lean warm. A day scene stays bright: mean about 160 of 255, hardly
   any near-black beyond outlines.

## Shape and size

9. A tile is 16 pixels, a person 30 to 36 pixels tall, a door at least 34, a front wall 40 to 44. You look down at
   roofs and at fronts at once: nothing is drawn straight from the side or straight from above.
10. **A stranger can name it from its silhouette.** Exaggerate the one telling object (a third of a building's width or
    more), let it break the outline of the roof, round it, light it. Then reward a second look: a cat, a crooked sign.
11. Curves beat corners. Sag a roof, bow a window, lean a chimney. Straight runs longer than two tiles get interrupted.

## Ground

12. Two or three quiet marks a tile at most, one step from the base colour. People and things must pop off it.
13. **Grounds meet in an uneven, living edge**: blades and leaves hang over kerbs and paths, a paving stone has
    slipped, sand drifts over the boards. Never a ruled line across a whole screen.

## Buildings

14. Assemble them from `buildings/kit.mjs`. Front wall at the bottom, roof seen from above over it, eaves that throw a
    shadow on the wall. Windows show an inside. Fill the space with things, not with more roof.
15. Every front has a plain **sign board** over or beside its door for the name the game writes there (`sign`).
16. Signs, boards and the big object stay clear of the person standing in the doorway.

## People

17. Adults, always: head and hair about a third of the height or less, real shoulders, long legs.
18. Hair is the portrait: a big readable shape in three or four tones with a streak of light, different from behind and
    from the side. Eyes are two dark pixels and a soft fleck picked from the skin's own ramp.
19. Two people side by side differ in height, width, stance and outline before they differ in colour.

## Night

20. The game darkens everything, then lays each thing's `lights` over it at full strength and throws a pool of light on
    the ground. Light what people would light: windows with somebody in them, neon, bulbs, a lantern. Neon has a hot
    core, a colour and a one-pixel halo (`LIGHT`), and colours what is next to it.
21. Leave half of it dark. The best night picture is a few warm places in a deep blue town.

## Never

No real brands or logos. No words in the pictures except tiny sign art ("24", "HA", "BAR"). Nothing copied from any game.
No child-like bodies. No smooth gradients, blur, rotation or half pixels. Never the word "rose", in names or comments.
