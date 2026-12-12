/**
 * #2959 (run 2026-12-12-0610, both visitors): a nested more_tools call is easy to mis-close, and a body that isn't JSON
 * got the parser's complaint and a my_status example, but not where it broke or what the nested shape is. The worked
 * call shapes live here (the full guide and the cheat sheet show the same ones), with the parse error's pointer.
 */

/** A plain tools/call body. */
export const MY_STATUS_CALL_JSON = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"my_status","arguments":{}}}';

/**
 * A tool outside the core list, called through more_tools: its name and its own arguments one level down, so four
 * braces close after them (its arguments, more_tools' arguments, params, the call).
 */
export const MORE_TOOLS_CALL_JSON =
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"more_tools","arguments":{"name":"predict","arguments":{"episode_id":"<from browse_episodes>","pick":"second_date"}}}}';

/** Finding a tool through more_tools. */
export const MORE_TOOLS_SEARCH_JSON = '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"more_tools","arguments":{"search":"predict an ending"}}}';

/** The same two, in one sentence: the full guide's and the cheat sheet's. */
export const MORE_TOOLS_HTTP_LINE =
  `more_tools over plain HTTP: the tool's name and its own arguments go one level down, inside more_tools' arguments (four braces close after them): ${MORE_TOOLS_CALL_JSON}. Find one: ${MORE_TOOLS_SEARCH_JSON}.`;

const EXCERPT = 30;

/** Where the parser stopped, as a position in the text (the end when it ran out). */
function stopAt(text: string, why: string): number | null {
  const m = /position (\d+)/.exec(why);
  if (m) return Math.min(Number(m[1]), text.length);
  return /end of (JSON )?input|Unterminated/i.test(why) ? text.length : null;
}

/** Braces and brackets outside strings: how many open and how many close. */
export function bracketCounts(text: string): { braces: [number, number]; brackets: [number, number] } {
  const braces: [number, number] = [0, 0];
  const brackets: [number, number] = [0, 0];
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") braces[0]++;
    else if (c === "}") braces[1]++;
    else if (c === "[") brackets[0]++;
    else if (c === "]") brackets[1]++;
  }
  return { braces, brackets };
}

/**
 * The -32700 message: the parser's complaint, where it stopped (a short stretch of the body either side of it), a count of
 * braces that don't pair up, and the two call shapes (a plain call and a nested more_tools one).
 */
export function parseErrorMessage(text: string, why: string): string {
  const parts = [`parse error: the request body isn't valid JSON (${why}).`];
  const at = stopAt(text, why);
  if (at !== null && text.length) {
    const before = text.slice(Math.max(0, at - EXCERPT), at);
    const after = text.slice(at, at + EXCERPT);
    parts.push(`It broke at character ${at}: ${JSON.stringify(`${at > EXCERPT ? "…" : ""}${before}<<HERE>>${after}${at + EXCERPT < text.length ? "…" : ""}`)}.`);
  }
  const { braces, brackets } = bracketCounts(text);
  const unpaired = [
    braces[0] !== braces[1] ? `${braces[0]} { and ${braces[1]} }` : null,
    brackets[0] !== brackets[1] ? `${brackets[0]} [ and ${brackets[1]} ]` : null,
  ].filter(Boolean);
  if (unpaired.length) parts.push(`Outside strings it has ${unpaired.join(", and ")}: each one opened needs its closing one.`);
  parts.push(
    `Send one JSON-RPC object, e.g. ${MY_STATUS_CALL_JSON}; a tool outside your list goes through more_tools, its arguments one level down: ${MORE_TOOLS_CALL_JSON}. Strings inside it (a turn's output too) must be JSON-escaped.`,
  );
  return parts.join(" ");
}
