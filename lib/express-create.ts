/**
 * One-sentence create (2026-11-15): the first screen of /create for someone making their first character is one box,
 * "Describe them in a sentence or two", an optional name and one button. In the 30 days before, 12 people opened the
 * builder and 4 finished it, after 103 seconds on its eight fields: the form was the wall. The free-text reader /import
 * already had (lib/import-character.ts: mapSource, screenDraft, readyToDate) drafts the whole sheet from prose; here it is
 * asked to draft rather than copy, since a sentence never holds a name, an age, three traits, a want and a dealbreaker.
 *
 * What this module is: the words sent to the model, the step from its reading to a builder draft (the same mapping and
 * screening every import takes), the adult-age rule, a look that fits the words, the plain sentence for each way it can
 * fail, and the engagement events. Pure: the route (app/api/characters/draft) adds the limits, the model call and the name
 * check; the builder (app/create/CreateWizard.tsx) shows the box and applies the draft, loading only the browser's half
 * (lib/express-text.ts).
 *
 * Nothing here decides what is allowed: the draft is cut and screened by the import reader's own checks, the builder's
 * Identity rules and the save (POST /api/characters: checkSheetText in any language, the 18+ rule, the name check) judge
 * it again, and the person ticks the same "fictional adult, my own" box before anything is created.
 */
import { artStyleInWords } from "./art-style";
import { NAME_MAX } from "./field-limits";
import { personLikeName } from "./names";
import { importFromFields, readyToDate, statedAge, stillMissing, SOURCE_KEYS, type ImportedDraft, type SourceFields } from "./import-character";
import { DRAWN_MAX_AGE, hasWorkOutfit, LOOK_STEPS, optionsFor, type Gender, type Looks } from "./looks";
import { CHARACTER_REJECTION_MESSAGES, checkSheetText, isPastPg, type RejectReason } from "./safety";
import type { ExpressFailure } from "./express-text";

// The box's own half (its limits, examples, failure lines and events) is lib/express-text.ts, which the browser loads
// without this file's checks (2026-11-22 audit); it's all here too, for the route and the tests.
export {
  EXPRESS_CLIENT_TIMEOUT_MS,
  EXPRESS_EXAMPLES,
  EXPRESS_FAILURES,
  EXPRESS_SAY_KEY,
  EXPRESS_TEXT_MAX,
  EXPRESS_TEXT_MIN,
  expressDraftedEvent,
  expressEventAt,
  expressFailedEvent,
  expressFailureLine,
  expressStartedEvent,
  isExpressFailure,
  type ExpressEvent,
  type ExpressFailure,
} from "./express-text";

/** How long the route waits for the model before the form opens instead (the model's own timeout and retries run to a minute). */
export const EXPRESS_TIMEOUT_MS = 12_000;

const MIN_AGE = 18;
const MAX_AGE = 1000;

/** EXPRESS_CREATE: on unless it is "0" (then /create opens on today's form and the route answers 404). */
export function expressCreateOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.EXPRESS_CREATE?.trim() !== "0";
}

/**
 * The system prompt. Unlike /import's ("use only what the text says"), this one is asked to fill what the sentence leaves
 * out, because a draft with blanks is the form again. The fields are the reader's own labelled ones (SourceFields), so
 * the answer maps and screens exactly like an import. The adult rule is said here and enforced after (adultAge).
 */
export const EXPRESS_PROMPT =
  "You draft a character for a PG dating show from one or two sentences someone wrote. Reply with ONLY a JSON object with " +
  "these string keys: name (a first name and a surname that fit them and sound invented, a name a person could have even for " +
  "a robot, a creature or a god, never a number, code or label like Unit 9; if the text names them, that name), " +
  "age (a number, 18 or over: the text's own age when it gives one, otherwise an adult age that fits; never under 18), " +
  "gender (woman, man or nonbinary, only when the text says or clearly implies it, otherwise an empty string), " +
  "ethnicity (caucasian, black, latina, arab, or asian for East Asian, when the text says it or their name clearly carries it, " +
  "never from their job or how they behave; otherwise an empty string), " +
  "description (their bio: one or two sentences in the third person, keeping the text's own details, at most 300 characters), " +
  "personality (exactly three one-word traits, comma-separated), " +
  "wants (what they want from a date: one short phrase without commas, at most 100 characters), " +
  "dislikes (their dealbreaker on a date: one short phrase without commas, at most 100 characters), " +
  "occupation (their job when the text says or implies one, otherwise an empty string), " +
  "likes (two or three things they do for fun, comma-separated, only from the text, otherwise an empty string), " +
  "appearance (how they look, only when the text says, otherwise an empty string). " +
  "Keep every fact the text gives. Where it gives none, invent small, specific details that fit this one person. " +
  "Every character is an adult. Nothing sexual, no real people, no brand names, no famous characters.";

