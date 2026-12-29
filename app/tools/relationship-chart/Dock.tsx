"use client";

import { useId, useRef, type PointerEvent, type ReactNode } from "react";
import { useT } from "@/app/I18nProvider";
import { useOverlay } from "@/app/useOverlay";
import { classes } from "./Bits";
import styles from "./chart.module.css";

/** Pulled down this far by its handle, it closes: CSS pixels. */
const PULLED = 50;

/**
 * What was touched, and what can be done with it: along the bottom of a phone, beside the chart on a computer. The chart
 * stays live next to it, so another face can be touched while it's open. `still`: it took another's place, so it
 * doesn't rise again. `typing`: a phone's keyboard is up, and there's room for little else.
 */
export default function Dock({ label, still, typing = false, onClose, children }: { label: string; still: boolean; typing?: boolean; onClose: () => void; children: ReactNode }) {
  const t = useT();
  const id = useId();
  const box = useRef<HTMLElement>(null);
  const pull = useRef<number | null>(null);
  // The panel itself has focus first, which reads out what it's about: its first control is the handle.
  useOverlay(true, { root: box, onClose, outside: false, focus: box, modal: false });

  const pulled = ({ clientY }: PointerEvent): number => (pull.current === null ? 0 : Math.max(0, clientY - pull.current));

  const move = (by: number) => {
    if (box.current) box.current.style.transform = by ? `translateY(${by}px)` : "";
  };

  const letGo = (close: boolean) => {
    pull.current = null;
    move(0);

    if (close) onClose();
  };

  return (
    <section ref={box} className={classes(styles.dock, still && styles.still, typing && styles.typing)} role="dialog" aria-labelledby={id} tabIndex={-1} data-chart-dock="">
      <button
        type="button"
        className={classes(styles.plain, styles.grab)}
        aria-label={t("Close")}
        onClick={onClose}
        onPointerDown={(e) => {
          pull.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => move(pulled(e))}
        onPointerUp={(e) => letGo(pulled(e) > PULLED)}
        onPointerCancel={() => letGo(false)}
      />
      <h2 id={id} className="sr-only">
        {label}
      </h2>
      {children}
    </section>
  );
}
