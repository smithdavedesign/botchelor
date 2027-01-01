import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import SetHero from "@/app/SetHero";
import Icon from "@/app/Icon";
import PackVenues from "@/app/PackVenues";
import WeeklyTime from "@/app/WeeklyTime";
import { episodeAllowance, freshAllowance, type Allowance } from "@/lib/allowance";
import { googleConfigured, sessionsSignable } from "@/lib/auth";
import { filmsOnSale } from "@/lib/bought-films";
import { CATALOG, EPISODE_FILM, formatPrice, frameClass, onSale, PACK_15, PACK_5, PACKS, type CatalogItem, type ItemKind } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { boughtAsGuest, guestCheckoutOn } from "@/lib/guest-checkout";
import { authFromCookieStore } from "@/lib/http";
import { ownedSkus } from "@/lib/payments";
import { FREE_EPISODES_PER_SEASON } from "@/lib/rules";
import { pageMetadata } from "@/lib/seo";
import { signInHref } from "@/lib/sign-in-href";
import { paymentLinkFromEnv, priceLabelFromEnv } from "@/lib/stripe";
import { afterDarkOnly } from "@/lib/after-dark-host";
import { companionOpen } from "@/lib/companion-shared";
import { newsletterOpen } from "@/lib/newsletter";
import { planLink, planPrice, PLANS } from "@/lib/paid-plans";
import BuyButton from "./BuyButton";
import KeepCard from "./KeepCard";
import PlusInterest from "./PlusInterest";
import SignInToBuy from "./SignInToBuy";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";
import { english, msg, type T } from "@/lib/i18n/translate";

export const dynamic = "force-dynamic";
// Behind the 18+ gate, so a search result here landed people on the gate: /pricing is the open page with these prices
// (2026-11-22 audit). Out of the sitemap too (lib/site.ts).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return {
  ...pageMetadata({
    title: t("Shop · Botchelor"),
    description: t("Top up when your free dates run out: \"{name}\" for {price}, or \"{name2}\" for {price2}, paid once on Stripe's own page. Everyone gets {n} free dates a week, and nothing you buy changes points or rank.", { name: PACK_5.name, price: formatPrice(PACK_5.price_cents), name2: PACK_15.name, price2: formatPrice(PACK_15.price_cents), n: FREE_EPISODES_PER_SEASON }),
    path: "/shop",
  }),
  robots: { index: false, follow: true },
};
}

const KIND_LABELS: Record<ItemKind, string> = {
  house_character: msg("Premium house character"),
  frame: msg("Profile frame"),
  episode_pack: msg("Episode pack"),
  tip: msg("Tip"),
  template: msg("Character template"),
  episode_film: msg("Film of a date"),
};

/** Off-sale items show only to someone who already owns one (restored by hand), so they know it still works. */
const OWNED_NOTES: Record<ItemKind, string> = {
  house_character: msg("Yours. Pick them when you send your character on a date."),
  frame: msg("Yours. It shows around your name on league boards."),
  episode_pack: msg("Bought before. Buy again whenever you like; the dates add up."),
  tip: msg("Sent."),
  template: msg("Yours. The copy is in your characters."),
  episode_film: msg("Yours. It's with your films."),
};

/** "$9.99 a month" as a headline: the amount big, the rest beside it. A label with no leading amount is shown whole. */
function priceParts(label: string): { amount: string; per: string } {
  const m = /^(\$\s?[\d.,]+)\s*(.*)$/.exec(label.trim());
  return m ? { amount: m[1], per: m[2] } : { amount: label, per: "" };
}

/** The price as a tile's headline (app/ux/money.css .money-price). */
function Price({ amount, per }: { amount: string; per: string }) {
  return (
    <p className="money-price">
      <span className="money-price-amount">{amount}</span>
      {per && <span className="money-price-per">{per}</span>}
    </p>
  );
}

