"use client";

import { useId } from "react";
import { fillNodes } from "@/app/fillNodes";
import { useWords } from "@/app/I18nProvider";
import { listIn } from "@/lib/i18n/words";
import { wordsOf } from "@/lib/relationship-chart/list";
import type { Chart } from "@/lib/relationship-chart/model";
import { Sign } from "./Bits";
import styles from "./chart.module.css";
import { BOTH_FEEL, ONE_FEELS, personOf, type Maker } from "./maker";

/** The whole chart in words, to read and to change without touching the picture. */
export default function Feelings({ maker, chart, guest }: { maker: Maker; chart: Chart; guest: boolean }) {
  const { t, locale } = useWords();
  const id = useId();
  const alone = chart.people.flatMap(({ id: who, name }) => (chart.ties.some((tie) => tie.a === who || tie.b === who) ? [] : [name]));

  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>{t("Every feeling, in words")}</h2>
      <ul className={styles.feelings}>
        {chart.ties.map((tie) => {
          const [one, other] = [tie.a, tie.b].map((who) => <strong key={who}>{personOf(chart, who)?.name}</strong>);

          return (
            <li key={tie.id}>
              <Sign kind={tie.kind} />
              <span className={styles.grow}>{fillNodes(t(tie.both ? BOTH_FEEL : ONE_FEELS), { one, other, words: wordsOf(tie, t) })}</span>
              {!guest && (
                <button type="button" className="link-button" aria-label={t("Change: {feeling}", { feeling: maker.sentence(tie) })} onClick={() => maker.open({ type: "pair", a: tie.a, b: tie.b, back: false })}>
                  {t("Change")}
                </button>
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
