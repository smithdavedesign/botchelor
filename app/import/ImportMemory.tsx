"use client";

import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import type { ImportMemoryNote } from "./held-history";
import { shortName } from "@/lib/names";

/**
 * After Create, for a character that came through "Bring their history" (lib/import-history.ts): what became of the
 * lines about the two of them. Written: how many the character now remembers, and the page where each one is theirs to
 * edit. Not yet (a guest past their free conversations, companions not open to them): that the lines wait in this
 * browser, why, and where they turn up. Shown above the builder's "Who should they meet?".
 */
export default function ImportMemory({ note, name }: { note: ImportMemoryNote; name: string }) {
  const t = useT();
  const first = shortName(name);

  if (note.kind === "held") {
    const { count: n, message } = note;

    return (
      <p className="notice import-memory" role="status" data-track-area="import-memory">
        <strong>{n === 1 ? t("The line about the two of you isn't in {name}'s memory yet.", { name: first }) : t("The {n} lines about the two of you aren't in {name}'s memory yet.", { n, name: first })}</strong>{" "}
        {t(message)}{" "}
        {fillNodes(t("Once you've texted {name}, they're waiting on {page}, one press to add.", { name: first }), {
          page: <em>{t("What {first} knows about you", { first })}</em>,
        })}
      </p>
    );
  }

  if (!note.kept) {
    return note.dropped ? (
      <p className="notice import-memory" role="status">
        {note.dropped === 1
          ? t("The line about the two of you couldn't go into {name}'s memory: a companion keeps nothing past PG, and no notes on anyone's health.", { name: first })
          : t("The lines about the two of you couldn't go into {name}'s memory: a companion keeps nothing past PG, and no notes on anyone's health.", { name: first })}
      </p>
    ) : null;
  }

  return (
    <p className="notice import-memory" role="status" data-track-area="import-memory">
      <strong>{note.kept === 1 ? t("{name} remembers one thing about the two of you.", { name: first }) : t("{name} remembers {n} things about the two of you.", { name: first, n: note.kept })}</strong>{" "}
      {note.href
        ? fillNodes(t("{link}: each one is yours to edit or forget, and only you two see them."), {
            link: (
              <Link href={note.href} data-track="import-memory-open">
                {t("See what {name} knows", { name: first })}
              </Link>
            ),
          })
        : t("Each one is yours to edit or forget, and only you two see them.")}
      {note.dropped > 0 && ` ${note.dropped === 1 ? t("One line couldn't be kept.") : t("{n} lines couldn't be kept.", { n: note.dropped })}`}
    </p>
  );
}
