"use client";

import Link from "next/link";
import Avatar from "@/app/Avatar";
import { useLocale, useT } from "@/app/I18nProvider";
import type { JournalEntry } from "@/lib/town-journal";
import { TELESCOPE, TOKEN_STORY, tokenDone, tokenHint, tokenNext, type TokenState } from "@/lib/town-last-token";
import type { TownPhase } from "@/lib/town-shared";

type Props = {
  entries: readonly JournalEntry[];
  token: TokenState;
  phase: TownPhase;
  /** Talk to someone again: given for whoever is out where you are now, else null and their page is the way. */
  talk: (id: string) => (() => void) | null;
  onForget: () => void;
  onRestart: () => void;
};

/**
 * The town's journal (lib/town-journal.ts): everyone you have walked up to, newest first, and The Last Token's next step
 * while it is under way. Not a collection: it never says how many, or who is missing.
 */
export default function TownJournal({ entries, token, phase, talk, onForget, onRestart }: Props) {
  const t = useT();
  const locale = useLocale();
  const next = tokenNext(token);
  const hint = next ? tokenHint(next, phase) : null;
  const dayOf = (day: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

  return (
    <div className="town-journal" data-testid="town-journal">
      {token.done > 0 && (
        <section className="town-journal-token" aria-labelledby="town-journal-token">
          <h3 id="town-journal-token">{t("The Last Token")}</h3>
          {tokenDone(token) ? (
            <details>
              <summary>{t("Read the story again")}</summary>
              {TOKEN_STORY.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </details>
          ) : hint === TELESCOPE ? (
            <p data-testid="town-journal-next">{t("Next: look through the coin telescope up on the Heights.")}</p>
          ) : hint ? (
            <p data-testid="town-journal-next">{t("Next: find {name} at {place}.", { name: hint.name, place: hint.at })}</p>
          ) : null}
          <button type="button" className="town-link" onClick={onRestart}>
            {t("Start it again")}
          </button>
        </section>
      )}
      {entries.length === 0 ? (
        <p className="muted">{t("Nobody yet. Walk up to someone in town and they'll be kept here, in this browser only.")}</p>
      ) : (
        <ul className="town-journal-list">
          {entries.map((e) => {
            const again = e.kind === "cast" ? talk(e.id) : null;

            return (
              <li key={e.id} className="town-journal-entry" data-journal={e.id}>
                <Avatar seed={e.id} name={e.name} hue={e.hue} portraitSrc={e.portrait} size={48} decorative />
                <div>
                  <strong>{e.name}</strong>
                  <span className="muted small">{e.where ? t("Met at {place} on {day}", { place: e.where, day: dayOf(e.day) }) : dayOf(e.day)}</span>
                  {e.line && <q>{e.line}</q>}
                  {e.kind === "cast" && (
                    <span className="town-journal-links">
                      {again && (
                        <button type="button" className="town-link" onClick={again}>
                          {t("Talk again")}
                        </button>
                      )}
                      <Link className="town-link" href={`/characters/${e.id}`}>
                        {t("Their page")}
                      </Link>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {entries.length > 0 && (
        <button type="button" className="button button-ghost" onClick={onForget} data-testid="town-journal-forget">
          {t("Forget my journal")}
        </button>
      )}
    </div>
  );
}
