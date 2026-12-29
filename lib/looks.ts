/**
 * The looks builder (David, 2026-10-19: "allow more custom characters… following exactly the same flow as" candy.ai's
 * onboarding). A character's look is picked step by step from picture tiles: gender, style, ethnicity, age, eyes, hair
 * style, hair colour, body, then bust (women) or facial hair (men), then an outfit. The same flow has an After Dark tab
 * whose body steps show explicit tiles and add one more step; it's blurred for anyone who can't open After Dark.
 *
 * What's picked is stored in extras.looks (lib/extras.ts) and turned into the character's appearance line
 * (looksAppearance), which every picture prompt already reads, the show's and After Dark's alike. The After Dark picks
 * (looks.after_dark) are private: never on a card, and kept only for an account that can open After Dark.
 *
 * Each tile is one picture, drawn once (lib/looks-draw.ts) from the prompts here: one model held fixed (the defaults)
 * with only the step's own option changed, so a row of tiles compares like for like. The prompts are written out in full
 * so each tile comes out right the first time and nothing is redrawn. Pure data, no server imports: the builder (a
 * client component) and the API share this file.
 */
import { z } from "zod";
import { ART_STYLE_LABEL, ART_STYLES, artStyleFrom, STYLE_WORDS, type ArtStyle } from "./art-style";
import { NO_FRANCHISE_WORDS } from "./franchise-words";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { clientMsg, type T } from "./i18n/translate";
import { labelIn, type Words } from "./i18n/words";
import type { KindId } from "./kinds";

export const GENDERS = ["woman", "man"] as const;
export type Gender = (typeof GENDERS)[number];

/**
 * One option of a step: its id, its label (per gender where it differs) and the words it puts in a prompt. `whole` is
 * what the catalogs translate where the label alone would be read two ways ("Blue": the eyes or the hair).
 */
export type LookOption = { id: string; label: string; labelMan?: string; whole?: string; wholeMan?: string; prompt: string; promptMan?: string };

/** A step: which genders it's for, and whether it's After Dark only. */
export type LookStep = {
  id: LookStepId;
  title: string;
  /** Who the step is for; both when unset. */
  only?: Gender;
  /** After Dark only: shown on that tab, never on the normal one. */
  afterDark?: true;
  /** Options per gender, where the two differ. */
  options: readonly LookOption[];
  optionsMan?: readonly LookOption[];
};

export const LOOK_STEP_IDS = ["gender", "style", "ethnicity", "age", "eyes", "hair_style", "hair_color", "body", "breasts", "butt", "facial_hair", "outfit"] as const;
export type LookStepId = (typeof LOOK_STEP_IDS)[number];

/** The youngest a character can look. Pictures are drawn at no younger than IMAGE_MIN_AGE (stricter than the show's 18). */
export const LOOK_MIN_AGE = 18;
export const LOOK_MAX_AGE = 60;
export const IMAGE_MIN_AGE = 21;
/**
 * A portrait drawn from picks shows the character's own age (2026-11-22 audit: a 64-year-old was drawn 60); past a
 * human lifetime (a 212-year-old vampire) it's the oldest look, LOOK_MAX_AGE, not 212.
 */
export const DRAWN_MAX_AGE = 99;
export const drawnAge = (age: number): number => (age > DRAWN_MAX_AGE ? LOOK_MAX_AGE : age);

/**
 * "Work clothes": dressed for their job. The occupation is typed, and nothing typed reaches the image model, so it only
 * picks one of these fixed outfits by keyword (first match wins, so "pirate captain" is a pirate, not a ship's captain).
 * Whole words only, and `unless` names the jobs a word belongs to that aren't this one (2026-11-22 audit: "Bonsai nursery
 * owner" was drawn in hospital scrubs; "software engineer", "marine biologist" and "loan officer" were dressed in
 * overalls, a dress uniform and a police uniform). No match, or no job yet: smart work clothes.
 */
const WORK_FALLBACK = "smart, practical work clothes";

