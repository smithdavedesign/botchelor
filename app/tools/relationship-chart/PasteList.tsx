"use client";

import { useId, useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";
import type { Problem } from "@/lib/relationship-chart/list";
import { classes } from "./Bits";
import styles from "./chart.module.css";
import type { Maker } from "./maker";

/** A whole chart from a list, one feeling to a line, and the chart as one. `onDrawn`: it's on the chart, with nothing left to say here. */
export default function PasteList({ maker, onDrawn }: { maker: Maker; onDrawn: () => void }) {
  const t = useT();
  const id = useId();
  const fold = useRef<HTMLDetailsElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [problems, setProblems] = useState<readonly Problem[]>([]);

  const draw = async () => {
    const { drawn, problems: found } = await maker.drawList(text);
    setProblems(found);

    if (!drawn || found.length) return;

    if (fold.current) fold.current.open = false;

    onDrawn();
  };

  return (
    <details ref={fold} className="settings">
      <summary>{t("Paste a list instead")}</summary>
      <p>{t("One feeling to a line. A name on its own adds a character.")}</p>
      <label htmlFor={id}>{t("Your list")}</label>
      <textarea
        ref={field}
        id={id}
        rows={7}
        value={text}
        spellCheck={false}
        autoCapitalize="off"
        placeholder={t("Mira -> Rafe: has a crush on\nRafe -> Mira: thinks they're friends\nMira <-> Dex: rivals\nJo")}
        onChange={(e) => setText(e.currentTarget.value)}
      />
      <div role="status">
        {problems.length > 0 && (
          <div className={styles.problems}>
            <strong>{t("Some lines need a look")}</strong>
            <ul>
              {problems.map(({ line, text: said, why }) => (
                <li key={line}>{line ? t("Line {line}, “{text}”: {why}", { line, text: said, why: t(why.of, why.with) }) : t(why.of, why.with)}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className={classes(styles.row, styles.wrap)}>
        <button type="button" onClick={() => void draw()}>
          {t("Draw this list")}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setText(maker.asList());
            setProblems([]);
            field.current?.focus();
          }}
        >
          {t("Put my chart here as a list")}
        </button>
      </div>
    </details>
  );
}
