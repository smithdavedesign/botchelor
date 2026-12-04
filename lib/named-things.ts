/**
 * Things a couple gave a name (#2636, the 2026-12-04-0417 run: on a first date the two named a projector lens "Gerald";
 * the show-written second date had "Gerald's going to need a bigger lap"). A later prompt carries their callbacks
 * (texts, plans, inside jokes) as fragments, so "Gerald" arrived without the clause that said what Gerald is, and the
 * model made him a person. This finds the clause where a name was given to something ("Gerald, the projector lens",
 * "my sourdough starter Gerald", "I'm calling the lens Gerald", "Gerald is a projector lens") so the next date's
 * prompt can say what each name belongs to. Pure and deterministic.
 *
 * What it records is only what their own lines said the name is: when a line says "Gerald, the man from the shop",
 * the note says so, which is still the truth. It never guesses.
 */

export type NamedThing = { name: string; what: string };

/** How many named things a couple carries into a prompt. */
export const NAMED_THINGS_KEPT = 4;

/** Capitalised words that open sentences or clauses and are never a name. */
const NOT_NAMES = new Set(
  (
    "the a an this that these those my our your his her their its it i i'm i've i'll i'd we you he she they " +
    "oh ah well so and but or okay ok yes yeah no not now then still just also look listen honestly seriously fine sure " +
    "right wait hey hi hello maybe perhaps please thanks thank sorry what who where when why how which there here " +
    "come let let's go mind anyway actually really truly god lord " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august " +
    "september october november december"
  ).split(" "),
);

const NAME = String.raw`([A-Z][a-z]{2,})`;
const DET = String.raw`(?:the|my|our|your|his|her|their|this|that)`;
/** One to three lowercase words: the thing ("lens", "projector lens", "old projector lens"). */
const NOUN = String.raw`((?:[a-z][a-z'-]* ){0,2}[a-z][a-z'-]*)`;
/** Where a noun phrase ends: a clause break, never more words (so "the pasta was great" isn't a thing). */
const END = String.raw`(?=\s*(?:[,.;:!?)—–]|\s-\s|$))`;

const PATTERNS: { re: RegExp; name: number; what: number }[] = [
  // "Gerald, the projector lens," / "Gerald the lens." / "Gerald, my sourdough starter."
  { re: new RegExp(String.raw`\b${NAME},? (${DET} ${NOUN})${END}`, "g"), name: 1, what: 2 },
  // "the projector lens, Gerald" / "my sourdough starter Gerald"
  { re: new RegExp(String.raw`\b(${DET} ${NOUN}),? ${NAME}${END}`, "g"), name: 4, what: 1 },
  // "the projector lens named Gerald" / "my starter, called Gerald"
  { re: new RegExp(String.raw`\b(${DET} ${NOUN}),? (?:named|called|nicknamed|known as) ${NAME}\b`, "g"), name: 3, what: 1 },
  // "I named the lens Gerald" / "we're calling this projector Gerald"
  { re: new RegExp(String.raw`\b(?:named|name|naming|call|calling|called|christened|dubbed) (${DET} ${NOUN}) ${NAME}\b`, "g"), name: 3, what: 1 },
  // "Gerald is a projector lens."
  { re: new RegExp(String.raw`\b${NAME} is (an? ${NOUN}|the ${NOUN})${END}`, "g"), name: 1, what: 2 },
];

/** Words that make a "thing" a clause instead ("the moment I", "my point is"): never a thing's description. */
const NOT_THINGS = /\b(?:is|was|are|were|be|been|am|do|does|did|have|has|had|will|would|could|should|can|i|you|we|they|he|she|it|me|us|them|and|but|or|if|when|because|so|to|of|for|with|at|in|on|about|point|moment|thing|way|time|truth|problem|question|answer|idea|best|worst|one)$/;

const sentenceStarts = (text: string): Set<number> => {
  const out = new Set<number>();
  const re = /(?:^|[.!?…]["'”’)]*\s+|\n\s*|["“]\s*)(?=[A-Z])/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.add(m.index + m[0].length);
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
};

/**
 * The things named in `lines` (their date's lines, morning-after texts and texts), oldest naming first, at most
 * NAMED_THINGS_KEPT. `people` are the names that are people (the two characters, anyone in their lives): never a thing.
 * A candidate must read as a name across their lines: never written in lower case, and used at least once where it
 * isn't just the first word of a sentence ("Honestly, the lens" isn't naming anything).
 */
export function namedThings(lines: readonly string[], people: readonly string[] = []): NamedThing[] {
  const peopleWords = new Set(people.flatMap((p) => p.toLowerCase().split(/[^a-z']+/)).filter(Boolean));
  const all = lines.join("\n");
  const isName = (name: string): boolean => {
    const low = name.toLowerCase();
    if (NOT_NAMES.has(low) || peopleWords.has(low)) return false;
    if (new RegExp(String.raw`\b${low}\b`).test(all)) return false; // written in lower case somewhere: a word, not a name
    const starts = sentenceStarts(all);
    const re = new RegExp(String.raw`\b${name}\b`, "g");
    for (let m = re.exec(all); m; m = re.exec(all)) if (!starts.has(m.index)) return true;
    return false;
  };
  const out: NamedThing[] = [];
  for (const line of lines) {
    for (const p of PATTERNS) {
      p.re.lastIndex = 0;
      for (let m = p.re.exec(line); m; m = p.re.exec(line)) {
        const name = m[p.name];
        const what = m[p.what].trim().replace(/^(?:my|our|your|his|her|their|this|that) /, "the ");
        const last = what.split(" ").at(-1) ?? "";
        if (!name || NOT_THINGS.test(last) || what.split(" ").length < 2) continue;
        if (out.some((t) => t.name === name) || !isName(name)) continue;
        out.push({ name, what });
      }
    }
  }
  return out.slice(0, NAMED_THINGS_KEPT);
}

/** The prompt's words for them: "Gerald (the projector lens)". */
export const namedThingLine = (t: NamedThing): string => `${t.name} (${t.what})`;