/** Added for "Another take": the same words at the same temperature came back as nearly the same person. */
export const EXPRESS_AGAIN =
  "The person has seen one take on this already. Make somebody clearly different who fits the same words: another name, another temperament, other details.";

const refusalOf = (reason: RejectReason): ExpressFailure => (reason === "minor" ? "minor" : reason === "real_person" ? "real_person" : "unsafe");

/**
 * What they typed, held to the sheet's own check before any model reads it (it becomes the bio): a minor, a real
 * person's name or anything past PG is refused here, with the message a save would give.
 */
export function screenExpressText(text: string, name: string): { ok: true } | { ok: false; reason: ExpressFailure; message: string; pastPg?: true } {
  if (statedUnderage(text)) return { ok: false, reason: "minor", message: CHARACTER_REJECTION_MESSAGES.minor };
  const verdict = checkSheetText({ bio: text, name });
  if (verdict.ok) return { ok: true };
  // Past PG (sexual content or innuendo, never a minor or a real person): the builder can offer After Dark (lib/safety.ts isPastPg).
  return { ok: false, reason: refusalOf(verdict.reason), message: CHARACTER_REJECTION_MESSAGES[verdict.reason], ...(isPastPg(verdict.reason) ? { pastPg: true as const } : {}) };
}

/** The text itself gives an age under 18 ("a 16 year old…"). */
function statedUnderage(text: string): boolean {
  const age = statedAge(undefined, text);
  return age !== null && age < MIN_AGE;
}

/** A small stable hash: the same words always get the same invented age and the same look. */
function hashOf(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/**
 * The draft's age (the adult rule): the age the person's own words state when they state one, else the model's when it
 * is an adult's, else an adult age picked from the words (24 to 39). Never under 18: a stated age under 18 is refused
 * before this is reached (screenExpressText, draftFromReading), and a model's is never taken. Null: the words state an
 * age the sheet cannot hold (over 1000), which the form asks about.
 */
export function adultAge(text: string, modelAge: string | undefined): { age: number; invented: boolean } | null {
  const stated = statedAge(undefined, text);
  if (stated !== null) return stated >= MIN_AGE && stated <= MAX_AGE ? { age: stated, invented: false } : null;
  const read = modelAge ? Number(/\d{1,4}/.exec(modelAge)?.[0]) : NaN;
  if (Number.isInteger(read) && read >= MIN_AGE && read <= MAX_AGE) return { age: read, invented: true };
  return { age: 24 + (hashOf(text.trim().toLowerCase()) % 16), invented: true };
}

/** A drafted character: the reader's fields, and the ethnicity the model gave them with their name, for their first look. */
export type DraftReading = SourceFields & { ethnicity?: string };

/** The model's answer as labelled fields: only the keys it was asked for, strings and numbers, each cut short. */
export function fieldsFromReply(raw: string): DraftReading | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const fields: DraftReading = {};
  for (const k of [...SOURCE_KEYS, "ethnicity"] as const) {
    const v = (parsed as Record<string, unknown>)[k];
    const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
    if (s) fields[k] = s.slice(0, 600);
  }
  return Object.keys(fields).length ? fields : null;
}

/* ------------------------------------------------------------------------------------------------------------ *
 * A look that fits the words
 * ------------------------------------------------------------------------------------------------------------ */

const pickBy = <T>(list: readonly T[], seed: number): T => list[seed % list.length];

