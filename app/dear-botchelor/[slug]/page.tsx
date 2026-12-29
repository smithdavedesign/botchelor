import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import { ADVICE_PATH, adviceBySlug, adviceCardPath, adviceTakeHref, adviceTextHref, leadingTake } from "@/lib/advice";
import { getDb } from "@/lib/db";
import { userIdFromCookieStore } from "@/lib/http";
import { getMetaT, getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import AdviceTakes from "../AdviceTakes";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const takeOf = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { slug } = await params;
  const q = await adviceBySlug(await getDb(), slug);
  if (!q) return { robots: { index: false, follow: true } };
  const named = takeOf((await searchParams).take);
  const lead = leadingTake(q, named);
  const title = t("“{question}” Three of the cast answer", { question: q.question.length > 70 ? `${q.question.slice(0, 67).trimEnd()}…` : q.question });
  return {
    ...pageMetadata({
      title,
      description: t("{names} each give their take on a real dating dilemma. Pick the best one, or send your own.", { names: q.takes.map((x) => x.first).join(", ") }),
      path: `${ADVICE_PATH}/${q.slug}`,
      image: { url: adviceCardPath(q.slug, lead.who), width: 1200, height: 630, alt: title },
    }),
    // A take's own link is this page with one take in front: followed, never indexed (one page in search).
    ...(named ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * One Dear Botchelor question (lib/advice.ts): the dilemma, the three takes with a vote each, and the way on from a
 * take you liked: text whoever gave it.
 */
export default async function AdviceQuestionPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const q = await adviceBySlug(await getDb(), slug, userIdFromCookieStore(await cookies()));
  if (!q) notFound();
  const t = await getT();
  const named = takeOf((await searchParams).take);
  // The take a shared link names goes first; otherwise the chairs keep their order.
  const takes = [...q.takes].sort((a, b) => Number(b.who === named) - Number(a.who === named));
  return (
    <>
      <section className="card ship-tool advice-question">
        <p className="kicker">
          <Link href={ADVICE_PATH}>{t("Dear Botchelor")}</Link>
        </p>
        <h1 className="advice-question-words">{`“${q.question}”`}</h1>
        <p className="muted small">{q.from === "crew" ? t("Asked by the crew, to get the column started.") : t("Sent in by a viewer.")}</p>
      </section>

      <AdviceTakes
        slug={q.slug}
        question={q.question}
        myPick={q.my_pick}
        lead={named}
        takes={takes.map((x) => ({
          who: x.who,
          name: x.name,
          first: x.first,
          archetype: t(x.archetype),
          chair: x.chair,
          text: x.text,
          votes: x.votes,
          textHref: adviceTextHref(x.who),
          shareHref: adviceTakeHref(q.slug, x.who),
          face: <Avatar seed={x.who} name={x.name} hue={x.hue} house size={72} decorative />,
        }))}
      />

      <section className="card">
        <p className="cta-row">
          <Link className="button" href={`${ADVICE_PATH}#ask`} data-track="advice-ask-yours">
            {t("Ask the cast your own")}
          </Link>
          <Link className="button secondary" href={ADVICE_PATH} data-track="advice-more">
            {t("More questions")}
          </Link>
        </p>
        <p className="muted small">
          {t("The cast are fictional characters, played by AI. Their takes are opinions for fun, not counselling.")}
        </p>
      </section>
    </>
  );
}
