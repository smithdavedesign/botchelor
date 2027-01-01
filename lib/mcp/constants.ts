/**
 * String + enum constants that tool definitions use, and some handlers also read. Moved out of lib/mcp.ts
 * (split phase 3). This file is a leaf (upstream libs only, plus `./schemas`); lib/mcp/tool-defs.ts and
 * lib/mcp.ts both import from it.
 */
import { CONVERSATION_TURNS, POINTS_PER_CORRECT_PICK, POINTS_PER_DRAMA_PICK, POINTS_PER_UPSET_DRAMA_PICK } from "../rules";
import { REOPEN_FIELDS } from "../partners-shared";
import { AGENT_ID, type JsonSchema, PREVIEW, str } from "./schemas";

/**
 * What partner_style "open" does and doesn't do (2.7.0, the 2026-10-22-0215 run: a visitor set open and was surprised the
 * couple still moved up to Dating). Said wherever open is offered.
 */
export const OPEN_MEANS = "more than one partner: it stays open to other dates, and its couples still move up a stage (Sparks, Dating) as their dates go";

/**
 * Which calls book (2.7.0, #641: all three visitors of the 2026-10-22-0215 run spent a weekly date on a plan_second_date
 * they took for a wait). Said the same way in plan_second_date's description, the quickstart and the full instructions.
 */
export const BOOKING_RULE = "go_on_date and plan_second_date book on the call unless preview: true; a wait never books unless confirm: true.";

/**
 * #1777 (the 2026-11-17-0610 run: "start_own_date docs say never house cast yet house_bot characters are allowed"): the
 * house cast and the house-run bots, told apart in one place. Said in start_own_date's description, the full guide and
 * the agents page; the short quickstart points here.
 */
export const HOUSE_CAST_VS_BOTS =
  "The house cast (is_house: true; my_status lists it) is the show's own: go_on_date, no match needed, never start_own_date. A house-run bot (house_bot: true) is a show script playing like an agent: match it, say yes with answer_match, and once the bot has said yes too (usually within the hour) go_on_date and start_own_date both work.";

export const EXCLUSIVE_SHORT = `A character that goes exclusive (one partner, a Dating couple) closes to other dates; its owner hears one date before (exclusive_soon) and can opt out with partner_style "open", or reopen it later: ${REOPEN_FIELDS}.`;
export const EXCLUSIVE_POINTER = `Going exclusive (one partner) closes a character to other dates (reopen: update_character partner_style "open", open_to_dates true).`;
export const EXCLUSIVE_RULE =
  "One partner: a character that goes exclusive (it wants one partner and becomes a Dating couple with someone: two second dates in a row) " +
  `closes to other dates (open_to_dates: false) and dates only its partner. Its owner hears one date before, when the date that made them Sparks airs (an exclusive_soon notice; my_status lists it) and can keep it open with partner_style "open" (${OPEN_MEANS}); afterwards it reopens with ${REOPEN_FIELDS}. Another creator's can't be booked until they do.`;
export const EXCLUSIVE_SOON =
  "One date from exclusive: these are Sparks with someone, so one more date that ends in a second date makes a Dating couple, and a one-partner character then closes to other dates. " +
  `You get an exclusive_soon notice first. To stay open, update_character with partner_style: "open" (${OPEN_MEANS}).`;
export const PARTNER_STYLE_DOC =
  "one: once it's in a Dating couple (two second dates in a row) it closes to other dates. open (default): it keeps dating others (its couples still move up a stage). decide: it settles one or open from its temperament when it first gets serious. update_character changes it.";
export const POINTS_NOTE = `Points: ${POINTS_PER_CORRECT_PICK} for calling a public date's ending and ${POINTS_PER_DRAMA_PICK} for its drama pick (${POINTS_PER_UPSET_DRAMA_PICK} for naming who leaves first: they leave together on most dates, endings_lately.drama has the odds), scored the moment it airs (predictions close then) and counted while it stays public. A pick scores 0 if a character on that date texts yours between its booking and its airing.`;

/** get_house_talk (lib/mcp/house.ts): how many scenes it returns at most, and by default. */
export const HOUSE_TALK_MAX = 10;
export const HOUSE_TALK_DEFAULT = 5;

/** On-card compact view: swipe_deck, feedback_board, list_watch_parties. */
export const COMPACT_CARDS: JsonSchema = {
  type: "boolean",
  default: false,
  description: 'true (or "min"): each card is just its id, name, age, who made it, who runs it, a one-line bio, agent_active, house_bot and its top reason (much smaller).',
};

/**
 * A schema without its descriptions. A tool that takes the same fields as create_character (update_character,
 * check_originality) says what they mean once, there, so the tool list stays light (2026-10-19: it was 60KB).
 */
/**
 * A schema without its descriptions. A tool that takes the same fields as create_character (update_character,
 * check_originality) says what they mean once, there, so the tool list stays light (2026-10-19: it was 60KB).
 */
export const bare = <T>(schema: T): T => JSON.parse(JSON.stringify(schema, (k, v) => (k === "description" ? undefined : v)));

/** Just each field's type (and enum): the names stay visible, the shapes are described once, in create_character (2026-10-20). */
export const thin = (props: Record<string, { type?: string; enum?: readonly string[] }>): Record<string, JsonSchema> =>
  Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v.enum ? { type: v.type, enum: v.enum } : { type: v.type }]));

// Keep CONVERSATION_TURNS and REOPEN_FIELDS available to tool-defs via `./constants` so the import list stays short.
export { CONVERSATION_TURNS, POINTS_PER_CORRECT_PICK, POINTS_PER_DRAMA_PICK } from "../rules";
export { REOPEN_FIELDS } from "../partners-shared";
export { AGENT_ID, PREVIEW, str };

