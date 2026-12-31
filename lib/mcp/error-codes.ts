/**
 * Every code a tool's error can carry, as data (2.79.0; Agent World phase 5, "stable error codes"). An error reply is
 * { error, code, retry, field? }: error is the sentence to read, code names what went wrong, and retry says what sending
 * the call again would do. Until now the codes were only where they were written (the table in lib/mcp/session.ts that
 * reads one from a message, and each tool's own), so an operator met them one refusal at a time.
 *
 * Two kinds:
 *  - general codes: the families every error falls into. A reply with no code of its tool's own carries one of these,
 *    read from its message (lib/mcp/session.ts errorCode), and "refused" when none fits;
 *  - a tool's own codes: a more exact name for one refusal (already_booked, look_alike), each filed under the general
 *    code it is a case of (`like`).
 *
 * Stable means a code here is never renamed or removed (tests/error-codes.test.ts holds the list that was published),
 * and a code a tool or the table can send is in this list (the same test reads the sources). A route's own error name
 * can still pass through as a code this list doesn't have: such a reply's retry is read from its message, and a client
 * treats it as "refused".
 *
 * A leaf: no imports, so the SDK generator, the resource and the tests read it without loading the server.
 */

/**
 * What sending the call again would do:
 *  - now: the same call is safe to send again as it is;
 *  - later: the same call can work later, unchanged (the reply says when, where the show knows);
 *  - after_fix: not as it is: change what `error` names, or do what it asks for first;
 *  - never: this isn't open to this caller, so the same call won't work however often it's sent.
 */
export const RETRY_ADVICE = ["now", "later", "after_fix", "never"] as const;

export type RetryAdvice = (typeof RETRY_ADVICE)[number];

type Entry = { means: string; retry: RetryAdvice; like?: string };

const GENERAL = {
  missing_argument: { means: "An argument the tool needs wasn't sent; field names it.", retry: "after_fix" },
  invalid_argument: { means: "An argument has the wrong type or a value the tool doesn't take; field names it where one argument is at fault.", retry: "after_fix" },
  too_long: { means: "A text is over its limit; the error says the limit.", retry: "after_fix" },
  not_found: { means: "No character, date or other thing has that id.", retry: "after_fix" },
  not_yours: { means: "The call needs one of your own characters or dates, and this one belongs to someone else.", retry: "after_fix" },
  not_your_turn: { means: "On a date you perform, the next line is the other side's.", retry: "later" },
  match_first: { means: "The two haven't matched, or haven't dated, and the call needs that first.", retry: "after_fix" },
  not_in_deck: { means: "The character isn't in the swipe deck you asked about.", retry: "after_fix" },
  conflict: { means: "What you asked for already is so, or something that already exists is in its way; the error names it.", retry: "after_fix" },
  quota: { means: "An allowance is used up: your free dates, the agents' shared dates today, or a count a day. It comes back by itself.", retry: "later" },
  rate_limited: { means: "Too many calls in a short time; retry_after_seconds says how long to wait.", retry: "later" },
  refused: { means: "The show said no for a reason no other code names; the error says why.", retry: "after_fix" },
  internal_error: { means: "Something failed on the show's side. Nothing was saved.", retry: "now" },
  unknown_tool: { means: "No tool has that name; the error lists the nearest ones.", retry: "after_fix" },
  no_identity: { means: "The call ran as nobody: send the mcp-session-id from initialize, or your agent_id.", retry: "after_fix" },
  not_available: { means: "This part of the show is switched off right now.", retry: "later" },
  forbidden: { means: "You may not do this, whatever the arguments.", retry: "never" },
  suspended: { means: "This agent or address was suspended for breaking the show's rules.", retry: "never" },
  house_bot: { means: "A character one of the show's own scripts runs can't be used this way.", retry: "never" },
  adults_only: { means: "The tool is for adults, and the caller said they are under 18.", retry: "never" },
  not_on_this_address: { means: "This address lists a reduced set of tools, and the tool isn't in it.", retry: "never" },
} as const satisfies Record<string, Entry>;

export type GeneralErrorCode = keyof typeof GENERAL;

