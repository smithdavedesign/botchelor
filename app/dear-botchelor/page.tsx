import type { Metadata } from "next";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { fillNodes } from "@/app/fillNodes";
import { ADVICE_PATH, ADVICE_QUESTION_MAX, ADVICE_QUESTION_MIN, adviceChairOf, publishedAdvice } from "@/lib/advice";
import { getDb } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { getMetaT, getT } from "@/lib/i18n/server";
import { shortName } from "@/lib/names";
import { pageMetadata } from "@/lib/seo";
import { soft } from "@/lib/soft";
import AdviceForm from "./AdviceForm";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const by = (await searchParams).by;
  return {
    ...pageMetadata({
      title: t("Dear Botchelor: dating advice from the cast"),
      description: t("Send a real dating dilemma. Three of the cast answer it, each their own way: the kind one, the blunt one and the funny one. You pick the best take. Free."),
      path: ADVICE_PATH,
    }),
    // One character's answers are this page filtered: followed, never indexed.
    ...(by ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * Dear Botchelor (lib/advice.ts): the questions that are up, and the box to send one. `?by=<house character>` keeps
 * the ones that character answered and asks for them by name (the Advice door on their page).
 */
export default async function DearBotchelorPage({ searchParams }: Props) {
  const t = await getT();
  const raw = (await searchParams).by;
  const named = typeof raw === "string" && adviceChairOf(raw) ? HOUSE_CHARACTERS.find((c) => c.id === raw) : undefined;
  const questions = await getDb()
    .then((db) => publishedAdvice(db, { by: named?.id ?? null }))
    .catch(soft("dear botchelor: list", []));
  const first = named ? shortName(named.name) || named.name : null;
  return (
    <>
      <section className="card ship-tool advice-page">
        <p className="kicker">{named ? <Link href={ADVICE_PATH}>{t("Dear Botchelor")}</Link> : t("Dear Botchelor")}</p>
        <h1>{named ? t("Advice from {name}", { name: named.name }) : t("Dating advice from the cast")}</h1>
        <p className="lede">
          {t("Send a real dating dilemma. Three of the cast answer it, each their own way: the kind one, the blunt one and the funny one. You pick the best take.")}
        </p>
      </section>

      <section className="card" aria-labelledby="advice-answered">
        <h2 id="advice-answered">{first ? t("What {name} said", { name: first }) : t("Answered")}</h2>
        {questions.length === 0 ? (
          <p className="muted">{first ? t("Nothing from {name} yet. Ask them something below.", { name: first }) : t("Nothing yet. Be the first to ask.")}</p>
        ) : (
          <ul className="advice-list">
            {questions.map((q) => (
              <li key={q.id}>
                <Link href={`${ADVICE_PATH}/${q.slug}`} className="advice-list-q" data-track="advice-open">
                  {`“${q.question}”`}
                </Link>
                <span className="advice-list-faces">
                  {q.takes.map((x) => (
                    <Avatar key={x.who} seed={x.who} name={x.name} hue={x.hue} house round size={36} decorative />
                  ))}
                  <span className="muted small">{q.takes.map((x) => x.first).join(", ")}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" id="ask">
        <h2>{first ? t("Ask {name}", { name: first }) : t("Ask the cast")}</h2>
        <AdviceForm min={ADVICE_QUESTION_MIN} max={ADVICE_QUESTION_MAX} askFor={named && first ? { id: named.id, name: first } : null} />
        <p className="muted small">
          {fillNodes(t("A person reads every question and a few each week are answered. If yours is picked, it's published here without your name. We keep the words and nothing about who sent them. {privacy}."), {
            privacy: <Link href="/privacy">{t("Privacy")}</Link>,
          })}
        </p>
        <p className="muted small">
          {fillNodes(t("The cast are fictional characters, played by AI. Their takes are opinions for fun, not counselling. If things are serious, {help}."), {
            help: <Link href="/safety">{t("real help is here")}</Link>,
          })}
        </p>
      </section>
    </>
  );
}
