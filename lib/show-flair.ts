/**
 * Cast flair (David 2026-11-29, before Season 3: "add tags and flair for previous winners, contenders, which season,
 * so visitors know"): the short chips a character's card and page wear for what it did on the show's past seasons.
 * "🌹 Season 2 winner", "Season 2 finalist", "🏆 Season 1 golden couple", "Season 1 contender", "3 seasons on the show".
 *
 * Built from the credits read (lib/profile/credits.ts `characterCredits`, one statement for a page of cards), so it is
 * no new state and no new table. Pure.
 *
 * The spoiler rule (David 2026-11-28, lib/show-spoilers.ts: the show stays unspoiled): flair comes only from seasons
 * that have CLOSED (`when === "past"`). A running season's roses, eliminations and awards never become a chip, so a
 * card can't tell anyone how December ends while December runs. A closed season's results are the record its finale
 * page and the Hall of Fame already tell.
 */
import { msg, type T } from "./i18n/translate";
import type { CharacterCredit } from "./profile/credits";

/** Most telling first: a card that has room for one chip shows the first. */
export const FLAIR_KINDS = ["winner", "golden", "finalist", "peoples_rose", "fan_favourite", "lead", "contender", "disaster", "cast"] as const;
export type FlairKind = (typeof FLAIR_KINDS)[number] | "veteran";

export type Flair = {
  kind: FlairKind;
  /** The season's number ("Season 2"); for `veteran`, how many seasons. */
  n: number;
  /** The season's page, or null for `veteran`. */
  path: string | null;
};

/** How many chips a card wears; the character page wears more. */
export const CARD_FLAIR = 2;
export const PAGE_FLAIR = 4;
/** From this many past seasons, the character also wears "N seasons on the show". */
export const VETERAN_SEASONS = 2;

const LABEL: Record<FlairKind, string> = {
  winner: msg("Season {n} winner"),
  golden: msg("Season {n} golden couple"),
  finalist: msg("Season {n} finalist"),
  peoples_rose: msg("Season {n} people's rose"),
  fan_favourite: msg("Season {n} fan favourite"),
  lead: msg("Season {n} lead"),
  contender: msg("Season {n} contender"),
  disaster: msg("Season {n} biggest disaster"),
  cast: msg("Season {n} cast"),
  veteran: msg("{n} seasons on the show"),
};

const ICON: Partial<Record<FlairKind, string>> = { winner: "🌹", golden: "🏆", finalist: "🥈", peoples_rose: "🌹", fan_favourite: "💗", lead: "👑", disaster: "💥" };

/** The chip's words alone, in the viewer's language: the page draws a line icon beside them (app/CastFlair.tsx). */
export const flairWords = (f: Flair, t: T): string => t(LABEL[f.kind], { n: f.n });

/** The chip's line icon (app/Icon.tsx), in place of an emoji (2026-12-06 designer's-eye audit, item 7). */
export const FLAIR_ICON: Partial<Record<FlairKind, "rose" | "trophy" | "star" | "heart" | "sparkles" | "flame">> = {
  winner: "rose",
  golden: "trophy",
  finalist: "star",
  peoples_rose: "rose",
  fan_favourite: "heart",
  lead: "sparkles",
  disaster: "flame",
};

/** The chip's words with its emoji, where only text will do (a title, a share). */
export const flairLabel = (f: Flair, t: T): string => `${ICON[f.kind] ? `${ICON[f.kind]} ` : ""}${t(LABEL[f.kind], { n: f.n })}`;

/** The kinds of flair a single credit earns, most telling first (a winner was also a contender: the chip says winner). */
function kindsOf(c: CharacterCredit): FlairKind[] {
  const keys = new Set(c.honours.map((h) => h.key));
  const out: FlairKind[] = [];
  // The final rose's award names the lead too (lib/ceremony.ts finalRoseAward: [lead, rose]): it's the winner's, not theirs.
  if (keys.has("final_rose") || (keys.has("the-final-rose") && c.role !== "lead")) out.push("winner");
  if (keys.has("the-golden-couple")) out.push("golden");
  if (keys.has("runner_up")) out.push("finalist");
  if (keys.has("peoples_rose")) out.push("peoples_rose");
  if (keys.has("fan-favourite")) out.push("fan_favourite");
  if (c.role === "lead") out.push("lead");
  if (c.role === "suitor" && !out.length) out.push("contender");
  if (keys.has("biggest-disaster")) out.push("disaster");
  if ((c.role === "cast" || c.role === "fan") && !out.length) out.push("cast");
  return out;
}

/**
 * A character's flair from its credits, at most `max` chips: each closed season's most telling honour, best first
 * (ties: the newest season), and "N seasons on the show" for a veteran when there's room. Empty for a character with
 * nothing on a closed season (a guest who only dated is not flair: their dates are on their page).
 */
export function flairOf(credits: readonly CharacterCredit[] | undefined, max = CARD_FLAIR): Flair[] {
  if (!credits?.length || max <= 0) return [];
  const past = credits.filter((c) => c.when === "past" && c.number !== null);
  const all: Flair[] = past.flatMap((c) => kindsOf(c).map((kind) => ({ kind, n: c.number!, path: c.path })));
  const rank = (k: FlairKind) => (FLAIR_KINDS as readonly string[]).indexOf(k);
  all.sort((x, y) => rank(x.kind) - rank(y.kind) || y.n - x.n);
  // One chip a season on a card (a winner of Season 2 doesn't also say "Season 2 finalist"); a page lists them all.
  const seen = new Set<number>();
  const picked: Flair[] = [];
  for (const f of all) {
    if (max <= CARD_FLAIR && seen.has(f.n)) continue;
    seen.add(f.n);
    picked.push(f);
  }
  const seasons = new Set(past.filter((c) => c.role !== "guest" || c.honours.length).map((c) => c.number!)).size;
  const veteran: Flair[] = seasons >= VETERAN_SEASONS ? [{ kind: "veteran", n: seasons, path: null }] : [];
  // A veteran with one great season reads "Season 2 winner · 3 seasons on the show": the honour, then the tenure.
  const out = picked.slice(0, Math.max(1, max - veteran.length));
  return [...out, ...veteran].slice(0, max);
}

/** The flair of many characters at once, from a credits map (the gallery's one read). */
export function flairById(credits: ReadonlyMap<string, readonly CharacterCredit[]>, max = CARD_FLAIR): Map<string, Flair[]> {
  const out = new Map<string, Flair[]>();
  for (const [id, list] of credits) {
    const f = flairOf(list, max);
    if (f.length) out.set(id, f);
  }
  return out;
}

/**
 * Whether a suitor badge (lib/casting.ts castingBadgesOf, key `<badge>-<season id>`) is already said by the flair: its
 * season is closed and on the character's credits, so the page doesn't say "Season 2 final rose" and "Season 2 winner".
 */
export function flairShown(credits: readonly CharacterCredit[] | undefined, badgeKey: string): boolean {
  const m = /^(?:suitor|runner_up|final_rose|peoples_rose)-(\d{4}-\d{2}-\d{2})$/.exec(badgeKey);
  return !!m && !!credits?.some((c) => c.season_id === m[1] && c.when === "past" && c.number !== null);
}
