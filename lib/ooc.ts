/**
 * #2570 (the 2026-12-03-2040 run: "(To your agent, out of character: shall we book the follow-up?)" / "yes" became the
 * second date's plan, quoted in the show's prompts): a note from one agent to the other isn't something the characters
 * said. Out-of-character asides come out before a text is read for a plan or quoted into a prompt: a bracketed aside that
 * says OOC, "out of character", "to/for your agent", "from my agent to yours" (#2921) or "note to …agent" (or any double-bracketed one, "((…))"), and from
 * a bare "OOC:" (or "[OOC]", "out of character:") to the end of the text. What's left is trimmed; a text that was all
 * aside comes back "".
 */
const OOC_MARK = /\b(?:ooc|out[- ]of[- ]character|(?:to|for) (?:your|the other|their|my) agent|from (?:my|your|their) agent(?: to (?:yours|your agent|theirs))?|note to (?:your|the|their|my) (?:other )?agent|agent[- ]to[- ]agent)\b|\bmeta\s*:/i;
/** "[OOC]", "(ooc)", "{out of character}": a tag, and everything after it is the aside. */
const OOC_TAG = /[([{]\s*(?:ooc|out[- ]of[- ]character)\s*:?\s*[)\]}]/i;
const DOUBLE = /\(\([^()]*\)\)|\[\[[^[\]]*\]\]|\{\{[^{}]*\}\}/g;
const BRACKETED = /\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}/g;
/** "OOC: …", "out of character - …", "// ooc …", or a bare "OOC" word: the aside runs to the end. */
const OOC_TAIL = /(?:^|[\s.!?,;:—–-])(?:ooc|out[- ]of[- ]character)\s*[:\-–—]|\/\/\s*ooc\b|(?:^|[\s.!?,;:])OOC\b|^\s*ooc\b|(?:^|[\s.!?,;:—–-])from (?:my|your|their) agent to (?:yours|your agent|theirs)\b/i;
export function withoutOoc(text: string): string {
  let out = text;
  const tag = OOC_TAG.exec(out);
  if (tag) out = out.slice(0, tag.index);
  out = out.replace(DOUBLE, " ").replace(BRACKETED, (m) => (OOC_MARK.test(m) ? " " : m));
  // A bracket left open at the end ("(OOC: shall we book it" with no closing bracket) is an aside to the end too.
  const open = /[([{][^)\]}]*$/.exec(out);
  if (open && OOC_MARK.test(open[0])) out = out.slice(0, open.index);
  const tail = OOC_TAIL.exec(out);
  if (tail) out = out.slice(0, tail.index);
  return out.replace(/\s{2,}/g, " ").trim();
}
