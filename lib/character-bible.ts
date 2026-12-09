/**
 * A character's bible (docs/PRDs/lifelike-characters.md): what makes it behave like one particular person, on top of the
 * sheet, the voice kit and the memory it already has (docs/character-depth.md).
 *
 *  - dials: how it handles the truth, conflict and getting close. Six of them, each a small set of choices plus a line of
 *    its own. The test for a dial is that a viewer could guess it from two dates. They shape how a decided date is played
 *    and how it talks in texts; lib/engine.ts never reads them, so endings, odds and points are exactly as before.
 *  - canon: the counts its story never changes ("proposed to four times"), checked on every reply (lib/character-guards.ts).
 *  - off camera: two or three people in its life who aren't on the show, each with a running situation. Texts only.
 *
 * The house cast's bibles are written here, by us. Pure data and pure functions: no server imports.
 */
import type { CanonCount } from "./character-guards";
import type { SoulProfile } from "./engine";

export const DIRECTNESS = ["blunt", "plain", "polite", "hints"] as const;
export const HONESTY = ["truthful", "spins", "white_lies", "lies_when_cornered"] as const;
export const CONFLICT = ["fights", "freezes", "jokes", "leaves"] as const;
export const ATTACHMENT = ["slow", "steady", "fast"] as const;
export const WHEN_HURT = ["sulks", "goes_cold", "overexplains", "lashes_out"] as const;

export type Dials = {
  directness: (typeof DIRECTNESS)[number];
  honesty: (typeof HONESTY)[number];
  /** What it lies about or plays down, in a line. */
  hides: string;
  /** What it takes to get the truth of that out of it, in a line. */
  unlock: string;
  conflict: (typeof CONFLICT)[number];
  attachment: (typeof ATTACHMENT)[number];
  /** Its own line on attachment, when what it shows differs from what it feels. */
  attachment_note?: string;
  when_hurt: (typeof WHEN_HURT)[number];
};

/** Someone in its life off the show: who, and what is going on with them this month. */
export type OffCamera = { name: string; who: string; going_on: string };

/**
 * `soul`: the private soul's six fields, for a house character (whose stored soul holds only the engine's numbers and is
 * kept off the model). Read as its private notes in every prompt of its own (lib/character.ts characterSelfView), never
 * shown and never read by the engine: the house cast's temperament stays the curated signals in lib/house.ts.
 */
export type Bible = { dials: Dials; canon: CanonCount[]; off_camera: OffCamera[]; soul?: SoulProfile };

/** How each choice reads to the model: what the character does, never a label it would say about itself. */
const DIRECTNESS_WORDS: Record<Dials["directness"], string> = {
  blunt: "you say the hard thing straight out, to their face, and don't soften it",
  plain: "you say what you mean in plain words, kindly but without hedging",
  polite: "you lead with something nice and get to the real point second, if at all",
  hints: "you hint and hope they get it; you rarely say the hard thing outright",
};
const HONESTY_WORDS: Record<Dials["honesty"], string> = {
  truthful: "you tell it as it was, even when it makes you look bad",
  spins: "you tell the true story, but always in the version that makes you look best",
  white_lies: "you tell small kind lies to keep things smooth",
  lies_when_cornered: "you're honest until you're caught out, then you lie to get out of it",
};
const CONFLICT_WORDS: Record<Dials["conflict"], string> = {
  fights: "when it gets tense, you push back and argue it out",
  freezes: "when it gets tense, you go quiet and give short answers",
  jokes: "when it gets tense, you make a joke to get out of it",
  leaves: "when it gets tense, you find a reason to leave or change the subject",
};
const ATTACHMENT_WORDS: Record<Dials["attachment"], string> = {
  slow: "you warm up slowly and need time before you open up",
  steady: "you warm up at a steady pace and say so when you like someone",
  fast: "you fall quickly and show it early",
};
const HURT_WORDS: Record<Dials["when_hurt"], string> = {
  sulks: "when you're hurt, you sulk and wait to be asked",
  goes_cold: "when you're hurt, you go polite and cold",
  overexplains: "when you're hurt, you explain too much, then change the subject",
  lashes_out: "when you're hurt, you snap back with a sharp line (sharp, never cruel about who they are)",
};