/** A pack's name and blurb in the reader's language (lib/catalog.ts writes them in English); anything else as it is. */
function itemWords(item: CatalogItem, t: T): { name: string; description: string } {
  if (item.kind !== "episode_pack" || !item.episodes) return { name: t(item.name), description: t(item.description) };
  return {
    name: t("{n} more dates", { n: item.episodes }),
    description: t("{n} more dates for your characters, on top of the {free} free ones every week. Used after the free ones, they never expire. Adds episodes, never points.", { n: item.episodes, free: FREE_EPISODES_PER_SEASON }),
  };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The shop as offer tiles (the design lift, 2026-11-13): your balance as a meter card, then the packs in a grid with
 * their price as the headline, and the small print folded under them. Every behaviour from before stays: Buy or Sign in
 * to buy, the price label from Stripe's env, the thanks after checkout, "purchases open soon" while no link is set, the
 * After Dark tokens note, and the owned notes.
 *
 * 2026-11-14: one tile per pack on sale (lib/catalog.ts onSale: each pack has its own Payment Link, and a pack with no link
 * isn't shown; pack_5 is always shown, its Buy off until its link is set), and "Best value" on the 15-pack.
 *
 * 2026-11-21, one obvious upgrade (the product review counted seven ways to pay, and nobody had clicked Buy in a
 * month): the shop sells one thing, more dates, with one loud button. The bigger pack comes first and its Buy is the
 * loud one, as on the out-of-dates wall (app/OutOfDates.tsx); the other pack's is outlined. The Companion Plan, which
 * sells on its own page, is a line under the tiles instead of a tile, and the "Botchelor Plus" interest test
 * (lib/plus-interest.ts: a plan that doesn't exist yet, with one button that only counts) is its small version there.
 */
export default async function ShopPage({ searchParams }: { searchParams: SearchParams }) {
  const { checkout } = await searchParams;
  // After Dark's host stays English (its own tokens); the show is in the reader's language.
  const t = afterDarkOnly() ? english : await getT();
  const viewer = authFromCookieStore(await cookies());
  const viewerId = viewer?.userId ?? null;
  // No loading screen (2026-11-22 audit: the first thing in its HTML was "Loading the shop…", the prices only later in a
  // hidden streamed block): the page goes out whole, the prices in the first screen. A visitor's reads run at once.
  const db = viewerId ? await getDb() : null;
  const [owned, dates]: [string[], Allowance] = db && viewerId ? await Promise.all([ownedSkus(db, viewerId), episodeAllowance(db, viewerId)]) : [[], freshAllowance()];
  const env = process.env;
  const open = paymentLinkFromEnv(env) !== null;
  // The pack the page leads with: the bigger one when it's on sale. It comes first and its button is the loud one.
  const packs = onSale(env);
  const lead = packs.find((i) => i.sku === PACK_15.sku) ?? packs[0];
  const tiles = lead ? [lead, ...packs.filter((i) => i !== lead)] : packs;
  const ownedOffSale = CATALOG.filter((i) => !PACKS.includes(i) && i.kind !== "tip" && i.kind !== "template" && i.kind !== "episode_film" && owned.includes(i.sku));
  // A visitor may buy with no account (lib/guest-checkout.ts): what they buy lives on this browser's cookie until they
  // make one, which the card below asks for once something is paid. With GUEST_CHECKOUT=0, Buy asks for an account first.
  const visitor = sessionsSignable() && !viewer?.authenticated;
  const signInToBuy = open && visitor && !guestCheckoutOn();
  const buysAsGuest = open && visitor && guestCheckoutOn();
  const guestHas = visitor && viewerId !== null && db !== null ? await boughtAsGuest(db, viewerId) : null;
  const keep = visitor && viewerId !== null && (checkout === "success" || (guestHas !== null && (guestHas.dates > 0 || guestHas.plan)));
  // One word for one thing (2026-10-31 UX audit: the nav said "dates left", this page "tokens", the pack "Episode pack"):
  // the show counts dates. After Dark's host counts tokens (#1005), so there it says tokens.
  const unit = afterDarkOnly() ? "token" : "date";
  const unitWord = unit === "date" ? t("date") : unit;
  const units = unit === "date" ? t("dates") : `${unit}s`;
  // The Companion Plan sells on its own page (app/companion/plan): its line here, so the shop names everything on sale
  // (2026-11-07 audit, item 20: on a phone the shop never mentioned it). Only while companions are open and the plan has
  // its link; never on After Dark's host, which has its own tokens. Before the link is set the line still names it, as
  // not on sale yet: the shop never shows a second subscription ("Plus") while /pricing names the Companion Plan
  // (2026-11-28 design audit, item 1).
  const planLine = unit === "date" && companionOpen();
  const planOnSale = planLine && planLink("companion") !== null;
  const plan = priceParts(planPrice("companion"));
  // The meter shows this week's free ones; topped-up ones are said in the line (they never run out on a day).
  const freePct = dates.free_per_season > 0 ? Math.round((Math.min(dates.free_left, dates.free_per_season) / dates.free_per_season) * 100) : 0;

  return (
    <article className="money-page shop-page">
      {/* The product first (UX audit 2026-10-23: ~430px of explanation sat above the only thing to buy); the small print
          follows it. On the show, the heading stands on the booth set (the visual pop audit, 2026-11-20); After Dark's
          host keeps its own plain header. */}
      {unit === "date" ? (
        <SetHero
          set="stage"
          kicker={t("The shop")}
          title={t("More dates")}
          lede={
            <>
              {t("Top up when your free {units} run out.", { units })} <strong>{t("Each one sends a character on one date.")}</strong>
            </>
          }
        />
      ) : (
        // After Dark's host (tokens): English, like the rest of After Dark (docs/i18n.md). i18n-ok
        <header>
          <p className="kicker">The shop</p>{/* i18n-ok */}
          <h1>Tokens</h1>{/* i18n-ok */}
          <p className="lede">
            {/* i18n-ok */}Top up when your free {units} run out. <strong>Each one sends a character on one date.</strong>
          </p>
          {/* One place to buy anything (2026-12-08 site frame): the plans live on /pricing, the shop is top-ups. */}
          <p className="small">
            <Link href="/pricing" data-track="shop-to-pricing">
              {t("Plans and every price")} →
            </Link>
          </p>
        </header>
      )}

      <section className="card money-meter token-balance" aria-labelledby="shop-balance">
        <p className="money-meter-count">
          <strong>{dates.left}</strong>
          <span>{t("{units} left", { units: dates.left === 1 ? unitWord : units })}</span>
        </p>
        <div className="money-meter-track" role="img" aria-label={t("{n} of {total} free {units} left this week", { n: dates.free_left, total: dates.free_per_season, units })}>
          <span className="money-meter-fill" style={{ width: `${freePct}%` }} />
        </div>
        <p id="shop-balance" className="money-meter-line muted small">
          {dates.pack_left > 0
            ? t("{n} of {total} free this week, plus {topped} topped up.", { n: dates.free_left, total: dates.free_per_season, topped: dates.pack_left })
            : t("{n} of {total} free this week.", { n: dates.free_left, total: dates.free_per_season })}{" "}
          {t("Free {units} come back", { units })} <WeeklyTime weekday={1} />.
        </p>
      </section>
      {checkout === "success" && (
        <p className="notice">
          {t("Thanks! Your {units} are added as soon as Stripe confirms the payment, usually within a few seconds. Refresh if they aren't here yet.", { units })}
        </p>
      )}
      {keep && <KeepCard t={t} google={googleConfigured()} back="/shop" units={units} />}
      {!open && <p className="notice">{t("Purchases open soon. Everything else on Botchelor is free.")}</p>}

      <ul className="money-tiles">
        {tiles.map((item) => {
          const itemOpen = paymentLinkFromEnv(env, item.sku) !== null;
          const words = itemWords(item, t);
          return (
            <li key={item.sku} className="card money-tile shop-item" data-shop-sku={item.sku}>
              {/* On the show, a pack's places, one per date it buys (app/PackVenues.tsx); After Dark's tokens stay plain. */}
              {unit === "date" && item.kind === "episode_pack" && <PackVenues dates={item.episodes} />}
              <Price amount={formatPrice(item.price_cents)} per={t("once")} />
              <strong className="money-tile-name">{words.name}</strong>
              {/* A pack's name already says what it is ("5 more dates"); the bigger pack gets its one word. */}
              {item.kind !== "episode_pack" && <span className="badge">{t(KIND_LABELS[item.kind])}</span>}
              {item.sku === PACK_15.sku && <span className="badge">{t("Best value")}</span>}
              <p className="money-tile-what muted">{words.description}</p>
              {owned.includes(item.sku) && <p className="notice">{t(OWNED_NOTES[item.kind])}</p>}
              <div className="money-tile-act">
                {signInToBuy ? (
                  <SignInToBuy sku={item.sku} label={t("Buy {name} · {price}", { name: words.name, price: formatPrice(item.price_cents) })} google={googleConfigured()} quiet={item !== lead} />
                ) : (
                  <BuyButton
                    sku={item.sku}
                    label={priceLabelFromEnv(env, t("Buy {name} for {price}", { name: words.name, price: formatPrice(item.price_cents) }), item.sku)}
                    disabled={!itemOpen}
                    place="shop"
                    quiet={item !== lead}
                  />
                )}
              </div>
            </li>
          );
        })}
        {ownedOffSale.map((item) => (
          <li key={item.sku} className="card money-tile shop-item is-owned">
            <p className="money-price is-owned">
              <Icon name="check" /> {t("Yours")}
            </p>
            <strong className={item.kind === "frame" ? `money-tile-name ${frameClass(item.sku)}` : "money-tile-name"}>{itemWords(item, t).name}</strong>
            <span className="badge">{t(KIND_LABELS[item.kind])}</span>
            <p className="notice">{t(OWNED_NOTES[item.kind])}</p>
          </li>
        ))}
      </ul>

      {signInToBuy && <p className="muted small">{t("Buying needs an account, so what you buy follows you to any device.")}</p>}
      {buysAsGuest && (
        <p className="muted small">
          {t("No account needed: what you buy works in this browser at once, and making an account afterwards keeps it on any device.")}{" "}
          {fillNodes(t("Have an account? {link}."), { link: <Link href={signInHref("/shop")}>{t("Sign in first")}</Link> })}
        </p>
      )}
      {/* What else there is, said once and quietly: neither is the page's button. */}
      {planLine && (
        <p className="shop-also muted" data-shop-plan="companion">
          {t("Talk with any companion as much as you like:")}{" "}
          <Link href="/companion/plan" data-track="shop-companion-plan">
            {t("the {plan}", { plan: PLANS.companion.name })}
          </Link>
          , {plan.amount}
          {plan.per && ` ${plan.per === "a month" ? t("a month") : plan.per}`}. {planOnSale ? t("Cancel any time.") : t("Not on sale yet.")}
        </p>
      )}
      {/* The film of a date (lib/bought-films.ts) is bought on the date's own page; here it's only said. */}
      {unit === "date" && (filmsOnSale(env) || owned.includes(EPISODE_FILM.sku)) && (
        <p className="shop-also muted" data-shop-films>
          {t("Keep a date you loved: on an aired date's page, buy it as a film for {price}.", { price: formatPrice(EPISODE_FILM.price_cents) })}{" "}
          <Link href="/films" data-track="shop-films">
            {t("Your films")}
          </Link>
        </p>
      )}
      {unit === "date" && !planLine && (
        // Not for sale: a $0 demand test for a plan (docs/ideas.md's parked table). It says so. Not beside the Companion
        // Plan (the 2026-11-28 simulation: two subscriptions read as one confusing choice).
        <div className="shop-also shop-plus" data-shop-plus>
          <PlusInterest place="shop" newsletter={newsletterOpen()} compact />
        </div>
      )}
      <p className="muted small">{t("Nothing here changes points, picks, badges or rank, and points can't be bought.")}</p>
      {/* The small print, folded (2026-10-31 UX audit, A9). */}
      <details className="ux-fold shop-small-print">
        <summary>{t("How paying works")}</summary>
        <p className="muted">
          {fillNodes(t("You pay on Stripe's own page (a Stripe Payment Link); we never see your card. Purchases belong to your account, so your {units} follow you to any device you sign in on. Keep your Stripe receipt. Refunds within 14 days, see the {terms}.", { units }), { terms: <Link href="/terms">{t("terms")}</Link> })}
        </p>
        {buysAsGuest && <p className="muted">{t("Bought with no account, your {units} stay with this browser until you make one.", { units })}</p>}
        <p className="muted">
          {t("Topped-up {units} also make a 4-second intro clip for a character of yours: one {unit} each, plus about $0.20 on your own Google key (Veo). A clip Google can't make gives the {unit} back.", { units, unit: unitWord })}
        </p>
      </details>
    </article>
  );
}
