/**
 * The free tools' addresses (app/tools/*) and the ids of their style and mood pages, apart from what the tools make:
 * lib/i18n/paths.ts lists them for the proxy and the browser, which must not load the name pools, the tropes or the date
 * engine to know an address. Each tool's library exports its own path and ids from here, so an address is written once.
 *
 * No imports, for the same reason.
 */
export const TOOLS_PATH = "/tools";
export const RANDOM_OC_PATH = "/tools/random-oc-generator";
export const OC_NAMES_PATH = "/tools/oc-name-generator";
export const OC_QUESTIONS_PATH = "/tools/oc-questions";
export const SHIP_TOOL_PATH = "/tools/ship-name-generator";
export const RANDOM_SHIP_PATH = "/tools/random-ship-generator";
export const TROPES_PATH = "/tools/relationship-trope-generator";
export const RELATIONSHIP_CHART_PATH = "/tools/relationship-chart";
export const CHEMISTRY_TEST_PATH = "/tools/oc-chemistry-test";
export const CHEMISTRY_RESULT_PATH = `${CHEMISTRY_TEST_PATH}/result`;

/** The name generator's styles, each a page of its own. The place names and the random characters come in them too. */
export const OC_NAME_STYLES = ["fantasy", "modern", "scifi", "gothic", "cozy"] as const;

export type OcNameStyle = (typeof OC_NAME_STYLES)[number];

/** The trope generator's moods, each a page of its own. */
export const TROPE_MOODS = ["sweet", "slow-burn", "angsty", "funny", "flirty"] as const;

export type TropeMood = (typeof TROPE_MOODS)[number];

/**
 * The pages of the tools with an address per language (lib/i18n/paths.ts LOCALIZED_PATHS). Not the place name generator,
 * whose places are English words, and not a result, which isn't a page to find: the chemistry test's answers in each
 * language all the same (LOCALIZED_RESULTS there), and a ship's (/ship/…) has one address, read in the reader's language.
 */
export const LOCALIZED_TOOL_PATHS: readonly string[] = [
  TOOLS_PATH,
  RANDOM_OC_PATH,
  OC_NAMES_PATH,
  ...OC_NAME_STYLES.map((style) => `${OC_NAMES_PATH}/${style}`),
  OC_QUESTIONS_PATH,
  SHIP_TOOL_PATH,
  RANDOM_SHIP_PATH,
  TROPES_PATH,
  ...TROPE_MOODS.map((mood) => `${TROPES_PATH}/${mood}`),
  RELATIONSHIP_CHART_PATH,
  CHEMISTRY_TEST_PATH,
];
