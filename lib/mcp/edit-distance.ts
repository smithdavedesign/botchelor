/**
 * Levenshtein edit distance. Pure, used by nearestTools for the did-you-mean on unknown tools. `most`: the furthest that
 * counts as close. Two words whose lengths differ by more are never that close, so they aren't read (Infinity): a tool
 * name of 62,000 letters was measured against every real one, 0.35 s (2026-12-27).
 */
export function editDistance(a: string, b: string, most = Infinity): number {
  if (Math.abs(a.length - b.length) > most) return Infinity;

  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const was = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = was;
    }
  }
  return row[b.length];
}
