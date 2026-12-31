/**
 * Who is who in Heartsease-on-Sea, as looks for lib/town-sprite.ts: the show's cast from their painted portraits, and the
 * locals from what the town says about them. Plain data, so a look can be changed without touching the drawing.
 *
 * Nobody here may be taken for anybody else at a glance: before changing a look, see it in the line-up
 * (scripts/town-art/people.mjs, the cast sheet), by day and by night.
 */
import type { Look } from "./town-sprite";

export const CAST_LOOKS: Record<string, Look> = {
  // Runs the arcade: olive cap, a grey goatee round a dark mouth, one slate grey from collar to ankle cut by a black belt, a
  // red rag in his back pocket. A silver goatee was a white muzzle on his skin, worst at night.
  "house-wally": {
    build: "broad", skin: "deep", stance: "easy",
    hair: { style: "buzz", colour: "grey" }, face: "goatee", faceColour: "grey",
    top: { style: "shirt", colour: "slate" }, bottom: { style: "trousers", colour: "slate" }, shoes: "brown",
    extras: [{ kind: "cap", colour: "olive" }, { kind: "belt", colour: "black" }, { kind: "boots" }, { kind: "rag", colour: "red" }],
  },
  // Runs a soup window at two in the morning: sandy ponytail, navy sleeves rolled, a cream bib apron to the knee, her ladle.
  "house-imogen": {
    build: "average", skin: "fair", stance: "hip",
    hair: { style: "ponytail", colour: "sandy" },
    top: { style: "rolled", colour: "navy" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "brown",
    extras: [{ kind: "apron", colour: "cream" }, { kind: "ladle" }, { kind: "blush" }, { kind: "tie", colour: "navy" }],
  },
  // Card magician: slicked black hair, a waxed moustache, a wine-red velvet waistcoat, a fan of cards.
  "house-vesper": {
    build: "slim", skin: "light", stance: "hold", height: 1,
    hair: { style: "slick", colour: "black" }, face: "handlebar",
    top: { style: "waistcoat", colour: "burgundy", under: "charcoal" }, bottom: { style: "trousers", colour: "aubergine" }, shoes: "black",
    extras: [{ kind: "cards" }],
  },
  // Bakes pizza when it rains: dark tousled hair, stubble and a grin, a black apron with flour on the bib.
  "house-rafe": {
    build: "athletic", skin: "olive", stance: "easy",
    hair: { style: "tousled", colour: "espresso" }, face: "stubble",
    top: { style: "tee", colour: "navy" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "black",
    extras: [{ kind: "apron", colour: "black" }, { kind: "grin" }, { kind: "smudges", colour: "white" }],
  },
  // Throws surprise parties: huge copper curls, a party hat at a tilt, a loud open shirt, shoes that don't match.
  "house-sable": {
    build: "curvy", skin: "fair", stance: "akimbo",
    hair: { style: "curls", colour: "copper" },
    top: { style: "patterned", colour: "terracotta", under: "cream" }, bottom: { style: "jeans", colour: "black" }, shoes: "red",
    extras: [{ kind: "partyhat", colour: "magenta" }, { kind: "oddshoe", colour: "mustard" }, { kind: "blush" }, { kind: "grin" }],
  },
  // Runs the pub quiz: a bald dome, round black glasses, a silver beard, a slate jumper, the answer sheet, a pencil for emergencies.
  "house-orin": {
    build: "average", skin: "pale", stance: "hold", height: 1,
    hair: { style: "horseshoe", colour: "grey" }, face: "beard", faceColour: "silver",
    top: { style: "jumper", colour: "slate" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "brown",
    extras: [{ kind: "glasses", colour: "black" }, { kind: "clipboard" }, { kind: "pen", colour: "yellow" }, { kind: "eyes", colour: "grey" }],
  },
  // Retired soap villain: a silver-topped updo, red lipstick, a fitted black dress, a red silk scarf at the throat, gold at
  // her ears that catches the light at night.
  "house-perpetua": {
    build: "curvy", skin: "pale", stance: "clasped",
    hair: { style: "updo", colour: "black", second: "grey" },
    top: { style: "sheath", colour: "black" }, bottom: { style: "skirt", colour: "black" }, shoes: "black",
    extras: [{ kind: "neckerchief", colour: "red" }, { kind: "earrings", colour: "mustard" }, { kind: "lipstick", colour: "red" }, { kind: "lashes" }, { kind: "eyes", colour: "grey" }, { kind: "tights", colour: "charcoal" }],
  },
  // Bowls alone: black fade and beard, a frown, a navy track jacket with orange shoulders, his own bag.
  "house-boaz": {
    build: "broad", skin: "tan", stance: "hold",
    hair: { style: "fade", colour: "black" }, face: "beard",
    top: { style: "track", colour: "navy", under: "black", trim: "orange" }, bottom: { style: "trousers", colour: "navy" }, shoes: "white",
    extras: [{ kind: "stern" }, { kind: "stripe", colour: "orange" }, { kind: "bag" }],
  },
  // Records ghosts: long auburn hair over a storm coat two sizes too big, its collar up.
  "house-juniper": {
    build: "average", skin: "pale", stance: "pockets",
    hair: { style: "long", colour: "auburn" },
    top: { style: "stormcoat", colour: "charcoal" }, bottom: { style: "trousers", colour: "aubergine" }, shoes: "black",
    extras: [{ kind: "boots" }, { kind: "freckles" }, { kind: "eyes", colour: "sky" }, { kind: "calm" }],
  },
  // Potter: the widest of them, close-cropped and greying at the sides, a big untucked khaki shirt with clay on it.
  "house-dex": {
    build: "heavy", skin: "deep", stance: "pockets", height: 1,
    hair: { style: "buzz", colour: "black", second: "grey" }, face: "stubble",
    top: { style: "shirt", colour: "khaki" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "brown",
    extras: [{ kind: "boots" }, { kind: "smudges", colour: "terracotta" }, { kind: "calm" }],
  },
  // Writes obituaries: a sharp black bob, all in black but for a mustard scarf (one warm light piece, or she is a silhouette
  // at night), arms folded, a yellow pen behind her ear.
  "house-marisol": {
    build: "slim", skin: "brown", stance: "folded",
    hair: { style: "bob", colour: "black" },
    top: { style: "turtleneck", colour: "charcoal" }, bottom: { style: "trousers", colour: "black" }, shoes: "black",
    extras: [{ kind: "pen", colour: "yellow" }, { kind: "scarf", colour: "mustard" }, { kind: "lashes" }, { kind: "calm" }],
  },
  // December's lead, a dancer: golden quiff, white shirt with the sleeves up, grey trousers, a brown belt, good shoes.
  "house-teo": {
    build: "athletic", skin: "fair", stance: "easy", height: 1,
    hair: { style: "quiff", colour: "blonde" },
    top: { style: "rolled", colour: "white" }, bottom: { style: "trousers", colour: "slate" }, shoes: "brown",
    extras: [{ kind: "belt", colour: "brown" }, { kind: "eyes", colour: "sky" }],
  },
  // Guards the museum by night: coils with copper ends, round glasses, a navy zip top, khaki trousers, her torch.
  "house-nell": {
    build: "average", skin: "brown", stance: "hold", height: -1,
    hair: { style: "coils", colour: "espresso", second: "copper" },
    top: { style: "ziptop", colour: "navy", trim: "silver" }, bottom: { style: "trousers", colour: "khaki" }, shoes: "black",
    extras: [{ kind: "glasses", colour: "mustard" }, { kind: "torch", colour: "grey" }],
  },
  // Gardens without asking: long dark waves, freckles, a loose linen shirt, jeans, seedlings in a tote.
  "house-ines": {
    build: "slim", skin: "tan", stance: "hip",
    hair: { style: "waves", colour: "espresso" },
    top: { style: "shirt", colour: "cream" }, bottom: { style: "jeans", colour: "denim" }, shoes: "leather",
    extras: [{ kind: "tote", colour: "sand" }, { kind: "freckles" }],
  },
  // Mends bicycles: shaggy black hair going grey, stubble, an olive trucker jacket over black, one small bag.
  "house-lior": {
    build: "average", skin: "fair", stance: "pockets",
    hair: { style: "shag", colour: "black", second: "grey" }, face: "stubble",
    top: { style: "jacket", colour: "olive", under: "black", trim: "brown" }, bottom: { style: "trousers", colour: "brown" }, shoes: "brown",
    extras: [{ kind: "satchel", colour: "tan" }, { kind: "boots" }, { kind: "eyes", colour: "grey" }],
  },
  // Sets routes at the climbing wall: a platinum pixie, a grey-blue jacket, shorts, old boots, a violet chalk bag. A woman of
  // thirty at full height and with lashes: a step shorter and with rosy cheeks, the pixie and the shorts read as a boy of twelve.
  "house-kaz": {
    build: "athletic", skin: "fair", stance: "hip",
    hair: { style: "pixie", colour: "platinum" },
    top: { style: "jacket", colour: "steel", under: "navy", trim: "brown" }, bottom: { style: "shorts", colour: "denim" }, shoes: "brown",
    extras: [{ kind: "chalkbag", colour: "violet" }, { kind: "lashes" }, { kind: "boots" }, { kind: "eyes", colour: "sky" }, { kind: "calm" }],
  },
  // Runs the swan pedalos: a low dark ponytail going grey, a captain's navy coat buttoned to the neck with brass on it and a
  // cream collar inside (one warm light piece, or she is a silhouette at night), the scorecard. The ponytail covers the back
  // of the collar, so it is tied in the brass of her buttons (a yellow tie is drawn in their very colour): from behind at
  // night she is not one navy shape.
  "house-odalys": {
    build: "average", skin: "tan", stance: "hold",
    hair: { style: "ponytail", colour: "black", second: "grey" },
    top: { style: "greatcoat", colour: "navy", under: "cream", trim: "mustard" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "black",
    extras: [{ kind: "clipboard" }, { kind: "boots" }, { kind: "tie", colour: "yellow" }, { kind: "stern" }],
  },
  // Mends clocks: a brown tweed waistcoat with gold buttons, cream sleeves, a watch chain, hands in his pockets.
  "house-barnaby": {
    build: "broad", skin: "fair", stance: "pockets",
    hair: { style: "fade", colour: "espresso" }, face: "stubble",
    top: { style: "waistcoat", colour: "leather", under: "cream", trim: "mustard" }, bottom: { style: "trousers", colour: "brown" }, shoes: "brown",
    extras: [{ kind: "watchchain", colour: "mustard" }, { kind: "calm" }],
  },
};

export const LOCAL_LOOKS: Record<string, Look> = {
  // Photographs everyone for the paper: tall and lean, a low dark beanie, a rust jacket over a white hood, his camera.
  "local-gull": {
    build: "slim", skin: "light", stance: "easy", height: 2,
    hair: { style: "crop", colour: "grey" }, face: "stubble",
    top: { style: "hooded", colour: "orange", under: "white" }, bottom: { style: "trousers", colour: "slate" }, shoes: "tan",
    extras: [{ kind: "beanie", colour: "charcoal" }, { kind: "camera" }, { kind: "boots" }, { kind: "blush" }],
  },
  // Sells the catch: small and round, a red headscarf, a cream jumper, a long sea-green apron, white boots, a fish.
  "local-nan": {
    build: "stout", skin: "light", stance: "hold", height: -2,
    hair: { style: "crop", colour: "grey" },
    top: { style: "jumper", colour: "cream" }, bottom: { style: "trousers", colour: "slate" }, shoes: "white",
    extras: [{ kind: "headscarf", colour: "red" }, { kind: "longapron", colour: "teal" }, { kind: "fish" }, { kind: "blush" }, { kind: "boots" }],
  },
  // Cooks nights at the diner: silver curls round a paper cap, a red tunic, a white apron, a towel over her shoulder.
  "local-dot": {
    build: "stout", skin: "deep", stance: "hip", height: -2,
    hair: { style: "cropcurls", colour: "silver" },
    top: { style: "tunic", colour: "red", trim: "white" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "white",
    extras: [{ kind: "cookcap", colour: "white" }, { kind: "halfapron", colour: "white" }, { kind: "towel", colour: "white" }, { kind: "grin" }],
  },
  // The launderette's one regular: a cloud of white hair, a walrus moustache, a sky cardigan, red slippers, his washing.
  "local-sal": {
    build: "slim", skin: "olive", stance: "easy", height: -2,
    hair: { style: "wisps", colour: "silver" }, face: "walrus", faceColour: "silver",
    top: { style: "cardigan", colour: "sky", under: "cream" }, bottom: { style: "trousers", colour: "leather" }, shoes: "red",
    extras: [{ kind: "sack", colour: "cream" }],
  },
  // Sells the arcade's tokens: a cyan undercut, a violet satin bomber with a gold disc on the back, a chrome changer.
  "local-tuck": {
    build: "slim", skin: "fair", stance: "hip",
    hair: { style: "undercut", colour: "cyan", second: "black" },
    top: { style: "bomber", colour: "violet", trim: "aqua" }, bottom: { style: "jeans", colour: "black" }, shoes: "white",
    extras: [{ kind: "disc", colour: "mustard" }, { kind: "changer" }],
  },
  // Sells tickets for a ferry that never leaves: a captain's cap on white curls, a blue coat with gold buttons, open over cream.
  "local-marge": {
    build: "stout", skin: "fair", stance: "easy", height: -1,
    hair: { style: "cropcurls", colour: "silver" },
    top: { style: "opencoat", colour: "blue", under: "cream", trim: "mustard" }, bottom: { style: "trousers", colour: "navy" }, shoes: "black",
    extras: [{ kind: "captaincap", colour: "white" }, { kind: "satchel", colour: "tan" }, { kind: "tickets" }, { kind: "blush" }],
  },
  // Keeps the bookshop open out of spite: a long grey plait, a bottle-green cardigan to the knee, a red book.
  "local-hesper": {
    build: "slim", skin: "pale", stance: "hold", height: 1,
    hair: { style: "plait", colour: "grey" },
    top: { style: "longcardigan", colour: "bottle", under: "cream" }, bottom: { style: "midi", colour: "aubergine" }, shoes: "leather",
    extras: [{ kind: "book", colour: "red" }, { kind: "tie", colour: "red" }, { kind: "boots" }, { kind: "lashes" }, { kind: "calm" }],
  },
  // Tends the jazz bar: her hair up in a puff, gold hoops, a magenta shirt, a long dark apron, a bar towel.
  "local-pilar": {
    build: "average", skin: "deep", stance: "hip",
    hair: { style: "puff", colour: "black" },
    top: { style: "rolled", colour: "magenta" }, bottom: { style: "trousers", colour: "black" }, shoes: "black",
    extras: [{ kind: "bistro", colour: "slate" }, { kind: "towel", colour: "white" }, { kind: "earrings", colour: "mustard" }, { kind: "lashes" }, { kind: "lipstick", colour: "burgundy" }],
  },
  // Busks by the lake: long grey hair under a rust beanie, a great grey beard, a moss coat, a guitar.
  "local-fogg": {
    build: "slim", skin: "fair", stance: "easy", height: 1,
    hair: { style: "shag", colour: "grey" }, face: "fullbeard",
    top: { style: "coat", colour: "moss", under: "cream" }, bottom: { style: "jeans", colour: "indigo" }, shoes: "brown",
    extras: [{ kind: "beanie", colour: "terracotta" }, { kind: "guitar", colour: "mustard" }, { kind: "boots" }],
  },
  // Brings the post: an amber cap with a ponytail through the back of it, an amber gilet with pale bands, a parcel.
  "local-bex": {
    build: "athletic", skin: "brown", stance: "hold", height: -1,
    hair: { style: "ponytail", colour: "espresso" },
    top: { style: "gilet", colour: "mustard", under: "navy", trim: "cream" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "white",
    extras: [{ kind: "baseballcap", colour: "mustard" }, { kind: "parcel" }, { kind: "tie", colour: "navy" }],
  },
  // Lets the rooms above the café: small and upright, a mustard headscarf over grey curls, a burgundy cardigan, her ledger.
  "local-pell": {
    build: "stout", skin: "olive", stance: "hold", height: -1,
    hair: { style: "cropcurls", colour: "grey" },
    top: { style: "cardigan", colour: "burgundy", under: "cream" }, bottom: { style: "midi", colour: "charcoal" }, shoes: "black",
    extras: [{ kind: "headscarf", colour: "mustard" }, { kind: "clipboard" }, { kind: "earrings", colour: "mustard" }, { kind: "stern" }],
  },
  // Teaches surfing: sun-bleached and wind-burnt, a coral zip top over black, board shorts in any weather, a towel.
  "local-kit": {
    build: "athletic", skin: "tan", stance: "akimbo", height: 1,
    hair: { style: "tousled", colour: "blonde" },
    top: { style: "ziptop", colour: "coral", under: "black", trim: "white" }, bottom: { style: "shorts", colour: "teal" }, shoes: "sand",
    extras: [{ kind: "towel", colour: "yellow" }, { kind: "freckles" }, { kind: "grin" }],
  },
  // Answers the town's letters from a park bench: a silver bun, round glasses, a lilac duster, a pen and the day's post.
  "local-coral": {
    build: "average", skin: "brown", stance: "clasped",
    hair: { style: "bun", colour: "silver" },
    top: { style: "duster", colour: "lilac", under: "cream" }, bottom: { style: "trousers", colour: "plum" }, shoes: "leather",
    extras: [{ kind: "glasses" }, { kind: "pen" }, { kind: "paper" }, { kind: "necklace", colour: "mustard" }, { kind: "calm" }],
  },
};