export const WORK_OUTFITS: readonly { id: string; label: string; whole?: string; match: RegExp; unless?: RegExp; prompt: string }[] = [
  { id: "pirate", label: clientMsg("Pirate coat"), match: /\bpirates?\b|\bbuccaneers?\b/, unless: /\bpirate radio\b/, prompt: "a pirate captain's long coat, a loose white shirt and a tricorn hat" },
  { id: "knight", label: clientMsg("Knight's armour"), match: /\bknights?\b|\bpaladins?\b/, prompt: "polished knight's armour with a cloak" },
  { id: "wizard", label: "Robes", whole: clientMsg("Wizard's robes"), match: /\bwizards?\b|\bwitch(es)?\b|\bmages?\b|\bsorcer(er|ess)|\bwarlocks?\b|\bdruids?\b/, prompt: "flowing embroidered robes" },
  {
    id: "royal",
    label: clientMsg("Royal attire"),
    match: /\b(kings?|queens?|princes?|princess(es)?|dukes?|duchess(es)?|royals?|royalty|monarchs?|emperors?|empress(es)?)\b/,
    unless: /\b(drag|prom|beauty|homecoming|burger|scrap|dairy|media|property|real estate) (kings?|queens?|princes?|princess(es)?)\b|\broyal (mail|navy|marines?|air force|ballet|opera|academy|society)\b/,
    prompt: "regal royal attire with a fine sash",
  },
  { id: "astronaut", label: clientMsg("Spacesuit"), match: /\bastronauts?\b|\bcosmonauts?\b|\bspaceship|\bstarship/, prompt: "a white spacesuit, helmet off and tucked under one arm" },
  { id: "pilot", label: clientMsg("Pilot's uniform"), match: /\b(co-?)?pilots?\b|\baviators?\b|\bflight captain|\bairline (pilot|captain)/, unless: /\b(tv|television) pilot/, prompt: "an airline pilot's uniform with epaulettes and a peaked cap" },
  {
    id: "captain",
    label: "Captain's uniform",
    whole: clientMsg("Ship captain's uniform"),
    match: /\bcaptains?\b|\bskippers?\b|\bsailors?\b|\bnavy\b|\bnaval\b|\badmirals?\b|\bship\b|\byacht|\bferry/,
    unless: /\b(team|football|soccer|cricket|rugby|hockey|squad|club|debate|industry) captains?\b/,
    prompt: "a ship captain's white uniform with gold buttons and a peaked cap",
  },
  { id: "firefighter", label: clientMsg("Firefighter's gear"), match: /\bfire ?fighters?\b|\bfire(man|men|woman|women)\b/, prompt: "a firefighter's turnout jacket and trousers" },
  // Not every officer or deputy: "loan officer", "chief executive officer" and "deputy head" aren't police.
  { id: "police", label: clientMsg("Police uniform"), match: /\bpolice|\bcops?\b|\bsheriffs?\b|\bconstables?\b|\btroopers?\b/, prompt: "a police officer's dark uniform" },
  { id: "detective", label: clientMsg("Detective's coat"), match: /\bdetectives?\b|\binvestigators?\b|\bsleuths?\b|\bspy\b|\bspies\b/, prompt: "a belted trench coat over a suit" },
  // "Marine" and "general" only on their own ("a retired marine", "the general"), not "marine biologist" or "general manager".
  {
    id: "military",
    label: "Dress uniform",
    whole: clientMsg("Military dress uniform"),
    match: /\bsoldiers?\b|\barmy\b|\bmilitary\b|\bsergeants?\b|\blieutenants?\b|\bcolonels?\b|\bmarines?\b(?!\s+[a-z])|\bmarine corps\b|\bgenerals?\b(?!\s+[a-z])|\b(army|brigadier|major) generals?\b/,
    prompt: "a military dress uniform",
  },
  {
    id: "scrubs",
    label: "Scrubs",
    whole: clientMsg("Medical scrubs"),
    match: /\bnurses?\b|\bparamedics?\b|\bsurgeons?\b|\bmedics?\b|\bemts?\b|\bdentists?\b|\bvets?\b|\bveterinar/,
    unless: /\btree surgeons?\b|\b(war|army|navy|military|combat) vets?\b/,
    prompt: "medical scrubs",
  },
  { id: "doctor", label: clientMsg("Doctor's coat"), match: /\bdoctors?\b|\bphysicians?\b|\bdr\b|\bpharmac|\bgp\b|\bgeneral practitioners?\b/, unless: /\bspin doctors?\b/, prompt: "a white doctor's coat over smart clothes, a stethoscope around the neck" },
  { id: "lab", label: clientMsg("Lab coat"), match: /scien|chemist|biolog|physicist|\bresearch|\blab\b|\binventors?\b/, unless: /\b(market|user|ux) research/, prompt: "a white lab coat with safety goggles pushed up on the head" },
  { id: "chef", label: clientMsg("Chef's whites"), match: /\bchefs?\b|\bcooks?\b|\bbakers?\b|\bbakery\b|\bpastry|\bpatissiers?\b|\bbutchers?\b/, prompt: "a white chef's jacket and apron" },
  {
    id: "barista",
    label: "Apron",
    whole: clientMsg("Barista's apron"),
    match: /\bbaristas?\b|\bbartenders?\b|\bwait(er|ers|ress|resses|staff)\b|\bservers?\b(?!\s+[a-z])|\bsommeliers?\b|\bcaf[eé]|\bdiners?\b/,
    prompt: "a black shirt and a barista's apron",
  },
  // Overalls for hands-on trades, not "software engineer", "app builder" or "nail technician".
  {
    id: "mechanic",
    label: "Overalls",
    whole: clientMsg("Work overalls"),
    match: /\bmechanics?\b|\bengineers?\b|\bplumbers?\b|\belectricians?\b|\bwelders?\b|\bbuilders?\b|\bconstruction\b|\bcarpenters?\b|\brepair|\btechnicians?\b/,
    unless:
      /\b(software|data|sound|audio|recording|prompt|ml|ai|devops|web|front-?end|back-?end|full-?stack|network|systems?|reliability|security|cloud|platform|qa|test|sales|solutions?|support|product|social|growth|marketing|search|app|website|brand|community|team|audience|body|nail|it|computer|ui|ux|game) (engineers?|builders?|technicians?)\b/,
    prompt: "work overalls with a tool belt",
  },
  { id: "farmer", label: clientMsg("Farm clothes"), match: /\bfarm|\branchers?\b|\bcowboys?\b|\bcowgirls?\b|\bshepherd|\bgoat|\bhorse/, prompt: "a flannel shirt, work jeans and boots" },
  { id: "gardener", label: clientMsg("Garden apron"), match: /\bgarden|\bflorists?\b|\bbotan|\blandscap|\bbonsai|\barborists?\b|\btree surgeons?\b|\bhorticultur|\bplant nurser/, prompt: "a canvas gardening apron over a rolled-sleeve shirt" },
  {
    id: "artist",
    label: clientMsg("Painter's smock"),
    match: /\bartists?\b|\bpainters?\b|\bsculpt|\bpotters?\b|\bpottery\b|\bceramic|\billustrat/,
    unless: /\b(make-?up|tattoo|con|recording|martial|escape|trapeze|performance|voice) artists?\b/,
    prompt: "a paint-spattered smock over a t-shirt",
  },
  { id: "musician", label: clientMsg("Stage clothes"), match: /\bmusicians?\b|\bguitar|\bdrummers?\b|\bsingers?\b|\bband\b|\brock ?stars?\b|\bdj\b|\brappers?\b|\bpianists?\b/, prompt: "stage clothes: a leather jacket over a band t-shirt" },
  { id: "dancer", label: clientMsg("Dance clothes"), match: /\bdancers?\b|\bballet|\bballerinas?\b|\bchoreograph/, prompt: "dance rehearsal clothes: a wrap top and soft trousers" },
  {
    id: "athlete",
    label: "Team kit",
    whole: clientMsg("Sports team kit"),
    match: /\bathletes?\b|\bfootballers?\b|\bsoccer|\bbasketball|\btennis|\btrainers?\b|\bboxers?\b|\bswimmers?\b|\brunners?\b|\bsprinters?\b/,
    unless: /\b(dog|animal|corporate|sales|seal|bird|falcon) trainers?\b|\b(front|drug|rum|gun|film|blockade|errand)[ -]?runners?\b/,
    prompt: "a sports team kit",
  },
  { id: "lifeguard", label: clientMsg("Lifeguard kit"), match: /\blifeguards?\b|\bsurf(er|ers|ing|board|boards)?\b/, prompt: "a red lifeguard t-shirt and shorts" },
  { id: "teacher", label: clientMsg("Teacher's cardigan"), match: /\bteachers?\b|\bprofessors?\b|\blecturers?\b|\blibrarians?\b|\btutors?\b|\bacademic/, prompt: "a cardigan over a collared shirt and smart trousers" },
  {
    id: "suit",
    label: clientMsg("Business suit"),
    match: /\blawyers?\b|\battorneys?\b|\bbankers?\b|\bexecutives?\b|\bceo\b|\b(co-?)?founders?\b|\bconsultants?\b|\baccountants?\b|\bmanagers?\b|\bpoliticians?\b|brokers?\b|\banalysts?\b/,
    prompt: "a sharp tailored business suit",
  },
];

