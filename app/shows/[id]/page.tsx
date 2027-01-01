import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import CastChat from "@/app/CastChat";
import JsonLd from "@/app/JsonLd";
import ShowTabs from "@/app/ShowTabs";
import RecouplingCard from "@/app/watch/RecouplingCard";
import { BOT_ISLAND, BOT_ISLAND_ID, showSwitchedOn } from "@/lib/bot-island-config";
import { latestShowChat } from "@/lib/cast-chat";
import { getDb } from "@/lib/db";
import { userIdFromCookieStore } from "@/lib/http";
import { getT } from "@/lib/i18n/server";
import { recouplingBoard } from "@/lib/recoupling";
import { recouplingNightDays, seasonFormat, SEASON_FORMAT_SLUGS, type SeasonFormatSlug } from "@/lib/season-format";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { shortName } from "@/lib/names";
import { shared } from "@/lib/shared-cache";
import { villaRoomPath } from "@/lib/town-room";
import { sharedReunionLink } from "@/lib/shared-reunion";
import { soft } from "@/lib/soft";
import { showDay, showLastDay, showRows } from "@/lib/show-rows";
import { liveShowRun } from "@/lib/show-run";
import { storyLines } from "@/lib/show-story";
import { getShow, showSeasons } from "@/lib/show-seasons";
import ReunionLine from "@/app/shows/ReunionLine";
import { showPosterCard } from "@/app/shows/show-poster";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const isSlug = (s: string | null): s is SeasonFormatSlug => s !== null && (SEASON_FORMAT_SLUGS as readonly string[]).includes(s);

/** A second show, while its switch is on (lib/bot-island-config.ts): off, it isn't on the site. A failed read is none. */
async function liveShow(id: string) {
  const show = await getShow(await getDb(), id).catch(() => null);
  return show && showSwitchedOn(show.id) ? show : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const show = await liveShow(id);
  // No such show: the not-found page's title and robots, as the page itself turns it away (app/not-found.tsx).
  if (!show) notFound();
  const t = await getT();
  // Its poster as the link preview (app/shows/show-poster.tsx), at an address naming the phase, so a kept preview is
  // asked for again at the premiere. Same shared read as the page's own.
  const row = await shared("watch:show-rows", async () => showRows(await getDb())).then(
    (rows) => rows.find((r) => r.id === show.id) ?? null,
    () => null,
  );
  return pageMetadata({
    title: t("{title}: the show, its seasons and its cast", { title: show.title }),
    description: t("{title} is a blind-date show for original characters: every season it has run, the format of each, and who is on the cast now.", { title: show.title }),
    path: `/shows/${show.id}`,
    image: showPosterCard(show.id, row?.state ?? "past"),
  });
}

/**
 * Another show's own page (docs/shows-plan.md steps 2 and 4): what it is, its season on now or coming up, the cast,
 * and every season it has run. Botchelor's own is /shows/botchelor (a folder of its own, so it never lands here).
 */
