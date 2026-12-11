/**
 * Receipts (2026-12-11, the expansion ideas doc, idea 3): a few lines of an aired date drawn as a phone's text thread,
 * 4:5, for the places a link card doesn't travel (TikTok photo posts, X, group chats). The picture is
 * app/api/og/receipt/[id]/route.tsx; this file picks which lines go on it (pure).
 *
 * The lines are the exchange around the date's best line (episodes.best_line, the one the reveal card quotes), or the
 * liveliest short exchange when the date has none. Never the ending: a receipt is seen by people who haven't watched,
 * so the last lines of a date (where a walk-out or a "see you again" would show) are left out of the pick.
 */
import type { Turn } from "./conversation";

/** How many bubbles a receipt holds. */
export const RECEIPT_LINES = 4;
/** A bubble's longest: a longer line is cut at a word. */
export const RECEIPT_MAX_CHARS = 150;
/** The date's last lines are never on a receipt (they can give the ending away). */
export const RECEIPT_KEEP_OFF_END = 2;

export type ReceiptLine = { side: "a" | "b"; text: string };
export type Receipt = { from: number; lines: ReceiptLine[] };

/** A line as a bubble shows it: one run of spaces, cut at a word past the limit. */
export function receiptText(line: string, max = RECEIPT_MAX_CHARS): string {
  const t = line.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(Math.floor(max / 2), cut.lastIndexOf(" "))).trimEnd()}…`;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** How much a line reads like something worth a screenshot: short, said to someone, with some heat in it. */
function heat(t: Turn): number {
  const d = t.dialogue.trim();
  if (!d) return -5;
  const len = d.length;
  const fit = len <= 90 ? 2 : len <= RECEIPT_MAX_CHARS ? 1 : -1;
  return fit + (d.includes("?") ? 1 : 0) + (d.includes("!") ? 0.5 : 0) + (/\b(you|your|you're)\b/i.test(d) ? 0.5 : 0);
}

/**
 * The lines for a date's receipt: `RECEIPT_LINES` consecutive spoken lines, from `from` when it's given and fits (a
 * chosen start), else around the best line, else the liveliest window. Null when the date has too few spoken lines
 * before its closing stretch.
 */
export function receiptOf(transcript: readonly Turn[], opts: { bestLine?: string | null; from?: number | null } = {}): Receipt | null {
  const usable = Math.max(0, transcript.length - RECEIPT_KEEP_OFF_END);
  const lastStart = usable - RECEIPT_LINES;
  if (lastStart < 0) return null;
  const spoken = (i: number) => transcript.slice(i, i + RECEIPT_LINES).every((t) => t.dialogue.trim());
  const starts = Array.from({ length: lastStart + 1 }, (_, i) => i).filter(spoken);
  if (!starts.length) return null;
  const make = (from: number): Receipt => ({ from, lines: transcript.slice(from, from + RECEIPT_LINES).map((t) => ({ side: t.side, text: receiptText(t.dialogue) })) });

  if (typeof opts.from === "number" && starts.includes(opts.from)) return make(opts.from);

  const best = opts.bestLine ? norm(opts.bestLine) : "";
  const at = best ? transcript.findIndex((t, i) => i < usable && norm(t.dialogue).includes(best)) : -1;
  if (at >= 0) {
    // The best line lands third of four where it can: two lines of lead-in, and one answer after it.
    const want = Math.min(lastStart, Math.max(0, at - 2));
    const near = [...starts].sort((x, y) => Math.abs(x - want) - Math.abs(y - want) || x - y).find((s) => at >= s && at < s + RECEIPT_LINES);
    if (near !== undefined) return make(near);
  }
  let top = starts[0];
  let topScore = -Infinity;
  for (const s of starts) {
    const score = transcript.slice(s, s + RECEIPT_LINES).reduce((sum, t) => sum + heat(t), 0);
    if (score > topScore) [top, topScore] = [s, score];
  }
  return make(top);
}

/** The picture's address: /api/og/receipt/<id> (optionally from a chosen line). */
export const receiptPath = (id: string, from?: number | null) => `/api/og/receipt/${encodeURIComponent(id)}${typeof from === "number" ? `?from=${from}` : ""}`;
