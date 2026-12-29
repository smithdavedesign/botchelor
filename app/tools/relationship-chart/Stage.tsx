"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useT } from "@/app/I18nProvider";
import { useOverlay } from "@/app/useOverlay";
import type { Desk } from "@/lib/relationship-chart/desk";
import { PAINT, type Faces, type Look } from "@/lib/relationship-chart/draw";
import { LIMIT, type Hand } from "@/lib/relationship-chart/model";
import { cutTo } from "@/lib/relationship-chart/text";
import { classes, vars } from "./Bits";
import styles from "./chart.module.css";
import { coachFor, COACH, type Coach } from "./coach";
import { focusOf, idsIn, nextStandIn, personOf, TITLE, type Maker, type Naming, type Room } from "./maker";
import { StageView } from "./stage-view";

/** What lies over the chart wears the chart's colours, whichever the page's are. */
function paintOf(look: Look): CSSProperties {
  const { paper, ink, pill, pillInk, accent } = PAINT[look];

  return vars({ "--c-from": paper[0], "--c-to": paper[2], "--c-ink": ink, "--c-pill": pill, "--c-pill-ink": pillInk, "--c-accent": accent });
}

/** The next thing to try, once the chart has stood still for a moment. */
function useCoach(room: Room, arriving: boolean): Coach | null {
  const next = coachFor(room);
  const [ready, setReady] = useState<Coach | null>(null);

  useEffect(() => {
    if (!next) return;

    const timer = setTimeout(() => setReady(next), arriving ? 1500 : 700);

    return () => {
      clearTimeout(timer);
      setReady(null);
    };
  }, [next, arriving]);

  return next === ready ? next : null;
}

/** The name being typed, over where it stands on the chart. */
function NameHere({ maker, naming, more }: { maker: Maker; naming: Naming; more: boolean }) {
  const t = useT();
  const field = useRef<HTMLInputElement>(null);
  const isTitle = naming.id === TITLE;

  // In the same breath as the touch: a phone brings its keyboard up for no later one.
  useLayoutEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(0, field.current.value.length);
  }, [naming.id]);
  // Escape leaves the name as it was.
  useOverlay(true, { root: field, onClose: () => maker.cancelName(), outside: false, modal: false });

  return (
    <input
      ref={field}
      type="text"
      className={styles.here}
      value={naming.text}
      aria-label={isTitle ? t("The chart's title") : t("Name")}
      autoComplete="off"
      autoCapitalize="words"
      spellCheck={false}
      // Not "next": Android moves to another field by itself for that one, and never says so.
      enterKeyHint={more ? "go" : "done"}
      onChange={(e) => {
        const { value } = e.currentTarget;
        const composing = e.nativeEvent instanceof InputEvent && e.nativeEvent.isComposing;
        maker.typeName(composing ? value : cutTo(value, isTitle ? LIMIT.title : LIMIT.name));
      }}
      onBlur={() => {
        // Another window in front isn't an answer.
        if (document.hasFocus()) maker.commitName();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;

        if (e.key === "Enter") {
          e.preventDefault();
          flushSync(() => maker.nextName());
        }
      }}
    />
  );
}

/** The chart, with everything on it that can be touched: each face, name, arrow and the title. */
export default function Stage({ maker, hand, room, desk, faces, view }: { maker: Maker; hand: Hand; room: Room; desk: Desk; faces: Faces; view: RefObject<StageView | null> }) {
  const t = useT();
  const { chart, busy, move } = desk;
  const { open, naming, carried, look, guest, eye } = room;
  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLButtonElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const coach = useCoach(room, move.arriving);
  const touched = open ? idsIn(open) : eye ? [eye] : [];
  const asking = open?.type === "face" || open?.type === "pick";
  const nameOf = (id: string) => personOf(chart, id)?.name ?? "";

  useEffect(() => {
    if (!stage.current || !canvas.current || !title.current || !buttons.current || !over.current) return;

    const made = new StageView(
      { stage: stage.current, canvas: canvas.current, title: title.current, faces: buttons.current, over: over.current },
      hand,
      {
        touched: (what) => flushSync(() => maker.touch(what)),
        carried: (what) => maker.carry(what),
        putDown: (id, at, keys) => maker.putDown(id, at, keys ? `move:${id}` : undefined),
        linked: (from, to) => maker.link(from, to),
      },
    );

    view.current = made;

    return () => {
      made.stop();
      view.current = null;
    };
  }, [maker, hand, view]);

  useEffect(() => view.current?.show({ desk, look, faces, focus: focusOf(room), naming, coach, guest }));

  // Once a name is typed, the keyboard is back on whoever has it.
  const wasNaming = useRef<string | null>(null);

  useEffect(() => {
    const id = wasNaming.current;
    wasNaming.current = naming?.id ?? null;

    if (!id || naming || document.activeElement !== document.body) return;

    const button = id === TITLE ? title.current : buttons.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    button?.focus({ preventScroll: true });
  }, [naming]);

  return (
    <section ref={stage} className={styles.stage} style={paintOf(look)} aria-label={t("The chart")} aria-busy={busy} data-carrying={carried ? "" : undefined}>
      <canvas ref={canvas} aria-hidden="true" />
      <button ref={title} type="button" className={classes(styles.plain, styles.title)} disabled={guest} aria-label={chart.title ? t("Title: {title}", { title: chart.title }) : t("Add a title")} />
      <div ref={buttons} className={styles.faces} role="group" aria-label={t("Characters")}>
        {chart.people.map(({ id, name }) => {
          const on = touched.includes(id);

          return (
            <button
              key={id}
              type="button"
              data-id={id}
              className={classes(styles.plain, styles.face, on && styles.on, asking && !on && styles.asks)}
              aria-label={[name, ...chart.ties.filter((tie) => tie.a === id || tie.b === id).map((tie) => maker.sentence(tie))].join(". ")}
              aria-expanded={guest ? undefined : on}
              aria-pressed={guest ? on : undefined}
            />
          );
        })}
      </div>
      <div ref={over} className={styles.over}>
        {naming && <NameHere maker={maker} naming={naming} more={naming.id !== TITLE && !naming.about && nextStandIn(chart, naming.id) !== undefined} />}
        {coach && (
          <div className={styles.coach} data-side="below" aria-hidden="true">
            {t(COACH[coach])}
          </div>
        )}
        {carried?.over && <p className={styles.letGo}>{t("Let go: how does {one} feel about {other}?", { one: nameOf(carried.id), other: nameOf(carried.over) })}</p>}
        {busy && <p className={styles.letGo}>{t("Finding everybody a good place…")}</p>}
      </div>
    </section>
  );
}
