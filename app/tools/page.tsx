import type { Metadata } from "next";
import Link from "next/link";
import { breakable } from "@/app/breakable";
import { fillNodes } from "@/app/fillNodes";
import JsonLd from "@/app/JsonLd";
import ToolPreview from "./ToolPreview";
import { OC_NAME_STYLE_INFO, OC_NAME_STYLES, OC_NAMES_PATH, ocNamesHref } from "@/lib/oc-names";
import { OC_QUESTION_THEMES, OC_QUESTIONS_PATH } from "@/lib/oc-questions";
import { PLACE_NAMES_PATH, PLACE_STYLE_INFO, PLACE_STYLES, placeNamesHref } from "@/lib/place-names";
import { TROPE_MOOD_INFO, TROPE_MOODS, TROPES_PATH, tropesHref } from "@/lib/relationship-tropes";
import { CAI_TRADEMARK } from "@/lib/cai-guide";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { withLabel, type PageWords } from "@/lib/i18n/words";
import { CAI_EXPORT_TOOL_PATH } from "@/lib/import-paths";
import { breadcrumbJsonLd, itemListJsonLd, pageMetadata } from "@/lib/seo";
import { RANDOM_OC_GENRE_INFO, RANDOM_OC_GENRES, randomOcHref } from "@/lib/random-oc";
import { RANDOM_OC_TOOL_PATH, SHIP_TOOL_PATH, TOOLS_PATH, toolsFor } from "@/lib/tools";

const LIST_NAME = msg("Free tools for original characters");

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await urlMetaT();

  return pageMetadata({
    title: t("Free OC tools: names, ships and chemistry · Botchelor"),
    description: t("Free tools for original characters: random OCs, names, places, questions, ship names, tropes, relationship charts, compatibility test. No sign-up, no AI."),
    path: TOOLS_PATH,
    // Its own card beside it (app/tools/opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });
}

/** What each tool's card adds under its line: the generator's genres, the name generator's style pages, the question themes, a ship to try. */
function Extras({ path, words: { t, locale, to } }: { path: string; words: PageWords }) {
  if (path === RANDOM_OC_TOOL_PATH) {
    return (
      <nav className="tools-links" aria-label={t("Genres")}>
        {RANDOM_OC_GENRES.map((g) => (
          <Link key={g} href={to(randomOcHref(g))}>
            {withLabel(locale, t("{label} characters"), t(RANDOM_OC_GENRE_INFO[g].label))}
          </Link>
        ))}
      </nav>
    );
  }

  if (path === OC_NAMES_PATH) {
    return (
      <nav className="tools-links" aria-label={t("Name styles")}>
        {OC_NAME_STYLES.map((s) => (
          <Link key={s} href={to(ocNamesHref(s))}>
            {withLabel(locale, t("{label} names"), t(OC_NAME_STYLE_INFO[s].label))}
          </Link>
        ))}
      </nav>
    );
  }

  if (path === PLACE_NAMES_PATH) {
    return (
      <>
        {locale !== DEFAULT_LOCALE && <p className="muted small">{t("Its places are in English.")}</p>}
        <nav className="tools-links" aria-label={t("Place styles")}>
          {PLACE_STYLES.map((s) => (
            <Link key={s} href={to(placeNamesHref(s))}>
              {withLabel(locale, t("{label} places"), t(PLACE_STYLE_INFO[s].label))}
            </Link>
          ))}
        </nav>
      </>
    );
  }

  if (path === TROPES_PATH) {
    return (
      <nav className="tools-links" aria-label={t("Trope moods")}>
        {TROPE_MOODS.map((m) => (
          <Link key={m} href={to(tropesHref(m))}>
            {withLabel(locale, t("{label} tropes"), t(TROPE_MOOD_INFO[m].label))}
          </Link>
        ))}
      </nav>
    );
  }

  if (path === OC_QUESTIONS_PATH) {
    return (
      <nav className="tools-links" aria-label={t("Question themes")}>
        {OC_QUESTION_THEMES.map((theme) => (
          <Link key={theme.id} href={to(`${OC_QUESTIONS_PATH}#${theme.id}`)}>
            {t(theme.title)}
          </Link>
        ))}
      </nav>
    );
  }

  if (path === SHIP_TOOL_PATH) {
    return (
      <p className="muted small">
        {fillNodes(t("Try {pair}."), {
          // i18n-ok: two names
          pair: <Link href="/ship/juniper/dex">Juniper × Dex</Link>,
        })}
      </p>
    );
  }

  return null;
}

/**
 * The free tools for original characters in one place (lib/tools.ts), for search: a landing for "free OC tools", and
 * the page every footer links, so each tool is a link away from every page on the site. Each tool's card leads to its
 * own landings (the name styles, the question themes). It ends one click from /create.
 */
export default async function ToolsPage() {
  const words = await pageWords();
  const { t, locale, to } = words;
  const tools = toolsFor(locale);

  return (
    <>
      <section className="card tools-hub tool-top">
        <p className="kicker">{t("Free, no sign-up, no AI")}</p>
        <h1>{t(LIST_NAME)}</h1>
        {/* All of them inside a phone's first screen: under two paragraphs of introduction not one tool was in sight (2026-12-29). */}
        <nav className="jump-row" aria-label={t("All the free OC tools")}>
          {tools.map((tool) => (
            <Link key={tool.path} className="chip" href={to(tool.path)}>
              {t(tool.short)}
            </Link>
          ))}
        </nav>
      </section>

      {tools.map((tool) => (
        <section key={tool.path} className="card tools-item rise-in" aria-labelledby={`tool-${tool.path.split("/").pop()}`}>
          {/* What the tool makes, from its own output (app/tools/ToolPreview.tsx). */}
          <ToolPreview path={tool.path} words={words} />
          <h2 id={`tool-${tool.path.split("/").pop()}`}>
            <Link href={to(tool.path)}>{breakable(t(tool.name))}</Link>
          </h2>
          <p>{t(tool.blurb, tool.vars)}</p>
          <Extras path={tool.path} words={words} />
        </section>
      ))}
      <p className="muted small">{t("None of them uses AI: the same names and answers go in, the same results come out, every time, on a link you can share.")}</p>

      {/* Not one of the tools above: it reads a person's own file, so there's no result to share and no link for one. */}
      <section className="card tools-item" aria-labelledby="tool-character-ai-export">
        <h2 id="tool-character-ai-export">
          <Link href={to(CAI_EXPORT_TOOL_PATH)}>{t("Open your Character.AI export")}</Link>
        </h2>
        <p>{t("Leaving Character.AI? Its data export is a locked ZIP. This opens it in your browser: read, search and save your chats. Nothing is uploaded.")}</p>
        <p className="muted small">{t(CAI_TRADEMARK)}</p>
      </section>

      <section className="card tools-cta">
        <h2>{t("Then send them on a date")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. Build yours, and they go on a date written by AI that nobody can steer, not even you, while friends guess how it ends. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <p className="muted small">
          <Link href={to("/characters")} data-track="tools-text-cast">
            {t("Or text someone from the show now →")}
          </Link>
        </p>
      </section>

      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Botchelor", path: to("/") },
            { name: t("Free OC tools"), path: to(TOOLS_PATH) },
          ]),
          itemListJsonLd(
            t(LIST_NAME),
            tools.map((tool) => ({ name: t(tool.name), path: to(tool.path) })),
          ),
        ]}
      />
    </>
  );
}
