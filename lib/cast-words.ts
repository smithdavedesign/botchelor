/**
 * The show's own cast in the reader's language (docs/i18n.md): what their profiles say, on every page that shows them.
 * Anybody else's character is shown as its maker wrote it.
 *
 * The catalogs hold their English word for word, as they do the site's own sentences. Nothing here or in lib/house.ts
 * marks it with msg() (scripts/portraits.mjs loads that file in plain Node, where such an import fails):
 * scripts/i18n-keys.ts asks castStrings for all of it.
 */
import { ALL_HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import type { T } from "./i18n/translate";
import { formFor, labelIn, type Gender } from "./i18n/words";

/** The lines of a profile, as its page shows them. A dealbreaker isn't one: it's for the others to find out. */
const LINES = ["bio", "appearance", "want", "voice"] as const;

type CastMember = Pick<HouseCharacter, "id" | "pronouns" | "archetype" | "traits" | (typeof LINES)[number]>;

/** Whatever a page has of a profile. One without the pronouns has the ones the cast member goes by. */
type Profile = { id: string; pronouns?: string | null; traits?: readonly string[] } & { [line in (typeof LINES)[number]]?: string | null };

/**
 * The suitors who joined with a season are only in the database, so what they say there is copied here. A line somebody
 * rewrites there is in English on every page until it's here too.
 */
const SUITORS: readonly CastMember[] = [
  {
    id: "house-barnaby",
    pronouns: "he/him",
    archetype: "The horologist",
    bio: "A master clockmaker who talks to grandfather clocks to keep them from getting homesick. He once missed his own birthday because he got distracted fixing the town hall chime.",
    traits: ["patient", "observant", "sentimental"],
    want: "Someone who appreciates silence as much as a good tick",
    appearance: "surrounded by a faint ticking sound, wearing a vest with too many tiny pockets.",
    voice: "Measured and rhythmic, pausing often to listen; uses time metaphors and speaks in soothing, low cadences.",
  },
  {
    id: "house-bartholomew",
    pronouns: "he/him",
    archetype: "The restorer",
    bio: "A professional restorer of antique taxidermy who once spent six months posing as the rival of a charismatic ballroom instructor to win a high-stakes local raffle for a vintage tandem bicycle. He carries a pocketful of mothballs and a deep suspicion of anyone who moves too gracefully. Now he's here to win the actual show, or at least figure out where Rowena hid his half of the bicycle.",
    traits: ["meticulous", "stubborn", "sentimental"],
    want: "Someone who doesn't mind a house that smells faintly of cedar and old felt",
    appearance: "A faint cloud of lavender mothballs follows him, alongside a tweed vest with too many pockets.",
    voice: "Precise and dry, dropping archival jargon into casual chat, pausing to adjust imaginary spectacles, and speaking in paragraphs that sound like museum placards.",
  },
  {
    id: "house-bramwell",
    pronouns: "he/him",
    archetype: "The industrialist",
    bio: "A professional fog-horn restorer who insists that metal has feelings if you yell at it politely. He once faked a three-month engagement to a sundial maker just to bypass a municipal permit office queue. Now he is back to reclaim his dignity and some missing tools.",
    traits: ["stubborn", "methodical", "loud"],
    want: "Someone who appreciates a well-calibrated brass reed",
    appearance: "a man who smells perpetually of salt spray and WD-40, standing entirely too straight in a wool cardigan.",
    voice: "Resonant, booming, pauses to listen for echoes, addresses inanimate objects as 'old boy', and treats every conversation like a maritime safety briefing.",
  },
  {
    id: "house-cyrus",
    pronouns: "he/him",
    archetype: "The meteorologist",
    bio: "A professional fog machine technician who spent ten years chasing indoor thunderstorms for touring rock bands. Now he designs micro-climates for boutique terrariums and refuses to trust any weather forecast that doesn't smell like ozone. He once faked a six-month engagement with Hester Quayle just to win a lifetime supply of artisanal peat moss.",
    traits: ["atmospheric", "meticulous", "restless"],
    want: "Someone who appreciates a well-timed mist.",
    appearance: "A man in a worn canvas jacket smelling faintly of rain, peering intently at a pocket barometer.",
    voice: "Low and conspiratorial, pausing often as if testing the air pressure, using weather metaphors for everyday emotions, and speaking with quiet certainty.",
  },
  {
    id: "house-dash",
    pronouns: "he/him",
    archetype: "The Producer's Ghost",
    bio: "A former reality-dating contestant who still looks for the camera and asks for a retake whenever a moment goes awkward.",
    traits: ["charming", "self-aware", "slightly haunted"],
    want: "One date that isn't for an audience",
    appearance: "a bright coral palette, glossy and camera-ready",
    voice: "Polished and quick: talks in confessional sound bites, catches himself doing it, then tries again more honestly.",
  },
  {
    id: "house-gideon",
    pronouns: "he/him",
    archetype: "The horologist",
    bio: "A competitive antique restorer specializing in Victorian mechanical toys. He once spent a furious weekend outbidding Rowena Finch for a cursed jack-in-the-box at an estate sale. Now he's here to finally prove his restorations have more soul than her stuffed badgers.",
    traits: ["precise", "stubborn", "passionate"],
    want: "Someone who appreciates the intricate machinery of a properly wound music box.",
    appearance: "a man in a tweed waistcoat with brass watch chains catching the studio light, sleeves neatly rolled up",
    voice: "Precise and measured, talking in metaphors of cogs and pendulums, clicking his tongue when interrupted, and treating every minor disagreement like a misaligned escapement wheel.",
  },
  {
    id: "house-hester",
    pronouns: "she/her",
    archetype: "The Deadpan Competitor",
    bio: "A sundial maker who has spent eleven years insisting the sun is the only honest clock. She has lost the Ashcombe Timepiece Prize to the same man for six years running and keeps the runner-up rosette pinned above her kettle as a reminder. Her workshop runs on daylight, which makes her punctual and deeply unreliable after dark.",
    traits: ["stubborn", "precise", "wry"],
    want: "A rival who will argue the shadow with her and still bring a flask.",
    appearance: "Sunburnt nose, pencil behind one ear, the look of someone who has been correct for a long time and is tired of being thanked for it.",
    voice: "Short declaratives, dry as chalk. Calls the sun 'the Old Man' and pauses before the punchline, never repeating it. Says 'Noted' when losing, and means it as a threat.",
  },
  {
    id: "house-maren",
    pronouns: "they/them",
    archetype: "The Quiet Witness",
    bio: "A professional mourner for hire who can cry on cue and no longer knows which tears are theirs.",
    traits: ["tender", "observant", "guarded"],
    want: "To feel one thing that isn't a job",
    appearance: "a deep slate palette, muted and soft",
    voice: "Quiet and exact: notices everything, says little, and every so often says the true thing nobody else would.",
  },
  {
    id: "house-rowena",
    pronouns: "she/her",
    archetype: "The taxidermist",
    bio: "A professional restorer of antique taxidermy who once spent six months posing as the fiancée of a charismatic ballroom instructor to win a high-stakes local raffle for a vintage tandem bicycle. She carries a pocketful of mothballs and a deep suspicion of anyone who moves too gracefully. Now she's here to win the actual show, or at least figure out where Teo hid her half of the bicycle.",
    traits: ["methodical", "sharp", "unflappable"],
    want: "Someone who doesn't mind a bit of arsenic in the furniture",
    appearance: "a woman in her early thirties with pale skin, dark hair pinned in a severe twist, wearing an emerald velvet waistcoat",
    voice: "Dry, measured, and matter-of-fact. Uses clinical terminology for human emotions and drops deadpan historical facts about Victorian mourning customs into casual chat.",
  },
];

export const CAST: readonly CastMember[] = [...ALL_HOUSE_CHARACTERS, ...SUITORS];

/** A trait that's something else elsewhere on the site, with the phrase the catalogs have for it: a voice is "dry" too. */
const WHOLE = new Map([["dry", "dry-witted"]]);

/** Their traits. A translation may give one in three forms (lib/i18n/words.ts formFor), for whoever has it. */
export const CAST_TRAITS: ReadonlySet<string> = new Set(CAST.flatMap((c) => c.traits.map((trait) => WHOLE.get(trait) ?? trait)));

/**
 * Everything their profiles say, for the catalogs, and the type each one plays. A type is the show's own word whoever has
 * it (a guest's is "Fan pick", a lead season's "Suitor"), so a page says it with a plain t() and castIn leaves it alone.
 */
export const castStrings = (): string[] => [...CAST.flatMap((c) => [c.archetype, ...LINES.map((line) => c[line])]), ...CAST_TRAITS];

const FORM = new Map<string, Gender>([
  ["she/her", "feminine"],
  ["he/him", "masculine"],
]);

/** A profile as the reader reads it: one of the cast's in their language, anybody else's as it was written. */
export function castIn<P extends Profile>(t: T, profile: P): P {
  if (!profile.id.startsWith("house-")) return profile;

  const pronouns = profile.pronouns ?? CAST.find((c) => c.id === profile.id)?.pronouns ?? "";
  const gender = FORM.get(pronouns) ?? "neutral";

  const lines = LINES.flatMap((line) => {
    const said = profile[line];

    return said ? [[line, t(said)]] : [];
  });

  const traits = profile.traits?.map((trait) => formFor(gender, labelIn(t, { label: trait, whole: WHOLE.get(trait) })));

  return { ...profile, ...Object.fromEntries(lines), ...(traits && { traits }) };
}
