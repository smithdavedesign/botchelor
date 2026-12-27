import type { ReactNode } from "react";

/** A line's *actions* as stage directions, its **stressed** words in bold, and the rest as said. */
export function withActions(text: string, className?: string): ReactNode[] {
  return text.split(/(\*{1,3}[^*]+\*{1,3})/g).map((part, i) => {
    const [, marks, words] = /^(\*{1,3})([^*]+)\1$/.exec(part) ?? [];

    if (!marks) return part;

    return marks === "**" ? (
      <strong key={i}>{words}</strong>
    ) : (
      <em key={i} className={className}>
        {words}
      </em>
    );
  });
}
