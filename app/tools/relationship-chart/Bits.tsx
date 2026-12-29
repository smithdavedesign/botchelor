"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import type { Desk } from "@/lib/relationship-chart/desk";
import { HUES, KIND, SIGN, type Kind } from "@/lib/relationship-chart/kinds";
import type { Person } from "@/lib/relationship-chart/model";
import { initialOf } from "@/lib/relationship-chart/text";
import styles from "./chart.module.css";
import type { Maker, Room } from "./maker";

export const useRoom = (maker: Maker): Room => useSyncExternalStore(maker.subscribe, maker.get, maker.get);

export const useDesk = ({ desk }: Maker): Desk => useSyncExternalStore(desk.subscribe, desk.get, desk.get);

export const classes = (...names: readonly (string | false | undefined)[]): string => names.filter(Boolean).join(" ");

/** Custom properties as a style. */
export const vars = (values: Readonly<Record<`--${string}`, string | number>>): CSSProperties =>
  // SAFETY: React hands a property whose name starts with "--" to the browser as it is.
  values as CSSProperties;

/** A kind's two colours, for the light page and the dark one: `.tinted` picks (chart.module.css). */
export const tintOf = (kind: Kind): CSSProperties => vars({ "--day": KIND[kind].light, "--night": KIND[kind].night });

/** A kind's sign on its colour: the same one its arrows wear. */
export function Sign({ kind, className }: { kind: Kind; className?: string }) {
  return (
    <span className={classes(styles.tinted, styles.sign, className)} style={tintOf(kind)} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        {SIGN[kind].map(({ d, width, ground }) =>
          width ? <path key={d} d={d} fill="none" stroke={ground ? "var(--k)" : "currentColor"} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" /> : <path key={d} d={d} fill="currentColor" />,
        )}
      </svg>
    </span>
  );
}

/** Somebody's face at a small size: their picture, or their initial on their colour. */
export function Disc({ person, picture }: { person: Pick<Person, "name" | "hue">; picture?: string }) {
  const [light, deep] = HUES[person.hue % HUES.length];

  return (
    <span className={styles.disc} style={vars({ "--light": light, "--deep": deep })} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture from this device, as a data URL */}
      {picture ? <img src={picture} alt="" draggable={false} /> : <span>{initialOf(person.name)}</span>}
    </span>
  );
}
