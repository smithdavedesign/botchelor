import Link from "next/link";
import { stripHref, stripSrc, type StripPicture } from "@/lib/studio-strip";
import { english, type T } from "@/lib/i18n/translate";

/**
 * A strip of Studio pictures (lib/studio-strip.ts; the 2026-11-28 showcase pass, item 6): a row that scrolls sideways
 * and snaps, each picture a way into the reels at it, then the way to make your own. On a character's page they are
 * all of them (`name`); on home, the best of the cast, each with its character's name.
 */
export default function StudioStrip({ pictures: all, name, t = english }: { pictures: readonly StripPicture[]; name?: string; t?: T }) {
  // Away from a character's page, one picture each: the same face twice in a short row read as a mistake (2026-12-06
  // designer's-eye audit, item 12).
  const pictures = name ? all : all.filter((p, n) => all.findIndex((q) => q.character_id === p.character_id) === n);
  if (pictures.length < 2) return null;
  return (
    <section className="studio-strip" id="looks" aria-labelledby="studio-strip-title">
      <div className="studio-strip-head">
        <p className="kicker">{t("From the Studio")}</p>
        <h2 id="studio-strip-title">{name ? t("{name} in the Studio", { name }) : t("Made in the Studio")}</h2>
        <Link href="/studio" className="studio-strip-make" data-track="strip-make">
          {t("Shoot your own")} →
        </Link>
      </div>
      <ul className="studio-strip-row">
        {pictures.map((p) => (
          <li key={p.id}>
            <Link href={stripHref(p.id)} data-track="strip-open">
              {/* eslint-disable-next-line @next/next/no-img-element -- a post's own picture, sized by its route */}
              <img src={stripSrc(p.id)} alt={t("{name} in a Studio picture", { name: p.name.split(/\s+/)[0] })} loading="lazy" decoding="async" />
              {!name && <span className="studio-strip-who">{p.name.split(/\s+/)[0]}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
