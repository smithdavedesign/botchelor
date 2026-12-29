"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { drawArrow } from "@/lib/relationship-chart/draw";
import { levelPath } from "@/lib/relationship-chart/geometry";
import { KIND, KINDS } from "@/lib/relationship-chart/kinds";
import { wordsOf } from "@/lib/relationship-chart/list";
import { feelingOf, LIMIT, type Person, type Tie } from "@/lib/relationship-chart/model";
import { cutTo, letters } from "@/lib/relationship-chart/text";
import { classes, Disc, Sign, tintOf, useDesk } from "./Bits";
import styles from "./chart.module.css";
import { wayOf, type Maker } from "./maker";

/** The line between the two, as it is on the chart, in CSS pixels. */
const LONG = 74;
const HIGH = 26;

/** The chart's units to a pixel here. */
const SMALL = 0.3;

/** An arrow as the chart draws it, small and level. */
function Shaft({ tie }: { tie: Tie }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");

    if (!ctx) return;

    const sharp = Math.min(3, window.devicePixelRatio || 1);
    ctx.canvas.width = LONG * sharp;
    ctx.canvas.height = HIGH * sharp;
    ctx.setTransform(SMALL * sharp, 0, 0, SMALL * sharp, 0, (HIGH / 2) * sharp);
    drawArrow(ctx, { tie, path: levelPath(LONG / SMALL), grown: 1 }, getComputedStyle(ctx.canvas).colorScheme === "dark" ? "night" : "light", 1);
  }, [tie]);

  return <canvas ref={canvas} aria-hidden="true" />;
}

type Two = { from: Person; to: Person; tie?: Tie };

/** One of the two ways: who, the line, and about whom. */
function Way({ from, to, tie, chosen, pictures, onChoose }: Two & { chosen: boolean; pictures: Readonly<Record<string, string>>; onChoose: () => void }) {
  const t = useT();
  const names = { one: from.name, other: to.name };
  const said = tie ? wordsOf(tie, t) : t("nothing yet");

  return (
    <button
      type="button"
      className={classes(styles.plain, styles.way)}
      aria-pressed={chosen}
      aria-label={tie?.both ? t("{one} and {other}: {words}", { ...names, words: said }) : t("{one} about {other}: {words}", { ...names, words: said })}
      onClick={onChoose}
    >
      <span className={styles.between}>
        <Disc person={from} picture={pictures[from.id]} />
        <span className={styles.shaft}>
          {tie && <Shaft tie={tie} />}
          {tie ? <Sign kind={tie.kind} /> : <span className={styles.none}>{"+"}</span>}
        </span>
        <Disc person={to} picture={pictures[to.id]} />
      </span>
      <span className={styles.label}>{tie?.both ? t("{one} and {other}", names) : t("{one} about {other}", names)}</span>
    </button>
  );
}

/** Two people, and how each feels about the other: which way, what kind, and in whose words. */
export default function PairDock({ maker, a, b, back, onTyping }: { maker: Maker; a: string; b: string; back: boolean; onTyping: (typing: boolean) => void }) {
  const t = useT();
  const { chart, pictures } = useDesk(maker);
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [one, other] = [a, b].map((id) => chart.people.find((p) => p.id === id));

  if (!one || !other) return null;

  const tie = feelingOf(chart, ...wayOf({ a, b, back }));
  const names = back && !tie?.both ? { one: other.name, other: one.name } : { one: one.name, other: other.name };
  const words = typed ?? tie?.words ?? "";
  const ways: Two[] = tie?.both ? [{ from: one, to: other, tie }] : [{ from: one, to: other, tie: feelingOf(chart, a, b) }, { from: other, to: one, tie: feelingOf(chart, b, a) }];

  return (
    <>
      <div className={classes(styles.ways, ways.length === 1 && styles.single)} role="group" aria-label={t("Whose feeling")}>
        {ways.map((way, i) => (
          <Way key={way.from.id} {...way} pictures={pictures} chosen={ways.length === 1 || back === (i === 1)} onChoose={() => maker.turn(ways.length > 1 && i === 1)} />
        ))}
      </div>
      <div className={styles.kinds} role="group" aria-label={t("What kind")}>
        {KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            className={classes(styles.plain, styles.tinted, styles.kind)}
            style={tintOf(kind)}
            aria-pressed={tie?.kind === kind}
            onClick={() => {
              maker.chooseKind(kind);

              // Their own words are what's asked for next.
              if (kind === "own" && !words) field.current?.focus();
            }}
          >
            <Sign kind={kind} />
            <span>{t(KIND[kind].name)}</span>
          </button>
        ))}
      </div>
      <div className={styles.words}>
        <input
          ref={field}
          type="text"
          value={words}
          placeholder={!tie ? t("Pick one, or say it in your own words") : tie.kind === "own" ? t("Say it in your own words") : wordsOf(tie, t)}
          aria-label={tie?.both ? t("{one} and {other}, in your words", names) : t("{one} about {other}, in your words", names)}
          autoComplete="off"
          autoCapitalize="none"
          enterKeyHint="done"
          onFocus={(e) => {
            setTyped(e.currentTarget.value);
            e.currentTarget.select();
            onTyping(true);
          }}
          onChange={(e) => {
            const composing = e.nativeEvent instanceof InputEvent && e.nativeEvent.isComposing;
            const text = composing ? e.currentTarget.value : cutTo(e.currentTarget.value, LIMIT.words);
            setTyped(text);

            if (!composing) maker.typeWords(text);
          }}
          onCompositionEnd={(e) => maker.typeWords(e.currentTarget.value)}
          onBlur={() => {
            setTyped(null);
            onTyping(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
          }}
        />
        {words && (
          <span className={styles.count} aria-hidden="true">
            {`${letters(words).length}/${LIMIT.words}`}
          </span>
        )}
      </div>
      <div className={styles.foot}>
        <button type="button" className={classes(styles.plain, styles.switch)} role="switch" aria-checked={tie?.both ?? false} disabled={!tie} onClick={() => maker.toggleBoth()}>
          <i aria-hidden="true" />
          <span>{t("The same both ways")}</span>
        </button>
        {tie && (
          <button type="button" className="link-button" onClick={() => maker.takeAway(tie.id)}>
            {t("Remove")}
          </button>
        )}
        <button type="button" className={classes("small", styles.last)} onClick={() => maker.open(null)}>
          {t("Done")}
        </button>
      </div>
    </>
  );
}
