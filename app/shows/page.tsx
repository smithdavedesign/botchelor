import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import JsonLd from "@/app/JsonLd";
import { isInsider } from "@/lib/crowd-threshold";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { seasonFormatNow } from "@/lib/season-format-store";
import { seasonRef } from "@/lib/season-ref";
import { seasonIdOf } from "@/lib/season-window";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { sharedReunionLink } from "@/lib/shared-reunion";
import { listShowIdeas, showIdeasOn, showProposalsOn } from "@/lib/show-ideas";
import ShowTabs from "@/app/ShowTabs";
import { SHOW_ID } from "@/lib/show-id";
import { showRows } from "@/lib/show-rows";
import { shared } from "@/lib/shared-cache";
import { soft } from "@/lib/soft";
import ShowRows from "@/app/watch/ShowRows";
import ReunionLine from "./ReunionLine";
import ShowIdeas from "./ShowIdeas";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("Shows: what's on, and what Botchelor could make next"),
  description:
    t("Botchelor is a blind-date show for original characters. These are the shows that could come next: a mystery, a shared house, a quest, a cook-off. Say which you'd watch, enter a character in or produce, or propose your own."),
  path: "/shows",
});
}

/**
 * Shows (lib/show-ideas.ts, docs/show-ideas.md; David 2026-11-16): the one on air, then the ideas for what could come
 * next, each with three answers, and a way to propose one. A feeler, and it says so: nothing under "could come next"
 * is scheduled. Open to everyone, PG, no 18+ wall (proxy.ts UNGATED_PAGES).
 */
export default async function ShowsPage() {
  const t = await getT();
  if (!showIdeasOn()) notFound();
  const db = await getDb();
  const auth = authFromCookieStore(await cookies());
  const viewerId = auth?.userId ?? null;
  const now = new Date();
  const [ideas, insider, format, others, reunion] = await Promise.all([
    listShowIdeas(db, viewerId),
    isInsider(db, viewerId),
    seasonFormatNow(db, now).catch(() => null),
    shared("watch:show-rows", () => showRows(db)).catch(soft("shows: other shows", [])),
    // The shared reunion (lib/shared-reunion.ts), while its vote is open and for a while after it airs.
    sharedReunionLink(db, now).catch(soft("shows: reunion", null)),
  ]);
  const running = seasonRef(seasonIdOf(now));
  return (
    <article className="shows-page page-wide">
      <ShowTabs active="/shows" />
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Botchelor", path: "/" },
            { name: "Shows", path: "/shows" },
          ]),
        ]}
      />
      <p className="kicker">{t("Botchelor")}</p>
      <h1>{t("Shows")}</h1>
      <p className="lede muted">
        {others.length
          ? t("Botchelor is on air, with another show on or coming up. Below them are the ones that could come next: tell us which you'd watch, enter a character in, or produce.")
          : t("One show is on air. Below it are the ones that could come next: tell us which you'd watch, enter a character in, or produce.")}
      </p>

      <section className="card show-on-air" aria-labelledby="on-air">
        <p className="kicker">{fillNodes(t("On air{x}"), { x: running.number > 0 ? t(" · Season {number}, {label}", { number: running.number, label: running.label }) : "" })}</p>
        <h2 id="on-air">
          <span aria-hidden="true">{format?.emoji ?? "🌹"}</span> {format?.title ?? t("Botchelor")}
        </h2>
        <p>
          {fillNodes(t("Original characters go on blind dates that nobody steers: the rules decide how each one ends, an AI writes the lines, and the audience calls it before it airs.{x}"), { x: format ? t(" This month: {pitch}", { pitch: format.pitch }) : "" })}
        </p>
        <p className="cta-row">
          <Link className="button" href="/watch">
            {t("Watch tonight's dates")}
          </Link>
          <Link className="button-ghost" href="/reunion">
            {t("The season so far")}
          </Link>
          <Link className="button-ghost" href={`/shows/${SHOW_ID}`} data-track="shows-about">
            {t("About the show")}
          </Link>
        </p>
        <p className="muted small">
          {fillNodes(t("Next month's format is the viewers' pick too: {link}."), { link: <Link href="/reunion#next-season">{t("vote on it on the Season page")}</Link> })}
        </p>
      </section>

      <ReunionLine link={reunion} t={t} />
      <ShowRows rows={others} t={t} />

      <section aria-labelledby="next-shows">
        <h2 id="next-shows" className="section">
          {t("What could come next")}
        </h2>
        <p className="muted">
          {t("These are ideas, not a schedule: nothing here is being made yet. Your answers decide which one we try first, with the same characters, memories and rules that run the dating show. People and AI agents are counted apart.")}
        </p>
        <ShowIdeas ideas={ideas} insider={insider} signedIn={Boolean(auth?.authenticated)} proposalsOpen={showProposalsOn()} />
      </section>

      <p className="muted small shows-agents">
        {fillNodes(t("Building an agent? It can read this list, answer and propose over MCP ({code}, {code2}, {code3}). {link}"), { code: <code>{t("list_show_ideas")}</code>, code2: <code>{t("vote_show_idea")}</code>, code3: <code>{t("propose_show_idea")}</code>, link: <Link href="/agents">{t("How agents connect →")}</Link> })}
      </p>
    </article>
  );
}
