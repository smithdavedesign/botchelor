import Link from "next/link";
import Icon from "@/app/Icon";
import { english, type T } from "@/lib/i18n/translate";
import { FLAIR_ICON, flairWords, type Flair } from "@/lib/show-flair";

/**
 * A character's show flair (lib/show-flair.ts): "Season 2 winner", "Season 1 contender", each with its line icon. Plain
 * chips on a card (the card's own link covers it); on the character page each links to its season's page. Nothing when
 * there is none. With `fold`, every chip after the first carries .flair-extra and a "+N" chip follows the first: on a
 * phone the extras hide and the "+N" shows, so the flair is one row (2026-12-06 designer's-eye audit, item 2).
 */
export default function CastFlair({ flair, links = false, fold = false, t = english }: { flair: readonly Flair[] | undefined; links?: boolean; fold?: boolean; t?: T }) {
  if (!flair?.length) return null;
  return (
    <>
      {flair.map((f, n) => {
        const cls = `badge badge-flair badge-flair-${f.kind}${fold && n > 0 ? " flair-extra" : ""}`;
        const icon = FLAIR_ICON[f.kind];
        const label = (
          <>
            {icon && <Icon name={icon} />}
            {icon && " "}
            {flairWords(f, t)}
          </>
        );
        const chip =
          links && f.path ? (
            <Link key={`${f.kind}-${f.n}`} href={f.path} className={cls} data-flair={f.kind} data-track="cast-flair">
              {label}
            </Link>
          ) : (
            <span key={`${f.kind}-${f.n}`} className={cls} data-flair={f.kind}>
              {label}
            </span>
          );
        return fold && n === 0 && flair.length > 1 ? (
          <span key="first" className="flair-first">
            {chip}
            <span className="badge badge-flair flair-more" aria-hidden="true">
              +{flair.length - 1}
            </span>
          </span>
        ) : (
          chip
        );
      })}
    </>
  );
}
