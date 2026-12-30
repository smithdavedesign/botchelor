import { TEXT_DETAIL_KEYS, type CharacterExtras } from "@/lib/extras";

/** Everything a profile's details say in words of their own, in one order: what lib/cast-words.ts has to translate. */
export const detailsOf = (e: CharacterExtras): string[] =>
  [
    ...TEXT_DETAIL_KEYS.map((detail) => e[detail]),
    ...(e.hobbies ?? []),
    ...(e.prompts ?? []).map(({ answer }) => answer),
    ...Object.values(e.lines ?? {}),
    ...(e.never_says ?? []),
    ...Object.values(e.tells ?? {}),
  ].filter((words) => words !== undefined);

/** What some of the languages say as English does: towns, and a German's "Training" and "Desserts". */
export const SAME_IN_SOME: ReadonlySet<string> = new Set([
  "Accra",
  "Brighton",
  "Desserts",
  "Edinburgh",
  "Glasgow",
  "Gothenburg",
  "Little Corrin, Cumbria",
  "Manchester",
  "Marseille",
  "Oakhaven",
  "Old Town",
  "Pune",
  "Saltmarsh Reach",
  "Tampa, Florida",
  "Training",
]);
