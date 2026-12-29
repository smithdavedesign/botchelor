/**
 * One vocabulary of tags (David, 2026-11-17: "bring this level of tagging, themes, roleplay in … keep in mind the
 * characters relational db and social structure as well as NSFW and SFW"). Read docs/tags.md first.
 *
 * Where it came from: the Character Image Census (David's research artifact, 2026-11-17: 11,160 characters on 40
 * platforms, each with its popularity percentile on its own platform, and 38,912 Chub cards over time). Its lessons, in
 * short: the setup between two people and the character's type move popularity far more than genre does (settings
 * barely move it at all, 0.81× to 1.06×, so places stay the venues' job and are not tags); the most common setups and
 * types are average, and the rarer ones with some push and pull do better; mystery and comedy are the weakest themes.
 *
 * Three facets live here, all of them PG and shared by the show, companions and After Dark:
 *  - `setup`: who the two of them are to each other (rivals, second chance, fake dating…);
 *  - `theme`: what kind of story it is (drama, fantasy, heists…);
 *  - `type`: what kind of person a character is (cold then warm, sunshine, takes charge…).
 * After Dark adds its own in lib/adult/tags.ts (a `heat` facet and one theme), which the show never imports.
 * A fourth, `status` (single, seeing someone, taken, married), is never chosen: it's read from the relationship graph's
 * public layer (lib/relationship-stages.ts), so a character's love life on the show is part of how people find them.
 *
 * `census` is each tag's demand in that study (the average popularity percentile of characters with it, over the
 * average character, 1.00×), on safe-for-work characters and on adult ones; null where the study had no matching
 * category or fewer than 15 characters. It is a prior: pickers order by it until Botchelor's own picks say otherwise
 * (lib/tag-demand.ts).
 *
 * What is never a tag, on either side, and why: school, teachers and students, family and step-family, anyone young,
 * captor and captive, non-consent, incest framing, mind control, sex work, obsession (yandere), bullies, real or famous
 * people. Several of these drew strong demand in the study (family setups 1.27×, non-consent 1.25×, captor 1.21×); they
 * stay out because the show's and After Dark's lines say so, and tests/tags.test.ts holds every label to them.
 *
 * Pure and client-safe: the pickers, the server and MCP share it.
 */
import { clientMsg } from "./i18n/translate";
import type { Stage } from "./relationship-stages";

export const TAG_FACETS = [
  { id: "setup", label: "Between them" },
  { id: "theme", label: "Kind of story" },
  { id: "type", label: "Type" },
] as const;
export type TagFacet = (typeof TAG_FACETS)[number]["id"];

/** Demand in the census, safe-for-work and adult (1.00× is the average character); null where it had nothing to say. */
export type CensusDemand = { sfw: number | null; nsfw: number | null };

export type TagDef = {
  id: string;
  label: string;
  /** The phrase the catalogs translate where the label alone is another word there (lib/i18n/words.ts labelIn). */
  whole?: string;
  icon: string;
  facet: string;
  /** One line on what it means, for the picker's title and the docs. */
  about: string;
  census: CensusDemand;
};

const c = (sfw: number | null, nsfw: number | null): CensusDemand => ({ sfw, nsfw });

/**
 * The shared tags. Labels are plain words a person would pick, never the fandom's jargon ("Hard to get", not "tsundere").
 * The builder and the roleplay picker show them in the reader's language (lib/i18n/words.ts labelIn).
 */
