/**
 * How a catalog (lib/i18n/messages/<code>.ts) is written: one string a line, every line ending in a comma, and a new
 * string beside its nearest in the alphabet instead of at the end. At the end, every branch that added a string changed
 * the same last lines of seven files, so any two of them conflicted when they were merged.
 */
import type { Catalog } from "@/lib/i18n/translate";

type Half = Record<string, string>;

/** `kept` in its own order, with every other string of `all` put after the kept one that comes just before it in the alphabet. */
export function withNew(kept: readonly string[], all: readonly string[], words: Readonly<Half>): Half {
  const had = new Set(kept);
  const alphabet = [...had].sort();
  const after = new Map<string | null, string[]>();

  for (const key of all.filter((k) => !had.has(k)).sort()) {
    const place = alphabet.findLast((k) => k < key) ?? null;
    after.set(place, [...(after.get(place) ?? []), key]);
  }

  const order = [...(after.get(null) ?? []), ...kept.flatMap((k) => [k, ...(after.get(k) ?? [])])];

  return Object.fromEntries(order.map((k) => [k, words[k]]));
}

const lines = (half: Readonly<Half>): string =>
  Object.entries(half)
    .map(([key, words]) => `    ${JSON.stringify(key)}: ${JSON.stringify(words)},\n`)
    .join("");

/** A catalog's file, with the comments it had at the top. */
export function catalogFile(before: string, catalog: Catalog): string {
  const head = before.slice(0, before.indexOf("const catalog: Catalog = "));

  return `${head}const catalog: Catalog = {\n  "client": {\n${lines(catalog.client)}  },\n  "server": {\n${lines(catalog.server)}  },\n};\n\nexport default catalog;\n`;
}
