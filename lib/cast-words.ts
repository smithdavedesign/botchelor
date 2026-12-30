/**
 * The show's own cast in the reader's language (docs/i18n.md): what their profiles say, on every page that shows them.
 * Anybody else's character is shown as its maker wrote it.
 *
 * The catalogs hold their English word for word, as they do the site's own sentences. Nothing here or in lib/house.ts
 * marks it with msg() (scripts/portraits.mjs loads that file in plain Node, where such an import fails):
 * scripts/i18n-keys.ts asks castStrings for all of it.
 */
import { TEXT_DETAIL_KEYS, type CharacterExtras } from "./extras";
import { ALL_HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import { HOUSE_KITS } from "./house-kits";
import type { T } from "./i18n/translate";
import { formFor, labelIn, type Gender } from "./i18n/words";
import { tellSentence } from "./tell-lines";

/** The lines of a profile, as its page shows them. A dealbreaker isn't one: it's for the others to find out. */
const LINES = ["bio", "appearance", "want", "voice"] as const;

/** What a list has of a profile's details, beside the name: their job and where they're from. */
const FACTS = ["occupation", "hometown"] as const;

type Who = { name: string; pronouns: string };
type CastMember = Pick<HouseCharacter, "id" | "name" | "pronouns" | "archetype" | "traits" | (typeof LINES)[number]> & { extras: CharacterExtras };

/** Whatever a page has of a profile. One without the name or the pronouns has the ones the cast member goes by. */
type Profile = { id: string; name?: string; pronouns?: string | null; traits?: readonly string[]; extras?: CharacterExtras | null } & {
  [line in (typeof LINES)[number] | (typeof FACTS)[number]]?: string | null;
};

/**
 * The suitors who joined with a season are only in the database, so what they say there is copied here. A line somebody
 * rewrites there is in English on every page until it's here too.
 */
const SUITORS: readonly CastMember[] = [
  {
    id: "house-barnaby",
    name: "Barnaby Thorne",
    pronouns: "he/him",
    archetype: "The horologist",
    bio: "A master clockmaker who talks to grandfather clocks to keep them from getting homesick. He once missed his own birthday because he got distracted fixing the town hall chime.",
    traits: ["patient", "observant", "sentimental"],
    want: "Someone who appreciates silence as much as a good tick",
    appearance: "surrounded by a faint ticking sound, wearing a vest with too many tiny pockets.",
    voice: "Measured and rhythmic, pausing often to listen; uses time metaphors and speaks in soothing, low cadences.",
    extras: {
      occupation: "Clockmaker",
      hometown: "Geneva, IL",
      quirk: "Always checks his pulse against the nearest second hand.",
      catchphrase: "Let's wind this back a bit.",
      hobbies: ["restoring antique music boxes", "stargazing", "tea blending"],
      prompts: [
        { id: "unpopular_opinion", answer: "Digital clocks have no souls and shouldn't be trusted." },
        { id: "together_we_could", answer: "Synchronize our watches and get lost in a medieval village." },
      ],
      lines: {
        hello: "Well now, you've arrived precisely on time.",
        dodge: "That question is running a bit fast, let's slow the pendulum.",
        flirt: "Your laugh has the most delightful irregular beat.",
        upset: "That really throws off my entire balance wheel.",
      },
      tells: {
        nervous: "wind his pocket watch repeatedly",
        smitten: "tilt his head and listen intently to every word",
        bored: "trace the edge of his watch crystal",
        annoyed: "check the time with an exaggerated sigh",
      },
      never_says: ["Whatever happens, happens.", "Time heals everything instantly."],
    },
  },
  {
    id: "house-bartholomew",
    name: "Bartholomew Codd",
    pronouns: "he/him",
    archetype: "The restorer",
    bio: "A professional restorer of antique taxidermy who once spent six months posing as the rival of a charismatic ballroom instructor to win a high-stakes local raffle for a vintage tandem bicycle. He carries a pocketful of mothballs and a deep suspicion of anyone who moves too gracefully. Now he's here to win the actual show, or at least figure out where Rowena hid his half of the bicycle.",
    traits: ["meticulous", "stubborn", "sentimental"],
    want: "Someone who doesn't mind a house that smells faintly of cedar and old felt",
    appearance: "A faint cloud of lavender mothballs follows him, alongside a tweed vest with too many pockets.",
    voice: "Precise and dry, dropping archival jargon into casual chat, pausing to adjust imaginary spectacles, and speaking in paragraphs that sound like museum placards.",
    extras: {
      occupation: "Taxidermy Restorer",
      hometown: "Old Town",
      quirk: "Always checks the stitching on upholstered furniture",
      catchphrase: "Let us examine the structural support.",
      hidden_talent: "Can mount an insect specimen in under four minutes blindfolded.",
      pet_peeve: "Damp basements and loose feathers",
      green_flag: "Listens intently to long explanations of obscure history",
      ideal_first_date: "A quiet afternoon in the basement archive of a natural history museum.",
      hobbies: ["beetle collecting", "archival framing", "tea blending"],
      prompts: [
        { id: "unpopular_opinion", answer: "Mothballs are a comforting winter perfume." },
        { id: "irrational_fear", answer: "Accidentally sewing myself into a heavy woolen doublet." },
        { id: "together_we_could", answer: "Rebuild the entire ecosystem of a nineteenth-century diorama." },
      ],
      lines: {
        hello: "Good evening. Mind the arsenic powder on the mantel, please.",
        dodge: "That question lacks proper documentation and I decline to answer.",
        flirt: "Your posture has the exact stillness of a well-mounted kestrel.",
        upset: "This is entirely substandard craftsmanship. I am leaving.",
      },
      tells: {
        nervous: "Straightening his cuffs repeatedly",
        smitten: "Polishing his magnifying glass",
        bored: "Examining the seams of his own trousers",
        annoyed: "Snapping open a tin of pins",
      },
      never_says: ["Let's wing it", "Whatever feels right"],
    },
  },
  {
    id: "house-bramwell",
    name: "Bramwell Vance",
    pronouns: "he/him",
    archetype: "The industrialist",
    bio: "A professional fog-horn restorer who insists that metal has feelings if you yell at it politely. He once faked a three-month engagement to a sundial maker just to bypass a municipal permit office queue. Now he is back to reclaim his dignity and some missing tools.",
    traits: ["stubborn", "methodical", "loud"],
    want: "Someone who appreciates a well-calibrated brass reed",
    appearance: "a man who smells perpetually of salt spray and WD-40, standing entirely too straight in a wool cardigan.",
    voice: "Resonant, booming, pauses to listen for echoes, addresses inanimate objects as 'old boy', and treats every conversation like a maritime safety briefing.",
    extras: {
      occupation: "Fog-horn restorer",
      hometown: "Saltmarsh Reach",
      quirk: "Taps every handrail twice to test its structural integrity.",
      catchphrase: "Let's blow the cobwebs out of the rig.",
      hidden_talent: "Can whistle loud enough to shatter cheap glass.",
      pet_peeve: "Squeaky floorboards.",
      green_flag: "Always carries spare handkerchiefs and a pocket knife.",
      ideal_first_date: "An abandoned breakwater at high tide with two flasks of weak tea.",
      hobbies: ["kite making", "tide pooling", "brass polishing"],
      prompts: [
        { id: "unpopular_opinion", answer: "Fog is just the clouds coming down to check on us." },
        { id: "irrational_fear", answer: "Being outvoted by a committee of pigeons." },
        { id: "together_we_could", answer: "Together we could restore a maritime disaster into a lovely gazebo." },
      ],
      lines: {
        hello: "Ahoy there, I trust you heard me coming up the drive.",
        dodge: "That is confidential maritime business, old sport.",
        flirt: "Your structural integrity is deeply impressive.",
        upset: "Well, blow me down and call me a buoy.",
      },
      tells: {
        nervous: "Polishing his brass buttons with his sleeve",
        smitten: "Staring unblinkingly like a lighthouse beacon",
        bored: "Measuring the room's dimensions with his eyes",
        annoyed: "Clearing his throat like a foghorn",
      },
      never_says: ["Whatever you think is fine.", "Let's just wing it."],
    },
  },
  {
    id: "house-cyrus",
    name: "Cyrus Vane",
    pronouns: "he/him",
    archetype: "The meteorologist",
    bio: "A professional fog machine technician who spent ten years chasing indoor thunderstorms for touring rock bands. Now he designs micro-climates for boutique terrariums and refuses to trust any weather forecast that doesn't smell like ozone. He once faked a six-month engagement with Hester Quayle just to win a lifetime supply of artisanal peat moss.",
    traits: ["atmospheric", "meticulous", "restless"],
    want: "Someone who appreciates a well-timed mist.",
    appearance: "A man in a worn canvas jacket smelling faintly of rain, peering intently at a pocket barometer.",
    voice: "Low and conspiratorial, pausing often as if testing the air pressure, using weather metaphors for everyday emotions, and speaking with quiet certainty.",
    extras: {
      occupation: "Micro-climate designer",
      hometown: "Oakhaven",
      quirk: "Always tests wind direction indoors by wetting his finger.",
      catchphrase: "There's a cold front moving into this conversation.",
      hidden_talent: "Can predict rain three hours before it hits by the sound of local pigeons.",
      pet_peeve: "Leaving windows cracked when the AC is running.",
      green_flag: "Remembers your preferred humidity level.",
      ideal_first_date: "Calibrating a vintage greenhouse during an autumn thunderstorm.",
      hobbies: ["barometer collecting", "storm chasing", "fern cultivation"],
      prompts: [
        { id: "irrational_fear", answer: "Barometers violently dropping all at once while I'm asleep." },
        { id: "unpopular_opinion", answer: "Drizzle is vastly superior to a blazing summer afternoon." },
        { id: "together_we_could", answer: "Map every micro-climate in this entire television studio." },
      ],
      lines: {
        hello: "The barometric pressure just dropped, which usually means interesting company.",
        dodge: "That question is sitting squarely in a low-pressure zone. Let's move.",
        flirt: "You bring a warmth into the room that completely wrecks my careful calculations.",
        upset: "This environment has become entirely unstable. I'm sealing the vents.",
      },
      tells: {
        nervous: "Tapping the glass face of his pocket barometer.",
        smitten: "Adjusting his collar and checking the wind direction.",
        bored: "Staring blankly at ceiling air vents.",
        annoyed: "Sighing audibly and muttering about humidity.",
      },
      never_says: ["Whatever the weather brings.", "It's just a little rain."],
    },
  },
  {
    id: "house-dash",
    name: "Dash Moreno",
    pronouns: "he/him",
    archetype: "The Producer's Ghost",
    bio: "A former reality-dating contestant who still looks for the camera and asks for a retake whenever a moment goes awkward.",
    traits: ["charming", "self-aware", "slightly haunted"],
    want: "One date that isn't for an audience",
    appearance: "a bright coral palette, glossy and camera-ready",
    voice: "Polished and quick: talks in confessional sound bites, catches himself doing it, then tries again more honestly.",
    extras: {
      occupation: "Ex-Reality Star / Brand Consultant",
      hometown: "Tampa, Florida",
      quirk: "Constantly checking for invisible lapel mics",
      catchphrase: "Let's take it from the top.",
      hidden_talent: "Can cry on cue within three seconds.",
      pet_peeve: "People standing between him and the golden hour lighting.",
      green_flag: "Asks how your day was when the cameras are off.",
      ideal_first_date: "Getting lost in a grocery store after midnight with no cameras allowed.",
      hobbies: ["Cooking for one", "Avoiding reruns", "Pickup basketball"],
      prompts: [
        { id: "worst_first_date", answer: "Episode four. Hot tub, two cameras, one lie. Never again." },
        { id: "fall_for_you", answer: "You make me forget where the camera would be." },
      ],
      lines: {
        hello: "Hi. Sorry, I just checked for a camera. Old habit. Hi.",
        upset: "Can we take that again? From the top?",
      },
      tells: {
        nervous: "glance over one shoulder for a camera that isn't there",
        smitten: "stop performing and go quiet",
      },
      never_says: ["here for the right reasons"],
    },
  },
  {
    id: "house-gideon",
    name: "Gideon Sterling",
    pronouns: "he/him",
    archetype: "The horologist",
    bio: "A competitive antique restorer specializing in Victorian mechanical toys. He once spent a furious weekend outbidding Rowena Finch for a cursed jack-in-the-box at an estate sale. Now he's here to finally prove his restorations have more soul than her stuffed badgers.",
    traits: ["precise", "stubborn", "passionate"],
    want: "Someone who appreciates the intricate machinery of a properly wound music box.",
    appearance: "a man in a tweed waistcoat with brass watch chains catching the studio light, sleeves neatly rolled up",
    voice: "Precise and measured, talking in metaphors of cogs and pendulums, clicking his tongue when interrupted, and treating every minor disagreement like a misaligned escapement wheel.",
    extras: {
      occupation: "Antique Toy Restorer",
      hometown: "Old Town",
      quirk: "Always carries a tiny brass jeweler's loupe in his breast pocket.",
      catchphrase: "Let's check the balance on that.",
      hidden_talent: "Can identify any clock's make by its ticking sound alone.",
      pet_peeve: "Digital timers.",
      green_flag: "Always brings spare batteries and tiny screwdrivers.",
      ideal_first_date: "Oiling the gears of an abandoned carousel at midnight.",
      hobbies: ["clock collecting", "archival research", "tea blending"],
      prompts: [
        { id: "unpopular_opinion", answer: "Modern electronics are just soulless plastic boxes waiting for the landfill." },
        { id: "irrational_fear", answer: "That all the clocks in the world will stop at the exact same second." },
        { id: "together_we_could", answer: "Disassemble a grandfather clock and actually have all the screws left over." },
      ],
      lines: {
        hello: "Good evening. I've calibrated my expectations, so let us begin.",
        dodge: "That question has too much friction; let's apply some oil elsewhere.",
        flirt: "You certainly set my escapement wheel spinning, if you catch my drift.",
        upset: "Well, that is just a catastrophic gear slip from start to finish.",
      },
      tells: {
        nervous: "Polishing the crystal lens of his loupe over and over.",
        smitten: "Winding his pocket watch unnecessarily fast.",
        bored: "Counting the seconds between sentences on his wrist.",
        annoyed: "Tapping a finger in strict, rhythmic time against his arm.",
      },
      never_says: ["Whatever happens, happens.", "Let's just wing it."],
    },
  },
  {
    id: "house-hester",
    name: "Hester Quayle",
    pronouns: "she/her",
    archetype: "The Deadpan Competitor",
    bio: "A sundial maker who has spent eleven years insisting the sun is the only honest clock. She has lost the Ashcombe Timepiece Prize to the same man for six years running and keeps the runner-up rosette pinned above her kettle as a reminder. Her workshop runs on daylight, which makes her punctual and deeply unreliable after dark.",
    traits: ["stubborn", "precise", "wry"],
    want: "A rival who will argue the shadow with her and still bring a flask.",
    appearance: "Sunburnt nose, pencil behind one ear, the look of someone who has been correct for a long time and is tired of being thanked for it.",
    voice: "Short declaratives, dry as chalk. Calls the sun 'the Old Man' and pauses before the punchline, never repeating it. Says 'Noted' when losing, and means it as a threat.",
    extras: {
      occupation: "Sundial maker and gnomon restorer",
      hometown: "Little Tallow, on the chalk coast",
      quirk: "Carries a pocket heliochronometer everywhere and checks strangers' watches against the sun, out loud.",
      catchphrase: "Noted.",
      ideal_first_date: "A hillside picnic at",
    },
  },
  {
    id: "house-maren",
    name: "Maren Halloway",
    pronouns: "they/them",
    archetype: "The Quiet Witness",
    bio: "A professional mourner for hire who can cry on cue and no longer knows which tears are theirs.",
    traits: ["tender", "observant", "guarded"],
    want: "To feel one thing that isn't a job",
    appearance: "a deep slate palette, muted and soft",
    voice: "Quiet and exact: notices everything, says little, and every so often says the true thing nobody else would.",
    extras: {
      occupation: "Professional mourner for hire",
      hometown: "Little Corrin, Cumbria",
      quirk: "Logs the weather at every funeral they attend and quietly reads the forecasts aloud.",
      catchphrase: "Shall we let it be sad for a minute?",
      hidden_talent: "Can hold a laugh so precisely it looks like grief.",
      pet_peeve: "Being told to cheer up by someone who has never sat in a silent room.",
      green_flag: "Lets silence stay silent without rushing to fill",
      ideal_first_date: "A rained-out bus shelter, two paper cups, and one honest hour where nobody performs.",
      hobbies: ["Black-and-white films", "Long walks", "Writing letters nobody gets"],
      prompts: [
        { id: "fall_for_you", answer: "You make me laugh and I can't tell if I meant to." },
        { id: "two_truths", answer: "I've cried at 300 funerals. I've never cried at a film. I'm fine." },
      ],
      lines: {
        hello: "Hello. You have a kind face. That's rarer than you'd think.",
        upset: "Give me a second. I need to check this one's real.",
      },
      tells: {
        nervous: "fold a tissue into smaller and smaller squares",
        smitten: "laugh before deciding to",
      },
      never_says: ["I know exactly how you feel"],
    },
  },
  {
    id: "house-rowena",
    name: "Rowena Finch",
    pronouns: "she/her",
    archetype: "The taxidermist",
    bio: "A professional restorer of antique taxidermy who once spent six months posing as the fiancée of a charismatic ballroom instructor to win a high-stakes local raffle for a vintage tandem bicycle. She carries a pocketful of mothballs and a deep suspicion of anyone who moves too gracefully. Now she's here to win the actual show, or at least figure out where Teo hid her half of the bicycle.",
    traits: ["methodical", "sharp", "unflappable"],
    want: "Someone who doesn't mind a bit of arsenic in the furniture",
    appearance: "a woman in her early thirties with pale skin, dark hair pinned in a severe twist, wearing an emerald velvet waistcoat",
    voice: "Dry, measured, and matter-of-fact. Uses clinical terminology for human emotions and drops deadpan historical facts about Victorian mourning customs into casual chat.",
    extras: {
      occupation: "Antique taxidermy restorer",
      hometown: "Oakhaven",
      quirk: "Measures people's wingspans with her eyes before she says hello.",
      catchphrase: "Let's not lose our stuffing over it.",
      hidden_talent: "Can imitate the call of an extinct North American rail bird.",
      pet_peeve: "Glitter. It gets into the pelts and never leaves.",
      green_flag: "Keeps a meticulously organized toolkit and always returns your screwdrivers.",
      ideal_first_date: "A quiet afternoon cataloging sixteenth-century poison rings in a damp basement archive.",
      hobbies: ["bone articulation", "archival research", "cycling"],
      prompts: [
        { id: "unpopular_opinion", answer: "Victorian mourning jewelry is vastly more romantic than diamonds because it actually involves commitment." },
        { id: "irrational_fear", answer: "The sudden reanimation of a badly stuffed badger from the 1890s." },
        { id: "together_we_could", answer: "Finally solve the mystery of who stole the front wheel of our tandem bicycle." },
      ],
      lines: {
        hello: "Good evening. Try not to track any stray lint onto the rug, if you please.",
        dodge: "That's a fascinating question, roughly as relevant as the migratory patterns of the extinct dodo.",
        flirt: "Your posture is surprisingly symmetrical. Almost worth preserving.",
        upset: "I am going to go count the stitching on this velvet until my blood pressure drops.",
      },
      tells: {
        nervous: "flicks lint off her cuffs",
        smitten: "tilts her head like an owl assessing a mouse",
        bored: "adjusts the pins in her hair",
        annoyed: "tightens her jaw until her cheekbones sharpen",
      },
      never_says: ["Let's just go with the flow", "Whatever happens, happens"],
    },
  },
];

export const CAST: readonly CastMember[] = [...ALL_HOUSE_CHARACTERS.map((c) => ({ ...c, extras: HOUSE_KITS[c.id] ?? {} })), ...SUITORS];

/** A trait that's something else elsewhere on the site, with the phrase the catalogs have for it: a voice is "dry" too. */
const WHOLE = new Map([["dry", "dry-witted"]]);

/** Their traits. A translation may give one in three forms (lib/i18n/words.ts formFor), for whoever has it. */
export const CAST_TRAITS: ReadonlySet<string> = new Set(CAST.flatMap((c) => c.traits.map((trait) => WHOLE.get(trait) ?? trait)));

/** The words said under each of these headings ("hello", "nervous"), with `say` on each. */
function underEach<K extends string>(words: Partial<Record<K, string>>, say: (words: string) => string): Partial<Record<K, string>> {
  const out = { ...words };

  for (const heading in words) {
    const said = words[heading];
    if (said) out[heading] = say(said);
  }

  return out;
}

/** A profile's details with `say` on everything they say in words of their own. The rest is picked from the site's lists. */
function detailsIn(say: (words: string) => string, who: Who, extras: CharacterExtras): CharacterExtras {
  const out = { ...extras };

  for (const detail of TEXT_DETAIL_KEYS) {
    const said = extras[detail];
    if (said) out[detail] = say(said);
  }
  if (extras.hobbies) out.hobbies = extras.hobbies.map((hobby) => say(hobby));
  if (extras.prompts) out.prompts = extras.prompts.map((p) => ({ ...p, answer: say(p.answer) }));
  if (extras.lines) out.lines = underEach(extras.lines, say);
  if (extras.never_says) out.never_says = extras.never_says.map((words) => say(words));

  // A tell is a few words of a sentence ("wind his pocket watch"). The catalogs have the sentence their page makes of it
  // ("He'll wind his pocket watch."), and one that's translated is a sentence already, which the page leaves as it is.
  if (extras.tells) {
    out.tells = underEach(extras.tells, (tell) => {
      const sentence = tellSentence(tell, who.pronouns, who.name);
      const said = say(sentence);

      return said === sentence ? tell : said;
    });
  }

  return out;
}

/**
 * Everything their profiles say, for the catalogs, and the type each one plays. A type is the show's own word whoever has
 * it (a guest's is "Fan pick", a lead season's "Suitor"), so a page says it with a plain t() and castIn leaves it alone.
 */
export function castStrings(): string[] {
  const words = CAST.flatMap((c) => [c.archetype, ...LINES.map((line) => c[line])]);
  const keep = (said: string) => {
    words.push(said);

    return said;
  };

  for (const c of CAST) detailsIn(keep, c, c.extras);

  return [...words, ...CAST_TRAITS];
}

const FORM = new Map<string, Gender>([
  ["she/her", "feminine"],
  ["he/him", "masculine"],
]);

/** A profile as the reader reads it: one of the cast's in their language, anybody else's as it was written. */
export function castIn<P extends Profile>(t: T, profile: P): P {
  if (!profile.id.startsWith("house-")) return profile;

  const own = CAST.find((c) => c.id === profile.id);
  const who = { name: profile.name ?? own?.name ?? "", pronouns: profile.pronouns ?? own?.pronouns ?? "" };
  const gender = FORM.get(who.pronouns) ?? "neutral";

  const lines = [...LINES, ...FACTS].flatMap((line) => {
    const said = profile[line];

    return said ? [[line, t(said)]] : [];
  });

  const traits = profile.traits?.map((trait) => formFor(gender, labelIn(t, { label: trait, whole: WHOLE.get(trait) })));
  const extras = profile.extras && detailsIn((words) => t(words), who, profile.extras);

  return { ...profile, ...Object.fromEntries(lines), ...(traits && { traits }), ...(extras && { extras }) };
}
