/**
 * The structured side of a character (data plan Tier 2, David 2026-10-22): what they are (kind), the type they play
 * (archetype), what they're here for (goal) and the kinds they're drawn to. All optional, all public, all in `extras`
 * (lib/extras.ts). One source for the builder, the API, the MCP schema and the tests. Pure: no server imports.
 *
 * The engine never reads any of it: a date's ending stays a function of the sheet and the seed. `drawn_to` only nudges
 * the order of a swipe deck (lib/swipes.ts deckFor), never who's in it.
 */
import { clientMsg, english, type T } from "./i18n/translate";
import { labelIn, type Label } from "./i18n/words";

/** What a character is. "other" takes a short label of the owner's own (extras.kind_label). */
export const KINDS = [
  { id: "human", label: clientMsg("Human"), emoji: "🧑" },
  { id: "vampire", label: clientMsg("Vampire"), emoji: "🧛" },
  { id: "werewolf", label: clientMsg("Werewolf"), emoji: "🐺" },
  { id: "ghost", label: clientMsg("Ghost"), emoji: "👻" },
  { id: "robot", label: clientMsg("Robot"), emoji: "🤖" },
  { id: "alien", label: clientMsg("Alien"), emoji: "👽" },
  { id: "witch", label: clientMsg("Witch"), emoji: "🧙" },
  { id: "fae", label: "Fae", whole: clientMsg("A fairy"), emoji: "🧚" },
  { id: "merfolk", label: "Merfolk", whole: clientMsg("A mermaid or merman"), emoji: "🧜" },
  { id: "monster", label: clientMsg("Monster"), emoji: "🦑" },
  { id: "animal", label: clientMsg("Talking animal"), emoji: "🦊" },
  { id: "other", label: clientMsg("Something else"), emoji: "✨" },
] as const;
export type KindId = (typeof KINDS)[number]["id"];
export const KIND_IDS = KINDS.map((k) => k.id) as unknown as readonly [KindId, ...KindId[]];
export const KIND_LABEL_MAX = 30;

/** The kinds a character can be drawn to: any named kind ("other" means nothing to match on). At most four. */
export const DRAWN_TO_IDS = KIND_IDS.filter((k) => k !== "other") as unknown as readonly [Exclude<KindId, "other">, ...Exclude<KindId, "other">[]];
export const DRAWN_TO_MAX = 4;

/** The type they play: the show's own house archetypes, so people's characters and the cast share one vocabulary. */
export const ARCHETYPES = [
  { id: "showman", label: clientMsg("The showman") },
  { id: "mysterious_loner", label: clientMsg("The mysterious loner") },
  { id: "gentle_giant", label: clientMsg("The gentle giant") },
  { id: "sarcastic_romantic", label: clientMsg("The sarcastic romantic") },
  { id: "confident_flirt", label: clientMsg("The confident flirt") },
  { id: "awkward_intellectual", label: clientMsg("The awkward intellectual") },
  { id: "chaotic_extrovert", label: clientMsg("The chaotic extrovert") },
  { id: "sceptic", label: clientMsg("The sceptic") },
  { id: "caretaker", label: clientMsg("The caretaker") },
  { id: "thrill_seeker", label: clientMsg("The thrill-seeker") },
  { id: "fixer", label: clientMsg("The fixer") },
  { id: "grande_dame", label: clientMsg("The grande dame") },
  { id: "earnest_optimist", label: clientMsg("The earnest optimist") },
  { id: "competitive_perfectionist", label: clientMsg("The competitive perfectionist") },
  { id: "drifter", label: clientMsg("The drifter") },
  { id: "charming_menace", label: clientMsg("The charming menace") },
  { id: "quiet_authority", label: clientMsg("The quiet authority") },
] as const;
export type ArchetypeId = (typeof ARCHETYPES)[number]["id"];
export const ARCHETYPE_IDS = ARCHETYPES.map((a) => a.id) as unknown as readonly [ArchetypeId, ...ArchetypeId[]];

/** "The thrill-seeker" → "thrill_seeker"; null when it isn't one of ours (a generated candidate's own invention). */
export function archetypeId(label: string): ArchetypeId | null {
  const id = label.trim().toLowerCase().replace(/^the\s+/, "").replace(/[\s-]+/g, "_");
  return (ARCHETYPE_IDS as readonly string[]).includes(id) ? (id as ArchetypeId) : null;
}

/** What they're here for (extras.here_for): `want` already says who they're looking for, this is what for. */
export const GOALS = [
  { id: "long_term", label: clientMsg("Something real") },
  { id: "casual", label: clientMsg("Something casual") },
  { id: "friendship", label: clientMsg("New friends") },
  { id: "chaos", label: clientMsg("Pure chaos") },
  { id: "figuring_it_out", label: clientMsg("Figuring it out") },
] as const;
export type GoalId = (typeof GOALS)[number]["id"];
export const GOAL_IDS = GOALS.map((g) => g.id) as unknown as readonly [GoalId, ...GoalId[]];

