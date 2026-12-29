import Link from "next/link";
import { breakable } from "@/app/breakable";
import { fillNodes } from "@/app/fillNodes";
import JsonLd from "@/app/JsonLd";
import type { PageWords } from "@/lib/i18n/words";
import {
  firstScene,
  shipHrefFor,
  TROPE_MOOD_INFO,
  TROPE_MOODS,
  TROPE_NAME_MAX,
  tropeFaq,
  TROPES_MAX_BATCH,
  TROPES_PATH,
  tropes,
  tropesHref,
  type TropeMood,
  type TropeNames,
} from "@/lib/relationship-tropes";
import { siteUrl } from "@/lib/site";
import { CHEMISTRY_TOOL_PATH, compatibilityHref, RANDOM_SHIP_TOOL_PATH, SHIP_TOOL_PATH } from "@/lib/tools";
import MoreTools from "../MoreTools";

/**
 * One page of tropes (lib/relationship-tropes.ts): moods as links and two optional names in a plain GET form (no
 * script, and every page is an address), six tropes each with how it goes and a first scene, and "Six more tropes" on
 * the next batch. The same shape as the place name generator's page (PlacesView). The FAQ's FAQPage data goes on the
 * main page only (`faqData`), so search sees the answers once.
 */
export default function TropesView({ mood, batch, names, words, faqData = false }: { mood: TropeMood | null; batch: number; names: TropeNames; words: PageWords; faqData?: boolean }) {
  const { t, to } = words;
  const shown = tropes({ mood, batch });
  const info = mood ? TROPE_MOOD_INFO[mood] : null;
  const next = (batch % TROPES_MAX_BATCH) + 1;
  const ship = shipHrefFor(names);
  const named = Boolean(names.typedA || names.typedB);
  const faq = tropeFaq(words);

  return (
    <>
      <section className="card names-tool">
        <p className="kicker">{mood ? <Link href={to(tropesHref(null, 1, names))}>{t("Relationship trope generator")}</Link> : t("A free tool for shippers and writers")}</p>
        <h1>{breakable(info ? t(info.title) : t("Relationship trope generator"))}</h1>
        <p className="lede">
          {info
            ? t(info.blurb)
            : t("Romance tropes for your ship, six at a time: sweet, slow burn, angsty, funny or flirty, each with a first scene. Put two names in and the scenes are about them.")}
        </p>
        <nav className="names-pick" aria-label={t("Mood")}>
          <span>{t("Mood")}</span>
          <Link href={to(tropesHref(null, 1, names))} aria-current={mood === null ? "page" : undefined}>
            {t("Mixed")}
          </Link>
          {TROPE_MOODS.map((m) => (
            <Link key={m} href={to(tropesHref(m, 1, names))} aria-current={mood === m ? "page" : undefined}>
              {t(TROPE_MOOD_INFO[m].label)}
            </Link>
          ))}
        </nav>
        <form action={to(tropesHref(mood))} method="get" className="ship-form trope-names">
          <label>
            {t("First character (optional)")}
            <input type="text" name="a" maxLength={TROPE_NAME_MAX} autoComplete="off" spellCheck={false} placeholder={t("e.g. Juniper")} defaultValue={names.typedA} />
          </label>
          <span className="ship-x" aria-hidden="true">
            ×
          </span>
          <label>
            {t("Second character (optional)")}
            <input type="text" name="b" maxLength={TROPE_NAME_MAX} autoComplete="off" spellCheck={false} placeholder={t("e.g. Dex")} defaultValue={names.typedB} />
          </label>
          {batch !== 1 && <input type="hidden" name="batch" value={batch} />}
          <button type="submit" className="secondary">
            {t("Put them in the scenes")}
          </button>
        </form>
        <ul className="names-list trope-list" data-tropes={shown.length}>
          {shown.map((tr) => (
            <li key={tr.id}>
              <strong>{t(tr.name)}</strong>
              <span className="muted small">{t(TROPE_MOOD_INFO[tr.mood].label)}</span>
              <span>{t(tr.how)}</span>
              <span className="small trope-scene">
                <em>{t("First scene:")}</em> {firstScene(tr, names, t)}
              </span>
              {ship && (
                <Link className="small" href={to(ship)} rel="nofollow">
                  {t("Ship name for them →")}
                </Link>
              )}
            </li>
          ))}
        </ul>
        <Link className="button secondary" href={to(tropesHref(mood, next, names))} rel="nofollow">
          {t("Six more tropes")}
        </Link>
        <p className="muted small">
          {t("Free, no sign-up, no AI: the tropes are hand-written, and the same page always shows the same ones, so you can send someone the link.")}{" "}
          {named && t("The names live only in the link.")}
        </p>
      </section>

      <section className="card">
        <h2>{t("Then make it a ship")}</h2>
        <p>
          {fillNodes(t("Name the pair with the {ship}, let the {random} pick a pair for you, or see whether they'd last with the {test}."), {
            ship: (
              <Link href={to(ship ?? SHIP_TOOL_PATH)} rel={ship ? "nofollow" : undefined}>
                {t("ship name generator")}
              </Link>
            ),
            random: <Link href={to(RANDOM_SHIP_TOOL_PATH)}>{t("random ship generator")}</Link>,
            test: (
              <Link href={to(ship ? compatibilityHref(names.typedA, names.typedB) : CHEMISTRY_TOOL_PATH)} rel={ship ? "nofollow" : undefined}>
                {t("ship compatibility test")}
              </Link>
            ),
          })}
        </p>
      </section>

      <section className="card chem-faq">
        <h2>{t("Questions")}</h2>
        {faq.map(({ q, a }) => (
          <div key={q} className="chem-faq-item">
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
        {faqData && (
          <JsonLd
            data={{
              "@context": "https://schema.org",
              "@type": "FAQPage",
              url: `${siteUrl()}${to(TROPES_PATH)}`,
              mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
            }}
          />
        )}
      </section>

      <section className="card names-cta">
        <h2>{t("Got the trope? Send them on a date")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Build one, and they go on a date written by AI that nobody can steer, not even you, then text you how it went. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={TROPES_PATH} words={words} />
      </section>
    </>
  );
}