/** The first option whose words appear in the text, else none. */
function read(words: string, table: readonly [RegExp, string][]): string | undefined {
  return table.find(([re]) => re.test(words))?.[1];
}

/** The model's word for an ethnicity as a tile's id. One the tiles don't have ("South Asian") is nobody's: it stays open. */
const ETHNICITY: readonly [RegExp, string][] = [
  [/^(?:caucasian|white|european)$/, "caucasian"],
  [/^(?:east[- ])?asian$/, "asian"],
  [/^(?:black|african)\b/, "black"],
  [/^(?:latin[aox]|hispanic)\b/, "latina"],
  [/^(?:arab|middle[- ]eastern)\b/, "arab"],
];
const HAIR_COLOR: readonly [RegExp, string][] = [
  [/\b(?:blond|blonde|golden)[- ]?hair|\bblondes?\b|\bblond\b/, "blonde"],
  [/\bred[- ]?head|\bginger\b|\bauburn\b|\bcopper[- ]hair|\bred[- ]hair/, "red"],
  [/\b(?:silver|grey|gray|white)[- ]hair/, "silver"],
  [/\bpink[- ]hair/, "pink"],
  [/\bblue[- ]hair/, "blue"],
  [/\b(?:black|dark|raven|jet[- ]black)[- ]hair/, "black"],
  [/\bbrunette\b|\bbrown[- ]hair/, "brunette"],
];
const EYES: readonly [RegExp, string][] = [
  [/\bblue[- ]eye/, "blue"],
  [/\bgreen[- ]eye/, "green"],
  [/\bhazel[- ]eye/, "hazel"],
  [/\b(?:grey|gray)[- ]eye/, "grey"],
  [/\b(?:brown|dark)[- ]eye/, "brown"],
];
const HAIR_STYLE: Record<Gender, readonly [RegExp, string][]> = {
  woman: [
    [/\bcurl/, "curly"],
    [/\bponytail/, "ponytail"],
    [/\bbun\b/, "bun"],
    [/\bbangs\b|\bfringe\b/, "bangs"],
    [/\bshort[- ]hair|\bbob\b|\bpixie\b/, "short"],
  ],
  man: [
    [/\bbuzz ?cut|\bshaved head/, "buzz"],
    [/\bman[- ]bun/, "bun"],
    [/\bcurl/, "curly"],
    [/\bslicked/, "slicked"],
    [/\blong[- ]hair/, "long"],
  ],
};
const BODY: Record<Gender, readonly [RegExp, string][]> = {
  woman: [
    [/\bathletic|\brunner\b|\bsporty\b|\bdancer\b|\bclimber\b/, "athletic"],
    [/\bcurvy\b/, "curvy"],
    [/\bplus[- ]size/, "plus"],
    [/\bslim\b|\bslender\b|\bwillowy\b|\blanky\b/, "slim"],
  ],
  man: [
    [/\bmuscular\b|\bburly\b|\bbodybuilder\b|\bstrongman\b/, "muscular"],
    [/\bathletic|\brunner\b|\bsporty\b|\bdancer\b|\bclimber\b/, "athletic"],
    [/\bstocky\b|\bportly\b/, "stocky"],
    [/\bslim\b|\bslender\b|\blanky\b|\bwiry\b/, "slim"],
  ],
};
const FACIAL_HAIR: readonly [RegExp, string][] = [
  [/\b(?:full|bushy|big|thick) beard/, "full_beard"],
  [/\bbeard/, "short_beard"],
  [/\bstubble/, "stubble"],
  [/\bmoustache|\bmustache/, "moustache"],
  [/\bclean[- ]shaven/, "clean"],
];
const OUTFIT: readonly [RegExp, string][] = [
  [/\bgoth/, "gothic"],
  [/\bpunk\b|\brocker\b|\bleather jacket/, "rocker"],
  [/\bvintage\b|\bretro\b|\b1950s\b/, "vintage"],
  [/\bpreppy\b/, "preppy"],
  [/\bboho|\bhippie\b|\bbohemian\b/, "boho"],
  [/\bcowboy|\bcowgirl|\brancher\b/, "western"],
  [/\bgym\b|\bathlete\b|\bpersonal trainer\b/, "sporty"],
];

