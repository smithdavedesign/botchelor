/**
 * How a character feels, moment to moment, and the temperament that moves it (David, 2026-12-28: "add emotional tags and
 * scales to the character, similar to temperatures for LLMs, so it can feel more real").
 *
 *  - **Feelings:** up to three tags from a fixed PG list, each 1 to 10 ("fond 6, nervous 3"). The companion's writer says
 *    them with every reply (`"feel"` beside its words, lib/companion-prompt.ts), after reading the person's message, and
 *    they're kept on the reply (companion_messages.feelings). The next reply is written knowing how it felt, so a mood
 *    carries from message to message instead of resetting each time, and a picture of the moment (lib/companion-picture.ts)
 *    draws the face that goes with it.
 *  - **Temperament:** five 0-10 scales, the character's "temperature": warmth, temper, mood swings, playfulness and how much
 *    shows on its face. Mood swings is the one that works like a model's temperature: how far one message can move it
 *    (settleFeelings caps each step by it). A creator can set them on /create's Go deeper (extras.temperament); otherwise
 *    they come from the character's dials (lib/character-bible.ts), else the middle of each scale. Hidden like the dials
 *    (David, 2026-12-09): never on a card.
 *
 * Pure: no server imports, so /create can use it.
 */
import { dialsOf, type CreatorDials, type Dials } from "./character-bible";

export const FEELINGS = [
  "happy",
  "playful",
  "flirty",
  "fond",
  "excited",
  "calm",
  "proud",
  "shy",
  "nervous",
  "bored",
  "annoyed",
  "jealous",
  "hurt",
  "sad",
] as const;
export type Feeling = (typeof FEELINGS)[number];
/** At most three feelings, each 1 to 10, strongest first. */
export type Feelings = Partial<Record<Feeling, number>>;
export const MAX_FEELINGS = 3;

/** Words a model reaches for that mean one of ours. */
const SAME_AS: Record<string, Feeling> = {
  amused: "playful",
  teasing: "playful",
  cheeky: "playful",
  delighted: "happy",
  joyful: "happy",
  content: "calm",
  relaxed: "calm",
  affectionate: "fond",
  warm: "fond",
  tender: "fond",
  romantic: "flirty",
  giddy: "excited",
  thrilled: "excited",
  curious: "excited",
  anxious: "nervous",
  awkward: "shy",
  embarrassed: "shy",
  flustered: "shy",
  irritated: "annoyed",
  frustrated: "annoyed",
  angry: "annoyed",
  furious: "annoyed",
  mad: "annoyed",
  envious: "jealous",
  wounded: "hurt",
  upset: "hurt",
  lonely: "sad",
  disappointed: "sad",
  smug: "proud",
};

const NEGATIVE: ReadonlySet<Feeling> = new Set([
  "annoyed",
  "jealous",
  "hurt",
  "sad",
  "nervous",
  "bored",
]);

export const TEMPERAMENT_KEYS = [
  "warmth",
  "temper",
  "swings",
  "playfulness",
  "shows_it",
] as const;
export type TemperamentKey = (typeof TEMPERAMENT_KEYS)[number];
/** Each 0 to 10. */
export type Temperament = Record<TemperamentKey, number>;
/** A creator's own (Go deeper on /create, extras.temperament): any of the five. */
export type CreatorTemperament = Partial<Temperament>;
export const TEMPERAMENT_MID: Temperament = {
  warmth: 5,
  temper: 5,
  swings: 5,
  playfulness: 5,
  shows_it: 5,
};

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));
const scale = (n: unknown): number | null =>
  typeof n === "number" && Number.isFinite(n)
    ? clamp(Math.round(n), 0, 10)
    : null;

