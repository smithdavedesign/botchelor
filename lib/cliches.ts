/**
 * The stock phrases half the cast already uses, each with a nudge toward something specific: part of the originality
 * check (lib/originality.ts). Its own file because the builder runs this part in the browser as somebody types, and the
 * rest of the check reads the database.
 */
import { clientMsg, english, type T as Translate } from "./i18n/translate";
import type { SheetDraft } from "./originality";

export type Cliche = { field: "bio" | "traits" | "want" | "dealbreaker"; phrase: string; tip: string };

/** Stock phrases, by field: matched on whole words, case-insensitive. Each comes with a nudge toward something specific. */
const PHRASES: { field: Cliche["field"]; phrases: string[]; tip: string }[] = [
  {
    field: "bio",
    phrases: ["love to travel", "loves to travel", "wanderlust", "partner in crime", "work hard play hard", "fluent in sarcasm", "coffee addict", "foodie",
      "netflix", "dog mom", "dog dad", "good vibes", "no drama", "live laugh love", "looking for my person", "just ask", "here for a good time",
      "life of the party", "hopeless romantic", "lover of life", "down to earth", "laid back", "the gym"],
    tip: clientMsg("Swap the stock phrase for one specific thing: a job, a habit, a story they'd actually tell."),
  },
  {
    field: "want",
    phrases: ["makes me laugh", "make me laugh", "someone kind", "someone nice", "someone honest", "partner in crime", "good vibes", "my other half",
      "someone to share", "adventures with", "someone genuine", "real connection"],
    tip: clientMsg("A specific want comes up on the date: what would they actually be hoping to see someone do?"),
  },
  {
    field: "dealbreaker",
    phrases: ["liars", "lying", "rudeness", "rude to waiters", "bad hygiene", "smoking", "dishonesty", "arrogance", "fake people", "drama"],
    tip: clientMsg("Make the dealbreaker theirs: an odd, specific thing the audience would never guess."),
  },
];

/** Traits so common they don't say who someone is. */
const GENERIC_TRAITS = new Set([
  "funny", "nice", "kind", "smart", "loyal", "outgoing", "chill", "easygoing", "easy-going", "adventurous", "honest", "caring", "friendly",
  "fun", "sweet", "cool", "confident", "creative", "spontaneous", "positive", "happy", "laid-back",
]);

/** The words of a text in lower case, one space around each, to look for a whole word or phrase in. */
export const spacedWords = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9']+/g, " ").trim()} `;

/** The stock phrases and generic traits a sheet leans on. Pure: the builder runs it as you type. */
export function findCliches(sheet: SheetDraft, tr: Translate = english): Cliche[] {
  const out: Cliche[] = [];

  for (const group of PHRASES) {
    const text = spacedWords(String(sheet[group.field] ?? ""));

    for (const phrase of group.phrases) {
      if (text.includes(spacedWords(phrase))) {
        out.push({ field: group.field, phrase, tip: tr(group.tip) });
        break; // one nudge per field is plenty
      }
    }
  }

  const generic = (sheet.traits ?? []).map((t) => t.trim().toLowerCase()).filter((t) => GENERIC_TRAITS.has(t));

  if (generic.length >= 2) {
    out.push({
      field: "traits",
      phrase: generic.join(", "),
      tip: tr(clientMsg("“{trait}” is how half the cast describes itself. Try a trait only they would have: “collects bad puns”, “allergic to small talk”."), { trait: generic[0] }),
    });
  }

  return out;
}