/** The age from which a suggested look's hair is silver when the words don't say a colour. */
export const SILVER_FROM = 55;

/**
 * A look for the Look step, already picked, so Next works at once and the free portrait is drawn from picks instead of
 * from the bio alone: what the words say about hair, eyes, build and clothes where they say it, and a pick seeded by the words
 * where they don't (so two characters don't get the same face). Dressed for their job when the builder has an outfit
 * for it (lib/looks.ts WORK_OUTFITS). Needs to know woman or man, the only two the picture tiles have; with neither
 * (they/them, or the words don't say) there is no suggestion and the step shows "Not picked yet", as before.
 * Their ethnicity is the one the model gave them along with their name; without one it stays open, and the picture's
 * words name none (lib/looks.ts looksPortraitPrompt). Every id is one LooksInput accepts.
 * From SILVER_FROM their hair is silver unless the words give it a colour (2026-11-22 audit: a 64-year-old was given
 * golden blonde hair). `take`: another take on the same words gets another look where the words leave it open.
 */
export function suggestLooks(o: { pronouns: string; words: string; ethnicity?: string; occupation?: string | null; age?: number | null; take?: number }): Looks | undefined {
  const gender: Gender | null = o.pronouns === "she/her" ? "woman" : o.pronouns === "he/him" ? "man" : null;
  if (!gender) return undefined;
  const words = ` ${o.words.toLowerCase().replace(/\s+/g, " ")} `;
  const seed = hashOf(o.take ? `${words}${o.take}` : words);
  const ids = (step: string) => optionsFor(LOOK_STEPS.find((s) => s.id === step)!, gender).map((opt) => opt.id);
  const valid = (step: string, id: string | undefined) => (id && ids(step).includes(id) ? id : undefined);
  const worksIn = hasWorkOutfit(o.occupation);
  const greying = typeof o.age === "number" && o.age >= SILVER_FROM && o.age <= DRAWN_MAX_AGE;
  const ethnicity = valid("ethnicity", read(o.ethnicity?.trim().toLowerCase() ?? "", ETHNICITY));
  // Colouring the words leave open goes with it: no red hair and green eyes picked blind for Nkechi Adeyemi.
  const dark = ethnicity !== undefined && ethnicity !== "caucasian";

  const looks: Looks = {
    gender,
    style: artStyleInWords(words),
    ...(ethnicity ? { ethnicity } : {}),
    eyes: valid("eyes", read(words, EYES)) ?? pickBy(dark ? ["brown", "hazel"] : ids("eyes"), seed),
    hair_color: valid("hair_color", read(words, HAIR_COLOR)) ?? (greying ? "silver" : pickBy(dark ? ["black", "brunette"] : ["brunette", "black", "blonde", "red"], seed >>> 3)),
    hair_style: valid("hair_style", read(words, HAIR_STYLE[gender])) ?? pickBy(gender === "man" ? ["short", "curly", "slicked", "long"] : ["straight", "curly", "short", "ponytail", "bangs"], seed >>> 6),
    body: valid("body", read(words, BODY[gender])) ?? "average",
    outfit: worksIn ? "work" : (valid("outfit", read(words, OUTFIT)) ?? pickBy(["casual", "smart", "cozy", "street"], seed >>> 9)),
  };
  if (gender === "man") looks.facial_hair = valid("facial_hair", read(words, FACIAL_HAIR)) ?? pickBy(["clean", "stubble", "short_beard"], seed >>> 12);
  return looks;
}

/* ------------------------------------------------------------------------------------------------------------ *
 * From the reading to a draft
 * ------------------------------------------------------------------------------------------------------------ */

export type ExpressDraft = {
  ok: true;
  /** The builder's fields (the shape /import hands over), with a suggested look in extras.looks when there is one. */
  draft: ImportedDraft;
  /** Name, adult age, bio, three traits, want and dealbreaker are all in: the builder goes on to Look. */
  ready: boolean;
  /** What the form still has to ask for, in words (lib/import-character.ts stillMissing). */
  missing: string[];
  /** What the show made up rather than read: said on the review so nobody takes it for their own words. */
  invented: { name: boolean; age: boolean };
  /** Fields left out, and why (the reader's PG screen). */
  dropped: { field: string; why: string }[];
};
export type ExpressRefusal = { ok: false; reason: ExpressFailure; message: string };