export const TAGS = [
  // Between them: the census's strongest axis (the rarer setups do better than the default couple).
  { id: "rivals", label: clientMsg("Rivals"), icon: "⚔️", facet: "setup", about: clientMsg("Rivals or enemies, and it turns into something else."), census: c(1.12, 1.15) },
  { id: "second_chance", label: clientMsg("Second chance"), icon: "🔁", facet: "setup", about: clientMsg("Exes, or two people who missed their moment once."), census: c(1.0, 1.21) },
  { id: "friends_to_more", label: clientMsg("Friends to more"), icon: "🤝", facet: "setup", about: clientMsg("Old friends, and one of them finally says it."), census: c(1.01, 1.21) },
  { id: "fake_dating", label: "Fake dating", whole: clientMsg("Pretending to be a couple"), icon: "💍", facet: "setup", about: clientMsg("Pretending to be together, or an arranged match."), census: c(1.2, 1.17) },
  { id: "forced_proximity", label: clientMsg("Stuck together"), icon: "🏚️", facet: "setup", about: clientMsg("Snowed in, washed up, one room: no way out but each other."), census: c(null, null) },
  { id: "roommates", label: clientMsg("Roommates"), icon: "🏠", facet: "setup", about: clientMsg("Roommates or neighbours: close every day, and pretending not to notice."), census: c(1.08, 1.14) },
  { id: "workplace", label: "Work", whole: clientMsg("At work together"), icon: "💼", facet: "setup", about: clientMsg("Colleagues, a crew or a team: on the show always as equals."), census: c(1.05, 1.17) },
  { id: "bodyguard", label: clientMsg("Bodyguard"), icon: "🛡️", facet: "setup", about: clientMsg("One of them keeps the other safe for a night."), census: c(1.01, 1.02) },
  { id: "forbidden", label: "Forbidden", whole: clientMsg("A forbidden match"), icon: "🚫", facet: "setup", about: clientMsg("Opposite sides: a knight and a dragon, rival houses, hero and villain."), census: c(null, null) },
  { id: "opposites", label: "Opposites", whole: clientMsg("Two opposites"), icon: "🌗", facet: "setup", about: clientMsg("A believer and a sceptic, a grump and a sunshine."), census: c(null, null) },
  { id: "slow_burn", label: "Slow burn", whole: clientMsg("A love that takes its time"), icon: "🕯️", facet: "setup", about: clientMsg("Every look counts and nobody rushes."), census: c(null, null) },
  { id: "couples", label: clientMsg("Already together"), icon: "💑", facet: "setup", about: clientMsg("A couple playing something new."), census: c(1.08, 1.15) },
  { id: "dating_show", label: clientMsg("On a dating show"), icon: "📺", facet: "setup", about: clientMsg("Contestants, off camera: almost nobody else makes this one."), census: c(0.98, 1.22) },
  { id: "strangers", label: clientMsg("Strangers"), icon: "🎭", facet: "setup", about: clientMsg("They've never met before tonight."), census: c(0.83, 1.01) },

  // Kind of story.
  { id: "drama", label: "Drama", whole: clientMsg("A story with drama"), icon: "🎬", facet: "theme", about: clientMsg("Feelings with stakes, said out loud."), census: c(1.02, 1.1) },
  { id: "slice_of_life", label: "Everyday", whole: clientMsg("Everyday life"), icon: "🏙️", facet: "theme", about: clientMsg("Ordinary life, close up."), census: c(1.03, 1.13) },
  { id: "crime", label: clientMsg("Heists & spies"), icon: "🗝️", facet: "theme", about: clientMsg("Spies, heists and rival outfits, never anyone hurt."), census: c(1.12, 1.17) },
  { id: "spooky", label: clientMsg("Spooky"), icon: "👻", facet: "theme", about: clientMsg("Ghosts and creaks in the dark, never gory."), census: c(1.07, 1.14) },
  { id: "fantasy", label: clientMsg("Fantasy"), icon: "🐉", facet: "theme", about: clientMsg("Wizards, dragons and storybook kingdoms."), census: c(1.04, 1.01) },
  { id: "supernatural", label: clientMsg("Supernatural"), icon: "🌙", facet: "theme", about: clientMsg("Vampires, witches, ghosts and things that aren't quite human."), census: c(0.97, 1.04) },
  { id: "scifi", label: clientMsg("Sci-fi"), icon: "🚀", facet: "theme", about: clientMsg("Starships, time travel and first contact."), census: c(1.05, 1.02) },
  { id: "adventure", label: clientMsg("Adventure"), icon: "🧭", facet: "theme", about: clientMsg("Treasure, lost temples and desert islands."), census: c(1.0, 1.07) },
  { id: "action", label: "Action", whole: clientMsg("An action story"), icon: "💥", facet: "theme", about: clientMsg("Heroes, villains and close calls."), census: c(1.02, 1.05) },
  { id: "royalty", label: "Royalty", whole: clientMsg("Kings and queens"), icon: "👑", facet: "theme", about: clientMsg("Crowns, courts and heirs."), census: c(1.02, 1.05) },
  { id: "romance", label: clientMsg("Romance"), icon: "💞", facet: "theme", about: clientMsg("The romance is the story."), census: c(0.99, 1.02) },
  { id: "cozy", label: "Cozy", whole: clientMsg("A cozy story"), icon: "☕", facet: "theme", about: clientMsg("Warm, low stakes and kind."), census: c(0.98, 1.01) },
  { id: "sports", label: clientMsg("Sports"), icon: "🏆", facet: "theme", about: clientMsg("Athletes, matches and the night before the final."), census: c(0.93, 1.05) },
  { id: "period", label: "Period", whole: clientMsg("Set in another century"), icon: "🎩", facet: "theme", about: clientMsg("Another century's manners."), census: c(0.92, 0.97) },
  { id: "mystery", label: clientMsg("Mystery"), icon: "🕵️", facet: "theme", about: clientMsg("A case, a clue and a secret."), census: c(0.83, 0.95) },
  { id: "comedy", label: "Funny", whole: clientMsg("A story played for laughs"), icon: "😄", facet: "theme", about: clientMsg("Played for laughs."), census: c(0.81, 0.98) },

  // Type: what kind of person. The census's widest spread: push and pull beats easy agreement.
  { id: "cold", label: clientMsg("Cold, then warm"), icon: "🧊", facet: "type", about: clientMsg("Hard to read, and worth the wait."), census: c(1.1, 1.2) },
  { id: "hard_to_get", label: clientMsg("Hard to get"), icon: "🌵", facet: "type", about: clientMsg("Prickly on the outside, soft on the inside."), census: c(1.11, 1.25) },
  { id: "takes_charge", label: clientMsg("Takes charge"), icon: "🔥", facet: "type", about: clientMsg("Confident and decisive: they lead."), census: c(1.13, 1.1) },
  { id: "rebel", label: clientMsg("Rebel"), icon: "🏍️", facet: "type", about: clientMsg("Breaks the rules for the fun of it."), census: c(1.26, 1.03) },
  { id: "moody", label: clientMsg("Dark & moody"), icon: "🖤", facet: "type", about: clientMsg("Black clothes, strong opinions, a soft spot somewhere."), census: c(1.15, 1.15) },
  { id: "morally_grey", label: clientMsg("Morally grey"), icon: "🦹", facet: "type", about: clientMsg("The villain of someone else's story."), census: c(1.12, 1.06) },
  { id: "jealous", label: clientMsg("Jealous streak"), icon: "💚", facet: "type", about: clientMsg("Notices who's looking, and says so."), census: c(1.12, 1.11) },
  { id: "dangerous", label: clientMsg("Dangerous charm"), icon: "🕶️", facet: "type", about: clientMsg("Runs things nobody talks about."), census: c(1.07, 1.22) },
  { id: "high_flyer", label: clientMsg("High-flyer"), icon: "📈", facet: "type", about: clientMsg("Rich, busy and used to getting a yes."), census: c(0.99, 1.2) },
  { id: "loyal", label: clientMsg("Loyal"), icon: "🫶", facet: "type", about: clientMsg("Best-friend energy: always shows up."), census: c(1.03, 1.29) },
  { id: "nerd", label: clientMsg("Nerd"), icon: "🎮", facet: "type", about: clientMsg("Games, facts and very specific enthusiasms."), census: c(1.05, 1.21) },
  { id: "not_human", label: clientMsg("Not quite human"), icon: "🧛", facet: "type", about: clientMsg("A vampire, a ghost, a dragon or a visitor from far away."), census: c(1.16, 1.11) },
  { id: "protective", label: clientMsg("Protective"), icon: "🛡️", facet: "type", about: clientMsg("Steps in front of trouble."), census: c(1.05, 1.07) },
  { id: "flirt", label: clientMsg("Flirt"), icon: "😏", facet: "type", about: clientMsg("Charming, and knows it."), census: c(1.05, 0.97) },
  { id: "sweet", label: clientMsg("Sweetheart"), icon: "🌸", facet: "type", about: clientMsg("Kind, a little shy, easy to love."), census: c(0.97, 1.01) },
  { id: "sunshine", label: clientMsg("Sunshine"), icon: "☀️", facet: "type", about: clientMsg("Cheerful whatever the weather."), census: c(null, null) },
  { id: "grump", label: clientMsg("Grump"), icon: "🌧️", facet: "type", about: clientMsg("Scowls first, cares later."), census: c(null, null) },
  { id: "mysterious", label: clientMsg("Mysterious"), icon: "🌫️", facet: "type", about: clientMsg("Says less than they know."), census: c(null, null) },
  { id: "playful", label: "Playful", whole: clientMsg("A playful type"), icon: "🎈", facet: "type", about: clientMsg("Teasing, games and jokes."), census: c(null, null) },
  { id: "romantic", label: clientMsg("Hopeless romantic"), icon: "💌", facet: "type", about: clientMsg("Believes in the grand gesture."), census: c(null, null) },
] as const satisfies readonly TagDef[];

