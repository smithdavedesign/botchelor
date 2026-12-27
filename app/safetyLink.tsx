import Link from "next/link";
import type { ReactNode } from "react";

/** Words that point at /safety (the closing message, lib/minor-flags.ts UNDER_18_MESSAGE) with the address as a link, in
 *  whichever language they're in. */
export function linkSafety(words: string): ReactNode {
  const at = words.indexOf("/safety");
  if (at < 0) return words;
  return (
    <>
      {words.slice(0, at)}
      <Link prefetch={false} href="/safety">/safety</Link>
      {words.slice(at + "/safety".length)}
    </>
  );
}
