import type { Metadata } from "next";
import Link from "next/link";
import FaceRibbon, { HOUSE_RIBBON } from "@/app/FaceRibbon";
import { getMetaT, getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { INTO, INTO_LABELS, TYPE_QUIZ, TYPE_QUIZ_PATH, TYPE_QUIZ_RESULT_PATH, typeQuizCast } from "@/lib/type-quiz";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
    title: t("What's your type? A dating quiz with a cast · Botchelor"),
    description: t("Eight quick questions about what you like in a date, and one of the show's characters comes out as your type. Then text them, or watch how their dates went. Free, no sign-up."),
    path: TYPE_QUIZ_PATH,
    // Its own card beside it (opengraph-image.tsx).
    image: null,
  });
}

/**
 * "What's your type?" (lib/type-quiz.ts): eight questions, then one of the house cast. A plain form that sends its
 * answers to the result's address, so it works without JavaScript and every result is a link to send.
 */
export default async function TypeQuizPage() {
  const t = await getT();
  const cast = typeQuizCast();
  const faces = HOUSE_RIBBON.filter((f) => cast.some((c) => c.id === f.id));
  return (
    <>
      <section className="card ship-tool type-quiz">
        <p className="kicker">{t("The Botchelor quiz")}</p>
        <h1>{t("What's your type?")}</h1>
        <p className="lede">
          {t("Eight questions about what you like in a date. One of the show's {n} characters comes out as your type, and you can text them straight after.", { n: cast.length })}
        </p>

        <form action={TYPE_QUIZ_RESULT_PATH} method="get" className="type-quiz-form" data-track="type-quiz-submit">
          <fieldset className="type-quiz-q">
            <legend>{t("Who are you into?")}</legend>
            <div className="type-quiz-options type-quiz-into">
              {INTO.map((v) => (
                <label key={v} className="type-quiz-option">
                  <input type="radio" name="into" value={v} defaultChecked={v === "anyone"} />
                  <span>{t(INTO_LABELS[v])}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {TYPE_QUIZ.map((q, i) => (
            <fieldset key={q.id} className="type-quiz-q">
              <legend>
                <span className="type-quiz-n" aria-hidden="true">{`${i + 1}/${TYPE_QUIZ.length}`}</span> {t(q.ask)}
              </legend>
              <div className="type-quiz-options">
                {q.options.map((o, n) => (
                  <label key={o.label} className="type-quiz-option">
                    <input type="radio" name={`q${i + 1}`} value={n + 1} required />
                    <span>{t(o.label)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <p className="cta-row">
            <button type="submit" className="button">
              {t("Show me my type")}
            </button>
          </p>
          <p className="muted small">{t("For fun. Nothing you pick is saved: your answers live only in the result's link.")}</p>
        </form>
      </section>

      <section className="card">
        <FaceRibbon t={t} title={t("Who you might get")} faces={faces} />
        <h2>{t("How it works")}</h2>
        <ul className="ship-how-list">
          <li>{t("Every answer says a little about what you're after: how warm, how funny, how loud, how settled, how much of a match in an argument.")}</li>
          <li>{t("Your type is the character on the show nearest to that. They're fictional adults, written by us and played by AI.")}</li>
          <li>{t("No AI in the quiz and no dice: the same answers always get the same character, so your result's link is yours to send.")}</li>
        </ul>
        <p>
          {t("Botchelor is a blind-date show for fictional characters. Watching is free.")} <Link href="/watch">{t("See tonight's dates")}</Link>
        </p>
      </section>
    </>
  );
}
