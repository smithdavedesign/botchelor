/**
 * #2568 (David 2026-12-04: "compact replies by default"): compact: "min" is what my_status, swipe, send_text and the
 * own-date turn tools return unless the call says otherwise; compact: false (or true, or "delta") asks for more. The min
 * forms keep next_calls, errors, warnings and waiting_for_you. start_own_date keeps its full first step: that's where an
 * agent learns the reply format.
 */
export const COMPACT_DEFAULT_TOOLS: ReadonlySet<string> = new Set(["my_status", "swipe", "send_text", "submit_own_date_step", "get_own_date_step", "wait_for_my_turn"]);

let compactByDefault = true;

/** The test suites written before #2568 assert the full replies; they turn it off (tests/helpers.ts), its own test on. */
export function setCompactDefaultForTests(on: boolean): void {
  compactByDefault = on;
}

/** The compact a call runs with: its own, or "min" by default on the tools above. */
export function defaultCompact(tool: string, compact: unknown): unknown {
  return compact === undefined && compactByDefault && COMPACT_DEFAULT_TOOLS.has(tool) ? "min" : compact;
}
