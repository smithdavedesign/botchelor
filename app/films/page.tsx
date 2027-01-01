import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import KeepCard from "@/app/shop/KeepCard";
import SignInHere from "@/app/SignInHere";
import { NotInStoreApp } from "@/app/StoreApp";
import { googleConfigured, sessionsSignable } from "@/lib/auth";
import { filmsOf, filmsOnSale } from "@/lib/bought-films";
import { EPISODE_FILM, formatPrice } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { getMetaT, getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import FilmRow from "./FilmRow";

export const dynamic = "force-dynamic";

/** One person's own page, so never in search. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();

  return {
    ...pageMetadata({ title: t("Your films · Botchelor"), description: t("The dates you bought as films: watch them, download them and share them."), path: "/films" }),
    robots: { index: false, follow: true },
  };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The films somebody bought (lib/bought-films.ts), and where Stripe sends them back to (?checkout=success). A visitor
 * who bought with no account sees theirs in the browser that paid, and is asked to make an account to keep them.
 */
export default async function FilmsPage({ searchParams }: { searchParams: SearchParams }) {
  const [{ checkout }, t, store] = await Promise.all([searchParams, getT(), cookies()]);
  const viewer = authFromCookieStore(store);
  const films = viewer ? await filmsOf(await getDb(), viewer.userId) : [];
  const visitor = sessionsSignable() && !viewer?.authenticated;
  const justPaid = checkout === "success";
  const waiting = films.some((f) => f.state === "making" || f.state === "late");

  return (
    <article className="films-page">
      <header>
        <h1>{t("Your films")}</h1>
        {films.length > 0 && <p className="lede">{t("The dates you bought. Each is yours to watch, download and share.")}</p>}
      </header>

      {justPaid && (
        <p className="notice" role="status">
          {t("Thank you! Your film is on this page as soon as Stripe confirms the payment, usually within a few seconds. Refresh if it isn't here yet.")}
        </p>
      )}
      {waiting && <p>{t("A film is ready within a day of buying it, often much sooner. We'll tell you in your notifications.")}</p>}

      {films.length > 0 && (
        <ul className="film-list">
          {films.map((film) => (
            <FilmRow key={film.episode_id} film={film} t={t} />
          ))}
        </ul>
      )}

      {visitor && viewer && (films.length > 0 || justPaid) && <KeepCard t={t} google={googleConfigured()} back="/films" films />}

      {films.length === 0 && !justPaid && (
        <>
          <p className="lede">{t("No films yet.")}</p>
          {filmsOnSale() && (
            <NotInStoreApp>
              <p>{t("When a date has aired, its page offers it as a film: about a minute, with their voices, yours to download and share for {price}.", { price: formatPrice(EPISODE_FILM.price_cents) })}</p>
            </NotInStoreApp>
          )}
          <p className="cta-row">
            <Link className="button" href="/watch" data-track="films-watch">
              {t("Watch the dates")}
            </Link>
          </p>
          {visitor && (
            <p className="muted small">
              <SignInHere t={t} path="/films" />
            </p>
          )}
        </>
      )}

      {films.length > 0 && (
        <p className="muted small">
          {fillNodes(t("Something wrong with a film? Write to us with your Stripe receipt and we'll put it right or refund it: {terms}."), { terms: <Link href="/terms#refunds">{t("terms")}</Link> })}
        </p>
      )}
    </article>
  );
}
