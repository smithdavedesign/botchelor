import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { userIdFromCookieStore } from "@/lib/http";
import { getT, getMetaT } from "@/lib/i18n/server";
import { seasonIdFromSlug, seasonRef } from "@/lib/season-ref";
import { tellAllBoard } from "@/lib/tell-all";
import TellAll from "./TellAll";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

// Who is on the couch gives the ending away, so the metadata names nobody and the page isn't indexed.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const id = seasonIdFromSlug((await params).slug);
  if (!id) notFound();
  return { title: t("The Suitors Tell All, {label} · Botchelor", { label: seasonRef(id).label }), description: t("The suitors who went home answer the audience, after the final rose."), robots: { index: false, follow: true } };
}

/** The Suitors Tell All (lib/tell-all.ts): the vote on what each is asked, then their answers and the couple after the rose. */
export default async function TellAllPage({ params }: Props) {
  const id = seasonIdFromSlug((await params).slug);
  if (!id) notFound();
  const board = await tellAllBoard(await getDb(), id, userIdFromCookieStore(await cookies()));
  if (!board) notFound();
  const t = await getT();
  const s = seasonRef(id);
  return (
    <article className="tell-all">
      <p className="muted season-back">
        <Link href={s.path}>{t("← The season")}</Link>
      </p>
      <p className="kicker">{s.label}</p>
      <h1>{t("The Suitors Tell All")}</h1>
      <TellAll board={board} />
    </article>
  );
}
