import type { Metadata } from "next";
import Link from "next/link";
import { breakable } from "@/app/breakable";
import { fillNodes } from "@/app/fillNodes";
import JsonLd from "@/app/JsonLd";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { EXAMPLE, EXAMPLE_SIZE, exampleInWords, examplePicture } from "@/lib/relationship-chart/example";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import { CHEMISTRY_RESULT_PATH, RELATIONSHIP_CHART_PATH } from "@/lib/tool-paths";
import MoreTools from "../MoreTools";
import styles from "./chart.module.css";
import ChartMaker from "./ChartMaker";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await urlMetaT();

  return pageMetadata({
    title: t("Relationship chart maker for your characters · Botchelor"),
    description: t("Make a relationship chart for your original characters: names, faces, and how each one feels about the other. Free, on your phone, no sign-up."),
    share: { title: t("Relationship chart maker for your characters") },
    path: RELATIONSHIP_CHART_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });
}

const HOW = [
  { lead: msg("Type over the names."), text: msg("Press a name, type, then Enter, and the next one is up. A face takes a picture.") },
  { lead: msg("Say how each feels about the other."), text: msg("Press one face, then another. What Mira feels about Rafe and what Rafe feels about Mira are two arrows, each with its own words, or one line when they feel the same.") },
  { lead: msg("Save the picture, or send the link."), text: msg("The picture is tall and sharp, light or dark, ready to post. The link opens the same chart for whoever you send it to, and what they change is their own copy.") },
];

const GOOD_FOR = [
  msg("Keeping a big cast straight while you write."),
  msg("Seeing whose love goes one way, who nobody trusts, and who has no feelings yet."),
  msg("Showing your readers or your roleplay group who's who at a glance."),
];

/**
 * The relationship chart maker: a page for people searching "relationship chart maker", 相関図 or 관계도 for characters
 * of their own. The chart itself is the browser's (ChartMaker.tsx); what's written around it comes with the page.
 */
export default async function RelationshipChartPage() {
  const words = await pageWords();
  const { t, locale, to } = words;

  return (
    <div className="page-wide">
      {/* A ship page has one address, read in the reader's language (lib/tool-paths.ts). */}
      <ChartMaker leads={{ ship: "/ship", test: to(CHEMISTRY_RESULT_PATH), create: to("/create") }}>
        <header>
          <h1>{breakable(t("Relationship chart maker"))}</h1>
          <p className="lede">{t("Who feels what about whom. Every name, face and arrow is yours to change.")}</p>
          <noscript>
            <p>{t("The chart is drawn in your browser, so it needs JavaScript.")}</p>
          </noscript>
        </header>
      </ChartMaker>

      <div className={styles.read}>
        <section className="card">
          <h2>{t("How it works")}</h2>
          <ol className="ship-how-list">
            {HOW.map(({ lead, text }) => (
              <li key={lead}>
                <strong>{t(lead)}</strong> {t(text)}
              </li>
            ))}
          </ol>
        </section>

        <section className={`card ${styles.goodFor}`}>
          <figure className={styles.example}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a static public asset, drawn by the maker and committed */}
            <img src={examplePicture(locale)} alt={exampleInWords(t(EXAMPLE.list))} {...EXAMPLE_SIZE} loading="lazy" decoding="async" />
            <figcaption className="muted small">{t("A finished chart: {name}", { name: t(EXAMPLE.name) })}</figcaption>
          </figure>
          <h2>{t("What a relationship chart is good for")}</h2>
          <ul className="ship-how-list">
            {GOOD_FOR.map((use) => (
              <li key={use}>{t(use)}</li>
            ))}
          </ul>
          <p>{t("It's made for fictional people: your own characters, a fan fiction's cast, a roleplay group's.")}</p>
        </section>

        <section className="card">
          <h2>{t("Your characters stay with you")}</h2>
          <p>{t("Names, feelings and pictures are kept in this browser and nowhere else. A link carries the chart after its #, a part your browser never sends to us, and no picture: whoever opens it sees initials.")}</p>
        </section>

        <section className="card">
          <h2>{t("From a list, or from an assistant")}</h2>
          <p>{t("Under the chart you can paste a list, one feeling to a line. An AI assistant can write it for you: ask for your story's relationships in this form, or for a Mermaid graph.")}</p>
          <pre className={styles.sample}>{t("Mira -> Rafe: has a crush on\nRafe -> Mira: thinks they're friends\nMira <-> Dex: rivals\nJo")}</pre>
          <p>
            {fillNodes(t("The same lines make a link: after the {hash}, with {semicolon} between them and {underscore} for a space. {title} adds a title."), {
              // i18n-ok: signs in an address
              hash: <code>#</code>,
              // i18n-ok: signs in an address
              semicolon: <code>;</code>,
              // i18n-ok: signs in an address
              underscore: <code>_</code>,
              // i18n-ok: signs in an address
              title: <code>&amp;t=</code>,
            })}
          </p>
          <pre className={styles.sample}>{`botchelor.com${RELATIONSHIP_CHART_PATH}#Mira->Rafe:_loves;Mira<->Dex:_rivals&t=My_cast`}</pre>
        </section>

        <section className="card ship-cta">
          <h2>{t("Got an OC? Send them on a blind date")}</h2>
          <p>
            {t("Botchelor is a blind-date show for original characters. Build yours, and they go on a date written by AI that nobody can steer, not even you, while friends guess how it ends. Free to start, no sign-up.")}
          </p>
          <Link className="button" href={to("/create")}>
            {t("Make your character")}
          </Link>
          <MoreTools current={RELATIONSHIP_CHART_PATH} words={words} />
          {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
          <JsonLd data={toolJsonLd(RELATIONSHIP_CHART_PATH, words)} />
        </section>
      </div>
    </div>
  );
}