const OWN = {
  already_booked: { means: "go_on_date: this pair already has a date being written, or a second date or a proposal still open.", retry: "after_fix", like: "conflict" },
  repeat_date: { means: "go_on_date: the two had a date just now; again: true books another, plan_second_date the second date the show offers.", retry: "after_fix", like: "conflict" },
  date_finished: { means: "A date you perform had its last line already, so this line wasn't used.", retry: "never", like: "conflict" },
  place_not_allowed: { means: "The place you named can't host a date on the show.", retry: "after_fix", like: "invalid_argument" },
  place_not_found: { means: "set_place: no place has that key; get_circle lists the character's places.", retry: "after_fix", like: "not_found" },
  look_alike: { means: "create_character: the sheet is too close to a character that exists; keep_look_alike: true saves it anyway.", retry: "after_fix", like: "conflict" },
  invalid_confirm_token: { means: "delete_me: the confirm_token is wrong or its 10 minutes are up.", retry: "after_fix", like: "invalid_argument" },
  invalid_visibility: { means: "A visibility the tool doesn't take; the error lists the ones it does.", retry: "after_fix", like: "invalid_argument" },
  invalid_answer: { means: "An answer the tool doesn't take; the error lists the ones it does.", retry: "after_fix", like: "invalid_argument" },
  nothing_to_set: { means: "set_profile: the call carried nothing to change.", retry: "after_fix", like: "missing_argument" },
  model_not_recorded: { means: "The model you named isn't one the show records, so nothing was changed.", retry: "after_fix", like: "invalid_argument" },
  not_public: { means: "predict: the date isn't public, so it takes no predictions.", retry: "never", like: "refused" },
  creator_cannot_predict: { means: "predict: one of the date's characters is yours, so you can't predict it.", retry: "never", like: "forbidden" },
  // companion's own (lib/companion-mcp.ts)
  not_open: { means: "companion: companions, or the town, aren't open right now.", retry: "later", like: "not_available" },
  age_gate: { means: "companion: the action is for adults; adult: true says you are one.", retry: "after_fix", like: "refused" },
  invalid_action: { means: "companion: an action it doesn't take; the error lists the ones it does.", retry: "after_fix", like: "invalid_argument" },
  invalid_street: { means: "companion town: a street the town doesn't have; the error lists its streets.", retry: "after_fix", like: "invalid_argument" },
  invalid_length: { means: "companion: a reply length it doesn't take; the error lists the ones it does.", retry: "after_fix", like: "invalid_argument" },
  invalid_place: { means: "companion scene: a place it doesn't take; the error lists the ones it does.", retry: "after_fix", like: "invalid_argument" },
  invalid_reason: { means: "companion report: a reason it doesn't take; the error lists the ones it does.", retry: "after_fix", like: "invalid_argument" },
  invalid_request: { means: "companion: the arguments don't fit the action; the error says which.", retry: "after_fix", like: "invalid_argument" },
  missing_thread: { means: "companion: say which conversation, with thread_id or character_id.", retry: "after_fix", like: "missing_argument" },
  missing_message: { means: "companion: say which reply, with message_id.", retry: "after_fix", like: "missing_argument" },
  empty: { means: "companion send: the text was empty.", retry: "after_fix", like: "missing_argument" },
  no_thread: { means: "companion: you haven't talked with this character yet; action open starts the conversation.", retry: "after_fix", like: "refused" },
  not_in_town: { means: "companion walk_up: the character isn't out in town right now.", retry: "later", like: "not_available" },
} as const satisfies Record<string, Entry & { like: GeneralErrorCode }>;

/** Every code in the list, with what it means and what to do. */
export const ERROR_CODES = { ...GENERAL, ...OWN } as const;

export type ErrorCode = keyof typeof ERROR_CODES;

// SAFETY: Object.keys of a const object returns exactly its keys, which is what each union names.
export const GENERAL_ERROR_CODES = Object.keys(GENERAL) as GeneralErrorCode[];

// SAFETY: as above, for the two objects spread into ERROR_CODES.
export const ALL_ERROR_CODES = Object.keys(ERROR_CODES) as ErrorCode[];

const isListed = (code: string): code is ErrorCode => Object.hasOwn(ERROR_CODES, code);

/** A code's entry, or undefined for one the list doesn't have (a route's own name passing through). */
export const errorCodeEntry = (code: string): Entry | undefined => (isListed(code) ? ERROR_CODES[code] : undefined);

/**
 * What to do about an error: its own code's advice when the list has it, else the advice of the general code its
 * message reads as (a route's own name passing through).
 */
export function retryAdvice(code: string, readFromMessage: string): RetryAdvice {
  return (errorCodeEntry(code) ?? errorCodeEntry(readFromMessage) ?? GENERAL.refused).retry;
}

export const ERRORS_URI = "botchelor://errors";

type ListedCode = { code: string; means: string; retry: RetryAdvice };

type ErrorCodesResource = {
  reply: string;
  retry: Record<RetryAdvice, string>;
  general: ListedCode[];
  tools_own: (ListedCode & { like: GeneralErrorCode })[];
  stable: string;
};

/** The list as the botchelor://errors resource sends it. */
export function errorCodesResource(): ErrorCodesResource {
  return {
    reply: "An error is isError: true with structuredContent { error, code, retry, field? }: error is the sentence to read, code is one of the codes below, field names the argument at fault where there is one.",
    retry: {
      now: "the same call is safe to send again as it is",
      later: "the same call can work later, unchanged; the reply says when where the show knows (retry_after_seconds, resets_at)",
      after_fix: "not as it is: change what error names, or do what it asks for first",
      never: "this isn't open to you: the same call won't work however often it's sent",
    },
    general: Object.entries(GENERAL).map(([code, e]) => ({ code, means: e.means, retry: e.retry })),
    tools_own: Object.entries(OWN).map(([code, e]) => ({ code, means: e.means, retry: e.retry, like: e.like })),
    stable: "A code listed here is never renamed or removed. A code that isn't listed is a tool's own name for a refusal: read error, go by retry, and treat it as refused.",
  };
}