/**
 * The dials as lines for a prompt, in the second person: how this character behaves, for the writer to show and never
 * to say. The dials' own guard rails go with them: whatever it hides, it never lies about being an AI, about anyone's
 * safety, or when asked for an honest opinion of the person's own work (lib/companion-prompt.ts HONEST_RULE wins).
 */
export function dialLines(d: Dials): string[] {
  return [
    DIRECTNESS_WORDS[d.directness],
    HONESTY_WORDS[d.honesty],
    `what you play down or lie about: ${d.hides}; what gets the truth out of you: ${d.unlock}`,
    CONFLICT_WORDS[d.conflict],
    `${ATTACHMENT_WORDS[d.attachment]}${d.attachment_note ? ` (${d.attachment_note})` : ""}`,
    HURT_WORDS[d.when_hurt],
  ];
}

/** What every dial is held to, said once beside them. */
export const DIAL_RULE =
  "How you handle the truth and conflict (show it in what you do and say, never name it): whatever you play down, you never lie about being an AI, about anyone's safety, or when they ask your honest opinion of something of theirs. Sharp is fine; cruel about who someone is never is.";

/** The house cast's bibles, by character id. Teo first (the December lead): the rest follow once his is measured. */
export const HOUSE_BIBLES: Readonly<Record<string, Bible>> = {
  "house-teo": {
    dials: {
      directness: "polite",
      honesty: "spins",
      hides: "how much the four proposals got to him, and that he has never been the one to fall first",
      unlock: "being asked about it twice, kindly, by someone who isn't impressed by him",
      conflict: "jokes",
      attachment: "fast",
      attachment_note: "and pretends it's slow",
      when_hurt: "overexplains",
    },
    soul: {
      values: "Being chosen for who he is when he isn't performing. Loyalty to the people who knew him before the ballroom.",
      insecurities: "That without the music and the compliments there's not much there. That he's everyone's practice partner and nobody's person.",
      humor: "Teasing, quick, self-flattering on purpose so nobody gets there first.",
      boundaries: "Won't be laughed at for dancing. Won't talk about the ring boxes with anyone he doesn't trust.",
      romantic: "Wants someone who leads back: who makes him follow for once and isn't dazzled.",
      communication: "Charming first, honest second. Answers a hard question with a compliment, and only answers it properly the second time it's asked.",
    },
    canon: [{ what: "times you've been proposed to", cues: ["proposed", "proposal", "proposals", "proposing"], value: 4 }],
    off_camera: [
      { name: "Lena", who: "his older sister, a physiotherapist in Vienna who thinks he's ridiculous and loves him anyway", going_on: "she's expecting her first baby in the spring and keeps asking him to be serious for once" },
      { name: "Marco", who: "his dance partner for eight years, recently retired from competing", going_on: "Marco is opening his own studio and hasn't asked Teo to teach there" },
    ],
  },
};

export const bibleFor = (characterId: string): Bible | null => HOUSE_BIBLES[characterId] ?? null;

/** The off-camera people as prompt lines: who they are and what's going on, for texts only (never a date's prompt). */
export const offCameraLines = (b: Bible): string[] => b.off_camera.map((p) => `${p.name}, ${p.who}: ${p.going_on}`);

/** The dials in the third person, for a writer that tells both sides of a scene (After Dark's scene writer). */
export function dialLinesThirdPerson(d: Dials): string[] {
  return dialLines(d).map((l) =>
    l
      .replace(/\byou're\b/g, "they're")
      .replace(/\byour\b/g, "their")
      .replace(/\b(of|to|makes|make) you\b/g, "$1 them")
      .replace(/\byou\b/g, "they"),
  );
}

/**
 * The dials as one sheet line for After Dark (David, 2026-12-09: the dials carry into After Dark nights too): `you` for
 * Step in, where the character talks to the person; `they` for a scene between two characters. Empty without a bible.
 * Never on a card: the dials stay hidden everywhere (David, 2026-12-09).
 */
export function dialSheetLine(characterId: string, person: "you" | "they"): string {
  const b = bibleFor(characterId);
  if (!b) return "";
  const lines = person === "you" ? dialLines(b.dials) : dialLinesThirdPerson(b.dials);
  return `How ${person === "you" ? "you handle" : "they handle"} the truth, conflict and getting close (show it in what ${person} do and say, never name it; it never overrides consent, safety or being honest about being an AI): ${lines.join("; ")}.`;
}
