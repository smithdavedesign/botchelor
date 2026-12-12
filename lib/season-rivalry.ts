/**
 * The rivalry on a Botchelor season's dates (David 2026-12-12: "There are rivals in this season, they are all going
 * after Teo?"). Every suitor still in is dating the same lead, but until now no date knew it: a suitor sat across from
 * the lead as if nobody else existed, and the lead never mentioned anyone. This module tells each side of a season date
 * who else is in the race, so jealousy, sizing up and shade about a rival can come through in the lines.
 *
 *  - A suitor on a date with the lead: the other suitors still in, by name. They're all dating the lead this week.
 *  - The lead on a date with a suitor: the other suitors still in, by name. The lead can compare, tease, make them work.
 *  - Two suitors on a date (a mixer, a group night): each knows the other is after the same lead.
 *
 * Optional season roles (SEASON_ROLES) give one cast member a stance for the race, such as the villain. A role is a
 * casting choice, so the table is filled only with the owner's OK; empty, every suitor still gets the rivalry.
 *
 * Names only, from the public season cast (the house cast and the season's public suitors): nothing private about a
 * rival is ever handed over, the way you_are_also_seeing works. Flavour only: lib/engine.ts never reads it, so endings,
 * odds and points are exactly as before. SEASON_RIVALRY=0 turns it off without a deploy of code.
 *
 * Pure: no server imports. lib/simulation.ts loads the names and calls rivalryFor.
 */
import { shortName } from "./names";

export const seasonRivalryOn = (env: Record<string, string | undefined> = process.env): boolean => env.SEASON_RIVALRY?.trim() !== "0";

/** A stance a cast member plays the race with. Words for each are in ROLE_WORDS. */
export type SeasonRole = "villain" | "jealous" | "schemer";

/**
 * Who plays which role, by season id (lib/season-window.ts seasonIdOf, "2026-12-01") and character id. A casting choice:
 * filled only once the owner has said yes to it (the show-casting skill's rule: a user's character needs extras.villain_ok
 * too, so this table only ever names house cast or ownerless originals).
 */
export const SEASON_ROLES: Record<string, Record<string, SeasonRole>> = {
  // December 2026, The Botchelor (lead Teo). David picked all three on 2026-12-12; Nell and Inés stay the ones to root for.
  "2026-12-01": {
    "house-marisol": "villain",
    "house-kaz": "jealous",
    // Larissa Moraes, an ownerless original (no creator to ask for villain_ok).
    "957fcb62-a02a-410d-9335-a1e3a1a21453": "schemer",
  },
};

const ROLE_WORDS: Record<SeasonRole, string> = {
  villain:
    "You're here to win, not to make friends. You're charming to the lead's face and you throw shade at the other suitors by name: a raised eyebrow, a backhanded compliment, a story that makes them look bad. You never apologise for wanting it more.",
  jealous:
    "You keep score. When the lead mentions anyone else, it stings and it shows: a sharp question, a sulk, a pointed joke. You want to hear that you're the one.",
  schemer:
    "You play the long game. You drop a little doubt about a rival into the conversation, sweetly, and watch it land. You'd never call it a strategy.",
};

/** What one side of a season date knows about the race: the lead, the rivals, and how to play it. */
export type SeasonRivalry = {
  /** "the lead" or "a suitor". */
  you_are: "the lead" | "a suitor";
  /** The lead's first name, for a suitor. */
  the_lead?: string;
  /** The other suitors still in, first names: the rivals for a suitor, the rest of the field for the lead. */
  also_dating_the_lead?: string[];
  /** For a date between two suitors: that both are after the same lead. */
  same_lead?: string;
  /** This side's stance for the race, when the season gives it one. */
  your_role?: string;
};

export type SeasonCastNames = { lead: { id: string; name: string }; suitors: { id: string; name: string }[] };

/**
 * The rivalry block for `meId` on a date with `themId`, or null when the date isn't between the season's lead and a
 * suitor still in, or two suitors still in. `season` picks the roles (seasonIdOf of the date's time).
 */
export function rivalryFor(meId: string, themId: string, cast: SeasonCastNames | null, season: string | null, roles = SEASON_ROLES): SeasonRivalry | null {
  if (!cast || meId === themId) return null;
  const isSuitor = (id: string) => cast.suitors.some((s) => s.id === id);
  const leadName = shortName(cast.lead.name);
  const others = (exclude: string[]) => cast.suitors.filter((s) => !exclude.includes(s.id)).map((s) => shortName(s.name));
  const role = season ? roles[season]?.[meId] : undefined;
  const withRole = (r: SeasonRivalry): SeasonRivalry => (role ? { ...r, your_role: ROLE_WORDS[role] } : r);
  if (meId === cast.lead.id && isSuitor(themId)) {
    const rest = others([themId]);
    return rest.length ? withRole({ you_are: "the lead", also_dating_the_lead: rest }) : null;
  }
  if (isSuitor(meId) && themId === cast.lead.id) {
    const rest = others([meId]);
    return withRole({ you_are: "a suitor", the_lead: leadName, ...(rest.length ? { also_dating_the_lead: rest } : {}) });
  }
  if (isSuitor(meId) && isSuitor(themId)) {
    return withRole({ you_are: "a suitor", the_lead: leadName, same_lead: leadName, ...(others([meId, themId]).length ? { also_dating_the_lead: others([meId, themId]) } : {}) });
  }
  return null;
}

/** Every name a side may say from its rivalry block (the critic and the "pick an uncommon name" rule let these through). */
export function rivalryNames(r: SeasonRivalry | null | undefined): string[] {
  if (!r) return [];
  return [...new Set([r.the_lead, r.same_lead, ...(r.also_dating_the_lead ?? [])].filter((x): x is string => Boolean(x)))];
}

/**
 * How the actor plays the race, added to its system prompt only on a date that has a rivalry block, so every other
 * date's prompt stays word for word.
 */
export const RIVALRY_SECTION = `THE COMPETITION
"the_competition" says this is a dating-show season and who else is in the race. If you're a suitor, everyone in "also_dating_the_lead" is dating the same lead this week and wants the same rose: you know their names, you've seen them in the house, and you have feelings about it. Size them up, get jealous, ask the lead straight out who they like best, or throw a little shade at a rival by name when the moment invites it. If you're the lead, you're dating all of them: you can tease about the others, compare, make them work for it, or admit one of them is getting to you. If you're both suitors ("same_lead"), you're rivals for the same person: friendly on the surface, or not. Shade is catty and personal to how they act (their moves, their manners, their timing), never about anyone's race, religion, gender, sexuality, body or disability, and never a threat. Bring the competition up when it adds heat, not on every line. "your_role", when there is one, is how you play the race.`;