/** Only the scales that were set, each 0-10; undefined when none are. */
export function normaliseTemperament(
  t: CreatorTemperament | null | undefined,
): CreatorTemperament | undefined {
  if (!t) return undefined;
  const out: CreatorTemperament = {};
  for (const k of TEMPERAMENT_KEYS) {
    const v = scale(t[k]);
    if (v !== null) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** What the dials say about a temperament: a fair first guess for anyone who never set the scales. */
export function temperamentFromDials(d: Dials | null): Temperament {
  if (!d) return { ...TEMPERAMENT_MID };
  const warmth =
    { slow: 4, steady: 6, fast: 8 }[d.attachment] +
    (d.directness === "blunt" ? -1 : 0);
  const temper =
    { fights: 7, freezes: 3, jokes: 3, leaves: 2 }[d.conflict] +
    (d.when_hurt === "lashes_out" ? 2 : 0);
  const swings =
    { slow: 3, steady: 5, fast: 7 }[d.attachment] +
    (d.when_hurt === "sulks" ? 1 : 0);
  const playfulness = d.conflict === "jokes" ? 8 : 5;
  const shows_it =
    { sulks: 6, goes_cold: 3, overexplains: 6, lashes_out: 8 }[d.when_hurt] +
    (d.directness === "blunt" ? 1 : d.directness === "hints" ? -1 : 0);
  return {
    warmth: clamp(warmth, 0, 10),
    temper: clamp(temper, 0, 10),
    swings: clamp(swings, 0, 10),
    playfulness,
    shows_it: clamp(shows_it, 0, 10),
  };
}

/** A character's temperament: its creator's scales, any left unset taken from its dials (or the middle). */
export function temperamentOf(c: {
  id: string;
  extras?: { dials?: CreatorDials; temperament?: CreatorTemperament } | null;
}): Temperament {
  const base = temperamentFromDials(dialsOf(c));
  const own = normaliseTemperament(c.extras?.temperament) ?? {};
  return { ...base, ...own };
}

/** Strongest first, at most three, each 1-10. */
function tidy(f: Feelings): Feelings {
  const kept = (Object.entries(f) as [Feeling, number][])
    .filter(([, n]) => n >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_FEELINGS);
  return Object.fromEntries(
    kept.map(([k, n]) => [k, clamp(Math.round(n), 1, 10)]),
  ) as Feelings;
}

/**
 * A model's `feel`: {"fond": 6, "nervous": 3}, "fond 6, nervous 3" or ["fond 6"]. Words of its own that mean one of ours
 * count as ours; the rest are dropped. Null when nothing usable is there.
 */
export function parseFeelings(raw: unknown): Feelings | null {
  const out: Feelings = {};
  const add = (word: string, n: unknown) => {
    const w = word
      .toLowerCase()
      .trim()
      .replace(/[^a-z]/g, "");
    const f = (FEELINGS as readonly string[]).includes(w)
      ? (w as Feeling)
      : SAME_AS[w];
    const v = typeof n === "string" ? Number(n) : n;
    if (f && typeof v === "number" && Number.isFinite(v))
      out[f] = Math.max(out[f] ?? 0, clamp(Math.round(v), 0, 10));
  };
  const fromText = (s: string) => {
    for (const m of s.matchAll(/([A-Za-z]+)\s*[:=]?\s*(\d{1,2})/g))
      add(m[1], Number(m[2]));
  };
  if (typeof raw === "string") fromText(raw);
  else if (Array.isArray(raw))
    raw.forEach((x) => typeof x === "string" && fromText(x));
  else if (raw && typeof raw === "object")
    for (const [k, v] of Object.entries(raw)) add(k, v);
  const f = tidy(out);
  return Object.keys(f).length ? f : null;
}

/** The most one message can move a feeling: 2 points for the steadiest, 8 for the most changeable. */
export const stepFor = (t: Temperament) => 2 + Math.round(t.swings * 0.6);

/**
 * Where its feelings land after a message: each moves toward what the writer said, by at most a step (stepFor), so a
 * steady character warms up or sulks over several messages and a changeable one flips at once. A quick temper lets the
 * sharp feelings rise faster; feelings it no longer has fade by a step. Nothing said: the last feelings fade a little. The
 * first feelings in a thread are taken as said.
 */
export function settleFeelings(
  prev: Feelings | null,
  said: Feelings | null,
  t: Temperament,
): Feelings | null {
  const step = stepFor(t);
  const out: Feelings = {};
  if (!said) {
    for (const [k, n] of Object.entries(prev ?? {}) as [Feeling, number][])
      out[k] = n - 1;
    const f = tidy(out);
    return Object.keys(f).length ? f : null;
  }
  // The first feelings in a thread start where the writer put them: there's nothing yet to move from.
  if (!prev) return tidy(said);
  const keys = new Set([
    ...Object.keys(prev ?? {}),
    ...Object.keys(said),
  ] as Feeling[]);
  for (const k of keys) {
    const from = prev?.[k] ?? 0;
    const to = said[k] ?? 0;
    const up =
      step +
      (NEGATIVE.has(k) && k !== "bored" ? Math.round((t.temper - 5) / 2.5) : 0);
    out[k] =
      to >= from
        ? Math.min(to, from + Math.max(1, up))
        : Math.max(to, from - step);
  }
  const f = tidy(out);
  return Object.keys(f).length ? f : null;
}

/** "fond 6/10, nervous 3/10", strongest first (a jsonb column keeps its keys in its own order). */
export const feelingsText = (f: Feelings): string =>
  (Object.entries(f) as [Feeling, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ${n}/10`)
    .join(", ");

const TEMPERAMENT_WORDS: Record<TemperamentKey, [string, string, string]> = {
  warmth: [
    "slow to warm, reserved",
    "warm in their own time",
    "openly warm and affectionate",
  ],
  temper: [
    "very hard to rile",
    "gets annoyed when there's reason to",
    "quick to flare up (sharp, never cruel)",
  ],
  swings: [
    "steady: moods shift slowly",
    "moods shift at a normal pace",
    "changeable: moods can flip in one message",
  ],
  playfulness: [
    "mostly earnest",
    "playful now and then",
    "teasing and playful most of the time",
  ],
  shows_it: [
    "keeps feelings off their face and out of their words",
    "shows feelings some of the time",
    "wears every feeling openly",
  ],
};
const TEMPERAMENT_NAMES: Record<TemperamentKey, string> = {
  warmth: "warmth",
  temper: "temper",
  swings: "mood swings",
  playfulness: "playfulness",
  shows_it: "how much it shows",
};
const band = (n: number) => (n <= 3 ? 0 : n <= 6 ? 1 : 2);

/**
 * The companion writer's standing lines about feelings (lib/companion-prompt.ts, the system prompt, which stays the same
 * from reply to reply): its temperament, and how to say how it feels. Shown, never named: no scores in what it says.
 */
export function feelingsSystemLines(t: Temperament): string[] {
  const temper = TEMPERAMENT_KEYS.map(
    (k) =>
      `${TEMPERAMENT_NAMES[k]} ${t[k]}/10 (${TEMPERAMENT_WORDS[k][band(t[k])]})`,
  ).join("; ");
  return [
    `Your temperament, each 0-10 (show it in how you react, never say it): ${temper}.`,
    `You have feelings that carry from message to message. Beside your words, say how you feel now, after their message, in "feel": one to three of ${FEELINGS.join(", ")}, each 1-10. What they say moves them by about ${stepFor(t)} points at most, unless it's a real shock. Let them color your tone and what you do; never put the words or numbers in what you say.`,
  ];
}

/** How it felt after its last reply, said beside the turn it answers (never in the system prompt). Null for none yet. */
export function feelingsCue(prev: Feelings | null): string | null {
  return prev
    ? `(How you felt after your last message: ${feelingsText(prev)}.)`
    : null;
}

/** Each feeling's face, faint to strong: PG, concrete, for a picture. */
const FACES: Record<Feeling, [string, string, string]> = {
  happy: [
    "a soft, contented smile",
    "a warm, open smile, eyes bright",
    "a big, delighted grin, eyes crinkled with joy",
  ],
  playful: [
    "a hint of a smirk",
    "a teasing half-smile, one eyebrow raised",
    "a mischievous grin, mid-laugh",
  ],
  flirty: [
    "a small, knowing smile",
    "a flirtatious look, chin tilted, eyes holding the camera",
    "a bold, flirty grin, eyes locked on the camera",
  ],
  fond: [
    "a gentle look",
    "a fond, tender smile, eyes soft",
    "a glowing, adoring smile",
  ],
  excited: [
    "eyes bright with interest",
    "an eager, excited smile, eyebrows up",
    "a thrilled, open-mouthed grin, eyes wide",
  ],
  calm: [
    "a relaxed, neutral face",
    "a calm, easy expression",
    "a serene, peaceful look, eyes half-lidded",
  ],
  proud: [
    "a quietly pleased look",
    "a proud smile, chin up",
    "a beaming, triumphant grin",
  ],
  shy: [
    "a slightly bashful look",
    "a shy smile, eyes glancing away, a light blush",
    "a flustered, blushing smile, half hiding it",
  ],
  nervous: [
    "a slightly unsure look",
    "a nervous smile, biting the lip",
    "a wide-eyed, anxious look, a tense smile",
  ],
  bored: [
    "a slightly distracted look",
    "a bored, flat expression, eyelids low",
    "an exaggerated eye-roll of boredom",
  ],
  annoyed: [
    "a faint frown",
    "an annoyed look, brows drawn together, lips pressed",
    "an openly irritated scowl",
  ],
  jealous: [
    "a slightly guarded look",
    "a jealous, narrow-eyed look, a tight smile",
    "a sulky, jealous glare",
  ],
  hurt: [
    "a slightly crestfallen look",
    "a hurt expression, eyes glistening, a small frown",
    "a visibly wounded look, eyes wet, lips trembling",
  ],
  sad: [
    "a wistful look",
    "a sad, downcast expression",
    "a heartbroken look, eyes teary",
  ],
};

/**
 * The face its feelings put on, for a picture: the strongest feeling, made fainter or stronger by how much it shows on
 * its face (shows_it), with the next one as a hint. Empty with no feelings.
 */
export function faceFor(
  f: Feelings | null,
  t: Temperament = TEMPERAMENT_MID,
): string {
  const top = (Object.entries(f ?? {}) as [Feeling, number][]).sort(
    (a, b) => b[1] - a[1],
  );
  if (!top.length) return "";
  const shown = (n: number) =>
    clamp(Math.round(n * (0.5 + t.shows_it / 10)), 1, 10);
  const [first, second] = top;
  const face = FACES[first[0]][band(shown(first[1]))];
  const hint =
    second && shown(second[1]) >= 4
      ? `, with a hint of ${FACES[second[0]][0].replace(/^an? /, "")}`
      : "";
  return `${face}${hint}`;
}
