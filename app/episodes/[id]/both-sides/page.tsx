import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import Avatar from "@/app/Avatar";
import ChatThread from "@/app/ChatThread";
import ShareButton from "@/app/ShareButton";
import { notFoundFirst } from "@/app/NotFoundBeforeLoading";
import { knownEpisodeOnce } from "@/app/known-once";
import { bothSidesOf, bothSidesOn, ownSides } from "@/lib/both-sides";
import { bothSidesImagePath, bothSidesPath, episodeFromBothSides, sharedBothSidesPath } from "@/lib/both-sides-shared";
import { getDb } from "@/lib/db";
import { getEpisodeView } from "@/lib/game";
import { userIdFromCookieStore } from "@/lib/http";
import { getMetaT, getT } from "@/lib/i18n/server";
import { shortName } from "@/lib/names";
import { dateNumberOf, endingLabel } from "@/lib/rules";
import SideKeep from "./SideKeep";

type Props = { params: Promise<{ id: string }> };

// Once per request: the metadata and the page both read it.
const load = cache(async (id: string) => {
  const db = await getDb();
  // What a logged-out spectator may see, whoever opens it: the page never says more than the aired date does.
  const episode = await getEpisodeView(db, id, null);

  return { episode, told: await bothSidesOf(db, episode) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { id } = await params;
  // An unknown id gets the not-found page's title and robots (app/NotFoundBeforeLoading.tsx notFoundFirst).
  await notFoundFirst(() => knownEpisodeOnce(id));
  const { episode, told } = await load(id);
  const lines = told?.sides.flatMap((s) => (s ? [`${shortName(s.name)}: “${s.line}”`] : [])) ?? [];

  if (!episode || !told || !lines.length) return { title: t("Both sides of the date · Botchelor"), robots: { index: false, follow: false } };
  const [a, b] = episode.characters;
  const title = t("{x} × {x2}: both sides of the date · Botchelor", { x: a.name, x2: b.name });
  const description = `${t("Same date. Two very different stories.")} ${lines.join(" ")}`;
  const image = { url: bothSidesImagePath(id, told.tag), width: 1200, height: 630, alt: description };

  return {
    title,
    description,
    // A share, not a page to find: the episode is the one search should have.
    alternates: { canonical: bothSidesPath(id) },
    robots: { index: false, follow: true },
    openGraph: { type: "website", siteName: "Botchelor", title, description, url: bothSidesPath(id), images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/**
 * Both sides of a date (lib/both-sides.ts): each of the two tells the aired date their own way, side by side, and the
 * date's real lines are one press away. Only a date that has aired for everyone has it: an unaired one goes to its
 * episode, a private or hidden one is a 404, and a date nobody has told yet goes to its episode too. An owner gets a
 * control under their own character's side to keep it back or show it again; nobody can hide the other side.
 */
export default async function BothSidesPage({ params }: Props) {
  const t = await getT();
  const { id } = await params;

  if (!bothSidesOn()) notFound();
  const { episode, told } = await load(id);

  if (!episode || episode.hidden || episode.visibility === "private") notFound();
  const back = `/episodes/${encodeURIComponent(id)}`;

  if (!episode.revealed || !told) redirect(back);
  const viewerId = userIdFromCookieStore(await cookies());
  const mine = await ownSides(await getDb(), id, viewerId);

  // Nothing to read, and nothing of theirs to bring back: the date itself is the page.
  if (!told.sides.some(Boolean) && !told.kept_back.some((kept, i) => kept && mine[i])) redirect(back);
  const [a, b] = episode.characters;
  const shown = told.sides.filter(Boolean).length;

  return (
    <>
      <article className="card both-sides" data-both-sides={shown}>
        <header className="both-sides-head">
          <p className="kicker">{t("Botchelor · both sides")}</p>
          <div className="report-pair" aria-hidden="true">
            <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={56} round />
            <span className="report-x">×</span>
            <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={56} round />
          </div>
          <h1>{t("{x} × {x2}: both sides of the date", { x: a.name, x2: b.name })}</h1>
          <p className="both-sides-lede">{t("They went on the same date. They don't tell it the same way.")}</p>
        </header>

        <div className="both-sides-pair">
          {episode.characters.map((c, i) => {
            const side = told.sides[i];
            const name = shortName(c.name);

            return (
              <section key={c.id} className="both-sides-side" data-side={side ? "told" : told.kept_back[i] ? "kept-back" : "untold"}>
                <h2>{t("{name}'s side", { name })}</h2>
                {side ? (
                  <blockquote>
                    <p>{side.text}</p>
                  </blockquote>
                ) : (
                  <p className="muted">{told.kept_back[i] ? t("{name} is keeping this one to themselves.", { name }) : t("{name} hasn't told this one yet.", { name })}</p>
                )}
                {mine[i] && (side || told.kept_back[i]) && <SideKeep episodeId={id} characterId={c.id} name={name} hidden={told.kept_back[i]} />}
              </section>
            );
          })}
        </div>

        {/* No script: a plain <details>, so the record is in the page for anyone (and anything) that reads it. */}
        <details className="both-sides-truth">
          <summary className="button">{t("What really happened")}</summary>
          <p className="muted small">{t("The date as it was said, line by line. Nobody gets to retell this part.")}</p>
          <ChatThread characters={episode.characters} turns={episode.transcript ?? []} />
          {episode.ending && (
            <p className="both-sides-ending">
              <span className="muted small">{t("How it ended")}</span> <strong>{t(endingLabel(episode.ending, dateNumberOf(episode)))}</strong>
            </p>
          )}
        </details>

        <p className="report-share">
          <Link className="button-ghost" href={episodeFromBothSides(id)} data-track="both-sides-watch">
            {t("Watch the date")}
          </Link>
          {shown > 0 && (
            <>
              <ShareButton path={sharedBothSidesPath(id)} title={t("{x} × {x2}: both sides of the date", { x: a.name, x2: b.name })} track="share-both-sides" label={t("🔗 Share both sides")} />
              <a className="button-ghost" href={bothSidesImagePath(id, told.tag)} download={`botchelor-both-sides-${id}.png`} data-track="both-sides-image">
                {t("Save the picture")}
              </a>
            </>
          )}
        </p>
        <p className="muted small">{t("An AI model wrote each side in that character's voice, from their own sheet and what was said on the date. Neither side saw the other's. The lines under “What really happened” are the record.")}</p>
      </article>

      <section className="card report-next">
        <Link className="button-ghost" href="/create" data-track="both-sides-create">
          {t("Send your own character on one")}
        </Link>
      </section>
    </>
  );
}
