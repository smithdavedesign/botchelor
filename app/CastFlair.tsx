import Link from "next/link";
import { english, type T } from "@/lib/i18n/translate";
import { flairLabel, type Flair } from "@/lib/show-flair";

/**
 * A character's show flair (lib/show-flair.ts): "🌹 Season 2 winner", "Season 1 contender". Plain chips on a card (the
 * card's own link covers it); on the character page each links to its season's page. Nothing when there is none.
 */
export default function CastFlair({ flair, links = false, t = english }: { flair: readonly Flair[] | undefined; links?: boolean; t?: T }) {
  if (!flair?.length) return null;
  return (
    <>
      {flair.map((f) => {
        const cls = `badge badge-flair badge-flair-${f.kind}`;
        const label = flairLabel(f, t);
        return links && f.path ? (
          <Link key={`${f.kind}-${f.n}`} href={f.path} className={cls} data-flair={f.kind} data-track="cast-flair">
            {label}
          </Link>
        ) : (
          <span key={`${f.kind}-${f.n}`} className={cls} data-flair={f.kind}>
            {label}
          </span>
        );
      })}
    </>
  );
}