/** Their job's outfit, from its words (lowercased), or the fallback. */
export function workOutfit(occupation: string | null | undefined): Pick<LookOption, "id" | "label" | "whole" | "prompt"> {
  const t = (occupation ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const hit = t ? WORK_OUTFITS.find((w) => w.match.test(t) && !w.unless?.test(t)) : undefined;

  return hit ?? { id: "work", label: clientMsg("Work clothes"), prompt: WORK_FALLBACK };
}
/** Whether their job has an outfit of its own (not the smart work clothes every other job gets). */
export const hasWorkOutfit = (occupation: string | null | undefined): boolean => workOutfit(occupation).id !== "work";
/** The outfit's words, with "Work clothes" dressed for their job. */
const dressed = (o: LookOption, gender: Gender, occupation?: string | null): string => (o.id === "work" ? workOutfit(occupation).prompt : optionPrompt(o, gender));

export const LOOK_STEPS: readonly LookStep[] = [
  {
    id: "gender",
    title: clientMsg("Woman or man?"),
    options: [
      { id: "woman", label: clientMsg("Woman"), prompt: "" },
      { id: "man", label: clientMsg("Man"), prompt: "" },
    ],
  },
  {
    id: "style",
    title: clientMsg("Choose a style"),
    options: [
      { id: "realistic", label: clientMsg("Realistic"), prompt: "photorealistic" },
      { id: "anime", label: clientMsg("Anime"), prompt: "anime" },
      // The house look (lib/art-style.ts): painterly, semi-realistic. Drawn, so After Dark leaves it out, as it does anime.
      { id: "semi_real", label: "2.5D", prompt: "painterly 2.5D" },
    ],
  },
  {
    id: "ethnicity",
    title: clientMsg("Choose an ethnicity"),
    options: [
      { id: "caucasian", label: "Caucasian", whole: clientMsg("Caucasian woman"), wholeMan: clientMsg("Caucasian man"), prompt: "Caucasian {who} with fair skin and European features" },
      { id: "asian", label: "Asian", whole: clientMsg("East Asian woman"), wholeMan: clientMsg("East Asian man"), prompt: "East Asian {who} with light golden skin and East Asian features" },
      { id: "south_asian", label: "South Asian", whole: clientMsg("South Asian woman"), wholeMan: clientMsg("South Asian man"), prompt: "South Asian {who} with warm brown skin and South Asian features" },
      { id: "black", label: "Black / Afro", whole: clientMsg("Black woman"), wholeMan: clientMsg("Black man"), prompt: "Black {who} with deep brown skin and African features" },
      { id: "latina", label: "Latina", labelMan: "Latino", whole: clientMsg("Latina woman"), wholeMan: clientMsg("Latino man"), prompt: "Latin American {who} with warm tan skin and Latin features" },
      { id: "arab", label: "Arab", whole: clientMsg("Arab woman"), wholeMan: clientMsg("Arab man"), prompt: "Arab {who} with olive skin and Middle Eastern features" },
    ],
  },
  // The age step is a row of numbers (it sets the sheet's age), not pictures.
  { id: "age", title: "How old do they look?", options: [] },
  {
    id: "eyes",
    title: clientMsg("Choose an eye colour"),
    options: [
      { id: "brown", label: "Brown", whole: clientMsg("Brown eyes"), prompt: "warm dark brown eyes" },
      { id: "blue", label: "Blue", whole: clientMsg("Blue eyes"), prompt: "bright clear blue eyes" },
      { id: "green", label: "Green", whole: clientMsg("Green eyes"), prompt: "vivid green eyes" },
      { id: "hazel", label: "Hazel", whole: clientMsg("Hazel eyes"), prompt: "hazel eyes, green-gold with brown flecks" },
      { id: "grey", label: "Grey", whole: clientMsg("Grey eyes"), prompt: "pale steel-grey eyes" },
    ],
  },
  {
    id: "hair_style",
    title: clientMsg("Choose a hair style"),
    options: [
      { id: "straight", label: "Straight", whole: clientMsg("Straight hair"), prompt: "long straight {color}hair falling past the shoulders" },
      { id: "bangs", label: "Bangs", whole: clientMsg("Hair with bangs"), prompt: "shoulder-length {color}hair with full blunt bangs across the forehead" },
      { id: "curly", label: "Curly", whole: clientMsg("Curly hair"), prompt: "long voluminous curly {color}hair" },
      { id: "bun", label: "Bun", whole: clientMsg("Hair in a bun"), prompt: "{color}hair pulled up into a neat high bun" },
      { id: "short", label: "Short", whole: clientMsg("Short hair"), prompt: "a short chin-length {color}bob" },
      { id: "ponytail", label: clientMsg("Ponytail"), prompt: "{color}hair tied back in a long high ponytail" },
    ],
    optionsMan: [
      { id: "short", label: "Short", whole: clientMsg("Short hair"), prompt: "short neat textured {color}hair" },
      { id: "buzz", label: clientMsg("Buzz cut"), prompt: "a very short even {color}buzz cut" },
      { id: "slicked", label: "Slicked back", whole: clientMsg("Slicked-back hair"), prompt: "medium-length {color}hair slicked back neatly" },
      { id: "curly", label: "Curly", whole: clientMsg("Curly hair"), prompt: "short thick curly {color}hair" },
      { id: "long", label: "Long", whole: clientMsg("Long hair"), prompt: "shoulder-length loose wavy {color}hair" },
      { id: "bun", label: "Man bun", whole: clientMsg("Hair in a bun"), prompt: "long {color}hair tied up in a loose bun" },
    ],
  },
  {
    id: "hair_color",
    title: clientMsg("Choose a hair colour"),
    options: [
      { id: "brunette", label: "Brunette", whole: clientMsg("Brown hair"), prompt: "rich chocolate-brown" },
      { id: "blonde", label: "Blonde", whole: clientMsg("Blonde hair"), prompt: "golden blonde" },
      { id: "black", label: "Black", whole: clientMsg("Black hair"), prompt: "glossy jet-black" },
      { id: "red", label: "Red", whole: clientMsg("Red hair"), prompt: "copper-red" },
      { id: "silver", label: "Silver", whole: clientMsg("Silver hair"), prompt: "silver-grey" },
      { id: "pink", label: "Pink", whole: clientMsg("Pink hair"), prompt: "pastel pink" },
      { id: "blue", label: "Blue", whole: clientMsg("Blue hair"), prompt: "deep blue" },
    ],
  },
  {
    id: "body",
    title: clientMsg("Choose a body type"),
    options: [
      { id: "slim", label: "Slim", whole: clientMsg("Slim build"), prompt: "a slim slender build" },
      { id: "athletic", label: "Athletic", whole: clientMsg("Athletic build"), prompt: "a toned athletic build" },
      { id: "average", label: "Average", whole: clientMsg("Average build"), prompt: "an average medium build" },
      { id: "curvy", label: "Curvy", whole: clientMsg("Curvy figure"), prompt: "a curvy hourglass figure with full hips" },
      { id: "plus", label: "Plus-size", whole: clientMsg("Plus-size figure"), prompt: "a plus-size full-figured build" },
    ],
    optionsMan: [
      { id: "slim", label: "Slim", whole: clientMsg("Slim build"), prompt: "a slim lean build" },
      { id: "athletic", label: "Athletic", whole: clientMsg("Athletic build"), prompt: "a toned athletic build with defined shoulders" },
      { id: "average", label: "Average", whole: clientMsg("Average build"), prompt: "an average medium build" },
      { id: "muscular", label: "Muscular", whole: clientMsg("Muscular build"), prompt: "a broad heavily muscular build" },
      { id: "stocky", label: "Stocky", whole: clientMsg("Stocky build"), prompt: "a stocky solid build with a soft middle" },
    ],
  },
  {
    id: "breasts",
    title: clientMsg("Choose a bust size"),
    only: "woman",
    options: [
      { id: "small", label: "Small", whole: clientMsg("Small bust"), prompt: "a small bust" },
      { id: "medium", label: "Medium", whole: clientMsg("Medium bust"), prompt: "a medium bust" },
      { id: "large", label: "Large", whole: clientMsg("Large bust"), prompt: "a large full bust" },
      { id: "xl", label: "Extra large", whole: clientMsg("Extra large bust"), prompt: "a very large full bust" },
    ],
  },
  {
    id: "butt",
    title: clientMsg("Choose a butt size"),
    only: "woman",
    afterDark: true,
    options: [
      { id: "small", label: "Small", whole: clientMsg("Small butt"), prompt: "a small pert butt" },
      { id: "medium", label: "Medium", whole: clientMsg("Medium butt"), prompt: "a round medium butt" },
      { id: "large", label: "Large", whole: clientMsg("Large butt"), prompt: "a large full round butt" },
    ],
  },
  {
    id: "facial_hair",
    title: clientMsg("Choose facial hair"),
    only: "man",
    options: [
      { id: "clean", label: clientMsg("Clean-shaven"), prompt: "a clean-shaven face" },
      { id: "stubble", label: clientMsg("Stubble"), prompt: "light even stubble" },
      { id: "short_beard", label: clientMsg("Short beard"), prompt: "a short neatly trimmed beard" },
      { id: "full_beard", label: clientMsg("Full beard"), prompt: "a full thick beard" },
      { id: "moustache", label: clientMsg("Moustache"), prompt: "a groomed moustache and no beard" },
    ],
  },
  {
    id: "outfit",
    title: clientMsg("Choose an outfit"),
    options: [
      { id: "casual", label: "Casual", whole: clientMsg("Casual clothes"), prompt: "a fitted white t-shirt and blue jeans" },
      { id: "smart", label: "Smart", whole: clientMsg("Smart clothes"), prompt: "a tailored blazer over a silk blouse and trousers" },
      { id: "sporty", label: "Sporty", whole: clientMsg("Sports clothes"), prompt: "a matching sports top and leggings" },
      { id: "evening", label: "Evening", whole: clientMsg("Evening wear"), prompt: "an elegant floor-length satin evening dress" },
      // Not the oversized hoodie the men's tile wears: on a woman it read young, and the age check refused the tile.
      { id: "street", label: clientMsg("Streetwear"), prompt: "a cropped bomber jacket over a fitted top, wide-leg cargo trousers and chunky sneakers" },
      { id: "swim", label: clientMsg("Swimwear"), prompt: "a one-piece swimsuit" },
      { id: "cocktail", label: "Cocktail", whole: clientMsg("Cocktail party clothes"), prompt: "a fitted little black cocktail dress and heels" },
      { id: "summer", label: "Summer", whole: clientMsg("Summer clothes"), prompt: "a light floral sundress and sandals" },
      { id: "cozy", label: "Cozy", whole: clientMsg("Cozy clothes"), prompt: "a chunky cream knit sweater and jeans" },
      { id: "rocker", label: "Rocker", whole: clientMsg("Rocker clothes"), prompt: "a black leather jacket, a band t-shirt and ripped jeans" },
      { id: "boho", label: "Boho", whole: clientMsg("Boho clothes"), prompt: "a flowing boho maxi skirt, a loose embroidered blouse and layered necklaces" },
      { id: "gothic", label: "Gothic", whole: clientMsg("Gothic clothes"), prompt: "all-black gothic clothes: a lace blouse, a long black skirt and lace-up boots" },
      { id: "preppy", label: "Preppy", whole: clientMsg("Preppy clothes"), prompt: "a cable-knit sweater draped over a collared shirt and tailored trousers" },
      { id: "vintage", label: "Vintage", whole: clientMsg("Vintage clothes"), prompt: "a 1950s-style polka-dot swing dress" },
      { id: "western", label: "Western", whole: clientMsg("Cowboy clothes"), prompt: "a denim shirt, jeans, cowboy boots and a cowboy hat" },
      { id: "work", label: clientMsg("Work clothes"), prompt: WORK_FALLBACK },
    ],
    optionsMan: [
      { id: "casual", label: "Casual", whole: clientMsg("Casual clothes"), prompt: "a fitted white t-shirt and blue jeans" },
      { id: "smart", label: "Smart", whole: clientMsg("Smart clothes"), prompt: "a tailored navy suit with an open-collar shirt" },
      { id: "sporty", label: "Sporty", whole: clientMsg("Sports clothes"), prompt: "a fitted training t-shirt and joggers" },
      { id: "evening", label: "Evening", whole: clientMsg("Evening wear"), prompt: "a black tuxedo with a bow tie" },
      { id: "street", label: clientMsg("Streetwear"), prompt: "an oversized hoodie, cargo trousers and sneakers" },
      { id: "swim", label: clientMsg("Swimwear"), prompt: "swim shorts, shirtless" },
      { id: "cocktail", label: "Cocktail", whole: clientMsg("Cocktail party clothes"), prompt: "a dark velvet blazer over a black shirt" },
      { id: "summer", label: "Summer", whole: clientMsg("Summer clothes"), prompt: "a linen shirt, chino shorts and loafers" },
      { id: "cozy", label: "Cozy", whole: clientMsg("Cozy clothes"), prompt: "a chunky cream knit sweater and jeans" },
      { id: "rocker", label: "Rocker", whole: clientMsg("Rocker clothes"), prompt: "a black leather jacket, a band t-shirt and ripped jeans" },
      { id: "boho", label: "Boho", whole: clientMsg("Boho clothes"), prompt: "an open linen shirt, beaded bracelets and loose trousers" },
      { id: "gothic", label: "Gothic", whole: clientMsg("Gothic clothes"), prompt: "all-black gothic clothes: a long black coat, a high-collared shirt and boots" },
      { id: "preppy", label: "Preppy", whole: clientMsg("Preppy clothes"), prompt: "a cable-knit sweater over a collared shirt and chinos" },
      { id: "vintage", label: "Vintage", whole: clientMsg("Vintage clothes"), prompt: "a 1950s-style suit with braces and a fedora" },
      { id: "western", label: "Western", whole: clientMsg("Cowboy clothes"), prompt: "a denim shirt, jeans, cowboy boots and a cowboy hat" },
      { id: "work", label: clientMsg("Work clothes"), prompt: WORK_FALLBACK },
    ],
  },
];

/** After Dark's outfits, which replace the outfit step's options on that tab. */
export const AFTER_DARK_OUTFITS: readonly LookOption[] = [
  { id: "lingerie", label: clientMsg("Lingerie"), prompt: "black lace lingerie" },
  { id: "bikini", label: clientMsg("Bikini"), prompt: "a tiny string bikini" },
  { id: "robe", label: "Robe", whole: clientMsg("Silk robe"), prompt: "an open silk robe" },
  { id: "nude", label: "Nude", whole: clientMsg("No clothes"), prompt: "fully nude" },
];
export const AFTER_DARK_OUTFITS_MAN: readonly LookOption[] = [
  { id: "briefs", label: "Briefs", whole: clientMsg("Men's briefs"), prompt: "only tight black briefs" },
  { id: "towel", label: "Towel", whole: clientMsg("Just a towel"), prompt: "only a white towel around the waist" },
  { id: "robe", label: "Robe", whole: clientMsg("Silk robe"), prompt: "an open silk robe" },
  { id: "nude", label: "Nude", whole: clientMsg("No clothes"), prompt: "fully nude" },
];

/** The steps a gender walks through on a tab, in order. */
export function stepsFor(gender: Gender, afterDark: boolean): LookStep[] {
  return LOOK_STEPS.filter((s) => (!s.only || s.only === gender) && (!s.afterDark || afterDark));
}

/** A step's options for a gender on a tab (the After Dark outfits replace the normal ones there). */
export function optionsFor(step: LookStep, gender: Gender, afterDark = false): readonly LookOption[] {
  if (step.id === "outfit" && afterDark) return gender === "man" ? AFTER_DARK_OUTFITS_MAN : AFTER_DARK_OUTFITS;
  return (gender === "man" && step.optionsMan) || step.options;
}

export const optionLabel = (o: LookOption, gender: Gender): string => (gender === "man" && o.labelMan) || o.label;
export const optionPrompt = (o: LookOption, gender: Gender): string => (gender === "man" && o.promptMan) || o.prompt;

/** An option's name as the reader reads it (`optionLabel` in English). */
export const optionIn = (t: T, o: LookOption, gender: Gender): string => labelIn(t, { label: optionLabel(o, gender), whole: (gender === "man" && o.wholeMan) || o.whole });

/* ------------------------------------------ the finer details ------------------------------------------ */

/**
 * The finer details (David, 2026-10-24: "can we add more customization allowed before generating the baseline
 * images?"): fixed choices picked as chips on the look's summary, no picture tiles and nothing typed. None is needed;
 * each one picked goes into the character's pictures like a step's pick (looksPictureWords: After Dark's baseline and
 * every picture after it; the portrait; the appearance line while it fits). What a baseline frames stays fixed
 * (waist-up, facing the camera, face clear): a detail changes who's in it, never the shot.
 */
export const LOOK_DETAIL_IDS = ["skin_tone", "marks", "makeup", "glasses", "piercings", "tattoos", "body_hair", "grooming"] as const;
export type LookDetailId = (typeof LOOK_DETAIL_IDS)[number];

export type LookDetail = { id: LookDetailId; title: string; whole?: string; only?: Gender; afterDark?: true; options: readonly LookOption[] };

export const LOOK_DETAILS: readonly LookDetail[] = [
  {
    id: "skin_tone",
    title: clientMsg("Skin shade"),
    options: [
      { id: "lighter", label: "Lighter", whole: clientMsg("Lighter skin"), prompt: "a lighter skin tone" },
      { id: "deeper", label: "Deeper", whole: clientMsg("Deeper skin tone"), prompt: "a deeper skin tone" },
    ],
  },
  {
    id: "marks",
    title: clientMsg("Freckles or a beauty mark"),
    options: [
      { id: "freckles", label: clientMsg("Freckles"), prompt: "a light dusting of freckles across the nose and cheeks" },
      { id: "lots", label: clientMsg("Lots of freckles"), prompt: "lots of freckles across the face and shoulders" },
      { id: "beauty_mark", label: clientMsg("Beauty mark"), prompt: "a small beauty mark above the lip" },
    ],
  },
  {
    id: "makeup",
    title: clientMsg("Makeup"),
    options: [
      { id: "natural", label: "Natural", whole: clientMsg("Natural makeup"), prompt: "natural barely-there makeup" },
      { id: "glam", label: "Glam", whole: clientMsg("Glamorous makeup"), prompt: "glamorous makeup with winged eyeliner and red lipstick" },
      { id: "smoky", label: clientMsg("Smoky eyes"), prompt: "dark smoky eye makeup" },
    ],
  },
  {
    id: "glasses",
    title: clientMsg("Glasses"),
    options: [
      { id: "wire", label: "Wire frames", whole: clientMsg("Wire-framed glasses"), prompt: "thin round wire-framed glasses" },
      { id: "thick", label: "Thick frames", whole: clientMsg("Thick-framed glasses"), prompt: "thick black-framed glasses" },
    ],
  },
  {
    id: "piercings",
    title: clientMsg("Piercings"),
    options: [
      { id: "ears", label: clientMsg("Earrings"), prompt: "small gold hoop earrings" },
      { id: "nose", label: clientMsg("Nose stud"), prompt: "a small nose stud" },
      { id: "several", label: "Several", whole: clientMsg("Several piercings"), prompt: "several ear piercings and a small nose ring" },
    ],
  },
  {
    id: "tattoos",
    title: clientMsg("Tattoos"),
    options: [
      { id: "small", label: "One small", whole: clientMsg("One small tattoo"), prompt: "one small fine-line tattoo on the inner wrist" },
      { id: "few", label: "A few", whole: clientMsg("A few tattoos"), prompt: "a few small tattoos on the arms" },
      { id: "sleeve", label: "Sleeve", whole: clientMsg("Sleeve tattoo"), prompt: "a full sleeve tattoo covering one arm" },
    ],
  },
  {
    id: "body_hair",
    title: clientMsg("Chest hair"),
    only: "man",
    options: [
      { id: "smooth", label: "Smooth", whole: clientMsg("Smooth chest"), prompt: "a smooth hairless chest" },
      { id: "light", label: "Light", whole: clientMsg("Light chest hair"), prompt: "a lightly hairy chest" },
      { id: "hairy", label: "Hairy", whole: clientMsg("Hairy chest"), prompt: "a hairy chest" },
    ],
  },
  {
    id: "grooming",
    title: "Grooming",
    whole: clientMsg("Intimate grooming"),
    afterDark: true,
    options: [
      { id: "shaved", label: "Shaved", whole: clientMsg("Fully shaved"), prompt: "a completely shaved pubic area" },
      { id: "trimmed", label: "Trimmed", whole: clientMsg("Neatly trimmed"), prompt: "neatly trimmed pubic hair" },
      { id: "natural", label: "Natural", whole: clientMsg("Left natural"), prompt: "natural untrimmed pubic hair" },
    ],
  },
];

/** The details a gender picks on a tab (After Dark's own only there). */
export function detailsFor(gender: Gender, afterDark: boolean): LookDetail[] {
  return LOOK_DETAILS.filter((d) => (!d.only || d.only === gender) && (!d.afterDark || afterDark));
}

const detailIds = (id: LookDetailId) => LOOK_DETAILS.find((d) => d.id === id)!.options.map((o) => o.id) as [string, ...string[]];
const detailWords = (id: LookDetailId, option: string | undefined): string | undefined =>
  option ? LOOK_DETAILS.find((d) => d.id === id)?.options.find((o) => o.id === option)?.prompt : undefined;

/** The details anyone sees, as words, after the body (the skin's shade goes with the ethnicity): marks, makeup, glasses, piercings, tattoos. */
const shownDetailWords = (l: Looks): string[] =>
  (["marks", "makeup", "glasses", "piercings", "tattoos"] as const).map((id) => detailWords(id, l[id])).filter((x): x is string => Boolean(x));

/**
 * The details that stay with them through a picture of the two of them, dressed or not (an edit keeps the face and body
 * but changes the clothes, and dropped glasses, earrings and tattoos with them: David, 2026-11-03).
 */
export const keptDetailWords = (l: Looks | undefined): string[] => (l?.gender ? shownDetailWords(l) : []);

/* ------------------------------------------- what's stored ------------------------------------------- */

const ids = (step: LookStepId, extra: readonly LookOption[] = []) => {
  const s = LOOK_STEPS.find((x) => x.id === step)!;
  return [...new Set([...s.options, ...(s.optionsMan ?? []), ...extra].map((o) => o.id))] as [string, ...string[]];
};

/** The picks, as stored in extras.looks. Every field optional: a half-finished look still describes someone. */
export const LooksInput = z
  .object({
    gender: z.enum(GENDERS).optional(),
    // Every art style (lib/art-style.ts), not only the builder's tiles: an agent or the house can pick the newer ones.
    style: z.enum(ART_STYLES).optional(),
    ethnicity: z.enum(ids("ethnicity")).optional(),
    age: z.number().int().min(LOOK_MIN_AGE).max(LOOK_MAX_AGE).optional(),
    eyes: z.enum(ids("eyes")).optional(),
    hair_style: z.enum(ids("hair_style")).optional(),
    hair_color: z.enum(ids("hair_color")).optional(),
    body: z.enum(ids("body")).optional(),
    breasts: z.enum(ids("breasts")).optional(),
    facial_hair: z.enum(ids("facial_hair")).optional(),
    outfit: z.enum(ids("outfit")).optional(),
    /** The finer details (LOOK_DETAILS). */
    skin_tone: z.enum(detailIds("skin_tone")).optional(),
    marks: z.enum(detailIds("marks")).optional(),
    makeup: z.enum(detailIds("makeup")).optional(),
    glasses: z.enum(detailIds("glasses")).optional(),
    piercings: z.enum(detailIds("piercings")).optional(),
    tattoos: z.enum(detailIds("tattoos")).optional(),
    body_hair: z.enum(detailIds("body_hair")).optional(),
    /** After Dark's picks: private, and kept only for an account that can open After Dark. */
    after_dark: z
      .object({
        butt: z.enum(ids("butt")).optional(),
        outfit: z.enum(ids("outfit", [...AFTER_DARK_OUTFITS, ...AFTER_DARK_OUTFITS_MAN])).optional(),
        grooming: z.enum(detailIds("grooming")).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type Looks = z.infer<typeof LooksInput>;

/** Drops picks that don't fit the gender (a beard on a woman's look) and empty groups. */
export function normaliseLooks(l: Looks | null | undefined): Looks | undefined {
  if (!l) return undefined;
  const out: Looks = { ...l };
  const g = out.gender;
  for (const step of LOOK_STEPS) {
    const k = step.id as keyof Looks;
    if (step.afterDark || step.id === "gender" || step.id === "age" || out[k] === undefined) continue;
    // Every art style is a style (LooksInput takes ART_STYLES), not only the builder's three tiles: oil paint, 3D, comic,
    // ink and pixel were dropped here and drew as photographs (2026-11-19).
    if (step.id === "style" && (ART_STYLES as readonly string[]).includes(String(out[k]))) continue;
    const valid = g ? (!step.only || step.only === g) && optionsFor(step, g).some((o) => o.id === out[k]) : !step.only;
    if (!valid) delete out[k];
  }
  for (const d of LOOK_DETAILS) {
    const k = d.id as keyof Looks;
    if (d.afterDark || out[k] === undefined) continue;
    if (d.only && d.only !== g) delete out[k];
  }
  if (out.after_dark) {
    const ad = { ...out.after_dark };
    if (ad.butt && g !== "woman") delete ad.butt;
    if (ad.outfit && (!g || !optionsFor(LOOK_STEPS.find((s) => s.id === "outfit")!, g, true).some((o) => o.id === ad.outfit))) delete ad.outfit;
    if (Object.keys(ad).length) out.after_dark = ad;
    else delete out.after_dark;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The picks anyone but the owner may see: everything but After Dark's. */
export function publicLooks(l: Looks | undefined): Looks | undefined {
  if (!l?.after_dark) return l;
  const { after_dark: _ad, ...rest } = l;
  return Object.keys(rest).length ? rest : undefined;
}

/** "{who}" in an ethnicity's words becomes woman or man; with none picked, just that. */
export function ethnicityWords(gender: Gender, id: string | undefined): string {
  const who = gender === "man" ? "man" : "woman";
  return (pick("ethnicity", gender, id)?.prompt ?? "{who}").replace("{who}", who);
}

/** The hair: the style's words with the colour put in ("long voluminous curly copper-red hair"). */
export function hairWords(gender: Gender, style: string | undefined, color: string | undefined): string {
  const c = pick("hair_color", gender, color)?.prompt;
  const st = pick("hair_style", gender, style)?.prompt;
  if (!st) return c ? `${c} hair` : "";
  return st.replace("{color}", c ? `${c} ` : "");
}

const pick = (step: LookStepId, gender: Gender, id: string | undefined, afterDark = false): LookOption | undefined => {
  const s = LOOK_STEPS.find((x) => x.id === step);
  return s && id ? optionsFor(s, gender, afterDark).find((o) => o.id === id) : undefined;
};

/**
 * The look as an appearance line for the sheet (≤ 140 characters, like the field): "Latina woman, long voluminous curly
 * copper-red hair, vivid green eyes, a curvy hourglass figure". Never After Dark's picks, never the outfit's skin.
 */
export function looksAppearance(l: Looks | undefined): string {
  return appearanceLine(l, true);
}

/**
 * Whether `line` is the one these picks write, in today's words or in those before 2026-11-22 ("Latina, long…", with no
 * "woman"), so a line the builder wrote, saved before then too, still follows the picks, and a typed one stays.
 */
export function isLooksLine(line: string | null | undefined, l: Looks | undefined): boolean {
  const t = (line ?? "").trim();
  return Boolean(t) && (t === appearanceLine(l, true) || t === appearanceLine(l, false));
}

/**
 * The line as a picture prompt reads it, which names the person itself ("a 30-year-old woman, …"): the ethnicity alone,
 * as before 2026-11-22 ("Black", not a second "Black woman").
 */
export const withoutLooksNoun = (line: string): string => line.replace(/(^|,\s*)(\p{Lu}[\p{L}-]*(?: \p{Lu}[\p{L}-]*)?) (?:man|woman|person)(?=\s*(?:,|$))/gu, "$1$2");

/** Words for a mood, as a look line uses them ("calm grey eyes", "bright and hopeful", "a stern face"). */
const MOOD =
  "(?:amused|angry|anxious|bored|bright|brooding|calm|cheerful|commanding|confident|curious|determined|dreamy|easy|fierce|focused|friendly|gentle|happy|haunted|hopeful|intense|kind|knowing|laughing|melancholy|mischievous|nervous|piercing|playful|proud|relaxed|sad|sceptical|serious|shy|skeptical|smiling|soft|soulful|sparkling|steady|stern|thoughtful|tired|twinkling|warm|wary|watchful|weary)";
const MOOD_EYES = new RegExp(`(?:\\b${MOOD},?\\s+)+(?=(?:[\\w-]+\\s+){0,2}eyes\\b)`, "gi");
const ONLY_MOOD = new RegExp(`^(?:an?\\s+)?(?:${MOOD}\\s+)*(?:${MOOD}|eyes|face|look|air|manner|presence)$`, "i");
const EXPRESSION =
  /\b(?:half-)?(?:smil(?:es?|ing)|grin(?:s|ning)?|smirk(?:s|ing)?|frown(?:s|ing)?|scowl(?:s|ing)?|pout(?:s|ing)?|squint(?:s|ing)?|sneer(?:s|ing)?|gaze|stare|glare|laughing|beaming|expression|(?:eye)?brows? (?:raised|arched|cocked|furrowed)|(?:raised|arched|cocked|furrowed) (?:eye)?brows?)\b(?! lines?\b)/i;

/**
 * A look line without the expression in it, for a picture that says which face they make. Left in, it won over the mood:
 * a man told to grin kept the frown of his "intense focused eyes" (live, 2026-12-29). Features stay: smile lines, the
 * colour of their eyes, the glasses they look over.
 */
export function withoutExpression(line: string): string {
  let kept = "";
  let joint = "";
  // Phrase by phrase, each with what joined it to the last ("skin", ", ", "a wide grin", " and ", "a scar").
  const parts = line.split(/(,\s+(?:and\s+|with\s+)?|\s+and\s+|\s+with\s+)/);
  for (let i = 0; i < parts.length; i += 2) {
    const before = parts[i - 1] ?? "";
    const phrase = parts[i].replace(MOOD_EYES, "").trim();
    // "a woman with a bright smile and red hair": the hair takes over the "with".
    joint = /with/.test(joint) && /^\s+and/.test(before) ? joint : before;
    if (!phrase || EXPRESSION.test(phrase) || ONLY_MOOD.test(phrase)) continue;
    kept += (kept ? joint : "") + phrase;
    joint = "";
  }
  return kept;
}

function appearanceLine(l: Looks | undefined, noun: boolean): string {
  if (!l?.gender) return "";
  const g = l.gender;
  const parts = [
    STYLE_WORDS[artStyleFrom(l.style)].appearance,
    // "Black woman", not "Black" beside the hair words (2026-11-22 audit: "Black, long… copper-red hair" read as two hair colours).
    l.ethnicity ? `${optionLabel(pick("ethnicity", g, l.ethnicity)!, g).replace(" / Afro", "")}${noun ? ` ${g}` : ""}` : "",
    detailWords("skin_tone", l.skin_tone) ?? "",
    hairWords(g, l.hair_style, l.hair_color),
    pick("eyes", g, l.eyes)?.prompt ?? "",
    pick("facial_hair", g, l.facial_hair)?.prompt ?? "",
    pick("body", g, l.body)?.prompt ?? "",
    ...shownDetailWords(l),
  ].filter(Boolean);
  const kept: string[] = [];
  for (const p of parts) if ([...kept, p].join(", ").length <= 140) kept.push(p);
  return kept.join(", ");
}

/**
 * A look for the page to show: the appearance line in English, which is what's saved and what pictures are drawn from, and
 * in any other language the names of the picks that line is made of, in its order.
 */
export function looksInWords(l: Looks | undefined, { t, locale }: Words): string {
  if (locale === DEFAULT_LOCALE) return looksAppearance(l);

  if (!l?.gender) return "";

  const g = l.gender;
  const style = artStyleFrom(l.style);
  const detail = (id: LookDetailId, picked: string | undefined) => LOOK_DETAILS.find((d) => d.id === id)?.options.find((o) => o.id === picked);

  const picks = [
    pick("ethnicity", g, l.ethnicity),
    detail("skin_tone", l.skin_tone),
    pick("hair_style", g, l.hair_style),
    pick("hair_color", g, l.hair_color),
    pick("eyes", g, l.eyes),
    pick("facial_hair", g, l.facial_hair),
    pick("body", g, l.body),
    ...(["marks", "makeup", "glasses", "piercings", "tattoos"] as const).map((id) => detail(id, l[id])),
  ];

  return [STYLE_WORDS[style].appearance && t(ART_STYLE_LABEL[style]), ...picks.map((o) => o && optionIn(t, o, g))].filter(Boolean).join(" · ");
}

/**
 * Every pick, for After Dark's pictures (lib/adult/media.ts): the body's words, and the outfit apart so a picture can
 * leave it out once they undress (null: nude, or none picked). The After Dark picks (butt, outfit) are private, so
 * `own` says whether the picture is the owner's; the After Dark outfit wins over the show's. Realistic only: After
 * Dark never draws a drawn style (anime or 2.5D, lib/art-style.ts).
 */
/**
 * The ethnicity as a picture reads it: the tile's own words (skin and features) rather than its label (the audit,
 * 2026-10-31: "Black" alone gave three light-skinned men on the default face model; "deep brown skin and African
 * features" is what a model follows), its label first so the tags that tell two people apart still read "the Latina woman".
 */
const ethnicityLook = (o: LookOption, g: Gender): string => `${optionLabel(o, g).replace(" / Afro", "")}, ${optionPrompt(o, g).replace(/^.*\{who\}\s*/, "")}`;

/** `occupation` dresses "Work clothes" for their job (workOutfit: fixed words, never the typed job). */
export function looksPictureWords(
  l: Looks | undefined,
  own: boolean,
  occupation?: string | null,
  opts: { fromPicture?: boolean } = {},
): { body: string; outfit: string | null; everyday: string | null; undressed: string | null } {
  if (!l?.gender) return { body: "", outfit: null, everyday: null, undressed: null };
  const g = l.gender;
  // `fromPicture`: an edit of their own picture, which already shows their colouring, hair and face. Those picks are
  // left to the picture (David, 2026-12-02: Dani Vosk's nude baseline lost her pink-streaked undercut and pale skin to
  // the picks' "jet-black hair in a high bun, warm tan skin"); only what it may not show (the body below it) is said.
  const face = !opts.fromPicture;
  const body = [
    face && l.ethnicity ? ethnicityLook(pick("ethnicity", g, l.ethnicity)!, g) : "",
    face ? detailWords("skin_tone", l.skin_tone) : "",
    face ? hairWords(g, l.hair_style, l.hair_color) : "",
    face ? pick("eyes", g, l.eyes)?.prompt : "",
    face ? pick("facial_hair", g, l.facial_hair)?.prompt : "",
    pick("body", g, l.body)?.prompt,
    pick("breasts", g, l.breasts)?.prompt,
    own ? pick("butt", g, l.after_dark?.butt, true)?.prompt : undefined,
    ...shownDetailWords(l),
    g === "man" ? detailWords("body_hair", l.body_hair) : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  // What shows only once they've undressed: the private grooming pick, in the owner's own pictures.
  const undressed = (own && detailWords("grooming", l.after_dark?.grooming)) || null;
  const outfit = pick("outfit", g, l.outfit);
  // What they wear out (the show's pick): out in public, or before anything's started, After Dark's outfit (lingerie)
  // would be wrong (David, 2026-10-25: "if they were just at a bar they wouldn't be in underwear").
  const everyday = outfit ? dressed(outfit, g, occupation) : null;
  const adOutfit = own ? pick("outfit", g, l.after_dark?.outfit, true) : undefined;
  if (adOutfit) return { body, outfit: adOutfit.id === "nude" ? null : optionPrompt(adOutfit, g), everyday, undressed };
  return { body, outfit: everyday, everyday, undressed };
}

/* ---------------------------------------------- the tiles ---------------------------------------------- */

export type TileVariant = "pg" | "nsfw";

/** One tile to draw: its id (also its URL), and the full prompt. */
export type TileSpec = { id: string; variant: TileVariant; gender: Gender; step: string; option: string; prompt: string; seed: number };

/** The model every tile holds fixed, apart from the step's own option. */
const DEFAULTS: Record<Gender, Required<Pick<Looks, "ethnicity" | "eyes" | "hair_style" | "hair_color" | "body">> & { age: number; outfit: string; facial_hair?: string }> = {
  woman: { ethnicity: "caucasian", eyes: "brown", hair_style: "straight", hair_color: "brunette", body: "slim", age: 27, outfit: "casual" },
  man: { ethnicity: "caucasian", eyes: "brown", hair_style: "short", hair_color: "brunette", body: "athletic", age: 30, outfit: "casual", facial_hair: "stubble" },
};

/** One seed per gender, so every tile is the same person as far as the model allows. */
const SEEDS: Record<Gender, number> = { woman: 270_119, man: 300_119 };

/** How each step's tile is framed: the part of them the step is about. */
const FRAMING: Partial<Record<LookStepId | "baseline", string>> = {
  style: "Head-and-shoulders portrait, facing the camera, gentle smile",
  ethnicity: "Head-and-shoulders portrait, facing the camera, gentle smile",
  eyes: "Tight close-up of the face from the brows to the lips, both eyes sharp and the main subject, looking into the lens",
  hair_style: "Head-and-shoulders portrait in three-quarter view so the whole hairstyle shows",
  hair_color: "Head-and-shoulders portrait in three-quarter view so the hair colour shows clearly",
  facial_hair: "Head-and-shoulders portrait, facing the camera, the jaw and chin clearly lit",
  body: "Full-length shot, standing relaxed, facing the camera, the whole figure from head to feet in frame",
  breasts: "Waist-up portrait, facing the camera, face clearly visible",
  butt: "Full-length shot from behind in three-quarter view, looking back over her shoulder at the camera, face visible",
  outfit: "Full-length fashion shot, standing, facing the camera, the whole outfit from head to feet in frame",
  baseline: "Waist-up portrait, facing the camera, face clearly visible, relaxed confident expression",
};

type Subject = { gender: Gender; looks: Looks & { age: number }; outfit: string };

function subjectWords({ gender, looks }: Subject): string {
  return [
    `a ${Math.max(IMAGE_MIN_AGE, looks.age)}-year-old ${ethnicityWords(gender, looks.ethnicity)}`,
    detailWords("skin_tone", looks.skin_tone),
    hairWords(gender, looks.hair_style, looks.hair_color),
    pick("eyes", gender, looks.eyes)?.prompt,
    gender === "man" ? pick("facial_hair", gender, looks.facial_hair)?.prompt : undefined,
    pick("body", gender, looks.body)?.prompt,
    gender === "woman" && looks.breasts ? pick("breasts", gender, looks.breasts)?.prompt : undefined,
    looks.after_dark?.butt ? pick("butt", gender, looks.after_dark.butt, true)?.prompt : undefined,
    ...shownDetailWords(looks),
  ]
    .filter(Boolean)
    .join(", ");
}

/** A show (PG) tile's prompt: a clean studio picture in their art style (lib/art-style.ts), fully dressed. */
export function pgPrompt(s: Subject, framing: string, style: ArtStyle = "realistic", detail?: string): string {
  const { medium, finish } = STYLE_WORDS[style];
  return [
    `${medium} of ${subjectWords(s)}.`,
    ...(detail ? [`${detail}.`] : []),
    `Wearing ${s.outfit}.`,
    `${framing}.`,
    `${finish}. Soft even studio lighting, plain warm light-grey backdrop, a single person, tasteful, no nudity, no text, no watermark, ${NO_FRANCHISE_WORDS}.`,
  ].join(" ");
}

/** An After Dark tile's prompt: explicit, adult, the same studio, and said to be an adult twice over. */
export function nsfwPrompt(s: Subject, framing: string): string {
  return [
    `Explicit, uncensored adult photograph of ${subjectWords(s)}.`,
    `${s.outfit === "fully nude" ? "Fully nude" : `Wearing ${s.outfit}`}.`,
    `${framing}.`,
    "Photorealistic, 85mm lens, soft warm studio lighting, plain dark backdrop, a single person, natural skin texture. Everyone shown is an adult.",
  ].join(" ");
}

const outfitWords = (gender: Gender, id: string, afterDark: boolean, occupation?: string | null) =>
  dressed(pick("outfit", gender, id, afterDark) ?? { id, label: id, prompt: "a fitted white t-shirt and blue jeans" }, gender, occupation);

/**
 * Every tile the builder shows: for each gender, every option of every picture step on the normal tab (drawn PG), and
 * on the After Dark tab every option of its body steps and outfits (drawn explicit). Plus After Dark's stock baselines.
 */
export function tileSpecs(): TileSpec[] {
  const out: TileSpec[] = [];
  for (const gender of GENDERS) {
    const d = DEFAULTS[gender];
    const base: Looks & { age: number } = { ...d, outfit: undefined } as Looks & { age: number };
    for (const step of stepsFor(gender, false)) {
      if (step.id === "gender" || step.id === "age") continue;
      for (const o of optionsFor(step, gender)) {
        const looks = { ...base, [step.id]: o.id } as Looks & { age: number };
        const outfit = outfitWords(gender, step.id === "outfit" ? o.id : d.outfit, false);
        const framing = FRAMING[step.id] ?? FRAMING.style!;
        out.push({ id: `pg-${gender}-${step.id}-${o.id}`, variant: "pg", gender, step: step.id, option: o.id, seed: SEEDS[gender], prompt: pgPrompt({ gender, looks, outfit }, framing, step.id === "style" ? artStyleFrom(o.id) : "realistic") });
      }
    }
    // After Dark: the steps whose pictures change there. Nude for the body steps, the outfit for the outfit step.
    for (const step of stepsFor(gender, true).filter((s) => ["body", "breasts", "butt", "outfit"].includes(s.id))) {
      for (const o of optionsFor(step, gender, true)) {
        const looks = (step.id === "butt" ? { ...base, after_dark: { butt: o.id } } : { ...base, [step.id]: o.id }) as Looks & { age: number };
        const outfit = step.id === "outfit" ? outfitWords(gender, o.id, true) : "fully nude";
        out.push({ id: `nsfw-${gender}-${step.id}-${o.id}`, variant: "nsfw", gender, step: step.id, option: o.id, seed: SEEDS[gender], prompt: nsfwPrompt({ gender, looks, outfit }, FRAMING[step.id]!) });
      }
    }
  }
  for (const b of BASELINES) out.push(baselineSpec(b.gender, b.ethnicity, b.body));
  return out;
}

/**
 * After Dark's stock baselines (David: "a few baselines… so if they do pay for NSFW we have good baseline images to
 * work with"): one nude, face-forward waist-up picture per gender, ethnicity and a few body types. A character whose
 * own baseline isn't made yet can start from the nearest one (nearestBaseline).
 */
const BASELINE_BODIES: Record<Gender, readonly string[]> = { woman: ["slim", "athletic", "curvy"], man: ["athletic", "average"] };
export const BASELINES: readonly { gender: Gender; ethnicity: string; body: string }[] = GENDERS.flatMap((gender) =>
  ids("ethnicity").flatMap((ethnicity) => BASELINE_BODIES[gender].map((body) => ({ gender, ethnicity, body }))),
);

function baselineSpec(gender: Gender, ethnicity: string, body: string): TileSpec {
  const looks = { ...DEFAULTS[gender], outfit: undefined, ethnicity, body } as Looks & { age: number };
  return {
    id: `nsfw-${gender}-baseline-${ethnicity}-${body}`,
    variant: "nsfw",
    gender,
    step: "baseline",
    option: `${ethnicity}-${body}`,
    seed: SEEDS[gender] + 1,
    prompt: nsfwPrompt({ gender, looks, outfit: "fully nude" }, FRAMING.baseline!),
  };
}

/** The stock baseline nearest a look: same gender and ethnicity, the closest body type listed. Null without a gender. */
export function nearestBaseline(l: Looks | undefined): string | null {
  if (!l?.gender) return null;
  const bodies = BASELINE_BODIES[l.gender];
  const body = l.body && bodies.includes(l.body) ? l.body : l.body === "plus" || l.body === "average" ? bodies.at(-1)! : l.body === "muscular" ? "athletic" : bodies[0];
  return `nsfw-${l.gender}-baseline-${l.ethnicity ?? DEFAULTS[l.gender].ethnicity}-${body}`;
}

/** The tile for an option on a tab: After Dark's own where it has one, else the show's. */
export function tileId(gender: Gender, step: LookStepId, option: string, afterDark: boolean): string {
  const nsfw = afterDark && ["body", "breasts", "butt", "outfit"].includes(step);
  return `${nsfw ? "nsfw" : "pg"}-${gender}-${step}-${option}`;
}
/** The gender tiles have no picture of their own: they borrow the ethnicity step's default. */
export const genderTileId = (g: Gender): string => `pg-${g}-style-realistic`;

export const isTileId = (id: string): boolean => /^(pg|nsfw)-(woman|man)-[a-z_]+-[a-z0-9_-]+$/.test(id);

/* --------------------------------------------- the portrait --------------------------------------------- */

/**
 * What a character's kind (lib/kinds.ts) looks like in its portrait: fixed words, like every other part of the prompt
 * (nothing typed reaches the image model). A human, or "something else", adds nothing.
 */
const KIND_LOOK_WORDS: Partial<Record<KindId, string>> = {
  vampire: "A vampire: very pale skin, faintly red eyes, a small hint of fangs in the smile, an elegant old-world air",
  werewolf: "A werewolf in human form: thick untamed hair, amber eyes, a faint wildness about them",
  ghost: "A ghost: pale and softly translucent, with a faint silvery glow and an old-fashioned air",
  robot: "A friendly humanoid robot: a sculpted metal face with a warm expression, visible mechanical seams and joints, softly glowing eyes",
  alien: "A humanoid alien: softly coloured otherworldly skin, large luminous eyes, subtle markings at the temples",
  witch: "A witch: silver rings, a few dried herbs tucked into the hair, a knowing look",
  fae: "One of the fae: delicate pointed ears, a few leaves woven into the hair, faintly luminous skin",
  merfolk: "A merperson on land: faint iridescent scales along the neck and cheekbones, sea-glass eyes, damp hair",
  monster: "A friendly monster: an unusual but charming non-human face, kind eyes",
  animal: "A talking animal: an anthropomorphic animal character with expressive eyes",
};

/**
 * A character's portrait from its picks (lib/looks-draw.ts drawLooksPortrait): head and shoulders, dressed, PG. The age
 * is the look's own pick, else the character's own (drawnAge: a 64-year-old is drawn 64, a 212-year-old vampire 60, not
 * 212), and its kind adds its own fixed words. A pick they haven't made is the tiles' own, but for the ethnicity: with
 * none picked the words name none (until 2026-12-27 everybody without one was asked for as white).
 */
export function looksPortraitPrompt(l: Looks, age: number, kind?: KindId | null, occupation?: string | null): string | null {
  if (!l.gender) return null;
  const { ethnicity: _tiles, ...d } = DEFAULTS[l.gender];
  const looks = { ...d, ...l, breasts: undefined, after_dark: undefined, age: l.age ?? drawnAge(age) } as Looks & { age: number };
  return pgPrompt(
    { gender: l.gender, looks, outfit: outfitWords(l.gender, l.outfit ?? d.outfit, false, occupation) },
    "Head-and-shoulders portrait, facing the camera, warm natural smile",
    artStyleFrom(l.style),
    kind ? KIND_LOOK_WORDS[kind] : undefined,
  );
}
