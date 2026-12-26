import Link from "next/link";
import Avatar from "@/app/Avatar";
import Icon from "@/app/Icon";
import { NotInStoreApp } from "@/app/StoreApp";
import { afterDarkHref } from "@/lib/after-dark-host";
import { COMPANION_TRIAL_DAYS } from "@/lib/companion-shared";
import { showSetPath } from "@/lib/show-sets";
import { stripSrc, type StripPicture } from "@/lib/studio-strip";
import { english, type T } from "@/lib/i18n/translate";

type Face = { id: string; name: string; hue: number | null; portrait: string | null };

/**
 * Home's three ways in (the 2026-11-28 showcase pass, item 5), under How it works: what the site is, as the three things
 * you can do on it, each with what it costs said on its face. Watch is free (the show, the funnel); Text a character is
 * the Companion (the paid product, Dave 2026-11-28: "Companion = main paid product"); Make yours is the Studio, with
 * real Studio pictures when there are some (item 6). After Dark is a small door under them, 18+, never a card.
 */
export default function ThreeWays({
  door,
  t = english,
  companion,
  texter,
  cast,
  pictures,
}: {
  /** After Dark's small door (app/AfterDarkTeaser.tsx afterDarkDoor): only to a person, where it's offered. */
  door: boolean;
  t?: T;
  /** Whether companions are open, and the plan's price when it's on sale. */
  companion: { open: boolean; price: string | null };
  /** The cast member who'd text you (lib/companion-preview.ts), for the Text card's picture. */
  texter: Face | null;
  /** This season's faces, for the Studio card when there are no Studio pictures yet. */
  cast: readonly Face[];
  /** The best Studio pictures (lib/studio-strip.ts). */
  pictures: readonly StripPicture[];
}) {
  const fan = pictures.slice(0, 3);
  return (
    <section className="home-ways" aria-labelledby="home-ways-title" data-track-area="home-ways">
      <h2 id="home-ways-title">{t("Three ways in")}</h2>
      <ul className="home-ways-list">
        <li className="home-way is-watch">
          <Link className="home-way-link" href="/watch" data-track="ways-watch">
            <span className="home-way-art" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element -- a static public asset */}
              <img src={showSetPath("booth")} alt="" width={1024} height={576} loading="lazy" decoding="async" />
              <span className="home-way-play">
                <Icon name="play" />
              </span>
            </span>
            <span className="home-way-text">
              <span className="home-way-price is-free">{t("Free")}</span>
              <strong className="home-way-title">{t("Watch the show")}</strong>
              <span className="home-way-body">{t("A new blind date airs every night. Vote, call the ending, no account needed.")}</span>
              <span className="home-way-go">{t("Watch tonight's date")} →</span>
            </span>
          </Link>
        </li>
        {companion.open && (
          <li className="home-way is-text">
            <Link className="home-way-link" href="/companion" data-track="ways-text">
              <span className="home-way-art" aria-hidden="true">
                <span className="home-way-chat">
                  {texter && <Avatar seed={texter.id} name={texter.name} hue={texter.hue ?? 0} house portraitSrc={texter.portrait} size={40} decorative />}
                  <span className="home-way-bubbles">
                    <span className="home-way-bubble">{t("You're back. How was your day?")}</span>
                    <span className="home-way-bubble is-me">{t("Long. Tell me about your date first.")}</span>
                    <span className="home-way-bubble is-typing">
                      <i />
                      <i />
                      <i />
                    </span>
                  </span>
                </span>
              </span>
              <span className="home-way-text">
                <span className="home-way-price"><NotInStoreApp instead={t("Free to try")}>{companion.price
                    ? COMPANION_TRIAL_DAYS > 0
                      ? // The plan's free trial (2026-12-09 site audit, item 1: only /companion/plan said there was one).
                        t("Free to try · Plan: {n}-day free trial, then {price}", { n: COMPANION_TRIAL_DAYS, price: companion.price })
                      : t("Free to try · Plan {price}", { price: companion.price })
                    : t("Free to try")}</NotInStoreApp></span>
                <strong className="home-way-title">{t("Text a character")}</strong>
                <span className="home-way-body">{t("One to one with the cast. They remember you, and text you first if you let them.")}</span>
                <span className="home-way-go">{t("Text someone now")} →</span>
              </span>
            </Link>
          </li>
        )}
        <li className="home-way is-studio">
          <Link className="home-way-link" href="/studio" data-track="ways-studio">
            <span className={`home-way-art${fan.length ? " has-fan" : ""}`} aria-hidden="true">
              {fan.length >= 2 ? (
                <span className="home-way-fan">
                  {fan.map((p) => (
                    // eslint-disable-next-line @next/next/no-img-element -- a post's own picture, sized by its route
                    <img key={p.id} src={stripSrc(p.id)} alt="" loading="lazy" decoding="async" />
                  ))}
                </span>
              ) : (
                <span className="home-way-faces">
                  {cast.slice(0, 3).map((c) => (
                    <Avatar key={c.id} seed={c.id} name={c.name} hue={c.hue ?? 0} portraitSrc={c.portrait} size={88} decorative />
                  ))}
                </span>
              )}
            </span>
            <span className="home-way-text">
              <span className="home-way-price is-free">{t("Free to start")}</span>
              <strong className="home-way-title">{t("Make yours")}</strong>
              <span className="home-way-body">{t("Build a character in a minute, then shoot them in the Studio: new looks, new places, still them.")}</span>
              <span className="home-way-go">{t("Open the Studio")} →</span>
            </span>
          </Link>
        </li>
      </ul>
      {door && (
        <p className="home-ways-door">
          <a href={afterDarkHref("/after-dark")} rel="nofollow" data-track="ways-after-dark">
            <Icon name="moon" /> <strong>{/* i18n-ok: the product's name */}After Dark</strong> <span className="home-ways-18">18+</span> <span>{t("The private side of the season, for adults.")}</span> →
          </a>
        </p>
      )}
    </section>
  );
}