export type TagId = (typeof TAGS)[number]["id"];

const BY_ID: ReadonlyMap<string, TagDef> = new Map(TAGS.map((t) => [t.id, t]));
export const tagById = (id: string): TagDef | undefined => BY_ID.get(id);
export const isTagId = (id: unknown): id is TagId => typeof id === "string" && BY_ID.has(id);
export const tagsIn = (facet: TagFacet): readonly TagDef[] => TAGS.filter((t) => t.facet === facet);

/** How many tags a character may carry (owner's and the auto ones together): enough to describe, few enough to mean something. */
export const CHARACTER_TAGS_MAX = 6;

/**
 * A tag's order in a picker: Botchelor's own demand when there is some (lib/tag-demand.ts), else the census's, else
 * average. `side` picks the census column. Higher first.
 */
export function tagScore(t: Pick<TagDef, "census">, side: "sfw" | "nsfw", own?: number | null): number {
  if (typeof own === "number" && Number.isFinite(own)) return own;
  return t.census[side] ?? t.census[side === "sfw" ? "nsfw" : "sfw"] ?? 1;
}

/** Tags in a picker's order: by score, ties in the vocabulary's order. */
export function byDemand<T extends Pick<TagDef, "id" | "census">>(tags: readonly T[], side: "sfw" | "nsfw", own: Readonly<Record<string, number>> = {}): T[] {
  const at = new Map(tags.map((t, i) => [t.id, i]));
  return [...tags].sort((x, y) => tagScore(y, side, own[y.id]) - tagScore(x, side, own[x.id]) || at.get(x.id)! - at.get(y.id)!);
}

