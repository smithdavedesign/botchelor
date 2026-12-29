/**
 * The free tools for original characters (app/tools/*), in the order someone making a character reaches for them: a
 * whole random character, a name, where they are from, getting to know them, a ship name, a ship picked for you, the
 * story their romance follows, how a whole cast feels about each other, then whether the ship holds. One list for the hub
 * (/tools), the line of other tools at the end of each tool's page and the ship pages (app/tools/MoreTools.tsx), and
 * /everything.
 *
 * The hub exists for search (2026-11-19): the tools are the pages that match what people type ("oc ship generator",
 * "shipping name", "oc chemistry test" in Search Console), and a page that gathers them, linked from every footer,
 * hands each one the site's links instead of two of them. Since 2026-11-23 the chemistry test is named for what people
 * search ("ship compatibility test", "love calculator"), at the same address.
 */
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { msg, type Vars } from "./i18n/translate";
import { PLACE_NAMES_PATH } from "./place-names";
import { OC_QUESTIONS } from "./oc-questions";
import { TROPES } from "./relationship-tropes";
import {
  CHEMISTRY_RESULT_PATH,
  CHEMISTRY_TEST_PATH as CHEMISTRY_TOOL_PATH,
  OC_NAMES_PATH,
  OC_QUESTIONS_PATH,
  RANDOM_OC_PATH as RANDOM_OC_TOOL_PATH,
  RANDOM_SHIP_PATH as RANDOM_SHIP_TOOL_PATH,
  RELATIONSHIP_CHART_PATH,
  SHIP_TOOL_PATH,
  TOOLS_PATH,
  TROPES_PATH,
} from "./tool-paths";

export { CHEMISTRY_TOOL_PATH, RANDOM_OC_TOOL_PATH, RANDOM_SHIP_TOOL_PATH, SHIP_TOOL_PATH, TOOLS_PATH };

/** Two names' quick compatibility reading: lib/chemistry-test.ts namesResultHref, written out so a ship page doesn't load the date engine for a link. */
export const compatibilityHref = (a: string, b: string) => `${CHEMISTRY_RESULT_PATH}?${new URLSearchParams({ a_name: a, b_name: b })}`;

export type FreeTool = {
  path: string;
  /** As a heading or a link on its own. */
  name: string;
  /** In running text, after "the" ("More free tools: the ship name generator, …"). */
  inline: string;
  /** Beside the others, where a word or two is enough (the hub's row of all of them). */
  short: string;
  /** What it does, one sentence. */
  blurb: string;
  /** What fills the blurb's `{count}`. */
  vars?: Vars;
};

export const FREE_TOOLS: readonly FreeTool[] = [
  {
    path: RANDOM_OC_TOOL_PATH,
    name: msg("Random OC generator"),
    inline: msg("random OC generator"),
    short: msg("Random OC"),
    blurb: msg("A whole original character in one click: a name, an age, who they are, three traits, what they want in love, a dealbreaker and a secret."),
  },
  {
    path: OC_NAMES_PATH,
    name: msg("OC name generator"),
    inline: msg("OC name generator"),
    short: msg("OC names"),
    blurb: msg("Names for your original character, twelve at a time: fantasy, modern, sci-fi, gothic or cozy, feminine, masculine or neutral."),
  },
  {
    path: PLACE_NAMES_PATH,
    name: msg("Place name generator"),
    inline: msg("place name generator"),
    short: msg("Place names"),
    blurb: msg("Names for the places in your story, twelve at a time: towns, wilds, realms and taverns, in the same five styles as the names."),
  },
  {
    path: OC_QUESTIONS_PATH,
    name: msg("Questions to ask your OC"),
    inline: msg("questions to ask your OC"),
    short: msg("OC questions"),
    blurb: msg("{count} questions by theme, from what they drink in the morning to what they think love is, or one at a time at random."),
    vars: { count: OC_QUESTIONS.length },
  },
  {
    path: SHIP_TOOL_PATH,
    name: msg("Ship name generator"),
    inline: msg("ship name generator"),
    short: msg("Ship names"),
    blurb: msg("Two names in, their ship names out: the start of one blended into the end of the other, both ways round, best first."),
  },
  {
    path: RANDOM_SHIP_TOOL_PATH,
    name: msg("Random ship generator"),
    inline: msg("random ship generator"),
    short: msg("Random ship"),
    blurb: msg("One click pairs two characters, from the show's cast or the random OC generator, with their ship name and how well they'd get on."),
  },
  {
    path: TROPES_PATH,
    name: msg("Relationship trope generator"),
    inline: msg("relationship trope generator"),
    short: msg("Tropes"),
    blurb: msg("{count} romance tropes for your ship, six at a time: sweet, slow burn, angsty, funny or flirty, each with a first scene your two characters can star in."),
    vars: { count: TROPES.length },
  },
  {
    path: RELATIONSHIP_CHART_PATH,
    name: msg("Relationship chart maker"),
    inline: msg("relationship chart maker"),
    short: msg("Relationship chart"),
    blurb: msg("A chart of how your characters feel about each other, both ways round: names, faces and arrows to change, and a picture to save."),
  },
  {
    path: CHEMISTRY_TOOL_PATH,
    name: msg("Ship compatibility test"),
    inline: msg("ship compatibility test"),
    short: msg("Compatibility test"),
    blurb: msg("A love calculator for ships: two names for a quick score, or three traits, a want and a dealbreaker each for their chemistry out of 100 and why."),
  },
];

/**
 * The tools in the order someone reading in `locale` is offered them: the place names last outside English, since the
 * places it makes are English words and its page is in English only (lib/tool-paths.ts LOCALIZED_TOOL_PATHS).
 */
export function toolsFor(locale: Locale): readonly FreeTool[] {
  if (locale === DEFAULT_LOCALE) return FREE_TOOLS;
  const places = (tool: FreeTool) => tool.path === PLACE_NAMES_PATH;

  return [...FREE_TOOLS.filter((tool) => !places(tool)), ...FREE_TOOLS.filter(places)];
}