/** What the builder calls the kind. "What they are" is already the graph's word for everybody's; this is one character's. */
export const KIND_FIELD: Label = { label: "What they are", whole: clientMsg("What this character is") }; // i18n-ok: its `whole` is translated

const KIND_BY_ID = new Map<string, (typeof KINDS)[number]>(KINDS.map((k) => [k.id, k]));
const ARCHETYPE_BY_ID = new Map<string, string>(ARCHETYPES.map((a) => [a.id, a.label]));
const GOAL_BY_ID = new Map<string, string>(GOALS.map((g) => [g.id, g.label]));

/** "🧛 Vampire", or the owner's own label for "other" ("✨ Lighthouse spirit"); null when unsaid. */
export function kindLabel(extras: { kind?: string | null; kind_label?: string | null } | null | undefined, t: T = english): string | null {
  const k = extras?.kind ? KIND_BY_ID.get(extras.kind) : undefined;
  if (!k) return null;
  const name = (k.id === "other" && extras?.kind_label?.trim()) || labelIn(t, k);
  return `${k.emoji} ${name}`;
}
/**
 * #2682 (the 2026-12-04-1017 run: a house-cast card's what: "🧑 Human" still read as "a person plays this"): what a
 * character is, as an MCP reply says it: the in-story kind as a character ("🧑 human character", "🧛 vampire
 * character"), never a bare "Human". Who plays it is made_by and run_by. Null when unsaid.
 */
export function kindWhat(extras: { kind?: string | null; kind_label?: string | null } | null | undefined): string | null {
  const k = extras?.kind ? KIND_BY_ID.get(extras.kind) : undefined;
  if (!k) return null;
  const name = k.id === "other" ? extras?.kind_label?.trim() || "another kind of" : k.label.toLowerCase();
  return `${k.emoji} ${name} character`;
}
/** kindWhat from a kindLabel ("🧑 Human" → "🧑 human character"), for a card that carries only the label. */
export function kindWhatOfLabel(label: string | null | undefined): string | null {
  if (!label) return null;
  const k = KINDS.find((x) => label === `${x.emoji} ${x.label}`);
  if (k) return kindWhat({ kind: k.id });
  const other = KIND_BY_ID.get("other")!;
  if (label.startsWith(`${other.emoji} `)) return kindWhat({ kind: "other", kind_label: label.slice(other.emoji.length + 1) });
  return label;
}
/**
 * What they are in words, for a sentence ("is a vampire", what the date's writer hears): the kind's name, or an other's
 * own label. Null when unsaid, or for an "other" with no label of its own: "is a something else" says nothing.
 */
export function kindWords(extras: { kind?: string | null; kind_label?: string | null } | null | undefined): string | null {
  const k = extras?.kind ? KIND_BY_ID.get(extras.kind) : undefined;
  if (!k) return null;
  return k.id === "other" ? extras?.kind_label?.trim() || null : k.label;
}
export const archetypeLabel = (id: string | null | undefined): string | null => (id ? (ARCHETYPE_BY_ID.get(id) ?? null) : null);
export const goalLabel = (id: string | null | undefined): string | null => (id ? (GOAL_BY_ID.get(id) ?? null) : null);

/** Each kind in the plural ("drawn to werewolves", never "werewolfs"). "Other" has nothing to be drawn to, so it's "Others". */
export const KIND_PLURALS: Record<KindId, string> = {
  human: clientMsg("Humans"),
  vampire: clientMsg("Vampires"),
  werewolf: clientMsg("Werewolves"),
  ghost: clientMsg("Ghosts"),
  robot: clientMsg("Robots"),
  alien: clientMsg("Aliens"),
  witch: clientMsg("Witches"),
  fae: clientMsg("Fae"),
  merfolk: clientMsg("Merfolk"),
  monster: clientMsg("Monsters"),
  animal: clientMsg("Talking animals"),
  other: "Others",
};
/** A kind's name ("Werewolf"), or with `"many"` its plural ("Werewolves"); an unknown id comes back as it is. */
export const kindName = (id: string, form: "one" | "many" = "one"): string =>
  (form === "many" ? KIND_PLURALS[id as KindId] : KIND_BY_ID.get(id)?.label) ?? id;

/** The swipe deck's small nudge (lib/swipes.ts): less than a like-back (2) or a shared trait (3). Never a filter. */
export const DRAWN_TO_BOOST = 1.5;

/** The boost a card gets in a deck: `theirKind` is one of the kinds `mine` is drawn to. */
export function drawnToBoost(drawnTo: readonly string[] | null | undefined, theirKind: string | null | undefined): number {
  return theirKind && drawnTo?.includes(theirKind) ? DRAWN_TO_BOOST : 0;
}
