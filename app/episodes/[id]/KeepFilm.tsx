import Link from "next/link";
import BuyButton from "@/app/shop/BuyButton";
import { NotInStoreApp } from "@/app/StoreApp";
import type { FilmOffer } from "@/lib/bought-films";
import { EPISODE_FILM, formatPrice } from "@/lib/catalog";
import type { T } from "@/lib/i18n/translate";
import { priceLabelFromEnv } from "@/lib/stripe";

/**
 * The date as a film to keep (lib/bought-films.ts), on an aired date's page: what it is, when it's ready, and Buy, which
 * is outlined (the page's loud button is the date itself). Somebody who has it is sent to it. Nothing is sold in the Play
 * store app.
 */
export default function KeepFilm({ episodeId, offer, t }: { episodeId: string; offer: FilmOffer; t: T }) {
  if (offer.owned) {
    return (
      <section className="card keep-film" aria-labelledby="keep-film" data-keep-film="owned">
        <h2 id="keep-film">{t("You have this date as a film")}</h2>
        <p>{offer.ready ? t("It's ready to watch, download and share.") : t("It's being made. We'll tell you when it's ready, within a day of buying it.")}</p>
        <p className="cta-row">
          <Link className="button secondary" href="/films" data-track="episode-films">
            {t("Your films")}
          </Link>
        </p>
      </section>
    );
  }

  const price = formatPrice(EPISODE_FILM.price_cents);

  return (
    <NotInStoreApp>
      <section className="card keep-film" aria-labelledby="keep-film" data-keep-film="offer">
        <h2 id="keep-film">{t("Keep this date as a film")}</h2>
        <p>{t("The whole story in about a minute, with their voices and how it ended: a tall video, made for a phone, to download and share.")}</p>
        <p className="muted small">
          {offer.ready ? t("It's ready as soon as you've paid.") : t("We make it once you've bought it, and it's ready within a day.")} {t("Paid once, with 14 days to change your mind.")}
        </p>
        <BuyButton sku={EPISODE_FILM.sku} episodeId={episodeId} label={priceLabelFromEnv(process.env, t("Buy the film for {price}", { price }), EPISODE_FILM.sku)} disabled={false} place="episode" quiet />
      </section>
    </NotInStoreApp>
  );
}
