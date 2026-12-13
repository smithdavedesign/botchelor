import Link from "next/link";
import type { T } from "@/lib/i18n/translate";
import { TOWN_FIRST_SLUG } from "@/lib/town-map";

/**
 * The town as the home page's first thing (docs/PRDs/walkable-heartsease.md, step 2; TOWN_HOME=1, once the street has
 * won its test at /meet): one line and one button that puts a newcomer on the street. Server-rendered, no script.
 */
export default function TownDoor({ t }: { t: T }) {
  return (
    <section className="card town-door" aria-labelledby="town-door-title" data-track-area="home-town">
      <h2 id="town-door-title">{t("Walk into Heartsease")}</h2>
      <p>{t("The cast live in one seaside town. Walk down the street, find someone and talk to them. No account needed.")}</p>
      <p>
        <Link className="button" href={`/town/${TOWN_FIRST_SLUG}`} data-track="town-walk-in" data-track-where="home">
          {t("Walk in at Neon Mile")}
        </Link>
      </p>
    </section>
  );
}
