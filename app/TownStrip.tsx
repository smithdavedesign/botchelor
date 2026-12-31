import Link from "next/link";
import type { T } from "@/lib/i18n/translate";
import { neighbourhoodOfSlug, TOWN_SLUGS } from "@/lib/town-map";
import { placePagesOn, placePath } from "@/lib/town-places";

/**
 * The town strip (docs/PRDs/heartsease-world.md, phase 2): the six neighbourhoods in a row, each a link to its page
 * (lib/town-places.ts), with how many dates are on there tonight when the caller knows (`counts`). Inside pages people
 * already visit, never a door of its own. Nothing with PLACE_PAGES=0.
 */
export default function TownStrip({ t, counts, current, where, title }: { t: T; counts?: Readonly<Record<string, number>>; current?: string; where: string; title?: string }) {
  if (!placePagesOn()) return null;
  return (
    <nav className="town-strip" aria-label={title ?? t("The town, street by street")}>
      {title && <h2>{title}</h2>}
      <ul>
        {TOWN_SLUGS.filter((slug) => slug !== current).map((slug) => {
          const n = counts?.[slug] ?? 0;
          return (
            <li key={slug}>
              <Link href={placePath(slug)} data-track="world-place-open" data-track-where={where}>
                {neighbourhoodOfSlug(slug)!.name}
              </Link>
              {n > 0 && <span className="muted small">{n === 1 ? t("1 date tonight") : t("{n} dates tonight", { n })}</span>}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
