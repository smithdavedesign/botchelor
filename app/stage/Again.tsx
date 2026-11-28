"use client";

import { useT } from "@/app/I18nProvider";
import { REDRAW_TEXT_MAX, type RedrawChoice, type RedrawDirection } from "@/lib/redraw";

/**
 * The newest reply's draws, ‹ 2 of 3 ›: flip to the one before or after (free). Under the newest reply in the show's
 * companion and in After Dark's Step in alike (lib/redraw.ts), so a person crossing from one to the other finds it
 * where they left it. `track`: the show's click name for it (data-track; After Dark records no clicks). Its words are
 * the site's language on the show (docs/i18n.md) and English on After Dark's host, where useT is English.
 */
export function Draws({
  showing,
  count,
  name,
  busy,
  onFlip,
  track,
}: {
  showing: number;
  count: number;
  name: string;
  busy: boolean;
  onFlip: (to: "prev" | "next") => void;
  track?: string;
}) {
  const t = useT();
  return (
    <span className="stage-draws" role="group" aria-label={t("{name}'s replies to choose from", { name })}>
      <button type="button" className="button-ghost small" onClick={() => onFlip("prev")} disabled={busy || showing <= 1} aria-label={t("Show the reply before this one")} data-track={track ? `${track}-prev` : undefined}>
        ‹
      </button>
      <span className="muted small" aria-live="polite">
        {t("{n} of {total}", { n: showing, total: count })}
      </span>
      <button type="button" className="button-ghost small" onClick={() => onFlip("next")} disabled={busy || showing >= count} aria-label={t("Show the reply after this one")} data-track={track ? `${track}-next` : undefined}>
        ›
      </button>
    </span>
  );
}

/**
 * "↻ Again…"'s choices, opened under the newest reply: draw it again just like that, or with one change, a chip of ours
 * or a few words of their own (held by the server to everything a line of theirs is). The same in both products; each
 * page says what happens (`onAgain`: a null direction is just again; true when it went, and the sheet is then closed by
 * its page) and themes it through its own tokens. Plain buttons and an Enter handler, never a form: each page's one
 * form is its composer's. `id`: the opener's aria-controls; the box is `${id}-own`. The box's words are the page's
 * (`words`/`onWords`): each page hides the sheet while a reply is being written, so words held here would be gone
 * when a refused direction brings it back, and they must still be there to change.
 */
export function AgainSheet({
  id,
  name,
  choices,
  busy,
  error,
  onAgain,
  onEdit,
  words,
  onWords,
  className,
  track,
  ...data
}: {
  id: string;
  name: string;
  choices: readonly RedrawChoice[];
  busy: boolean;
  error: string | null;
  onAgain: (direction: RedrawDirection | null) => Promise<boolean>;
  /** Their words changed: a refusal said by the box goes. */
  onEdit?: () => void;
  words: string;
  onWords: (words: string) => void;
  className?: string;
  track?: string;
  [attr: `data-${string}`]: string | boolean | undefined;
}) {
  const t = useT();
  const own = words.trim();
  const go = async (direction: RedrawDirection | null) => {
    if (direction?.text !== undefined && !direction.text.trim()) return;
    if (await onAgain(direction)) onWords("");
  };
  return (
    <div className={`stage-again${className ? ` ${className}` : ""}`} id={id} role="group" aria-label={t("{name}'s reply again, just like that or with one change", { name })} {...data}>
      <button type="button" className="stage-chip" disabled={busy} onClick={() => void go(null)} data-redraw="again" data-track={track} data-track-preset={track ? "again" : undefined}>
        {t("Just again")}
      </button>
      {choices.map((c) => (
        <button key={c.id} type="button" className="stage-chip" disabled={busy} onClick={() => void go({ preset: c.id })} data-redraw={c.id} data-track={track} data-track-preset={track ? c.id : undefined}>
          {t(c.label)}
        </button>
      ))}
      <span className="stage-again-own">
        <label htmlFor={`${id}-own`} className="sr-only">
          {t("Or say how, in your own words")}
        </label>
        <input
          id={`${id}-own`}
          type="text"
          value={words}
          maxLength={REDRAW_TEXT_MAX}
          placeholder={t("or in your own words")}
          autoComplete="off"
          disabled={busy}
          onChange={(e) => {
            onWords(e.target.value);
            onEdit?.();
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void go({ text: own });
          }}
        />
        <button type="button" className="button-ghost small" disabled={busy || !own} onClick={() => void go({ text: own })} data-redraw-go data-track={track} data-track-preset={track ? "own" : undefined}>
          {t("Go")}
        </button>
      </span>
      <span className="muted small stage-again-note">{t("It counts as one reply. The one it replaces is kept: ‹ and › flip between them.")}</span>
      {error && (
        <span className="error small" role="alert" data-redraw-error>
          {error}
        </span>
      )}
    </div>
  );
}
