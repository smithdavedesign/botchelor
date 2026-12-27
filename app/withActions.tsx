import type { ReactNode } from "react";

/** A line's *actions* as stage directions, the words as said. */
export function withActions(text: string, className?: string): ReactNode[] {
  return text.split(/(\*[^*]+\*)/g).map((part, i) =>
    part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
      <em key={i} className={className}>
        {part.slice(1, -1)}
      </em>
    ) : (
      part
    ),
  );
}
