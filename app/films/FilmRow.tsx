import Link from "next/link";
import ShareButton from "@/app/ShareButton";
import type { BoughtFilm, FilmState } from "@/lib/bought-films";
import { msg, type T } from "@/lib/i18n/translate";

/** What a film that isn't there yet says; a ready one shows itself. */
const SAID: Record<Exclude<FilmState, "ready">, string> = {
  making: msg("It's being made."),
  late: msg("It's taking longer than the day we promised. We know about it, and we'll finish it or refund you."),
  gone: msg("This date was taken down before its film was made, so there isn't one. Write to us and we'll refund you."),
};

/** One film somebody bought: its player with Download and Share, or where it stands. */
export default function FilmRow({ film, t }: { film: BoughtFilm; t: T }) {
  const pair = film.names ? `${film.names[0]} × ${film.names[1]}` : t("A date that's gone");

  return (
    <li className="card film-row" data-film={film.state}>
      {film.film && (
        <video className="film-video" src={film.film.src} poster={film.film.poster_src} width={1080} height={1920} controls playsInline preload="none" aria-label={t("The film of {pair}", { pair })} />
      )}
      <div className="film-words">
        <h2>{pair}</h2>
        {film.title && <p className="muted">{film.title}</p>}
        {film.state !== "ready" && <p>{t(SAID[film.state])}</p>}
        {film.film && (
          <p className="cta-row">
            {/* A file to save, not a page: a plain link. */}
            <a className="button" href={film.film.download_src} download data-track="film-download">
              {t("Download")}
            </a>
            <ShareButton path={film.film.share_path} title={pair} label={t("Share")} field={t("Film link")} note={t("Anyone with the link can watch it.")} track="film-share" />
          </p>
        )}
        {film.state !== "gone" && (
          <p>
            <Link href={`/episodes/${film.episode_id}`}>{t("The date's page")}</Link>
          </p>
        )}
      </div>
    </li>
  );
}
