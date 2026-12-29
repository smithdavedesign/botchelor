/**
 * Checking a roleplay someone wrote for a date (lib/roleplays.ts is the catalog and the picker's helpers): the server's,
 * since it runs the content filter (lib/safety.ts), whose word lists the picker's code in the browser doesn't need
 * (2026-11-22 audit). The routes that take one (lib/date-roleplays.ts, the Create library) call it.
 */
import { DATE_ROLEPLAY_NEVER, suggestiveIn } from "./roleplays";
import { checkShowText, excludedTheme } from "./safety";
import { msg, told, type Sentence } from "./i18n/translate";

type Written = { title: string; premise: string; roles: [string, string] | null };

/**
 * Why a roleplay written for a date (or saved safe in the Create library, lib/studio/library.ts) can't be used: PG, adults,
 * no real people, nothing suggestive and none of the never-list. Null when it's fine.
 */
export function roleplayRefusal(play: Written): Sentence | null {
  const fields = { title: play.title, premise: play.premise, ...(play.roles ? { role_a: play.roles[0], role_b: play.roles[1] } : {}) };
  const r = checkShowText(fields);

  if (!r.ok) {
    if (r.reason === "minor") return { of: msg("That roleplay can't be used: everyone in it is an adult, with nothing suggesting otherwise.") };
    if (r.reason === "real_person") return { of: msg("That roleplay can't be used: no real or famous people (made-up ones are fine).") };

    return { of: msg("That roleplay can't be used: the show is PG, so nothing sexual and no innuendo.") };
  }

  const all = Object.values(fields).join(" ");
  const suggestive = suggestiveIn(all);

  if (suggestive) return { of: msg("That roleplay can't be used: the show is PG, so nothing sexual and no innuendo (\"{words}\")."), with: { words: suggestive } };

  if (excludedTheme(all) || DATE_ROLEPLAY_NEVER.test(all)) {
    return { of: msg("That roleplay can't be used: two adults who both want to be there, never family, school or a babysitter, nobody with a say over the other's job, and nobody drunk, trapped or kept from saying no.") };
  }

  return null;
}

/** The same in English, for whoever has no reader to say it to. */
export function checkCustomRoleplay(play: Written): string | null {
  const wrong = roleplayRefusal(play);

  return wrong && told(wrong).message;
}
