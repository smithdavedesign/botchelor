import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Avatar from "@/app/Avatar";
import ShareButton from "@/app/ShareButton";
import { castIn } from "@/lib/cast-words";
import { getLocale, getMetaLocale, getMetaT, getT } from "@/lib/i18n/server";
import { midSentence, rowIn } from "@/lib/i18n/words";
import { shortName } from "@/lib/names";
import { pageMetadata } from "@/lib/seo";
import { readTypeAnswers, TYPE_QUIZ_PATH, typeQuizCardPath, typeQuizResultHref, typeQuizTextHref, typeResult } from "@/lib/type-quiz";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const answers = readTypeAnswers(await searchParams);
  if (!answers) return { robots: { index: false, follow: true } };
  const { match } = typeResult(answers);
  const title = t("My type is {name}. What's yours?", { name: match.name });
  return {
    ...pageMetadata({
      title,
      description: t("{name}, {archetype}, came out of eight questions about what I like in a date. Take the quiz and see who you get.", { name: match.name, archetype: midSentence(await getMetaLocale(), t(match.archetype)) }),
      path: TYPE_QUIZ_PATH,
      image: { url: typeQuizCardPath(match.id), width: 1200, height: 630, alt: title },
    }),
    // A result is the quiz's page with answers in its address: followed, never indexed (one page in search).
    robots: { index: false, follow: true },
  };
}

/**
 * A quiz result (lib/type-quiz.ts): who the answers point at, why, and the three ways on from here: text them, watch
 * their dates, send the result to a friend. Only what their public page shows: never a dealbreaker.
 */
export default async function TypeQuizResultPage({ searchParams }: Props) {
  const answers = readTypeAnswers(await searchParams);
  if (!answers) redirect(TYPE_QUIZ_PATH);
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const { match, score, runnerUp, because } = typeResult(answers);
  const first = shortName(match.name) || match.name;
  const here = typeQuizResultHref(answers);
  const profile = castIn(t, match);
  return (
    <>
      <section className="card ship-tool type-quiz-result" data-match={match.id}>
        <p className="kicker">
          <Link href={TYPE_QUIZ_PATH}>{t("What's your type?")}</Link>
        </p>
        <div className="type-quiz-match">
          <Avatar seed={match.id} name={match.name} hue={match.hue} house size={144} eager />
          <div>
            <p className="muted small type-quiz-is">{t("Your type is")}</p>
            <h1>{match.name}</h1>
            <p className="type-quiz-archetype">{rowIn(locale, [t(match.archetype), String(match.age)])}</p>
          </div>
        </div>
        <div className="chem-score chem-second_date" data-score={score}>
          <p className="chem-score-num">
            <strong>{score}</strong>
            <span>{t("/100 your type")}</span>
          </p>
          <meter min={0} max={100} low={60} high={75} optimum={100} value={score} aria-label={t("How close a match")} />
        </div>
        <p>{profile.bio}</p>
        <ul className="random-oc-traits" aria-label={t("Traits")}>
          {profile.traits.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="small">{t("Wants: {want}", { want: profile.want })}</p>

        <p className="cta-row type-quiz-actions">
          <Link className="button" href={typeQuizTextHref(match.id)} rel="nofollow" data-track="type-quiz-text">
            {t("Text {name}", { name: first })}
          </Link>
          <Link className="button secondary" href={`/characters/${match.id}#dates`} data-track="type-quiz-dates">
            {t("Watch {name}'s dates", { name: first })}
          </Link>
        </p>
        <p className="type-quiz-share">
          <ShareButton track="share-type-quiz" path={here} title={t("My type is {name}. What's yours?", { name: match.name })} label={`🔗 ${t("Send your result")}`} />
          <Link href={TYPE_QUIZ_PATH} className="button-ghost small" data-track="type-quiz-again">
            {t("Take the quiz")}
          </Link>
        </p>
      </section>

      <section className="card">
        <h2>{t("Why {name}", { name: first })}</h2>
        <ul className="type-quiz-because">
          {because.map((b) => (
            <li key={b.ask}>
              <span className="muted">{t(b.ask)}</span> <strong>{t(b.label)}</strong>
            </li>
          ))}
        </ul>
        {runnerUp && (
          <p>
            {t("A close second:")} <Link href={`/characters/${runnerUp.id}`}>{runnerUp.name}</Link>
            {`, ${midSentence(await getLocale(), t(runnerUp.archetype))}.`}
          </p>
        )}
        <p className="muted small">
          {t("For fun: read from your eight answers and what's on their public page. They're fictional adults, played by AI. On the show, the date engine decides every ending.")}
        </p>
      </section>
    </>
  );
}
