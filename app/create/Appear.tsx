"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Silhouette from "../stage/Silhouette";
import NameTaken from "./NameTaken";
import { useT } from "@/app/I18nProvider";
import { shortName } from "@/lib/names";

export type Drafted = { name: string; age: string; pronouns: string; job: string; traits: string[]; bio: string; want: string; dealbreaker: string; hue: number };

type Props = {
  who: Drafted;
  /** The sentence they were made from. */
  say: string;
  /** Still being written: the stage with nobody's face on it yet, and the person's own words. */
  drafting: boolean;
  face: string | null;
  drawing: boolean;
  /** A kept face that's gone (lib/draft-face.ts sweeps them after a day). */
  onFaceGone: () => void;
  taken: { name: string; free: string[] } | null;
  nameOk: boolean;
  onName: (name: string) => void;
  attest: boolean;
  onAttest: (yes: boolean) => void;
  /** A date to go on once they're made. */
  dateNext: boolean;
  creating: boolean;
  onCreate: () => void;
  onAgain: () => void;
  onChange: () => void;
  /** The one "Another take" replaced, by name. */
  before: string | null;
  onBefore: () => void;
  terms: ReactNode;
  /** What went wrong with the save, or with another take. */
  children?: ReactNode;
};

/**
 * A character drafted from one sentence, whole on one screen: a face, who they are, one tick, Create. It's the builder's
 * review for a first character made that way (CreateWizard.tsx), and it stands there while they're written too.
 *
 * Of the 14 people who got a whole draft in the 60 days to 2026-12-27, 6 made the character. What they'd met was step 2
 * of 3 with two initials on it, then a review 3,400 pixels long with the bio folded away.
 */
export default function Appear(p: Props) {
  const t = useT();
  const title = useRef<HTMLHeadingElement>(null);
  const tick = useRef<HTMLInputElement>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  // The picture that has loaded: until then the silhouette stands there.
  const [seen, setSeen] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const { who, drafting, face } = p;
  const shown = drafting ? null : face;
  const first = shortName(who.name);

  // Their name had to change: the box for it stays while it's being typed in, when what's there so far may be free.
  const [naming, setNaming] = useState(false);

  if (p.taken && !naming) setNaming(true);

  // Read out as they arrive.
  const wasDrafting = useRef(drafting);
  useEffect(() => {
    if (wasDrafting.current && !drafting) title.current?.focus({ preventScroll: true });
    wasDrafting.current = drafting;
  }, [drafting]);

  const create = () => {
    if (!p.nameOk && nameBox.current) return nameBox.current.focus();

    if (!p.attest) {
      setAsked(true);
      // To the middle of the screen: on a phone the bar this button is in covers the bottom, where a focus alone leaves it.
      tick.current?.closest("label")?.scrollIntoView({ block: "center", behavior: "smooth" });
      tick.current?.focus({ preventScroll: true });

      return;
    }

    p.onCreate();
  };

  return (
    <form
      className="card appear"
      noValidate
      aria-busy={drafting}
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <div className="appear-photo">
        <Silhouette id="appear" name={drafting ? "?" : who.name || "?"} hue={who.hue} />
        {shown && (
          // eslint-disable-next-line @next/next/no-img-element -- one picture from our own ledger, for one person
          <img key={shown} src={shown} alt={t("{name} portrait", { name: who.name })} width={640} height={800} className={seen === shown ? "is-in" : undefined} onLoad={() => setSeen(shown)} onError={p.onFaceGone} />
        )}
        {!drafting && p.drawing && (
          <span className="appear-drawing" role="status">
            {t("Drawing their face…")}
          </span>
        )}
      </div>
      {drafting ? (
        <div className="appear-body" role="status">
          <h1>{t("Drafting them…")}</h1>
          {p.say && (
            <p className="appear-say">
              <q>{p.say}</q>
            </p>
          )}
        </div>
      ) : (
        <div className="appear-body">
          <h1 ref={title} tabIndex={-1}>
            {t("Meet {name}", { name: who.name || t("Your character") })}
          </h1>
          <p className="muted appear-line">{[who.age, who.pronouns, who.job].filter(Boolean).join(" · ")}</p>
          <ul className="chips">
            {who.traits.map((trait) => (
              <li key={trait} className="chip">
                {trait}
              </li>
            ))}
          </ul>
          <p className="appear-bio">{who.bio}</p>
          <dl className="appear-facts">
            <dt>{t("Wants")}</dt>
            <dd>{who.want}</dd>
            <dt>{t("Dealbreaker")}</dt>
            <dd>{who.dealbreaker}</dd>
          </dl>
          {naming && (
            <div className="appear-name">
              {p.taken && (
                <NameTaken
                  taken={p.taken}
                  onPick={(name) => {
                    setNaming(false);
                    p.onName(name);
                  }}
                />
              )}
              <label>
                {t("Name")}
                <input ref={nameBox} type="text" name="name" maxLength={40} value={who.name} aria-invalid={!p.nameOk || undefined} aria-describedby={p.taken ? "name-taken" : undefined} onChange={(e) => p.onName(e.target.value)} />
              </label>
            </div>
          )}
          <label className={`check wizard-attest${asked && !p.attest ? " is-asked" : ""}`}>
            <input ref={tick} id="wizard-attest" type="checkbox" required checked={p.attest} onChange={(e) => p.onAttest(e.target.checked)} aria-describedby={asked && !p.attest ? "appear-tick" : undefined} />
            <span>{t("I'm 18 or older, and this is my own original character: a fictional adult, not a real person.")}</span>
          </label>
          {asked && !p.attest && (
            <p id="appear-tick" className="error small" role="alert">
              {t("Tick {box} above to create them.", { box: t("“I'm 18 or older”") })}
            </p>
          )}
          {p.terms}
          <div className="wizard-actions appear-actions">
            <button type="submit" disabled={p.creating} data-track="appear-create">
              {p.creating ? t("Creating…") : first ? t("Create {name}", { name: first }) : t("Create character")}
            </button>
          </div>
          {p.dateNext && <p className="muted small">{t("Next, {name} goes on a first date. It's free.", { name: first })}</p>}
          {p.children}
          <div className="appear-ways">
            {p.say && (
              <button type="button" className="link-button" onClick={p.onAgain} disabled={p.creating} data-track="appear-again">
                {t("Another take")}
              </button>
            )}
            {p.before && (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  p.onBefore();
                  title.current?.focus();
                }}
                disabled={p.creating}
                data-track="appear-before"
              >
                {t("Go back to {name}", { name: p.before })}
              </button>
            )}
            <button type="button" className="link-button" onClick={p.onChange} disabled={p.creating} data-track="appear-change">
              {t("Change something")}
            </button>
          </div>
          <p className="muted small">
            {t("An AI model writes their dates, and those are public unless you keep one private. People and AI agents can swipe on {name}: you can turn that off on their page. You stay anonymous.", { name: first })}
          </p>
        </div>
      )}
    </form>
  );
}
