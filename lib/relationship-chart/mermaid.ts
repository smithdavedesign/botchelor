/**
 * What an assistant writes when it's asked for a relationship chart is mostly a Mermaid graph:
 *
 *   graph TD
 *     M["Mira"] -->|has a crush on| R["Rafe"]
 *     R -- best friend --> M
 *
 * Here it becomes the plain list (./list.ts), a line for a line, so whatever can't be read is still found by its number.
 */
const GRAPH = /^[ \t]*(?:graph|flowchart)[ \t]+(?:TB|TD|BT|RL|LR)\b/im;

/** Where an answer's code begins and ends: what's said around it isn't the graph. */
const FENCE = /^\s*(?:```|~~~)/;

/** Lines that say how a graph looks, not who is in it. */
const DRESSING = /^\s*(?:%%|(?:graph|flowchart)\b|(?:style|classDef|class|linkStyle|click|direction|subgraph)\s|end\s*$)/i;

/** A name with its box around it: M["Mira"], M(Mira), M((Mira)), M{Mira}. */
const BOXED = /([^\s[({|>]+)\s*[[({]+\s*"?([^\])}"]+?)"?\s*[\])}]+/g;

/** Two names and the line between them, with its words on it or in bars after it. A line with no head goes both ways. */
const LINE = /^(.+?)\s*(<)?(?:--|==|-\.)(?:\s*([^-=.<>|]+?)\s*(?:--|==|\.-))?[-=.]*(>)?\s*(?:\|\s*"?([^|"]*?)"?\s*\|)?\s*([^\s<>|-].*)$/;

export function asList(text: string): string {
  if (!GRAPH.test(text)) return text;

  const rows = text.split("\n");
  const names = new Map<string, string>();
  let inside = !rows.some((row) => FENCE.test(row));

  const nameOf = (id: string): string => names.get(id.trim()) ?? id.trim().replace(/_/g, " ");

  return rows
    .map((row) => {
      if (FENCE.test(row)) inside = !inside;

      if (!inside || FENCE.test(row) || DRESSING.test(row)) return "";

      const line = row
        .replace(/;\s*$/, "")
        .replace(BOXED, (_, id: string, name: string) => {
          names.set(id, name.trim());

          return id;
        })
        .trim();

      const [, from, tail, on, head, after, to] = line.match(LINE) ?? [];

      if (!from || !to) return line && nameOf(line);

      return `${nameOf(from)} ${head && !tail ? "->" : "<->"} ${nameOf(to)}: ${on || after || ""}`;
    })
    .join("\n");
}
