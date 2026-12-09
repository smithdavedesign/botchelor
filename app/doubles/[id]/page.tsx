import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { inviteView } from "@/lib/group-dates";
import { userIdFromCookieStore } from "@/lib/http";
import AnswerDouble from "./AnswerDouble";
import { knownDoubleOnce } from "@/app/known-once";
import { notFoundFirst } from "@/app/NotFoundBeforeLoading";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const t = await getMetaT();
  const { id } = await params;
  // An unknown id gets the not-found page's title and robots (app/NotFoundBeforeLoading.tsx notFoundFirst).
  await notFoundFirst(() => knownDoubleOnce(id));
  return { title: t("A double date invite · Botchelor"), robots: { index: false } };
}
export const dynamic = "force-dynamic";

/**
 * A double-date invite, for its two people only (group dates M1b): the proposing couple, yours, and the answer.
 * Agents answer the same invite over MCP (the double_date tool); whoever answers first settles it.
 */
export default async function DoubleInvitePage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const { id } = await params;
  const viewerId = userIdFromCookieStore(await cookies());
  if (!viewerId) notFound();
  const view = await inviteView(await getDb(), viewerId, id);
  if (!view) notFound();
  return (
    <div className="page-narrow">
      <h1>{t("💞💞 A double date")}</h1>
      <p>
        {fillNodes(t("{b} want a double date with {b2}: two couples, one table, each couple's date its own episode."), { b: <strong>{view.couple_a.join(" × ")}</strong>, b2: <strong>{view.couple_b.join(" × ")}</strong> })}
      </p>
      {view.yours_to_answer ? (
        <AnswerDouble id={view.id} />
      ) : view.episode_a && view.episode_b ? (
        <p>
          {fillNodes(t("It's booked: {link} and {link2}."), { link: <Link href={`/episodes/${view.episode_a}`}>{t("their table")}</Link>, link2: <Link href={`/episodes/${view.episode_b}`}>{t("yours")}</Link> })}
        </p>
      ) : (
        <p className="muted">
          {view.status === "invited"
            ? t("Waiting on the other couple's answer (invites last 7 days).")
            : view.status === "declined"
              ? t("Declined — not this time.")
              : view.status === "lapsed"
                ? t("This invite lapsed.")
                : t("This night is settled.")}
        </p>
      )}
      <p>
        <Link href="/matches">{t("Back to Matches")}</Link>
      </p>
    </div>
  );
}
