import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { cutAtSlots } from "@/lib/i18n/joins";
import { localeOf } from "@/lib/i18n/translate";

/** The words a node shows, when they're written in it: a link's or a bold name's, not a component's own. */
function wordsOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => (isValidElement<{ children?: ReactNode }>(child) ? wordsOf(child.props.children) : String(child)))
    .join("");
}

/**
 * A translated sentence whose `{slots}` hold React nodes (a face, a link, a code word), so the sentence's word order is
 * the language's own (docs/i18n.md): `fillNodes(t("{lead} gave the final rose to {winner}"), { lead: <Who …/>, winner: … })`.
 * The words beside a slot agree with the name in it (lib/i18n/joins.ts). A slot with no node is left as written.
 */
export function fillNodes(text: string, nodes: Readonly<Record<string, ReactNode>>): ReactNode {
  return cutAtSlots(text, localeOf(text), (slot) => (slot in nodes ? wordsOf(nodes[slot]) : null)).map((part, i) => (
    <Fragment key={i}>{i % 2 ? (part in nodes ? nodes[part] : `{${part}}`) : part}</Fragment>
  ));
}
