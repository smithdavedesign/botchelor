"use client";

import { useId, useRef } from "react";
import { flushSync } from "react-dom";
import { fillNodes } from "@/app/fillNodes";
import { useWords } from "@/app/I18nProvider";
import { listIn } from "@/lib/i18n/words";
import { namesAlone, wordsOf } from "@/lib/relationship-chart/list";
import type { Chart, Tie } from "@/lib/relationship-chart/model";
import { Sign } from "./Bits";
import styles from "./chart.module.css";
import { BOTH_FEEL, ONE_FEELS, personOf, type Maker } from "./maker";

/** The whole chart in words, to read and to change without touching the picture. */
export default function Feelings({ maker, chart, guest }: { maker: Maker; chart: Chart; guest: boolean }) {
  const { t, locale } = useWords();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const alone = namesAlone(chart);

  const remove = (tie: Tie, at: number) => {
    flushSync(() => maker.takeAway(tie.id));
    // The button that was pressed is gone: the next one takes its place, or the heading when that was the last.
    const rest = list.current?.querySelectorAll<HTMLElement>("[data-remove]");
    (rest?.[Math.min(at, rest.length - 1)] ?? heading.current)?.focus({ preventScroll: true });
  };

  return (
    <section className="card" aria-labelledby={id}>
      <h2 ref={heading} id={id} tabIndex={-1}>
        {t("Every feeling, in words")}
      </h2>
      <ul ref={list} className={styles.feelings}>
        {chart.ties.map((tie, i) => {
          const [one, other] = [tie.a, tie.b].map((who) => <strong key={who}>{personOf(chart, who)?.name}</strong>);
          const feeling = maker.sentence(tie);

          return (
            <li key={tie.id}>
              <Sign kind={tie.kind} />
              <span className={styles.grow}>{fillNodes(t(tie.both ? BOTH_FEEL : ONE_FEELS), { one, other, words: wordsOf(tie, t) })}</span>
              {!guest && (
                <span className={styles.do}>
                  <button type="button" className="link-button" aria-label={t("Change: {feeling}", { feeling })} onClick={() => maker.open({ type: "pair", a: tie.a, b: tie.b, back: false })}>
                    {t("Change")}
                  </button>
                  <button type="button" className="link-button" data-remove="" aria-label={t("Remove: {feeling}", { feeling })} onClick={() => remove(tie, i)}>
                    {t("Remove")}
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {alone.length > 0 && <p className="muted small">{t("No feelings yet: {names}.", { names: listIn(locale, alone) })}</p>}
      {!guest && chart.ties.length > 1 && (
        <button type="button" className="link-button" onClick={() => maker.clearTies()}>
          {t("Clear every arrow")}
        </button>
      )}
    </section>
  );
}
