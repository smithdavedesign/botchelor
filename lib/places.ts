/**
 * Where two characters said they'd go, as a place on the show (David, 2026-10-18: "if it exists use it otherwise add it
 * as a feedback loop for a new scene requested. If the scene doesnt exist let's just use a placeholder generic
 * background"). Deterministic and free:
 *
 *  - one of their homes ("my place", "back to yours") → "home@Chud's place": a living room and a kitchen (PG: never a
 *    bedroom);
 *  - a kind of place the library has ("coffee" → the corner café, "the east wing" → the museum after dark);
 *  - a place the library doesn't have, named with a place word ("the aquarium") → "elsewhere@the aquarium": the
 *    generic background with its own name, and a scene request (lib/scenes.ts);
 *  - nothing nameable → null, and the date is dealt a venue as before.
 */
import { shortName } from "./names";
import { checkShowText } from "./safety";
import { DATE_VENUES, PLACE_LABEL_MAX, type PlaceId, placeLabel, type VenueId, venueIdFor, venueName } from "./venues";

/**
 * #2683: the galleries that aren't art: a theatre's fly gallery, a shooting gallery, the peanut gallery, a press or public
 * gallery (a parliament's or a court's), a minstrels' gallery, a viewing or whispering gallery, an organ gallery. A
 * lookbehind, so the gallery keyword doesn't fire after one of these words.
 */
const GALLERY_NOT_ART = String.raw`(?<!\b(?:fly|shooting|peanut|press|public|strangers['’]?|minstrels?['’]?|viewing|spectators?['’]?|organ|whispering|choir)[\s-]+)`;

