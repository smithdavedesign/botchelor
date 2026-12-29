import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { breakable } from "@/app/breakable";
import { OpenChat } from "@/app/companion/TalkButton";
import { fillNodes } from "@/app/fillNodes";
import JsonLd from "@/app/JsonLd";
import { bringOn } from "@/lib/bring";
import { chemistryResultHref } from "@/lib/chemistry-test";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { openSentence } from "@/lib/i18n/words";
import { shortName } from "@/lib/names";
import { OC_NAME_KIND_LABELS, OC_NAME_KINDS, readKind } from "@/lib/oc-names";
import { OC_QUESTIONS_PATH } from "@/lib/oc-questions";
import {
  createFromOc,
  RANDOM_OC_GENRE_INFO,
  RANDOM_OC_GENRES,
  RANDOM_OC_MAX_BATCH,
  RANDOM_OC_PATH,
  randomOcHref,
  randomOcs,
  readGenre,
  readOcBatch,
  roleLine,
  tellOc,
} from "@/lib/random-oc";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import { TOOLS_PATH } from "@/lib/tools";
import MoreTools from "../MoreTools";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const { lang, t } = await urlMetaT();

  const metadata = pageMetadata({
    title: t("Random OC generator: a whole character in one click · Botchelor"),
    description: t("A free random OC generator: a name, age, role, three traits, what they want in love, a dealbreaker and a secret. Fantasy, modern, sci-fi, gothic or cozy."),
    path: RANDOM_OC_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });

  // Another genre, kind or batch is the same tool: one page in search, the rest followed but not indexed.
  if (sp.genre !== undefined || sp.kind !== undefined || sp.batch !== undefined) metadata.robots = { index: false, follow: true };

  return metadata;
}

/** Starting from a random character: a few lines of help under the characters, for people (and for search). */
const TIPS = [
  msg("Keep one thing and change the rest. A random character is a prompt, not a contract: the secret or the quirk is usually the part worth keeping."),
  msg("Ask why. Why would a hedge witch name every houseplant? The answer is their backstory."),
  msg("Put the want and the dealbreaker against each other. A character who wants someone braver but can't stand show-offs already has a story."),
  msg("Give them someone to meet. A character comes alive next to another one: send yours on a date and see what they do."),
];

/**
 * The random OC generator (lib/random-oc.ts): genre and kind as links (no form, so it works without JavaScript and every
 * page is an address), six whole characters, and "Six more" on the next batch. Each can text you as it stands
 * (app/api/characters/bring/random-oc), go into the builder (the one-sentence box on /create), or have its chemistry with
 * the next one on the page read (the OC chemistry test).
 */
