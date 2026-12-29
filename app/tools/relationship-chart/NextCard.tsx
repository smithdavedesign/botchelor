"use client";

import { useId } from "react";
import { useT } from "@/app/I18nProvider";
import type { Kind } from "@/lib/relationship-chart/kinds";
import type { Chart, Person } from "@/lib/relationship-chart/model";
import { cutTo } from "@/lib/relationship-chart/text";
import styles from "./chart.module.css";
import { personOf } from "./maker";

/** Where a chart leads, each at its address in the reader's language (page.tsx). */
export type Leads = Readonly<Record<"ship" | "test" | "create", string>>;

/** Which feeling a story is about, before which. */
const STRENGTH: readonly Kind[] = ["love", "crush", "ex", "secret", "rivals", "hate", "family", "trust", "friends", "own"];

/** What the ship name generator takes (lib/ship-names.ts). */
const SHIPS = /^[\p{L}\p{M}][\p{L}\p{M} '’-]{1,23}$/u;

/** As long as a character's name may be on the create page. */
const NAME_FITS = 40;

/** Of somebody's own characters, the two with the strongest feeling between them. */
export function strongestPair(chart: Chart): readonly [Person, Person] | null {
  const pairs = chart.ties.flatMap(({ a, b, kind, both }) => {
    const [one, other] = [personOf(chart, a), personOf(chart, b)];

    return one?.own && other?.own ? [{ pair: [one, other] as const, rank: STRENGTH.indexOf(kind) - (both ? 0.5 : 0) }] : [];
  });

  return pairs.length ? pairs.reduce((best, next) => (next.rank < best.rank ? next : best)).pair : null;
}

/** What to do with two characters who feel something: one quiet card under a chart that's somebody's own. */
export default function NextCard({ chart, leads, onLeave }: { chart: Chart; leads: Leads; onLeave: (to: keyof Leads) => void }) {
  const t = useT();
  const id = useId();
  const pair = strongestPair(chart);

  if (!pair) return null;

  const [one, other] = pair.map(({ name }) => name);
  const short = cutTo(one, NAME_FITS);

  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>{t("{one} and {other}, next", { one, other })}</h2>
      <ul className={styles.next}>
        {SHIPS.test(one) && SHIPS.test(other) && (
          <li>
            <a href={`${leads.ship}?${new URLSearchParams({ a: one, b: other })}`} onClick={() => onLeave("ship")}>
              {t("Their ship name")}
            </a>
          </li>
        )}
        <li>
          <a href={`${leads.test}?${new URLSearchParams({ a_name: one, b_name: other })}`} onClick={() => onLeave("test")}>
            {t("Would it last?")}
          </a>
        </li>
        <li>
          <a href={`${leads.create}?${new URLSearchParams({ name: short })}`} onClick={() => onLeave("create")}>
            {t("Send {name} on a blind date", { name: one })}
          </a>
        </li>
      </ul>
    </section>
  );
}
