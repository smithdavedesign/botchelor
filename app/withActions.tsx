import type { ReactNode } from "react";

/** A line's *actions* as stage directions, its **stressed** words in bold, and the rest as said. */
export function withActions(text: string, className?: string): ReactNode[] {
  return text.split(/(\*{3}[^*]+\*{3}|\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) => {
    if (i % 2 === 0) return part;

    const words = part.replaceAll("*", "");

    return /^\*\*[^*]/.test(part) ? (
      <strong key={i}>{words}</strong>
    ) : (
      <em key={i} className={className}>
        {words}
      </em>
    );
  });
}
