"use client";

import { useState } from "react";
import { useT } from "@/app/I18nProvider";
import { wordsOf } from "@/lib/relationship-chart/list";
import { feelingOf, LIMIT, type Person } from "@/lib/relationship-chart/model";
import { cutTo } from "@/lib/relationship-chart/text";
import { classes, Disc, Sign, useDesk } from "./Bits";
import styles from "./chart.module.css";
import type { Maker } from "./maker";

/** Somebody's name as it's typed. The chart follows every letter; the field keeps what was typed, spaces and all. */
function NameField({ maker, person }: { maker: Maker; person: Person }) {
  const t = useT();
  const [typed, setTyped] = useState<string | null>(null);

  return (
    <input
      type="text"
      value={typed ?? person.name}
      aria-label={t("Name")}
      autoComplete="off"
      autoCapitalize="words"
      spellCheck={false}
      enterKeyHint="done"
      onFocus={(e) => {
        setTyped(person.name);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const composing = e.nativeEvent instanceof InputEvent && e.nativeEvent.isComposing;
        const text = composing ? e.currentTarget.value : cutTo(e.currentTarget.value, LIMIT.name);
        setTyped(text);

        if (!composing) maker.retype(person.id, text);
      }}
      onCompositionEnd={(e) => maker.retype(person.id, e.currentTarget.value)}
      onBlur={() => {
        setTyped(null);
        maker.retyped(person.id);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
      }}
    />
  );
}

/** Somebody's face, touched: their picture, their name, and everybody they could feel something about. */
export default function FaceDock({ maker, id, onPicture }: { maker: Maker; id: string; onPicture: (id: string) => void }) {
  const t = useT();
  const { chart, pictures } = useDesk(maker);
  const person = chart.people.find((p) => p.id === id);

  if (!person) return null;

  return (
    <>
      <div className={styles.row}>
        <button type="button" className={classes(styles.plain, styles.face50)} aria-label={t("Picture")} onClick={() => onPicture(id)}>
          <Disc person={person} picture={pictures[id]} />
        </button>
        <NameField maker={maker} person={person} />
        <button type="button" className="small" onClick={() => maker.open(null)}>
          {t("Done")}
        </button>
      </div>
      <div className={styles.row}>
        <button type="button" className="secondary small" onClick={() => onPicture(id)}>
          {pictures[id] ? t("Change the picture") : t("Add a picture")}
        </button>
        {pictures[id] && (
          <button type="button" className="link-button" onClick={() => maker.setPicture(id, null)}>
            {t("No picture")}
          </button>
        )}
        {chart.people.length > 1 && (
          <button type="button" className={classes("link-button", styles.last)} onClick={() => maker.remove(id)}>
            {t("Remove")}
          </button>
        )}
      </div>
      <p className={styles.note}>{t("A picture stays on this device. It's never uploaded, and never in the link.")}</p>
      <p className={styles.ask}>{t("How does {name} feel about…", { name: person.name })}</p>
      <div className={styles.others} role="group" aria-label={t("How does {name} feel about…", { name: person.name })}>
        {chart.people.flatMap((other) => {
          if (other.id === id) return [];

          const tie = feelingOf(chart, id, other.id);

          return [
            <button
              key={other.id}
              type="button"
              className={classes(styles.plain, styles.other)}
              aria-label={tie ? t("{name}: {words}", { name: other.name, words: wordsOf(tie, t) }) : t("{name}: nothing yet", { name: other.name })}
              onClick={() => maker.link(id, other.id)}
            >
              <span className={styles.face50}>
                <Disc person={other} picture={pictures[other.id]} />
                {tie ? <Sign kind={tie.kind} className={styles.badge} /> : <span className={classes(styles.badge, styles.none)} aria-hidden="true">{"+"}</span>}
              </span>
              <span className={styles.label}>{other.name}</span>
            </button>,
          ];
        })}
        {chart.people.length < LIMIT.people && (
          <button type="button" className={classes(styles.plain, styles.other)} onClick={() => maker.add(id)}>
            <span className={classes(styles.face50, styles.newcomer)} aria-hidden="true">
              {"+"}
            </span>
            <span className={styles.label}>{t("New")}</span>
          </button>
        )}
      </div>
    </>
  );
}
