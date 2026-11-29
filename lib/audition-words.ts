/** What the audition panel says (lib/auditions.ts), apart from the server code so the panel can import it. */
import { clientMsg } from "./i18n/translate";

/** Aired public dates a character needs before it can audition: something for voters to judge it by. */
export const AUDITION_MIN_DATES = 3;

/** Why a character can't audition, each with the words the owner sees (translated where shown: `t(AUDITION_BLOCKS[b])`). */
export const AUDITION_BLOCKS = {
  not_yours: clientMsg("Only its owner can put a character up for the cast."),
  house: clientMsg("House characters are cast by the show."),
  agent_made: clientMsg("Only characters people make on the site can audition (not ones an agent made)."),
  sign_in: clientMsg("Sign in to an account first: the cast is for people's characters, and we need to reach you."),
  private: clientMsg("Make it public first: the cast is on the show."),
  not_open: clientMsg("Open it to dates first: the cast is who people can date by name."),
  pg: clientMsg("Some of its sheet doesn't fit the show's PG rules yet: edit the parts marked on its page."),
  portrait: clientMsg("It needs a portrait first."),
  // AUDITION_MIN_DATES (3), written out so the catalogs can key it (tests/audition-words.test.ts pins the two together).
  dates: clientMsg("It needs 3 public dates first, so voters have something to judge."),
  one_each: clientMsg("You already have a character auditioning this month: one each."),
  rejected: clientMsg("It was turned down for this season. Try again next month."),
  suitors_women: clientMsg("This season's lead dates women: the suitors are she/her characters."),
  suitors_men: clientMsg("This season's lead dates men: the suitors are he/him characters."),
} as const;
export type AuditionBlock = keyof typeof AUDITION_BLOCKS;

/**
 * What the casting page calls an audition under next season's format (lib/season-format.ts): on a Botchelor season a
 * character applies to be a suitor; on every other it auditions for the cast. The requirements are the same either way.
 */
export function auditionWords(lead: { auditionVerb: string; auditionNoun: string } | null | undefined): { verb: string; noun: string; places: string } {
  if (!lead) return { verb: "Audition", noun: "cast member", places: "the cast" };
  return { verb: lead.auditionVerb, noun: lead.auditionNoun, places: "the lead's suitors" };
}
