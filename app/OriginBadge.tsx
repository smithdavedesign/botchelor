import type { T } from "@/lib/i18n/translate";
import { labelIn } from "@/lib/i18n/words";
import { ORIGIN_LABEL, ORIGIN_TITLE, type Origin } from "@/lib/origin";

/** Who made a character (lib/origin.ts): the one badge every character card and page shows. */
export default function OriginBadge({ origin, t }: { origin: Origin; t: T }) {
  return (
    <span className={`badge badge-origin badge-origin-${origin}${origin === "agent" ? " badge-agent" : ""}`} title={t(ORIGIN_TITLE[origin])}>
      {labelIn(t, ORIGIN_LABEL[origin])}
    </span>
  );
}
