import type { Metadata } from "next";
import Link from "next/link";
import { fillNodes } from "@/app/fillNodes";
import ShareLink from "@/app/ShareLink";
import MoreTools from "../MoreTools";
import JsonLd from "@/app/JsonLd";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import { pageMetadata, toolJsonLd } from "@/lib/seo";
import { nextQuestion, OC_QUESTION_THEMES, OC_QUESTIONS, OC_QUESTIONS_PATH, ocQuestionHref, readQuestion } from "@/lib/oc-questions";
import { TOOLS_PATH } from "@/lib/tool-paths";

const count = OC_QUESTIONS.length;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const asked = readQuestion((await searchParams).q);
  const { lang, t } = await urlMetaT();

  const metadata = pageMetadata({
    title: asked
      ? t("\"{question}\" · Questions to ask your OC · Botchelor", { question: t(asked.text) })
      : t("{count} questions to ask your OC: OC questions by theme · Botchelor", { count }),
    // What a search result shows, in full (lib/seo.ts DESCRIPTION_MAX); the share cards name every theme.
    description: asked
      ? t("A question to ask your original character, from {count} questions to ask your oc on Botchelor.", { count })
      : t("{count} questions to ask your original character, by theme: their past, quirks, love life, friends and rivals, the deep end. Or one at random. No sign-up.", { count }),
    share: {
      title: t("{count} questions to ask your OC", { count }),
      description: t(
        "{count} questions to ask your original character, by theme: the basics, their past, quirks, love life and dating, friends and rivals, the deep end, and quick fun ones. Or get one at random. Free, no sign-up.",
        { count },
      ),
    },
    path: OC_QUESTIONS_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
    lang,
    locale: lang,
  });

  // One question picked out is the same page: shared, followed, not indexed.
  if (asked) metadata.robots = { index: false, follow: true };

  return metadata;
}

/**
 * Questions to ask an original character (lib/oc-questions.ts): every question by theme, each with its own anchor,
 * and "ask me one" stepping through them at an address anyone can share. Ends on the love-life questions the show
 * answers by itself.
 */
export default async function OcQuestionsPage({ searchParams }: Props) {
  const asked = readQuestion((await searchParams).q);
  const next = nextQuestion(asked);
  const words = await pageWords();
  const { t, to } = words;

  return (
    <>
      <section className="card questions-tool tool-top">
        <p className="kicker">
          <Link href={to(TOOLS_PATH)}>{t("Free OC tools")}</Link>
        </p>
        <h1>{t("{count} questions to ask your OC", { count })}</h1>
        <p className="lede">
          {t("From what they drink in the morning to what they think love is.")}
        </p>
        <div id="ask" className="questions-ask" aria-live="polite">
          {asked ? (
            <>
              <p className="muted small">{t(asked.theme.title)}</p>
              <p className="questions-asked">{t(asked.text)}</p>
              <ShareLink path={to(ocQuestionHref(asked).replace(/#ask$/, ""))} label={t("Link to this question")} />
            </>
          ) : (
            <p>{t("Not sure where to start? Get one question at a time.")}</p>
          )}
          <Link className="button" href={to(ocQuestionHref(next))} rel="nofollow">
            {asked ? t("Ask me another") : t("Ask me a question")}
          </Link>
        </div>
        <nav className="questions-toc" aria-label={t("Themes")}>
          {OC_QUESTION_THEMES.map((theme) => (
            <a key={theme.id} href={`#${theme.id}`}>
              {t(theme.title)}
            </a>
          ))}
        </nav>
        <p className="muted small">{t("Answer them in your notes, use them for an ask-the-OC post, or take one as a writing prompt.")}</p>
      </section>

      {OC_QUESTION_THEMES.map((theme) => (
        <section key={theme.id} className="card" aria-labelledby={theme.id}>
          <h2 id={theme.id}>{t(theme.title)}</h2>
          <p className="muted">{t(theme.blurb)}</p>
          <ol className="questions-list">
            {theme.questions.map((text, i) => (
              <li key={text} id={`${theme.id}-${i + 1}`}>
                {t(text)}
              </li>
            ))}
          </ol>
          {theme.id === "love" && (
            <p className="questions-love-note">
              {fillNodes(
                t("Want to see the answers instead of writing them? On Botchelor your character goes on real blind dates, written by AI and steered by nobody, and texts you how it went. {link}."),
                { link: <Link href={to("/create")}>{t("Make your character")}</Link> },
              )}
            </p>
          )}
        </section>
      ))}

      <section className="card questions-cta">
        <h2>{t("Answered them all? Send them on a date")}</h2>
        <p>
          {t("Botchelor is a blind-date show for original characters. The answers you've written become how they act on a date nobody can steer, not even you, while friends guess how it ends. Free to start, no sign-up.")}
        </p>
        <Link className="button" href={to("/create")}>
          {t("Make your character")}
        </Link>
        <MoreTools current={OC_QUESTIONS_PATH} words={words} />
        {/* The tool as a free web app under the tools hub, for search (lib/seo.ts toolJsonLd). */}
        <JsonLd data={toolJsonLd(OC_QUESTIONS_PATH, words)} />
      </section>
    </>
  );
}