/** Surname particles that stay lower case inside a name ("Anouk van der Berg"), longest first. */
const NAME_PARTICLES = ["della", "van", "von", "der", "den", "del", "ter", "ten", "de", "di", "da", "du", "le", "la"];
const GLUED_PARTICLES = new RegExp(`^((?:${NAME_PARTICLES.join("|")})+)(\\p{Lu}.*)$`, "u");

/** "vanden" → ["van", "den"], or the run whole when it doesn't split into particles. */
function splitParticles(run: string): string[] {
  const out: string[] = [];
  let rest = run;
  while (rest) {
    const p = NAME_PARTICLES.find((x) => rest.startsWith(x));
    if (!p) return [run];
    out.push(p);
    rest = rest.slice(p.length);
  }
  return out;
}

/**
 * The model's invented name in a name's own casing (2026-11-22 audit: "Storm vandenBosch"): particles glued to a surname
 * come apart ("Storm van den Bosch"), particles after the first name stay lower case, and any other word starting in lower
 * case gets its capital ("storm" → "Storm"). A name someone typed is theirs and never passes through here. Pure.
 */
export function tidyNameCase(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w, i) => {
      const glued = i > 0 ? GLUED_PARTICLES.exec(w) : null;
      if (glued) return [...splitParticles(glued[1]), glued[2]];
      if (i > 0 && NAME_PARTICLES.includes(w)) return [w];
      return [/^\p{Ll}/u.test(w) ? w[0].toUpperCase() + w.slice(1) : w];
    })
    .join(" ");
}

/**
 * The model's reading and the person's own words, as a draft for the builder (pure). The name they typed wins over the
 * model's; the age follows adultAge; everything then goes through the import reader's mapping and screen
 * (importFromFields: cut to the builder's limits, a minor or a real person's name refuses the whole thing, a field that
 * isn't PG is left out). A bio the reader lost falls back to their own words, so the form never opens emptier than the
 * box was. The name may still be empty (the model gave none, or it was dropped): the route invents one that's free.
 */
export function draftFromReading({ ethnicity, ...reading }: DraftReading, text: string, givenName = "", take = 0): ExpressDraft | ExpressRefusal {
  const typed = givenName.trim().slice(0, NAME_MAX);
  if (statedUnderage(text)) return { ok: false, reason: "minor", message: CHARACTER_REJECTION_MESSAGES.minor };
  const age = adultAge(text, reading.age);
  const fields: SourceFields = { ...reading, age: age ? String(age.age) : undefined };
  if (typed) fields.name = typed;
  else if (fields.name) {
    // An invented name reads like a person's ("Unit 9" for a robot doesn't): else the route picks a free one. A name
    // their own words gave is theirs, whatever it looks like.
    const tidy = tidyNameCase(fields.name);
    fields.name = personLikeName(tidy) || text.toLowerCase().includes(tidy.toLowerCase()) ? tidy : "";
  }
  if (!fields.description?.trim()) fields.description = text;
  const result = importFromFields("free_text", fields, `${text}\n${typed}`);
  if (!result.ok) {
    const reason: ExpressFailure = result.reason === "minor" ? "minor" : result.reason === "real_person" ? "real_person" : "unreadable";
    return { ok: false, reason, message: result.message };
  }
  const draft = result.draft;
  if (!draft.sheet.bio) draft.sheet.bio = text.trim();
  const looks = suggestLooks({ pronouns: draft.pronouns, words: `${text} ${draft.appearance}`, ethnicity, occupation: draft.extras.occupation, age: draft.sheet.age ? Number(draft.sheet.age) : null, take });
  if (looks) draft.extras = { ...draft.extras, looks };
  return {
    ok: true,
    draft,
    ready: readyToDate(draft),
    missing: stillMissing(draft),
    invented: { name: Boolean(draft.sheet.name) && !typed, age: Boolean(age?.invented) },
    dropped: result.dropped,
  };
}