/** The specific places first (2026-10-18), so "surfing" isn't just the beach and "a pub quiz" isn't the rooftop. */
const SPECIFIC: [RegExp, VenueId][] = [
  [/\b(sky ?div\w*|parachut\w*|free ?fall)\b/i, "skydive"],
  [/\b(surf\w*|wetsuits?)\b/i, "surf_lesson"],
  [/\b(safari|lions?|giraffes?|zebras?|savann?ah?)\b/i, "safari"],
  [/\b(hot air balloon|balloon ride)\b/i, "hot_air_balloon"],
  [/\b(silent disco)\b/i, "silent_disco"],
  [/\b(night ?club|clubbing|dance ?floor|dj)\b/i, "nightclub"],
  [/\b(dive bar|pub|trivia|quiz night|pints?)\b/i, "dive_bar"],
  [/\b(escape room)\b/i, "escape_room"],
  [/\b(flat-?pack|furniture (?:shop|store)|showroom)\b/i, "flat_pack"],
  [/\b(pottery|ceramics?|potter'?s wheel)\b/i, "pottery_class"],
  [/\b(bowling|ten-?pin)\b/i, "bowling_alley"],
  [/\b(laundromat|laundrette|laundry)\b/i, "laundromat"],
  [/\b(ice ?skat\w*|skating|ice rink)\b/i, "ice_rink"],
  [/\b(cooking class|cook(?:ing)? together)\b/i, "cooking_class"],
  [/\b(haunted|ghost tour|ghosts?)\b/i, "haunted_house"],
  // Chud × Nell (2026-10-18) agreed "the east wing" ten times over: it's the museum.
  // #2683 (the 2026-12-04-1047 run: a move to "the fly gallery", a theatre's catwalk, was dealt the museum): a gallery is
  // the museum's unless a word in front makes it another kind (GALLERY_NOT_ART), which keeps their own words.
  [new RegExp(String.raw`\b(museum|dinosaurs?|fossils?|east wing|west wing|sculpture (?:hall|garden)s?|exhibits?|exhibition|${GALLERY_NOT_ART}galler(?:y|ies))\b`, "i"), "museum_night"],
  [/\b(camping|campsite|tent|campfire)\b/i, "rainy_campsite"],
  [/\b(yoga|goats?)\b/i, "goat_yoga"],
  [/\b(pedalo|pedal ?boat|swan boat|rowing boat|boating lake)\b/i, "swan_pedalo"],
  [/\b(murder mystery|whodunn?it)\b/i, "murder_mystery"],
  [/\b(ballroom|waltz|tango|foxtrot)\b/i, "ballroom_lesson"],
  [/\b(paintball)\b/i, "paintball"],
  [/\b(horse ?back|horse ?riding|trail ride|horses?)\b/i, "trail_ride"],
  [/\b(comedy|stand-?up|open mic)\b/i, "comedy_club"],
  [/\b(climbing|bouldering|climb)\b/i, "climbing_wall"],
  // 2026-11-17: the themed nights. A plain "cave" stays a place of their own (the caves someone made things in,
  // tests/mcp-run-0215.test.ts); a cavern, a crystal cave or lava is the cavern lounge. A ghost tour of a manor is still
  // the haunted house: that pattern comes first. Before the phase-two venues, so the manor's library isn't the bookshop.
  [/\b(manors?|gothic)\b/i, "gothic_manor"],
  [/\b(picnics?|meadows?)\b/i, "countryside_picnic"],
  [/\b(space ?stations?|spaceships?|starships?|in orbit|zero[ -]?g(?:ravity)?)\b/i, "space_lounge"],
  [/\b(caverns?|crystal caves?|lava)\b/i, "cavern_lounge"],
  // 2026-10-25 (prod scene requests: "the night market", "the 24-hour diner", "the sea wall" all landed on the
  // placeholder): the eight phase-two venues were never wired in here, so plans and moves to places the library has a
  // reviewed set for were drawing throwaway sets instead. Named-place detection runs after SPECIFIC, so these win.
  [/\b(night market|hawker|food stalls?)\b/i, "night_market"],
  [/\b(diners?|milkshakes?)\b/i, "late_night_diner"],
  [/\b(cinema|movies?|films?|picture house|matinee)\b/i, "old_cinema"],
  // Just the activity: a named "the observatory" or "the planetarium" is its own building, and stays a named place.
  [/\b(stargaz\w*|telescopes?)\b/i, "stargazing_hill"],
  [/\b(book ?shops?|bookstores?|librar(?:y|ies))\b/i, "late_bookshop"],
  [/\b(piers?|boardwalk|promenade|esplanade|seafront|sea ?wall|harbou?r wall|breakwater|jetty|quay(?:side)?)\b/i, "pier_at_night"],
  [/\b(jazz|blues|saxophone|live music)\b/i, "jazz_bar"],
  [/\b(city walk|night walk|evening stroll|long walk home)\b/i, "city_walk"],
];

/**
 * Kinds of place the library has a set for, in order. Most are that place ("coffee" is the café). The `near` ones are
 * only something like it: casual food has no venue of its own, so the café is the nearest kind of place (run 2: a
 * food-truck plan got the rooftop), and any bar is the rooftop's. A near one can set a date that names nowhere in
 * particular, but never stands in for a place they named: "the night market" stays the night market (a 2026-10-18 move
 * landed two characters "at a corner café that closes in an hour" while they talked about the market).
 */
const KINDS: [RegExp, VenueId, "near"?][] = [
  // No \b after "é": JavaScript's \b is ASCII-only, so "café" never matched (a 2026-10-18 move to "the corner café").
  [/\b(coffee|caf[eé](?![a-z])|espresso|latte|pastr\w*|croissant)(?![a-z])/i, "corner_cafe"],
  [/\b(karaoke)\b/i, "karaoke_booth"],
  [/\b(arcade|pinball)\b/i, "retro_arcade"],
  [/\b(beach|ocean|shore)\b/i, "night_beach"],
  // Not a car park (#1119: "the top floor of a car park" was dealt the botanic park), which keeps their own words.
  // A picnic is the countryside picnic's now (SPECIFIC, 2026-11-17).
  [/(?<!\bcar[\s-]?)\bpark\b|\b(garden|botanic|greenhouse)\b/i, "botanic_park"],
  // "night market" and "diner" moved to SPECIFIC (2026-10-25): they're venues of their own now.
  [/\b(food truck|street food|chill?i|tacos?|noodles?|ramen|dumplings?|stall|burgers?|pizza|fries|sandwich(?:es)?|brunch|breakfast|bagels?)\b/i, "corner_cafe", "near"],
  [/\b(rooftop|cocktails?)\b/i, "rooftop_bar"],
  [/\b(bar)\b/i, "rooftop_bar", "near"],
  [/\b(restaurant|tasting menu)\b/i, "tasting_menu"],
];
const kind = (t: string, near: boolean): VenueId | undefined => KINDS.find(([re, , n]) => Boolean(n) === near && fires(re, t))?.[1];

/**
 * #2532 (the 2026-12-03 runs: "Cable Street ghost sign" became the haunted house, "a mobile library van" the bookshop, "a
 * rooftop pigeon loft" a rooftop bar): a keyword followed by one of these names something else, so it isn't that venue.
 */
const OTHER_THING = /^[\s-]+(?:signs?|signposts?|vans?|bus(?:es)?|cards?|kitchens?|towns?|writers?|stor(?:y|ies)|lofts?|pigeons?|ships?|tickets?|posters?|murals?|adverts?|fines?|nets?|peppers?)(?![\p{L}])/iu;
const GLOBAL = new WeakMap<RegExp, RegExp>();
/** Whether a keyword pattern names its venue somewhere in `t`: a match that only modifies another noun doesn't count. */
function fires(re: RegExp, t: string): boolean {
  let g = GLOBAL.get(re);
  if (!g) GLOBAL.set(re, (g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`)));
  for (const m of t.matchAll(g)) if (!OTHER_THING.test(t.slice(m.index + m[0].length))) return true;
  return false;
}

/**
 * Things to do that the library has no set for yet: they become the placeholder with a name ("elsewhere@the cinema"),
 * and their scene requests show which sets to make next.
 */
const ACTIVITIES: [RegExp, string][] = [
  // 2026-10-25: cinema, observatory/planetarium, bookshop, pier and live music left this list for SPECIFIC: the
  // phase-two venues (old_cinema, stargazing_hill, late_bookshop, pier_at_night, jazz_bar) are the library's own sets.
  [/\b(concert|gig)\b/i, "the concert"],
  [/\b(observatory)\b/i, "the observatory"],
  [/\b(planetarium)\b/i, "the planetarium"],
  [/\b(theatre|theater|musical)\b/i, "the theatre"],
  [/\b(zoo)\b/i, "the zoo"],
  [/\b(aquarium)\b/i, "the aquarium"],
  [/\b(hik(?:e|es|ing)|trek(?:king)?)\b/i, "the hiking trail"],
  [/\b(bike ride|cycling|bikes)\b/i, "the bike path"],
  [/\b(swim(?:ming)?|lido)\b/i, "the lido"],
  [/\b(wine tasting|vineyard|winery)\b/i, "the vineyard"],
  [/\b(farmers'? market|flea market|market)\b/i, "the market"],
  [/\b(mini ?golf|crazy golf)\b/i, "the mini golf course"],
  [/\b(funfair|carnival|ferris wheel)\b/i, "the funfair"],
  [/\b(spa|sauna)\b/i, "the spa"],
  [/\b(boat trip|ferry)\b/i, "the ferry"],
  [/\b(lighthouse)\b/i, "the lighthouse"],
];

/** Words that only hint at a kind of place: a named place ("a walk to the observatory") wins over them. */
const HINTS: [RegExp, VenueId][] = [
  [/\b(tea)\b/i, "corner_cafe"],
  [/\b(sing|song|duet)\b/i, "karaoke_booth"],
  [/\b(games?|high score)\b/i, "retro_arcade"],
  [/\b(sea|waves)\b/i, "night_beach"],
  [/\b(walk|plants)\b/i, "botanic_park"],
  [/\b(drinks)\b/i, "rooftop_bar"],
  [/\b(dinner|tasting|courses|chef)\b/i, "tasting_menu"],
];

/** Every keyword in the order it's tried: the old PLAN_VENUES order, so a plan that named a venue before still does. */
export const PLACE_KEYWORDS: readonly [RegExp, VenueId][] = [...SPECIFIC, ...KINDS.map(([re, v]): [RegExp, VenueId] => [re, v]), ...HINTS];

/** The library venue a text names, or null (lib/relationships.ts venueForPlan reads plans with it). */
export function venueFor(text: string): VenueId | null {
  return PLACE_KEYWORDS.find(([re]) => fires(re, text))?.[1] ?? null;
}

/** One of their homes. "mine"/"my place" is the sender's; "yours"/"your place" is the other's. A bedroom is a living room. */
const MY_HOME = /\b(?:(?:my|our) (?:place|flat|apartment|house|home|kitchen|balcony|living room|studio|loft|bedroom|room)\b|(?:back to|over to|round to|at|to) mine\b|come (?:over|round)\b(?! to (?:the|a|an|this|that)\b)|i'll cook\b|let me cook\b)/i;
const YOUR_HOME = /\b(?:your (?:place|flat|apartment|house|home|kitchen|balcony|living room|studio|loft|bedroom|room)|(?:back to|over to|round to|at|to) yours)\b/i;

/** The words a named place ends on ("the observatory", "the top of the hill", "that tiny ramen bar"). */
const PLACE_NOUNS = new Set(
  (
    "observatory planetarium gallery library bookshop bookstore market garden gardens pier harbour harbor lake river riverbank " +
    "canal bridge tower station platform cinema theatre theater studio bakery bistro brasserie trattoria pub bar café cafe " +
    "restaurant diner terrace hill hilltop forest woods trail path wing hall museum zoo aquarium rink pool lido court club stadium " +
    "field farm orchard vineyard winery brewery distillery chapel castle palace ruins island boat ferry train tram plaza " +
    "square street alley corner shop store mall spa sauna track canyon cave waterfall mountain summit cliff cliffs lighthouse " +
    "dock docks marina port lobby lounge booth stall truck stand place spot joint conservatory fair funfair carnival circus " +
    "festival concert gig opera ballet mill barn meadow valley lookout viewpoint overlook roof rooftop beach park greenhouse " +
    // 2.7.0 (#643, the 2026-10-22-0215 run): a bell founder and a cheese-cave keeper planned "the foundry" and "the caves",
    // and the second date was dealt the long walk home: the places people work and make things are places too.
    "foundry forge smithy workshop kiln cellar caves cavern grotto quarry yard boatyard shipyard boathouse " +
    "warehouse factory atelier bakehouse creamery dairy deli tavern inn taproom speakeasy teahouse tearoom " +
    "cathedral church abbey belfry clocktower windmill watermill arboretum glasshouse bandstand gazebo pavilion " +
    "promenade boardwalk esplanade seafront waterfront quay quayside wharf jetty towpath cove bay lagoon dunes " +
    "courtyard cloister maze labyrinth crypt catacombs tunnel tunnels allotment stables paddock velodrome arena auditorium " +
    // #2532: "the breakwater" is a place of its own when the date is at the pier.
    "breakwater seawall loft"
  ).split(" "),
);
/** Place words too plain to name a place alone: "the place" is nowhere; "that little noodle place" is somewhere. */
const PLAIN_NOUNS = new Set("place spot joint corner stand stall shop store street track path field club hall court".split(" "));
/**
 * Where a named place starts: after a preposition, an "how about…", or a verb of going to see one ("visit the foundry",
 * "show you the caves": 2.7.0, #643), with an article in front of it.
 */
const NAMED = /\b(?:at|to|by|in|inside|outside|near|on|under|up|from|over|along|across|down|around|through|into|past|behind|how about|what about|fancy|try|visit|see|show you|tour|explore)\s+((?:the|a|an|that|this|some|our)\s+[^.,!?;:()"“”\n]{2,80})/gi;
/** The show stays PG: none of these is a date venue, whatever the texts say. */
// Not date venues on this PG show: a bedroom etc., and a car/van (a 2026-10-18 move put two of them in a car, where one
// said "come sit on my lap" over a revving engine). A move or plan naming one of these is dropped.
const NOT_A_VENUE = /\b(bed|beds|bedroom|bathroom|bath|shower|hotel room|motel|my room|your room|cars?(?![\s-]?parks?\b)|van|vehicle|back ?seat|backseat)\b/i;
// #2307 (an agent's own date was refused "the tram depot after the last car": a tram car). A car on rails or on a cable
// is public transport, not the car above, so the rule reads past it: one named as such ("the dining car", "a cable
// car", but "my street car" is somebody's car), and "the last car" or "the first car" where the place also names a
// tram, a train or the like (a "rear car seat" is a back seat still). Only that car is read past: "my car by the tram
// stop" and "the hotel room above the tram depot" are refused as before.
const RAIL_CAR = /(?<!\b(?:my|your|his|her|our|their)\s(?:\S+\s)?)\b(?:tram|tramway|street|cable|trolley|train|rail|railway|railroad|subway|metro|funicular|monorail|dining|buffet|bar|lounge|observation)[\s-]cars?\b/gi;
// #2537 (the 2026-12-03-1651 run: "the funicular, last car up" was refused as a car): "the" is optional, since there it
// belongs to the funicular. Never somebody's own ("my last car").
const LAST_CAR = /(?<!\b(?:my|your|his|her|our|their)\s(?:very\s)?)\b(?:the )?(?:very )?(?:last|first|final|front|rear|end|middle) cars?\b(?![\s-]seats?\b)/gi;
const ON_RAILS = /\b(?:trams?|tramways?|trains?|trolleys?|street[\s-]?cars?|cable[\s-]cars?|rail(?:way|road|yard)?s?|subways?|metros?|funiculars?|monorails?)\b/i;
// Never past a bedroom on rails (a sleeper, a couchette, a compartment) or a private car: a place that names one of
// these keeps its car, and is refused for it.
const PRIVATE_ON_RAILS = /\b(?:sleepers?|sleeping|couchettes?|compartments?|berths?|bunks?|roomettes?|private)\b/i;
// #2532 (a visitor's date "in the back of a mobile library van"): a van that's a public counter, like a food truck, isn't
// the van above. Somebody's own van ("my ice-cream van") is still refused.
const PUBLIC_VAN = /(?<!\b(?:my|your|his|her|our|their)\s(?:\S+\s)?)\b(?:(?:mobile\s+)?librar(?:y|ies)|book|ice[\s-]?cream|food|coffee|burger|chip|street[\s-]food)[\s-]vans?\b/gi;
// #2630 (the 2026-12-04-0345 run: "the paint shed under car four", a funicular's car, was refused as a car): a numbered car
// ("car four", "car 3", "car no. 2") is one of a line's cars, as "the last car" is; a private car is never numbered so.
// Never somebody's own ("my car 4") or its seats ("car 4 back seat" still names a back seat).
const NUMBERED_CAR = /(?<!\b(?:my|your|his|her|our|their)\s(?:\S+\s)?)\bcars?\s+(?:no\.?\s*|number\s+)?(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?![\s-]seats?\b)/gi;
/** Whether a place's words name somewhere the show won't film a date: NOT_A_VENUE, read past the cars that run on rails. */
function notAVenue(label: string): boolean {
  if (PRIVATE_ON_RAILS.test(label)) return NOT_A_VENUE.test(label);
  const rest = ON_RAILS.test(label) ? label.replace(LAST_CAR, " ") : label;
  return NOT_A_VENUE.test(rest.replace(RAIL_CAR, " ").replace(NUMBERED_CAR, " ").replace(PUBLIC_VAN, " "));
}
/** A link or a handle. */
const LINKISH = /https?:|www\.|@\w|\.\w{2,4}\//i;
// #2587 (the 2026-12-03-2250 run: "the old 1911 footbridge" was refused as "a long number"): a number in a place's words
// used to be refused from three digits. A year (1000 to 2099, "the 1920s ballroom" too) is a word of the place's name.
// Still refused: any other run of three or more digits (a phone number, a code, "12345"), and a house number on a street
// ("221 Baker Street": a real address).
const isYear = (digits: string): boolean => digits.length === 4 && Number(digits) >= 1000 && Number(digits) <= 2099;
// #2643 (the 2026-12-04-0551 run: "Idris bell tower, 212 steps up" was refused as "a long number"): a three- or four-digit
// count of something ("212 steps", "the 300-seat cinema", "the 102nd floor bar") or a route's or a platform's number
// ("Route 101 diner", "Platform 934") is a word of the place too. Never an age ("100 years old" is still refused), never
// five digits or more, and never a number set beside another run of digits ("555 0199", "Route 555-0199": a phone shape).
const COUNTED = /^(?:st|nd|rd|th)?[\s-]*(?:steps?|stairs?|stair(?:case|way)s?|floors?|stor(?:ey|ie|y)s?|feet|foot|ft|met(?:re|er)s?|m|km|kilomet(?:re|er)s?|miles?|yards?|seats?|seater|rooms?)\b/i;
const ROUTE_WORD = /\b(?:route|bus|line|platform|gate|pier|track|tram)\s*(?:no\.?\s*|number\s+)?$/i;
const DIGITS_AFTER = /^[\s.()-]{0,3}\d/;
const DIGITS_BEFORE = /\d[\s.()-]{0,3}$/;
function namingNumber(label: string, at: number, digits: string): boolean {
  if (digits.length > 4) return false;
  const before = label.slice(0, at);
  const after = label.slice(at + digits.length);
  if (DIGITS_AFTER.test(after) || DIGITS_BEFORE.test(before)) return false;
  return COUNTED.test(after) || ROUTE_WORD.test(before);
}
const longNumber = (label: string): boolean =>
  [...label.matchAll(/\d+/g)].some((m) => m[0].length >= 3 && !isYear(m[0]) && !namingNumber(label, m.index ?? 0, m[0]));
const STREET_ADDRESS = /\b\d{1,5}\s+(?:[\p{L}'’]+\s+){0,2}(?:street|road|rd|avenue|ave|lane|boulevard|blvd|drive|terrace|crescent|highway|hwy)(?![\p{L}-])/iu;
/** Whether a place's words carry a link, a handle, a long number or a street address: never kept as a place. */
const notWords = (label: string): boolean => LINKISH.test(label) || longNumber(label) || STREET_ADDRESS.test(label);

/** A named place the text points at ("the observatory"), or null when nothing in it reads like one. */
export function namedPlace(text: string): string | null {
  for (const m of text.matchAll(NAMED)) {
    const words = m[1].trim().split(/\s+/).slice(0, 6);
    // Cut at the first place word after the article: "the observatory tomorrow and…" → "the observatory".
    const noun = (w: string) => w.toLowerCase().replace(/['’]s$/, "");
    // 2026-10-23 ("dusk under the footbridge" was planned and the date landed elsewhere): a compound that ends on a place
    // word is a place too (footbridge, boathouse, clocktower), as long as the place word is 4+ letters.
    const isPlace = (w: string) => PLACE_NOUNS.has(noun(w)) || [...PLACE_NOUNS].some((n) => n.length >= 4 && noun(w).length > n.length + 2 && noun(w).endsWith(n));
    let end = words.findIndex((w, i) => i > 0 && isPlace(w));
    if (end < 1 || (end < 2 && PLAIN_NOUNS.has(noun(words[end])))) continue;
    // #2551 (the 2026-12-03-1828 run: a texted "lighthouse shop" read as the café): a place word right after it is the
    // place's own head ("the lighthouse shop", "the lighthouse gallery"), not two places.
    while (end + 1 < words.length && /^[\p{L}'’-]+$/u.test(words[end + 1]) && isPlace(words[end + 1])) end++;
    const label = words.slice(0, end + 1).join(" ").replace(/\s+/g, " ").trim();
    if (label.length > PLACE_LABEL_MAX || notWords(label) || notAVenue(label)) continue;
    if (!checkShowText({ label }).ok) continue;
    // "the" for "a"/"an"/"some": it's the place they agreed on, not one of many.
    return label.replace(/^(a|an|some)\s+/i, "the ");
  }
  return null;
}

/**
 * Where a text points, and how strong a destination it is (lib/plans.ts agreedPlan). A real destination — one of their
 * homes, a specific venue ("the bowling alley"), or a place named with a going cue ("come to the aquarium") — is
 * `strong`. A bare kind-of-place word, which is often just logistics ("I'll bring the coffee" is not a café), is weak,
 * so a strong destination earlier in the exchange outranks it. `loose` (#3119): the weak word isn't a kind of place itself,
 * only something had or done at one ("breakfast", "a song"), so it needs a plan's shape around it. Null when the text
 * names nowhere.
 */
export function placeProposal(text: string, from: string, to: string): { place: PlaceId; strong: boolean; loose?: true } | null {
  const t = text.slice(0, 300);
  if (MY_HOME.test(t)) return { place: `home@${shortName(from)}'s place`, strong: true };
  if (YOUR_HOME.test(t)) return { place: `home@${shortName(to)}'s place`, strong: true };
  const specific = SPECIFIC.find(([re]) => fires(re, t))?.[1];
  if (specific) return { place: specific, strong: true };
  const named = namedPlace(t) ?? ACTIVITIES.find(([re]) => re.test(t))?.[1];
  if (named) return { place: `elsewhere@${named}`, strong: true };
  const weak = kind(t, false);
  if (weak) return { place: weak, strong: false };
  const loose = kind(t, true) ?? HINTS.find(([re]) => fires(re, t))?.[1];
  return loose ? { place: loose, strong: false, loose: true } : null;
}

/**
 * A place as somebody said it, on one line and without the full stop. The lookbehind: 60,000 dots with a letter after them
 * were read again from every dot, 2 s each time a place is tidied (2026-12-27).
 */
export const placeSaid = (say: string): string => say.trim().replace(/\s+/g, " ").replace(/(?<![.!?])[.!?]+$/, "");

/** The same without the "to" or "at" it was said with: what a place kept in somebody's own words is called. */
export const labelFrom = (say: string): string => placeSaid(say).replace(/^(?:to|at|into|over to)\s+/i, "");

/**
 * Where a character on a date proposes moving to, from its own few words ("move": "my place", "the night market",
 * "somewhere quieter"): one of their homes, a library venue, or else the placeholder with their words for a name. Null
 * when the words can't name a place on the show (too long, a link, not PG, or filtered).
 */
export function movePlace(say: string, from: string, to: string): PlaceId | null {
  const text = placeSaid(say);
  if (!text || text.length > 80) return null;
  if (/^(?:mine|my (?:place|flat|apartment|house|home))$/i.test(text)) return `home@${shortName(from)}'s place`;
  if (/^(?:yours|your (?:place|flat|apartment|house|home))$/i.test(text)) return `home@${shortName(to)}'s place`;
  if (MY_HOME.test(text)) return `home@${shortName(from)}'s place`;
  if (YOUR_HOME.test(text)) return `home@${shortName(to)}'s place`;
  // #1535: a venue named by its id ("late_bookshop") or its name is that venue, under its own name.
  const byId = venueIdFor(text);
  if (byId && byId !== "elsewhere" && byId !== "home") return byId;
  // "Dex Okafor's place" (a 2026-10-18 move): one of their homes by name, which waits for the end of the night like any.
  const owner = /^(.+?)['’]s (?:place|flat|apartment|house|home|kitchen|balcony)$/i.exec(text.replace(/^(?:to|at|back to)\s+/i, ""))?.[1].toLowerCase();
  if (owner) {
    const whose = [from, to].find((n) => owner === n.toLowerCase() || owner === shortName(n).toLowerCase());
    if (whose) return `home@${shortName(whose)}'s place`;
  }
  // A library venue only when it IS the place; something merely like it keeps their own words, on the placeholder.
  const known = stockPlace(text);
  if (known) return known;
  return keptPlace(text);
}

/**
 * #2580 (the 2026-12-03-2143 run: "a maritime museum after closing" was dealt as the museum after dark, and the stored setting
 * and recap described its natural history hall under a T. rex): where a date booked with these words happens. As movePlace
 * reads them, except that words read as one of the show's sets (not named as it) keep their own words on that set
 * ("museum_night@a maritime museum after closing"): the set gives the backdrop and the venue id, the words name and
 * describe the place (venue() reads them as its name and prompt), so none of the set's own props contradicts them. Words
 * too long to keep (or that can't be kept) stay the set itself.
 */
export function bookedPlace(say: string, from: string, to: string): PlaceId | null {
  const at = movePlace(say, from, to);

  if (!at || at.includes("@") || venueIdFor(placeSaid(say)) === at) return at;
  // Words that only name the set ("the night market", "the museum") are the set, as it is.
  const core = placeCore(say).toLowerCase().replace(/^(?:the|a|an)\s+/, "");
  if (core && venueName(at).toLowerCase().includes(core)) return at;
  const words = placeLabel(keptPlace(say));
  return words ? (`${at}@${words}` as PlaceId) : at;
}

/** A place's own words as a place of their own ("elsewhere@…"), or null when they can't name one on the show. */
export function keptPlace(say: string): PlaceId | null {
  const label = labelFrom(say);
  if (!label || label.length > PLACE_LABEL_MAX || notWords(label) || notAVenue(label) || !checkShowText({ label }).ok) return null;
  return `elsewhere@${label}`;
}

/**
 * #2532: the part of a place's words that names it, its head: "Breakwater at dawn" → "Breakwater", "the funicular, last car
 * up" → "the funicular", "the back of a mobile library van" → "a mobile library van".
 */
const PART_OF = /^(?:(?:the|a|an)\s+)?(?:(?:very|far|other)\s+)?(?:back|top|end|edge|front|middle|foot|bottom|side|roof|steps|top floor|upper deck|corner)\s+of\s+/i;
const CORE_END = /\s*(?:[,;:()—–]|\s-\s|\b(?:at|by|on|in|near|with|under|over|beside|behind|after|before|during|for|from|off|outside|inside|above|below|past|across|along|around|until|till|of|to|tonight|today|tomorrow|then|and|or|where|which|that)\b)/i;
export function placeCore(say: string): string {
  const t = say.trim().replace(/\s+/g, " ").replace(/^(?:to|at|into|over to|back to)\s+/i, "").replace(PART_OF, "");
  const end = CORE_END.exec(t);
  return (end && end.index > 0 ? t.slice(0, end.index) : t).trim();
}
const WORDS = /[\p{L}\p{N}'’-]+/gu;
/** Words after a venue's keyword that leave it that kind of place ("the jazz bar", "a pottery studio", "a museum tour"). */
const SAME_PLACE = new Set(
  ("bar bars club lounge room rooms hall house shop store class classes lesson lessons session sessions night nights tour tours ride rides " +
    "trip trips date dates spot alley lane lanes rink wall booth stall venue centre center studio gym school parlour parlor deck terrace " +
    "garden gardens park pit floor show party evening quiz theatre theater").split(" "),
);
/** Words before a keyword that don't make it a different place ("the corner café", "a little bookshop"). */
export const isPlaceWord = (w: string): boolean => {
  const n = w.toLowerCase().replace(/['’]s$/, "");
  return n.split("-").some((p) => PLACE_NOUNS.has(p) && !PLAIN_NOUNS.has(p));
};
/** The stock sets with a time of day of their own: an agent's dawn there is another place ("Breakwater at dawn"). */
const NIGHT_SETS = new Set<VenueId>(["night_beach", "museum_night", "laundromat", "late_night_diner", "night_market", "pier_at_night", "late_bookshop", "gothic_manor", "stargazing_hill", "old_cinema"]);
const DAYTIME = /\b(?:dawn|sunrise|daybreak|first light|morning|noon|midday|lunch(?:time)?|afternoon|daytime|daylight|breakfast|brunch)\b/i;

/**
 * Whether a keyword names the place these words are, not something about it: it's the head of the place's words, or
 * followed only by words that keep it that kind of place ("the jazz bar"), and nothing before it names another place
 * it belongs to ("the rink café" is the rink's café, not the stock corner café).
 */
function headsPlace(re: RegExp, core: string): boolean {
  let g = GLOBAL.get(re);
  if (!g) GLOBAL.set(re, (g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`)));
  for (const m of core.matchAll(g)) {
    const after = core.slice(m.index + m[0].length).match(WORDS) ?? [];
    if (!after.every((w) => SAME_PLACE.has(w.toLowerCase()))) continue;
    const before = core.slice(0, m.index).match(WORDS) ?? [];
    if (before.some((w) => isPlaceWord(w) && !re.test(w))) continue;
    return true;
  }
  return false;
}

/**
 * The stock set an agent's own place words are (#2532), or null when they name somewhere else and keep their words: the
 * keyword has to be the place itself, not a word in another place's name ("Cable Street ghost sign", "a mobile library
 * van", "a rooftop pigeon loft", "the rink café"), and a night set isn't a place named for the daytime ("Breakwater at
 * dawn" isn't the pier at night).
 */
export function stockPlace(say: string): VenueId | null {
  const core = placeCore(say);
  if (!core) return null;
  for (const [re, v, near] of [...SPECIFIC, ...KINDS]) {
    if (near || !headsPlace(re, core)) continue;
    if (NIGHT_SETS.has(v) && DAYTIME.test(say)) continue;
    return v;
  }
  return null;
}

/**
 * #2532: what became of a place's words, said when they were dealt as one of the show's sets ('Your "move" "the breakwater"
 * read as The pier at night, the closest set the show has…'), or null when they were kept as they are.
 */
export function placeMappedNote(say: string, to: PlaceId, who = "Your words"): string | null {
  const id = to.split("@")[0];
  if (id === "elsewhere" || id === "home" || venueIdFor(say) === to) return null;
  return `${who} "${say.trim().replace(/\s+/g, " ").slice(0, 80)}" read as ${venueName(to)}, the closest set the show has: a place it has no set for keeps your words.`;
}

/**
 * Why movePlace turned these words down, in a sentence for the booker (#1108: one sentence for every cause, so a
 * 47-character place looked like a content refusal). It names the limit, never the content rules themselves.
 */
export function placeRefusedWhy(say: string): string {
  const label = labelFrom(say);
  // #2558 (the 2026-12-03-1935 run: a 56-character place passed, a 54-character one didn't, read as inconsistent): the limit
  // is on words kept as they are; words the show reads as one of its own sets (stockPlace) aren't kept, so they can run longer.
  if (label.length > PLACE_LABEL_MAX) return `It's too long: ${PLACE_LABEL_MAX} characters at most, and yours is ${label.length}. A place in your own words is kept to that length (a longer one passes only when it reads as one of the show's own sets, which then replaces your words). Name the place; the details can come up on the date.`;
  if (LINKISH.test(label)) return "It looks like a link or a handle: name the place in words.";
  // #2587: the cause by name (a year was called "a long number").
  if (STREET_ADDRESS.test(label)) return "It reads as a street address (a number on a street): name the place, not where it is on the street.";
  if (longNumber(label)) return "It has a long number in it, like a phone number or a code (a year such as 1911 is fine): name the place in words.";
  if (notAVenue(label)) return "It names a bed, bathroom, hotel room or car: dates are filmed in public places or at one of their homes.";
  return "Its words didn't pass the show's content check: keep it PG.";
}

/**
 * Where a couple's morning-after plan points, for a second date with no agreed plan (lib/simulation.ts): a library venue
 * when the texts name one (as lib/relationships.ts venueForPlan reads them, so a plan that set a venue before still does),
 * else one of their homes or a place the library has no set for yet, the placeholder (2.7.0, #643: "the foundry" was
 * planned, and the date was dealt somewhere random), from the newest text that names one. Null when none does.
 */
export function planPlace(plans: readonly { text: string; from: string; to: string }[]): PlaceId | null {
  const joined = plans.map((p) => p.text).join(" ");
  const library = venueFor(joined);
  // #2551 (the 2026-12-03-1828 run: "the lighthouse gallery" read as the museum, a "lighthouse shop" as the café): a place
  // they named whose words aren't one of the show's sets keeps its words when the set came only from a word inside that
  // name ("gallery"), or only from a hint ("tea"), which a named place always outranks.
  const hintOnly = library !== null && ![...SPECIFIC, ...KINDS].some(([re]) => re.test(joined));
  for (const p of [...plans].reverse()) {
    const named = library ? namedPlace(p.text) : null;
    if (named && !stockPlace(named) && (hintOnly || venueFor(named) === library)) return `elsewhere@${named}`;
  }
  if (library) return library;
  for (const p of [...plans].reverse()) {
    const place = placeFor(p.text, p.from, p.to);
    if (place) return place;
  }
  return null;
}

/**
 * Where a text proposes going, as a place: one of their homes, a library venue, or a place the library doesn't have
 * yet (the placeholder). `from` is the sender's name and `to` the other's, for "home@Chud's place". Null when the text
 * names nowhere in particular.
 */
export function placeFor(text: string, from: string, to: string): PlaceId | null {
  const t = text.slice(0, 300);
  if (MY_HOME.test(t)) return `home@${shortName(from)}'s place`;
  if (YOUR_HOME.test(t)) return `home@${shortName(to)}'s place`;
  const specific = SPECIFIC.find(([re]) => fires(re, t))?.[1] ?? kind(t, false);
  if (specific) return specific;
  const named = namedPlace(t) ?? ACTIVITIES.find(([re]) => re.test(t))?.[1];
  if (named) return `elsewhere@${named}`;
  return kind(t, true) ?? HINTS.find(([re]) => fires(re, t))?.[1] ?? null;
}

/** A non-capturing group of plain words: "quay(?:side)?" → "quay", "librar(?:y|ies)" → "library". */
const PLAIN_GROUP = /\(\?:([a-z' -]+)(?:\|[a-z' -]+)*\)(\?)?/gi;
/** A capturing group around the whole pattern, unwrapped, or null when the pattern isn't one group. */
function unwrap(src: string): string | null {
  if (!src.startsWith("(")) return null;
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")" && --depth === 0) return i === src.length - 1 ? src.slice(1, -1) : null;
  }
  return null;
}
function plainWords(src: string): string[] {
  const inner = unwrap(src);
  if (inner !== null) return plainWords(inner);
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of src) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "|" && depth === 0) (parts.push(cur), (cur = ""));
    else cur += ch;
  }
  parts.push(cur);
  if (parts.length > 1) return parts.flatMap(plainWords);
  // A plural's optional "s" is left off ("pints?" → "pint"); any other optional letter stays ("harbou?r" → "harbour").
  const word = src.replace(/([a-z])s\?(?![a-z])/gi, "$1").replace(/\?/g, "").trim();
  return /^[a-z][a-z' -]*$/i.test(word) ? [word] : [];
}
/** A keyword pattern's plain words ("pints?" → "pint", "night ?club" → "night club"); alternatives with more in them are left out. */
const keywordWords = (re: RegExp): string[] =>
  plainWords(
    re.source
      .replace(/\(\?<?[!=][^)]*\)/g, "")
      .replace(/\\b/g, "")
      .replace(PLAIN_GROUP, (_, first: string, optional?: string) => (optional ? "" : first)),
  );

/** How many example words list_sets gives a set. */
export const SET_EXAMPLE_WORDS = 10;

/**
 * #2598 (the 2026-12-03-2358 run: two agents asked for "the quay pub", were dealt the dive bar, and asked for a list of
 * the sets): the show's sets, each with a few words that are read as it (from the same patterns stockPlace reads), so an
 * agent can pick a set, or pick words that keep its own place.
 */
export function setsCatalogue(): { sets: { id: VenueId; name: string; words: string[] }[]; note: string } {
  const words = new Map<VenueId, string[]>();
  for (const [re, v, near] of [...SPECIFIC, ...KINDS]) {
    if (near) continue;
    const list = words.get(v) ?? [];
    for (const w of keywordWords(re)) if (!list.includes(w.toLowerCase())) list.push(w.toLowerCase());
    words.set(v, list);
  }
  return {
    sets: DATE_VENUES.map((v) => ({ id: v.id, name: v.name, words: (words.get(v.id) ?? []).slice(0, SET_EXAMPLE_WORDS) })),
    note:
      'A place whose words are one of a set\'s words, or its id or name ("the pub", "a jazz bar", "museum_night"), is dealt as that set. ' +
      // #2580: a booked date keeps the agent's words as the place's name, on the set's backdrop (bookedPlace).
      'A date you book keeps your words as the place\'s name, staged on that set (its id or name gives the set as it is). ' +
      'Words that match no set are kept as your own place, under your words ("the lighthouse", "the aquarium"); "my place" or "your place" is one of their homes.',
  };
}
