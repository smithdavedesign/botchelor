/**
 * Names nobody on the show has, for someone whose own is taken (#477) and for a drafted character whose invented one is
 * (one-sentence create, app/api/characters/draft).
 *
 * They're drawn from the OC name generator's lists (lib/oc-name-pools.ts), then built from its syllables, then two of the
 * listed ones joined ("Nell-Ophelia"), so they don't run out. Until 2026-12-27 they came from thirty first names, and a first name somebody has is never offered to an
 * agent (#852): by 2026-11-13 all thirty were on the show and every "free right now" was empty, the builder's and the
 * agents' both, and a drafted character whose name was taken opened the whole form to ask for one.
 *
 * Pure: lib/name-check.ts reads the names in use. The same wanted name against the same show gives the same names.
 */
import { NAME_MAX } from "./field-limits";
import { editDistance } from "./mcp/edit-distance";
import { personLikeName } from "./names";
import { drawFirstName, drawSurname, firstNameKind, listedFirstNames, pick, seeded, type NameKind, type OcNameStyle } from "./oc-name-pools";
import { checkFields } from "./safety";
import { personNameKind } from "./social/person-names";

export type NamesInUse = {
  /** Every first name on the show, lower case. */
  firsts: ReadonlySet<string>;
  /** The whole names on the show that share the wanted first name, lower case (read only for `keepFirst`). */
  sharing: ReadonlySet<string>;
};

export type FreeNameOptions = {
  count?: number;
  /** "she/her": the first names lean that way. Without them the wanted first name decides, when the lists know it. */
  pronouns?: string | null;
  /** For a person: the first name they chose with another surname comes first. An agent's never does: a first name somebody has is itself a look-alike (#852). */
  keepFirst?: boolean;
  /** What the draw is seeded with when there's no wanted name (a drafted character's own words). */
  seed?: string;
};

const KINDS = ["feminine", "masculine", "neutral"] as const;
/** How many joined first names to draw before giving up, and the longest second half. */
const JOINED_TRIES = 200;
const JOINED_SECOND_MAX = 6;

/**
 * #2909: a first name a letter or two off one on the show ("Winifred" with a "Winnifred" there) reads as the same person
 * on a date. Same rule as lib/originality.ts firstNamesClose, on lower-cased words.
 */
function closeTo(first: string, other: string): boolean {
  if (other.length < 4 || first[0] !== other[0]) return false;
  const n = Math.min(first.length, other.length);
  return n >= 4 && editDistance(first, other) <= (n >= 6 ? 2 : 1);
}

/** Nobody on the show has this first name, nor one that reads the same. */
function unused(first: string, firsts: ReadonlySet<string>): boolean {
  const f = first.toLowerCase();
  if (firsts.has(f)) return false;
  for (const other of firsts) if (closeTo(f, other)) return false;
  return true;
}

/** A name's first word and the rest, or null for one that isn't a person's ("Duke of Brine", "Unit 9"): it gets whole new names. */
function split(wanted: string): { first: string; rest: string } | null {
  const words = wanted.trim().split(/\s+/).filter(Boolean);
  if (!personLikeName(wanted) || words.some((w) => /^(?:the|of)$/i.test(w))) return null;
  return { first: words[0], rest: words.slice(1).join(" ") };
}

/**
 * A first name `ok` takes: a listed one, one built from syllables, or, with all of those on the show, two listed ones
 * joined (the second short enough to say).
 */
function freeFirst(rand: () => number, style: OcNameStyle, kind: NameKind, ok: (first: string) => boolean): string | null {
  for (const s of [style, "fantasy", "scifi"] as const) {
    const first = drawFirstName(rand, s, kind, ok);
    if (first) return first;
  }
  const listed = listedFirstNames(kind);
  const short = listed.filter((n) => n.length <= JOINED_SECOND_MAX);
  for (let i = 0; i < JOINED_TRIES; i++) {
    const [first, second] = [pick(rand, listed), pick(rand, short)];
    if (first !== second && ok(`${first}-${second}`)) return `${first}-${second}`;
  }
  return null;
}

export function suggestFreeNames(wanted: string, inUse: NamesInUse, opts: FreeNameOptions = {}): string[] {
  const { count = 3, pronouns = null, keepFirst = false, seed = wanted } = opts;
  const rand = seeded(`free-names|${seed.trim().toLowerCase()}`);
  const style = pick(rand, ["gothic", "cozy", "modern"] as const);
  const name = split(wanted);
  const kind: NameKind | null = personNameKind(null, pronouns) ?? (name ? firstNameKind(name.first) : null);
  const out: string[] = [];
  const used = new Set<string>();
  // A list surname can finish a real person's name ("Taylor" and an invented "Swift"): the show's own filter reads each whole name.
  const fits = (full: string): boolean => full.length <= NAME_MAX && checkFields({ name: full }).ok;
  const newSurname = (first: string): string | null =>
    drawSurname(rand, style, (last) => !used.has(last) && !inUse.sharing.has(`${first} ${last}`.toLowerCase()) && fits(`${first} ${last}`));

  if (keepFirst && name) {
    while (out.length < Math.max(1, count - 1)) {
      const last = newSurname(name.first);
      if (!last) break;
      used.add(last);
      out.push(`${name.first} ${last}`);
    }
  }
  const from = Math.floor(rand() * KINDS.length);
  for (let i = 0; out.length < count; i++) {
    const k = kind ?? KINDS[(from + i) % KINDS.length];
    const ok = (first: string) => !used.has(first) && unused(first, inUse.firsts) && fits(name?.rest ? `${first} ${name.rest}` : first);
    const first = freeFirst(rand, style, k, ok);
    if (!first) break;
    used.add(first);
    // A one-word name gets a one-word name; a title or nothing at all gets a whole new one.
    const last = name ? name.rest : newSurname(first);
    out.push(last ? `${first} ${last}` : first);
  }
  return out;
}