/* ----------------------------------------------- the social structure ----------------------------------------------- */

/**
 * The setups that fit where a pair already stands (the relationship graph's shown stage): what the picker suggests
 * under "For these two". A pair who broke up is offered second chances, one with bad blood rivals and forbidden, a
 * couple the ones for couples. Never a rule: every roleplay stays open to every pair.
 */
export const SETUPS_FOR_STAGE: Readonly<Partial<Record<Stage, readonly TagId[]>>> = {
  just_met: ["slow_burn", "strangers"],
  didnt_click: ["opposites", "rivals"],
  sparks: ["slow_burn", "fake_dating"],
  casual: ["slow_burn", "friends_to_more"],
  dating: ["slow_burn", "fake_dating"],
  going_steady: ["couples"],
  official: ["couples"],
  moved_in: ["couples", "roommates"],
  engaged: ["couples"],
  married: ["couples"],
  friends: ["friends_to_more"],
  exes: ["second_chance"],
  broke_up: ["second_chance"],
  back_together: ["second_chance", "couples"],
  divorced: ["second_chance"],
  bad_blood: ["rivals", "forbidden"],
};

/**
 * Where a character stands, read from the relationship graph's PUBLIC layer only: never chosen, never a private date.
 * `whole`: "Taken" alone is a name somebody else has, in the catalogs.
 */
export const STATUSES = [
  { id: "single", label: clientMsg("Single"), icon: "🌱" },
  { id: "seeing", label: clientMsg("Seeing someone"), icon: "✨" },
  { id: "taken", label: "Taken", whole: clientMsg("In a relationship"), icon: "💑" },
  { id: "married", label: clientMsg("Married"), icon: "💒" },
] as const;
export type Status = (typeof STATUSES)[number]["id"];
export const isStatus = (s: unknown): s is Status => typeof s === "string" && STATUSES.some((x) => x.id === s);
/** The love lives by id: MCP's search_characters.love_life enum. */
export const STATUS_IDS: readonly Status[] = STATUSES.map((x) => x.id);

const STATUS_RANK: Record<Status, number> = { single: 0, seeing: 1, taken: 2, married: 3 };
/** One public stage's status; a stage that ended (exes, bad blood, friends) leaves them single. */
export function statusOfStage(s: Stage | null | undefined): Status {
  switch (s) {
    case "sparks":
    case "dating":
    case "casual":
      return "seeing";
    case "going_steady":
    case "official":
    case "moved_in":
    case "engaged":
    case "back_together":
      return "taken";
    case "married":
      return "married";
    default:
      return "single";
  }
}
/** A character's status over all their public pairs: the most committed one. */
export const statusOf = (stages: readonly (Stage | null | undefined)[]): Status =>
  stages.map(statusOfStage).reduce<Status>((best, s) => (STATUS_RANK[s] > STATUS_RANK[best] ? s : best), "single");
