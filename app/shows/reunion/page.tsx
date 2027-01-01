import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { userIdFromCookieStore } from "@/lib/http";
import { getMetaT, getT } from "@/lib/i18n/server";
import { REUNION_PATH, sharedReunionBoard } from "@/lib/shared-reunion";
import SharedReunion from "./SharedReunion";

export const dynamic = "force-dynamic";

// No early check in a layout here, so the metadata is a 404 exactly where the page is (tests/not-found-metadata.test.ts).
export async function generateMetadata(): Promise<Metadata> {
  const board = await sharedReunionBoard(await getDb(), null);
  if (!board) notFound();
  const t = await getMetaT();
  return {
    title: t("The Reunion: Botchelor meets {show} · Botchelor", { show: board.show.title }),
    description: t("One night, two casts: everyone from Botchelor sits across from someone from {show}, and the audience picks what each pair is asked.", { show: board.show.title }),
    alternates: { canonical: REUNION_PATH },
    // A night's page, linked from the shows while it matters: followed, not indexed.
    robots: { index: false, follow: true },
  };
}

/**
 * The shared reunion (lib/shared-reunion.ts; the Heartsease world PRD, phase 3): Botchelor's cast across from another
 * show's, the vote on what each pair is asked, then what the two of them said. Who sits says nothing about either show,
 * and no answer says how one ended. The answers are the show's own words, in English like its scenes.
 */
export default async function SharedReunionPage() {
  const board = await sharedReunionBoard(await getDb(), userIdFromCookieStore(await cookies()));
  if (!board) notFound();
  const t = await getT();
  return (
    <article className="tell-all shared-reunion">
      <p className="muted season-back">
        <Link href={board.show.path}>← {board.show.title}</Link>
      </p>
      <p className="kicker">{t("Heartsease-on-Sea")}</p>
      <h1>{t("The Reunion")}</h1>
      <p className="lede">{t("One night on the pier, two casts. Everyone from Botchelor sits across from someone from {show}.", { show: board.show.title })}</p>
      <SharedReunion board={board} />
    </article>
  );
}
