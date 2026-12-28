import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/locales";

/** Each helpline's site, by the name every language gives it (lib/crisis.ts CRISIS_RESOURCES, lib/rules.ts CRISIS_LINKS). */
const SITES = new Map([
  ["988 Suicide & Crisis Lifeline", "https://988lifeline.org"],
  ["Samaritans", "https://www.samaritans.org"],
  ["findahelpline.com", "https://findahelpline.com"],
]);

/** Those names, and phone numbers: "988", "116 123", "0120-279-338". Fewer than three digits are an hour, or a key to press. */
const LINKED = /(988 Suicide & Crisis Lifeline|Samaritans|findahelpline\.com|\d(?:[ -]?\d){2,})/;

/** A sentence that says who to call, in any language: each number is a link that calls it, each name one to its site. */
export const helpLinks = (text: string): ReactNode[] =>
  text.split(LINKED).map((part, i) => {
    if (i % 2 === 0) return part;

    const site = SITES.get(part);

    return site ? (
      <a key={i} href={site} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      <a key={i} className="nowrap" href={`tel:${part.replace(/\D/g, "")}`}>
        {part}
      </a>
    );
  });

/** The helplines in the order a reader needs them: in every language but English, the last gives their own country's. */
export const nearestFirst = <Line,>(lines: readonly Line[], locale: Locale): readonly Line[] => (locale === "en" ? lines : [...lines.slice(-1), ...lines.slice(0, -1)]);
