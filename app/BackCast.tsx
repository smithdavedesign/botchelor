"use client";

import Icon from "@/app/Icon";
import Avatar from "./Avatar";
import { requestJson } from "./request";
import { useAction } from "./useAction";
import type { BackingBoard } from "@/lib/backing";
import { showCrowd } from "@/lib/crowd-threshold";
import { useLocale, useT } from "@/app/I18nProvider";
import { HTML_LANG } from "@/lib/i18n/locales";
import { seasonWords } from "@/lib/season-clock";
import { fillNodes } from "@/app/fillNodes";

const day = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang, { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Back a cast member for the month (lib/backing.ts): the season's cast as faces, one pick per viewer, changeable until
 * mid-month. /watch shows the card; the character page shows BackThem below. Counts are shown, never who backed whom,
 * and only for a crowd or to an insider (the empty-room rule, lib/crowd-threshold.ts: "2 viewers" said nobody's here).
 */
export default function BackCast({ board, insider = false }: { board: BackingBoard; insider?: boolean }) {
  const t = useT();
  const lang = HTML_LANG[useLocale()];
  const { busy, error, run } = useAction();
  const back = (id: string) => run(() => requestJson("/api/backing", { character_id: id }));
  const mine = board.my_pick;
  const counts = showCrowd(board.total, { insider });
  return (
    <section id="back-cast" className="card back-cast" aria-labelledby="back-cast-head">
      <p className="kicker">{t("Back a cast member · {label}", { label: seasonWords(board.season, t, lang) })}</p>
      <h2 id="back-cast-head">{t("Who are you backing this month?")}</h2>
      <p className="muted small">
        {board.locked
          ? mine
            ? t("Your pick is locked for the month. No take-backs. If they end the season coupled, the points and the badge are yours.")
            : // The book closed at mid-month for everyone (lib/backing.ts): a latecomer watches this month and backs the next.
              t("Picks closed at mid-month. Picks open again next month.")
          : t("Pick one. If they end the season coupled, you take the points and the badge. Change your mind until {day}; then picks close. No take-backs.", { day: day(board.locks_at, lang) })}
      </p>
      <ul className="cast-preview-faces back-cast-faces">
        {board.cast.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={mine === c.id}
              disabled={busy || (board.locked && mine !== c.id)}
              onClick={() => back(c.id)}
              data-track="back-cast"
              data-track-where="watch"
              title={mine === c.id ? t("Your pick: {name}", { name: c.name }) : t("Back {name}", { name: c.name })}
            >
              <Avatar seed={c.id} name={c.name} hue={c.hue} house size={48} portraitSrc={c.portrait} decorative />
              <span className="small">{c.name}</span>
              {mine === c.id ? <span className="chip">{t("Your pick")}</span> : counts && c.backers > 0 ? <span className="muted small">{fillNodes(t("{backers} backing"), { backers: c.backers })}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="error small">{error}</p>}
      {/* A front-runner on one or two picks isn't one (the 2026-11-16 review): named only for a crowd, or to an insider. */}
      {board.most && counts && (
        <p className="muted small">
          {fillNodes(t("Most backed this month: {b} ({backers} {x}{x2})."), { b: <strong>{board.most.name}</strong>, backers: board.most.backers, x: board.most.backers === 1 ? t("viewer") : t("viewers"), x2: board.total > board.most.backers ? t(" of {total}", { total: board.total }) : "" })}
        </p>
      )}
    </section>
  );
}

/** The character page's one-liner: back this cast member (or your standing pick) for the month. */
export function BackThem({ characterId, name, board }: { characterId: string; name: string; board: BackingBoard }) {
  const t = useT();
  const label = seasonWords(board.season, t, HTML_LANG[useLocale()]);
  const { busy, error, run } = useAction();
  const mine = board.my_pick;
  const theirs = mine === characterId;
  return (
    <p className="small back-them">
      {theirs ? (
        <>
          {fillNodes(t("{span} You're backing {name} for {label}. {span2}"), { span: <span aria-hidden="true">🏅</span>, name, label, span2: <span className="muted">{board.locked ? t("Locked. No take-backs.") : t("If they end the season coupled, the points are yours.")}</span> })}
        </>
      ) : board.locked ? (
        <span className="muted">
          <span aria-hidden="true">🏅</span>{" "}
          {mine !== null ? t("Your pick for {label} is locked. No take-backs.", { label }) : t("Picks for {label} are closed. Picks open again next month.", { label })}
        </span>
      ) : (
        <>
          <button
            type="button"
            className="link-button"
            disabled={busy}
            onClick={() => run(() => requestJson("/api/backing", { character_id: characterId }))}
            data-track="back-cast"
            data-track-where="character"
          >
            {fillNodes(t("{icon} Back {name} for {label}"), { icon: <Icon name="trophy" />, name, label })}
          </button>{" "}
          <span className="muted">{t("One pick a month: if they end the season coupled, you take the points.")}</span>
        </>
      )}
      {error && <span className="error"> {error}</span>}
    </p>
  );
}
