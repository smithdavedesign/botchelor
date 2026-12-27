import type { T } from "@/lib/i18n/translate";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { linkSafety } from "./safetyLink";

/** What a page for adults shows in place of what it's for, to somebody who said they're under 18 (declaredMinor). */
export default function Under18Closed({ t }: { t: T }) {
  return (
    <p className="card notice" role="status">
      {linkSafety(t(UNDER_18_MESSAGE))}
    </p>
  );
}
