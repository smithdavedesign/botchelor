import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import { bibleFor } from "@/lib/character-bible";
import type { T } from "@/lib/i18n/translate";
import { shortName } from "@/lib/names";
import { inTownLine } from "@/lib/off-the-show";
import { inTownNow, townSpotOf } from "@/lib/town";

/**
 * A house character's life off the show (the Heartsease world PRD, phase 1, 2026-12-12): where they are in
 * Heartsease-on-Sea between shows (lib/town.ts), and their people: the family they grew up in and have now, written as
 * real families are, and the people in their life off camera (lib/character-bible.ts). What's going on with each stays
 * for the texts: the card says who they are and invites the question. All of it is in the reader's language
 * (lib/off-the-show.ts) but the names of the town's streets.
 */
export default function HeartseaseCard({ t, id, name, onSeason, textHref }: { t: T; id: string; name: string; onSeason: boolean; textHref: string | null }) {
  const bible = bibleFor(id);
  const spot = townSpotOf(id);
  const inTown = spot && inTownNow(id, onSeason);
  if (!bible && !inTown) return null;
  const first = shortName(name);
  const asked = bible?.off_camera[0];
  return (
    <section className="card heartsease-card" aria-labelledby="heartsease-title">
      <h2 id="heartsease-title">{t("Off the show")}</h2>
      {inTown && spot && (
        <p>
          <strong>{t("Now in Heartsease")}</strong> · {t("{name}: {words}", { name: spot.neighbourhood, words: t(inTownLine(name, spot)) })}
        </p>
      )}
      {bible && (
        <>
          <h3>{t("Their people")}</h3>
          <p>{t(bible.family)}</p>
          <ul className="heartsease-people">
            {bible.off_camera.map((p) => (
              <li key={p.name}>{fillNodes(t("{name}, {who}"), { name: <strong>{t(p.name)}</strong>, who: t(p.who) })}</li>
            ))}
          </ul>
          {asked && textHref && (
            <p>
              <Link href={textHref}>{t("Ask {name} how {person} is doing", { name: first, person: t(asked.name) })}</Link>
            </p>
          )}
        </>
      )}
      <p className="muted small">
        <Link href="/swoon" data-track="world-post-open">{t("{name}'s posts on Swoon", { name: first })}</Link> · <Link href="/pier-pressure" data-track="world-tabloid-open">{t("Read Pier Pressure")}</Link>
      </p>
    </section>
  );
}