export default async function ShowPage({ params }: Props) {
  const { id } = await params;
  const show = await liveShow(id);
  if (!show) notFound();
  const db = await getDb();
  const t = await getT();
  const viewerId = userIdFromCookieStore(await cookies());
  const [seasons, rows, chat, recoupling, reunion] = await Promise.all([
    shared(`show:${show.id}:seasons`, () => showSeasons(db, show.id, { numbered: true })).catch(() => []),
    shared("watch:show-rows", () => showRows(db)).catch(() => []),
    // The cast's own group chat about what aired on this show (lib/cast-chat.ts), when a recent one was written.
    shared(`show:${show.id}:chat`, () => latestShowChat(db, show.id)).catch(soft("show page: cast chat", null)),
    // Its recoupling night, when its format has them: the countdown, this viewer's vote, and the last night's room.
    liveShowRun(db, show.id)
      .then((run) => (run ? recouplingBoard(db, viewerId, new Date(), run) : null))
      .catch(soft("show page: recoupling", null)),
    // The shared reunion with Botchelor's cast (lib/shared-reunion.ts), when it is this show's.
    sharedReunionLink(db)
      .then((r) => (r?.show_id === show.id ? r : null))
      .catch(soft("show page: reunion", null)),
  ]);
  const row = rows.find((r) => r.id === show.id) ?? null;
  const now = Date.now();
  const span = (s: { starts_at: string; ends_at: string }) => t("{from} to {to}", { from: showDay(s.starts_at), to: showLastDay(s.ends_at) });
  const format = (f: string | null) => (isSlug(f) ? seasonFormat(f) : null);
  const def = format(seasons.find((s) => Date.parse(s.ends_at) > now)?.format ?? seasons[seasons.length - 1]?.format ?? null);
  // Before the premiere: the day it opens and its first recoupling night (weekly formats), so "Coming up" has a date.
  const firstNight = row ? recouplingNightDays(seasonFormat(row.format), new Date(row.season.starts_at), { start: new Date(row.season.starts_at), end: new Date(row.season.ends_at) })[0] : undefined;
  // The interruption (the format playbook's move 2): Bot Island's crossover walks in halfway. Teased by when, never by
  // who, until the day: the name is the reveal.
  const crossover = show.id === BOT_ISLAND_ID && row && BOT_ISLAND.bombshell && now < BOT_ISLAND.bombshell.joins.getTime() ? BOT_ISLAND.bombshell.joins.toISOString() : null;
  // The villa's room in the town, while the season on this page is the one that is running.
  const villaRoom = show.id === BOT_ISLAND_ID && row?.state === "now" ? villaRoomPath(new Date(now)) : null;
  return (
    <article className="shows-page show-page page-wide">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Botchelor", path: "/" },
            { name: "Shows", path: "/shows" },
            { name: show.title, path: `/shows/${show.id}` },
          ]),
        ]}
      />
      <ShowTabs active="/shows" t={t} />
      <p className="kicker">
        <Link href="/shows">{t("Shows")}</Link> · {row?.state === "now" ? t("On now") : row ? t("Coming up") : t("Ended")}
      </p>
      <h1>
        {def && <span aria-hidden="true">{def.emoji} </span>}
        {show.title}
      </h1>
      {def && <p className="lede muted">{t(def.pitch)}</p>}
      <ReunionLine link={reunion} t={t} />

      {row && (
        <section className="card show-on-air" aria-labelledby="show-now">
          <p className="kicker">
            {row.state === "now" ? t("On now") : t("Coming up")} · {span(row.season)}
          </p>
          <h2 id="show-now">{t("Season {n}", { n: row.season.number ?? 1 })}</h2>
          {row.story && storyLines(row.story, t).previously && <p className="muted">{storyLines(row.story, t).previously}</p>}
          {row.story && <p>{storyLines(row.story, t).tonight}</p>}
          {row.state === "next" && (
            <p>
              {firstNight
                ? t("The villa opens {day}. The first recoupling is {night}.", { day: showDay(row.season.starts_at), night: showDay(`${firstNight}T00:00:00Z`) })
                : t("It opens {day}.", { day: showDay(row.season.starts_at) })}
            </p>
          )}
          {crossover && <p className="show-crossover">{t("On {day}, somebody from Botchelor's December season walks into the villa.", { day: showDay(crossover) })}</p>}
          <p className="cta-row">
            {row.room && (
              <Link className="button" href={row.room} data-track="show-latest-date">
                {t("Watch the latest date")}
              </Link>
            )}
            <Link className={row.room ? "button-ghost" : "button"} href="/watch" data-track="show-watch">
              {t("Watch")}
            </Link>
            {/* While Bot Island runs, its villa is a room in the town (lib/town-room.ts): the islanders are standing in it. */}
            {villaRoom && (
              <Link className="button-ghost" href={villaRoom} data-track="show-villa-room">
                {t("Walk into the villa")}
              </Link>
            )}
          </p>
        </section>
      )}

      {recoupling && <RecouplingCard board={recoupling} now={now} show={show.id} />}

      {row && row.cast.length > 0 && (
        <section aria-labelledby="show-cast">
          <h2 id="show-cast" className="section">
            {t("The cast")}
          </h2>
          <ul className="season-faces show-cast-faces" aria-label={t("The cast")}>
            {row.cast.map((c) => (
              <li key={c.id}>
                <Link href={`/characters/${c.id}`} title={c.name} data-track="show-cast">
                  <Avatar seed={c.id} name={c.name} hue={c.hue} portraitSrc={c.portrait} size={56} decorative />
                  <span className="show-cast-name">{shortName(c.name) || c.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {chat && <CastChat chat={chat} show={show.title} t={t} />}

      {seasons.length > 0 && (
        <section aria-labelledby="show-seasons">
          <h2 id="show-seasons" className="section">
            {t("Seasons")}
          </h2>
          <ul className="show-seasons-list">
            {seasons.map((s) => {
              const f = format(s.format);
              const state = Date.parse(s.starts_at) > now ? "next" : Date.parse(s.ends_at) > now ? "now" : "past";
              return (
                <li key={s.id} className="card">
                  <strong>
                    {t("Season {n}", { n: s.number ?? 1 })} · {span(s)}
                  </strong>
                  {state === "now" && <span className="chip">{t("On now")}</span>}
                  {state === "next" && <span className="chip">{t("Coming up")}</span>}
                  {f && <p className="muted small">{t(f.pitch)}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </article>
  );
}