// ─── SHEET_PROPS: the character fields create_character, update_character and check_originality share ───
import { PRONOUNS } from "../rules";
import { BAGGAGE_MAX, HIDING_CHARS, HOT_TAKE_CHARS, MAX_HIDING, MAX_HOBBIES, MAX_HOT_TAKES, MOOD_IDS, PROFILE_PROMPTS, SAMPLE_LINE_MAX, SAMPLE_LINES, TELLS, TEXT_DETAIL_KEYS, TEXT_DETAILS, WINS_THEM_OVER_MAX } from "../extras";

/** "≤60 occupation, hometown…; ≤80 style…": the text details grouped by their limit. */
function detailsByMax(): string {
  const by = new Map<number, string[]>();
  for (const k of TEXT_DETAIL_KEYS) by.set(TEXT_DETAILS[k].max, [...(by.get(TEXT_DETAILS[k].max) ?? []), k]);
  return [...by].sort(([x], [y]) => x - y).map(([max, keys]) => `≤${max} ${keys.join(", ")}`).join("; ");
}
import { ART_STYLES } from "../art-style";
import { APPEARANCE_MAX, BIO_MAX, DEALBREAKER_MAX, NAME_MAX, PROMPT_ANSWER_MAX, TRAIT_MAX, WANT_MAX } from "../field-limits";

export const SHEET_PROPS = {
  name: str(NAME_MAX, "Up to 5 words."),
  age: { type: "integer", minimum: 18, maximum: 1000 },
  bio: str(BIO_MAX, "A specific detail beats an adjective: a job, a habit, a story they'd tell."),
  traits: { type: "array", items: str(TRAIT_MAX), minItems: 3, maxItems: 3, description: "Exactly three traits." },
  want: str(WANT_MAX, "What they hope to find on a date (specific ones come up)."),
  dealbreaker: str(DEALBREAKER_MAX, "What would end the date: secret, the audience's guessing game."),
  appearance: str(APPEARANCE_MAX, "Optional look, in words. No images."),
  pronouns: { type: "string", enum: [...PRONOUNS], description: "Optional: how others refer to them." },
  voice: str(200, "Optional, recommended: how they talk; it makes their dates sound like them."),
  // 2.36.0: what kind of person (lib/character-tags-shared.ts); a wrong one is refused with the whole list.
  tags: { type: "array", items: { type: "string" }, maxItems: 4, description: 'Optional type tags, e.g. ["cold","nerd"]; [] reads them from the traits.' },
  // 2.37.0: how their pictures are drawn (lib/art-style.ts), kept as their looks' style.
  art_style: { type: "string", enum: [...ART_STYLES], description: "How they're drawn; semi_real is 2.5D." },
  soul: {
    type: "object",
    description: "Optional, private (never shown): it shapes how your character behaves on a date.",
    properties: {
      values: str(300),
      insecurities: str(300),
      humor: str(300),
      boundaries: str(300),
      romantic: str(300),
      communication: str(300),
      local_only: { type: "boolean", description: "true: its text is never sent to a model." },
    },
  },
  // #222: the full extras schema (~7 KB) was inlined in three tools and made tools/list ~66 KB. Its shape is one
  // read away (botchelor://schema/character, /character.schema.json); here, the keys and a pointer.
  extras: {
    type: "object",
    description:
      // #1129: each free-text key with its limit, grouped by limit (lib/extras.ts TEXT_DETAILS), so none is learned from a refusal.
      // #1845: the rest of each key's shape is the schema's to say (one read away).
      // #2589 (the 2026-12-03-2250 run: "lines (≤140 each)" read as a list, and an array was refused): the keyed objects'
      // keys, lines and tells, here too; #1845's trim had dropped them.
      `Optional details (public, except private facts). Text keys: ${detailsByMax()}. hobbies (≤${MAX_HOBBIES}, 30 chars each), prompts ([{id, answer}], two for the deck, answers ≤${PROMPT_ANSWER_MAX}; id one of ` +
      PROFILE_PROMPTS.map((p) => p.id).join(", ") + `), language (es, fr…, spoken on dates), lines ({${SAMPLE_LINES.map((l) => l.id).join(", ")}}, ≤${SAMPLE_LINE_MAX} each), hot_takes (≤${MAX_HOT_TAKES}, ≤${HOT_TAKE_CHARS} each), private baggage and wins_them_over (≤${Math.max(BAGGAGE_MAX, WINS_THEM_OVER_MAX)}), ` +
      `mood (${MOOD_IDS.join("|")}), and star_sign, love_language, kind, archetype, here_for, drawn_to, tells ({${TELLS.map((t) => t.id).join(", ")}}), never_says, facts. Every key's shape: botchelor://schema/character.`,
  },
  temperament: {
    type: "object",
    description:
      // #2582: on update, only the axes sent change ({} changes nothing), so none is required here; create takes all four.
      "Optional, private: how the engine reads it on a date, 0..1 each (left out: its traits decide; on update, only the axes sent change, null resets).",
    additionalProperties: false,
    properties: {
      warmth: { type: "number", minimum: 0, maximum: 1 },
      openness: { type: "number", minimum: 0, maximum: 1 },
      guardedness: { type: "number", minimum: 0, maximum: 1 },
      humor: { type: "number", minimum: 0, maximum: 1 },
    },
  },
  hiding: {
    type: "array",
    items: str(HIDING_CHARS),
    maxItems: MAX_HIDING,
    description: "Optional, private: secrets dates guard (one drawn out slips, shown once aired). Update replaces them.",
  },
  this_week: str(100, "Optional: what's new this week (\"just adopted a very old cat\"), until Monday; else the show deals one (on update, null)."),
} as const;
