"use client";

import { useMemo } from "react";
import { useLocale, useT } from "@/app/I18nProvider";
import { CASTS, type Cast } from "@/lib/relationship-chart/casts";
import { HUES } from "@/lib/relationship-chart/kinds";
import { fromList } from "@/lib/relationship-chart/list";
import { classes, tintOf, vars } from "./Bits";
import styles from "./chart.module.css";

/** A cast at a glance: its faces in a ring, tied together. */
function Ring({ list }: Pick<Cast, "list">) {
  const t = useT();
  const locale = useLocale();
  const { people, ties } = useMemo(() => fromList(t(list), { t, locale }), [list, t, locale]);
  const [middle, r] = people.length === 3 ? [17.5, 4.8] : [16, people.length > 5 ? 4 : 4.8];

  const at = (id: string): readonly [string, string] => {
    const turn = -Math.PI / 2 + (people.findIndex((p) => p.id === id) * 2 * Math.PI) / people.length;

    return [(16 + Math.cos(turn) * 10.5).toFixed(1), (middle + Math.sin(turn) * 10.5).toFixed(1)];
  };

  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      {ties.map((tie) => (
        <path key={tie.id} className={styles.tinted} style={tintOf(tie.kind)} d={`M${at(tie.a).join(" ")}L${at(tie.b).join(" ")}`} />
      ))}
      {people.map(({ id }, i) => (
        <circle key={id} cx={at(id)[0]} cy={at(id)[1]} r={r} style={vars({ "--deep": HUES[i][1] })} />
      ))}
    </svg>
  );
}

/** Whole charts to start from, with names to type over. */
export default function Casts({ chosen, onChoose }: { chosen: string | null; onChoose: (id: string) => void }) {
  const t = useT();

  return (
    <div className={classes(styles.casts, "scroll-row")} role="group" aria-label={t("Start from another cast")}>
      {CASTS.map(({ id, name, list }) => (
        <button key={id} type="button" className={classes(styles.plain, styles.cast)} data-cast={id} aria-pressed={chosen === id} onClick={() => onChoose(id)}>
          <Ring list={list} />
          {t(name)}
        </button>
      ))}
    </div>
  );
}
