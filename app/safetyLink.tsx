import Link from "next/link";
import type { ReactNode } from "react";
import { UNDER_18_HELP } from "@/lib/help-lines";

const SAFETY = "/safety";

/** Words that point at /safety (the closing message, lib/minor-flags.ts UNDER_18_MESSAGE) with the address as a link to
 *  the lines for young people, in whichever language they're in. */
export function linkSafety(words: string): ReactNode {
  const at = words.indexOf(SAFETY);
  if (at < 0) return words;

  return (
    <>
      {words.slice(0, at)}
      <Link prefetch={false} href={UNDER_18_HELP}>
        {SAFETY}
      </Link>
      {words.slice(at + SAFETY.length)}
    </>
  );
}