export default async function RandomOcGeneratorPage({ searchParams }: Props) {
  const sp = await searchParams;
  const genre = readGenre(sp.genre);
  const kind = readKind(sp.kind);
  const batch = readOcBatch(sp.batch);
  const ocs = randomOcs({ genre, kind, batch });
  const next = (batch % RANDOM_OC_MAX_BATCH) + 1;
  const words = await pageWords();
  const { t, to } = words;
  const texts = bringOn();

  // A wide page (docs/brand.md, Layout): six whole characters three across need the room; in the 46rem reading column
  // "Make this character" wrapped and the sheet's values ran one word a line (visual audit 2026-11-20).
  return (
    <div className="page-wide random-oc-page">
      <section className="card names-tool random-oc-tool">
        <p className="kicker">
          <Link href={to(TOOLS_PATH)}>{t("Free OC tools")}</Link>
        </p>
        <h1>{breakable(t("Random OC generator"))}</h1>
        <p className="lede">
          {t("A whole original character in one click: a name, an age, who they are, three traits, what they want in love, what they can't stand and a secret. Six at a time, as many times as you like.")}
        </p>
        <nav className="names-pick" aria-label={t("Genre")}>
          <span>{t("Genre")}</span>
          <Link href={to(randomOcHref(null, kind))} aria-current={genre === null ? "page" : undefined}>
            {t("Mixed")}
          </Link>
          {RANDOM_OC_GENRES.map((g) => (
            <Link key={g} href={to(randomOcHref(g, kind))} aria-current={genre === g ? "page" : undefined}>
              {t(RANDOM_OC_GENRE_INFO[g].label)}
            </Link>
          ))}
        </nav>
        <nav className="names-pick" aria-label={t("Kind of character")}>
          <span>{t("Names")}</span>
          {OC_NAME_KINDS.map((k) => (
            <Link key={k} href={to(randomOcHref(genre, k))} aria-current={kind === k ? "page" : undefined}>
              {t(OC_NAME_KIND_LABELS[k])}
            </Link>
          ))}
        </nav>
        {genre && <p className="muted small">{t("{label}: {world}.", { label: t(RANDOM_OC_GENRE_INFO[genre].label), world: t(RANDOM_OC_GENRE_INFO[genre].world) })}</p>}

        <ul className="random-oc-list" data-ocs={ocs.length}>
          {ocs.map((oc, i) => {
            const partner = ocs[(i + 1) % ocs.length];
            const told = tellOc(oc, words);

            return (
              // Dealt in one after another, like a hand of cards (app/globals.css .random-oc, the motion kit).
              <li key={oc.name} className="random-oc" style={{ "--i": i } as CSSProperties}>
                <p className="muted small random-oc-meta">
                  {t(RANDOM_OC_GENRE_INFO[oc.genre].label)} · {told.pronouns} · {told.age}
                </p>
                <h2 className="random-oc-name">{told.name}</h2>
                <p>{t("{line}.", { line: openSentence(roleLine(told, words)) })}</p>
                <ul className="random-oc-traits" aria-label={t("Traits")}>
                  {oc.traits.map((trait, at) => (
                    <li key={trait}>{told.traits[at]}</li>
                  ))}
                </ul>
                <dl className="random-oc-sheet">
                  <dt>{t("Wants")}</dt>
                  <dd>{told.want}</dd>
                  <dt>{t("Can't stand")}</dt>
                  <dd>{told.dealbreaker}</dd>
                  <dt>{t("Secret")}</dt>
                  <dd>{openSentence(told.secret)}</dd>
                </dl>
                <div className="random-oc-actions">
                  {/* Outlined: six of them to a page, so the page's one filled button is Six more (2026-11-22). */}
                  {texts && (
                    <OpenChat
                      path="/api/characters/bring/random-oc"
                      body={{ genre, kind, batch, n: i }}
                      back={to(randomOcHref(genre, kind, batch))}
                      name={shortName(oc.name)}
                      label={t("Have them text me")}
                      track="random-oc-text"
                    />
                  )}
                  {/* nofollow: the builder drafts from the sentence as it opens, so a crawler has no reason to go there. */}
                  <Link className={texts ? "small" : "button secondary"} href={to(createFromOc(oc, words))} rel="nofollow" data-track="random-oc-make">
                    {t("Make this character")}
                  </Link>
                  {partner && partner !== oc && (
                    <Link className="small" href={to(chemistryResultHref(told, tellOc(partner, words), words.locale))} rel="nofollow" data-track="random-oc-chemistry">
                      {t("Their chemistry with {name} →", { name: shortName(partner.name) })}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <Link className="button" href={to(randomOcHref(genre, kind, next))} rel="nofollow" data-track="random-oc-more">
          {t("Six more characters")}
        </Link>
        <p className="muted small">
          {t("Free, no sign-up, no AI: the characters come from hand-written lists, and the same page always shows the same ones, so you can send someone the link.")}
          {texts && <> {t("When one texts you, AI writes their side, and only you see the chat. You need to be 18 or older.")}</>}
        </p>
      </section>

      <section className="card">
        <h2>{t("Making a random character your own")}</h2>
        <ul className="names-tips">
          {TIPS.map((tip) => (
            <li key={tip}>{t(tip)}</li>
          ))}
        </ul>
        <p className="muted small">
          {fillNodes(t("Got one you like? {link} to find out who they really are."), { link: <Link href={to(OC_QUESTIONS_PATH)}>{t("Ask them some questions")}</Link> })}
        </p>
      </section>

      <section className="card names-cta">
        <h2>{t("Found your character? Give them a love life")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Make yours, and they go on a date written by AI that nobody can steer, not even you, then text you how it went. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={RANDOM_OC_PATH} words={words} />
      </section>

      {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
      <JsonLd data={toolJsonLd(RANDOM_OC_PATH, words)} />
    </div>
  );
}
