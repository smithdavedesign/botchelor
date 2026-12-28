import { Fragment, type ReactNode } from "react";

/**
 * A heading's words with a place to break before "ジェネレーター" (generator). Japanese writes a tool's name as one run of
 * katakana, with no phrase end for the browser to break at (`word-break: auto-phrase` in app/globals.css), so its last
 * letter fell to a line of its own. Words without it come out as they went in.
 */
export function breakable(words: string): ReactNode {
  return words.split(/(?=ジェネレーター)/).map((part, i) => (
    <Fragment key={part}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
