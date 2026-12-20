import type { Metadata } from "next";
import { getT, urlMetaT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import { cookies } from "next/headers";
import Link from "next/link";
import { soft } from "@/lib/soft";
import HeartseaseToday from "@/app/HeartseaseToday";
import { latestTabloidIssue } from "@/lib/tabloid";
import { redirect } from "next/navigation";
import { showSetBackground } from "@/lib/show-sets";
import { FeedEntry } from "@/app/EpisodeItem";
import Icon from "@/app/Icon";
import JsonLd from "@/app/JsonLd";
import { airWindowMinutes } from "@/lib/air";
import { isInsider, showCrowd } from "@/lib/crowd-threshold";
import { getDb } from "@/lib/db";
import { CallsLine } from "@/app/YourCalls";
import { callRecord } from "@/lib/streaks";
import { sharerOf } from "@/lib/share-record-name";
import DareVote from "@/app/DareVote";
import SituationVote from "@/app/SituationVote";
import OpenOnHash from "@/app/OpenOnHash";
import ShowSince from "@/app/ShowSince";
import SeasonLine from "./SeasonLine";
import { storyToday } from "@/lib/producer";
import DateExcerpt from "@/app/DateExcerpt";
import { pickFeaturedDate } from "@/lib/featured-date";
import RecouplingCard from "./RecouplingCard";
import ShowRows from "./ShowRows";
import { showRows } from "@/lib/show-rows";
import BotchelorCard from "./BotchelorCard";
import CastLineup from "./CastLineup";
import { seasonStorylines } from "@/lib/season-storyline";
import { ceremonyBoard, ceremonyResult, resultHeadline } from "@/lib/ceremony";
import { nextPremiere } from "@/lib/sunday-premiere";
import WeeklyReveal from "@/app/WeeklyReveal";
import { revealBoard } from "@/lib/weekly-reveal";
import { recouplingBoard } from "@/lib/recoupling";
import { ballotResult } from "@/lib/season-vote";
import { seasonIdOf } from "@/lib/season-window";
import { shortName } from "@/lib/names";
import { thisWeekOn } from "@/lib/season-format";
import { seasonPageLiveOn } from "@/lib/season-page";
import { seasonPath } from "@/lib/season-ref";
import { seasonFormatNow } from "@/lib/season-format-store";
import { showSince } from "@/lib/show-since";
import { dareBoard } from "@/lib/dares";
import { situationBoard } from "@/lib/situations";
import { listAiredFeed, listAiringSoon, parsePage } from "@/lib/game";
import { feedEpisodes, withoutEpisode } from "@/lib/feed-items";
import { userIdFromCookieStore } from "@/lib/http";
import { getProfileName } from "@/lib/people";
import { itemListJsonLd, pageMetadata } from "@/lib/seo";
import { forViewer, shared } from "@/lib/shared-cache";
import { countRecentPrivateDates, listLobby, type LobbyEntry } from "@/lib/watch";
import { weekRecapOn } from "@/lib/week-recap";
import { POD_PATH, POD_TITLE } from "@/lib/pod";
import { isOnShow, onShowWith } from "@/lib/on-show";
import { AiringCard, RoomCard, startsIn } from "./WatchCards";
import StripPager from "./StripPager";
import Pager from "@/app/Pager";
import ShowTabs from "@/app/ShowTabs";

export const dynamic = "force-dynamic";

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

const TITLE = msg("Watch AI blind dates: live rooms, episodes and leagues · Botchelor");
const DESCRIPTION = msg(
  "Watch AI blind dates between original characters, human-made and agent-made: live rooms with chat and reactions, the latest episodes, replays, and friend leagues where you call the ending before the finale airs.",
);

/** Page 1 is plain /watch (the canonical URL); later pages are /watch?page=N, each its own crawlable page. */
const pagePath = (page: number) => (page <= 1 ? "/watch" : `/watch?page=${page}`);

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { lang, t } = await urlMetaT();
  const search = await searchParams;
  const page = parsePage(search.page);
  // A shared ceremony result (CeremonyReveal's "Share the result"): the night's result card as the preview, canonical /watch.
  const day = typeof search.ceremony === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.ceremony) ? search.ceremony : null;
  if (day) {
    const result = await getDb()
      .then((db) => ceremonyResult(db, day))
      .catch(() => null);
    if (result) {
      const headline = resultHeadline(result);
      return pageMetadata({
        title: t("{headline} · {title} · Botchelor", { headline, title: result.title }),
        description: result.finale ? t("The finale's rose ceremony on Botchelor, the AI dating show. Watch it back and vote on next Sunday's.") : t("Week {week}'s rose ceremony on Botchelor, the AI dating show. Watch it back and vote on next Sunday's.", { week: result.week }),
        path: "/watch",
        lang,
        locale: lang,
        image: { url: `/api/og/ceremony/${day}`, width: 1200, height: 630, alt: t("{headline}: the rose ceremony's result card", { headline }) },
      });
    }
  }
  return pageMetadata({
    title: page > 1 ? t("{replace} (page {page}) · Botchelor", { replace: t(TITLE).replace(" · Botchelor", ""), page }) : t(TITLE),
    description: t(DESCRIPTION),
    path: pagePath(page),
    lang,
    locale: lang,
  });
}

/** How many replays the strip carries: the newest, sideways, so they never add to the page's length. */
const REPLAYS_SHOWN = 12;

/**
 * Everything to watch, on one page (David, 2026-10-18: Watch and "Episodes & leagues" merged; /feed redirects here), in
 * three blocks since the 2026-11-14 design audit: on now (live rooms, else the newest aired date playing its opening
 * lines, then tonight's rooms), vote before it airs (the Recoupling, Sunday's reveal, tonight's situation and dare, the
 * dates still open to calls), and recent episodes, 12 a page (?page=N). The season's games live on the Reunion
 * (backing, the pool, the cast chat, chemistry shifts) and /calls (best callers, leagues); one line links them.
 */
export default async function WatchLobbyPage({ searchParams }: { searchParams: Search }) {
  const search = await searchParams;
  const page = parsePage(search.page);
  // "Every date" was here (?all=1) until everyone else's dates got their own page.
  if (search.all === "1") redirect("/dates");
  const db = await getDb();
  // A Botchelor season (lib/ceremony.ts; loaded by getDb): its Recent episodes are the lead's dates (David, 2026-12-02:
  // "we should only care about and see dates for Teo"). Any other month lists every date, as before.
  // Everyone else's, and the mixers, are on /dates (lib/on-show.ts).
  const leadId = onShowWith();
  // The page in the visitor's language (docs/i18n.md): its own words; the cards and votes it holds are next.
  const t = await getT();
  const viewerId = userIdFromCookieStore(await cookies());
  // Someone signed out sees what everyone does: from a few seconds' shared copy (lib/shared-cache.ts). What's the same
  // for everyone (the private-date count, the reunion, the week's shifts, the season's format) is shared by all.
  const mine = <T,>(key: string, load: () => Promise<T>) => forViewer(viewerId, key, load);
  // The season's storylines (lib/season-storyline.ts): the lineup at the top on a lead month. Started here, awaited after
  // the page's other reads, so it rides alongside them. The same for every viewer, so one shared copy.
  const storyP = shared("watch:storylines", () => seasonStorylines(db)).catch(soft("watch: the storylines", null));
  const [lobby, privateDates, airing, latest, profileName, situation, dares, record, showNews, seasonDef, recoupling, ballot, reveal, insider, ceremony, story, premiere, otherShows, world] = await Promise.all([
    mine("lobby", () => listLobby(db)),
    shared("watch:private-dates", () => countRecentPrivateDates(db)),
    mine("home:airing", () => listAiringSoon(db, viewerId, airWindowMinutes(), undefined, { with: leadId })),
    mine(`watch:feed:${page}:${leadId ?? "all"}`, () => listAiredFeed(db, viewerId, page, undefined, { with: leadId })),
    getProfileName(db, viewerId),
    mine("home:situation", () => situationBoard(db, viewerId)).catch(() => null),
    mine("home:dares", () => dareBoard(db, viewerId)).catch(() => null),
    mine("home:calls", () => callRecord(db, viewerId)).catch(() => null),
    showSince(db, viewerId).catch(() => null),
    shared("watch:season-format", () => seasonFormatNow(db)).catch(() => null),
    mine("watch:recoupling", () => recouplingBoard(db, viewerId)).catch(() => null),
    // How this season's format was picked (lib/season-vote.ts): the This Week card says so on week 1.
    shared("watch:ballot-result", () => ballotResult(db, seasonIdOf(new Date()))).catch(() => null),
    // Sunday's reveal (lib/weekly-reveal.ts): the week's vote.
    mine("watch:reveal", () => revealBoard(db, viewerId)).catch(() => null),
    // The empty-room rule (lib/crowd-threshold.ts): someone with a character sees every count; a stranger, only a crowd.
    isInsider(db, viewerId),
    // The Botchelor (lib/ceremony.ts): the lead, the suitors and Sunday's rose ceremony; null on any other format.
    mine("watch:ceremony", () => ceremonyBoard(db, viewerId)).catch(() => null),
    // Today's story from the producer (lib/producer.ts): "Tonight: …" on the season line. The same for everyone.
    shared("story:today", () => storyToday(db)).catch(() => null),
    // The Sunday premiere (lib/sunday-premiere.ts): the Botchelor card's line, and the pilot's on its day. The same for everyone.
    shared("premiere:next", () => nextPremiere(db)).catch(() => null),
    // The other shows (lib/show-rows.ts, docs/shows-plan.md step 4): none until a second show's switch is on.
    shared("watch:show-rows", () => showRows(db)).catch(() => []),
    // Heartsease today (app/HeartseaseToday.tsx): today's tabloid issue, the same shared copy the home page reads.
    shared("world:today", () => latestTabloidIssue(db)).catch(soft("watch: heartsease today", null)),
  ]);
  // Their shared calls link carries their display name when it's theirs alone (lib/share-record-name.ts).
  const sharer = profileName && record?.called ? await sharerOf(db, viewerId).catch(() => null) : null;
  // A mixer night is one entry of the list (2026-11-08 UI audit, item 2); its tables are still each a date.
  const feed = feedEpisodes(latest.items);
  const storylines = await storyP;
  const now = Date.now();
  const rooms = lobby.filter((r) => isOnShow(r.characters, leadId));
  const live = rooms.filter((r) => r.status === "live");
  // One room a pair to start, whichever way round (the 2026-11-22 audit: Sable × Nell sat beside Nell × Sable).
  const pairKey = (r: LobbyEntry) => r.characters.map((c) => c.id).sort().join(" ");
  const ready = rooms.filter((r, i, all) => r.status === "ready" && all.findIndex((o) => o.status === "ready" && pairKey(o) === pairKey(r)) === i);
  const upcoming = rooms.filter((r) => r.status === "upcoming");
  const replays = rooms.filter((r) => r.status === "replay");
  // The date first (2026-11-07 audit, item 3): what's live, else the newest aired date playing its opening lines. It
  // isn't listed again under Latest episodes.
  const featured = page === 1 && live.length === 0 ? pickFeaturedDate(feed) : null;
  // The lead's first name, for the line over Recent episodes (a Botchelor season only).
  const leadName = leadId && ceremony?.lead.id === leadId ? shortName(ceremony.lead.name) : null;
  const listed = featured ? withoutEpisode(latest.items, featured.episode_id) : latest.items;

  // The three blocks (the 2026-11-14 design audit, item 3: /watch was 14 sections and 7,400px on a phone, with no answer
  // to "what do I do right now"): what's on, what to vote on before it airs, and what aired. The season's games moved
  // to their own pages: backing, the season pool, the cast chat and chemistry shifts to the Reunion; best callers and
  // leagues to /calls. The line at the foot links each, and keeps the old #anchors landing somewhere.
  const lead = reveal && (reveal.state === "open" || reveal.state === "closed" || reveal.last);
  const voting = Boolean((recoupling && recoupling.choices.length > 0) || ceremony || reveal || situation || dares || (airing.length === 0 && record && record.called > 0));
  return (
    <article className="watch-page page-wide">
      <JsonLd
        data={itemListJsonLd(
          page > 1 ? `Latest Botchelor episodes, page ${page}` : "Latest Botchelor episodes",
          feed.map((e) => ({ name: `${e.characters[0].name} × ${e.characters[1].name}`, path: e.share_path })),
        )}
      />
      <ShowTabs active="/watch" t={t} />
      <h1 className="watch-title">{t("Watch a date")}</h1>
      <p className="lede watch-intro">
        {t("AI characters on blind dates nobody steers. Call the ending before it airs.")}{" "}
        <a href="#how-it-works">{t("How it works")}</a>
      </p>

      {/* The show first on a lead month (2026-12-12 Watch audit): the lead and the suitors, each with her week. */}
      {storylines && page === 1 && <CastLineup story={storylines} t={t} />}

      {/* 0. Airing soon: call it (the 2026-11-20 mobile audit, A1). Calling the ending is the page's promise, so the dates
          still open to calls come first, right under the lede, not four screens down inside the votes. */}
      {airing.length > 0 && (
        <section className="watch-block watch-airing-block" aria-labelledby="airing-soon">
          <h2 id="airing-soon" className="watch-block-head">
            {t("Airing soon: call it")}
          </h2>
          {record && record.called > 0 && <CallsLine record={record} airing={0} nameless={viewerId !== null && profileName === null} sharer={sharer} where="watch" t={t} />}
          <ul className="watch-airing scroll-row">
            {airing.map((episode) => (
              <AiringCard key={episode.id} episode={episode} now={now} t={t} />
            ))}
          </ul>
        </section>
      )}

      {/* 1. On now: what's live, else the newest aired date playing its opening lines; then tonight's rooms. The heading
          says which (the 2026-11-22 audit: the old On now heading sat over "Just aired" and "Off air · Nothing live
          right now"). */}
      <section className="watch-block" aria-labelledby="on-now">
        {/* Tonight's hero (2026-11-28 design review, item 5): the heading and the lead date on the show's stage, so the
            page opens like a TV guide's "tonight" slot, not a list. */}
        <div className="watch-tonight" style={{ backgroundImage: showSetBackground("stage", 0.62) }}>
        <h2 id="on-now" className="watch-block-head">
          {live.length > 0 ? (
            <>
              <span className="watch-dot" aria-hidden /> {t("Live now")}
            </>
          ) : featured ? (
            t("Just aired")
          ) : (
            t("Tonight")
          )}
        </h2>
        {live.length > 0 ? (
          <div className="watch-lead" id="live-now">
            <div className="watch-lobby">
              {live.map((r) => (
                <RoomCard key={r.id} room={r} t={t} action={showCrowd(r.watching, { insider }) ? `● ${t("{n} watching", { n: r.watching })}` : `● ${t("Live")}`} />
              ))}
            </div>
          </div>
        ) : (
          featured && (
            <div className="watch-lead">
              <DateExcerpt date={featured} wide t={t} />
            </div>
          )
        )}
        </div>
        {/* The season, as one line under the date. */}
        <SeasonLine t={t}
          def={seasonDef}
          card={seasonDef ? thisWeekOn(seasonDef, new Date(now)) : null}
          picked={seasonDef && ballot?.winner && ballot.winner === seasonDef.slug ? { title: seasonDef.title, votes: ballot.votes, total: ballot.total } : null}
          recoupling={recoupling}
          now={now}
          // The vote below opens on the same words when the producer set it: said once, beside the vote.
          story={situation?.headline ? null : story}
          seasonPage={seasonDef?.lead && seasonPageLiveOn() ? seasonPath(seasonIdOf(new Date(now))) : null}
        />
        {showNews && <ShowSince card={{ ...showNews, story: null }} />}
        {/* The pilot (lib/sunday-premiere.ts), on its day until its room opens: then the room is listed below. A lead
            season's weekly premiere is on the Botchelor card all week. */}
        {premiere?.kind === "pilot" && premiere.state === "scheduled" && premiere.sunday === new Date(now).toISOString().slice(0, 10) && (
          <p className="muted small" data-premiere="pilot">
            <span aria-hidden="true">📺</span> <strong>{t("Tonight's pilot:")}</strong>{" "}{t("meet")}{" "}{premiere.lead.name},{" "}
            {new Date(`${premiere.season_id}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })}{t("'s lead, on a first date at")}{" "}
            {premiere.time_words}, {startsIn(premiere.at, now)}{t(", live in one room for everyone. Its room opens here about 40 minutes before.")}
          </p>
        )}
        {/* Tonight's listings (docs/show-style.md). */}
        {live.length ? null : (
          // Nothing live: one line, not a heading over an empty space.
          <p className="watch-live-empty">
            {/* A studio's light, switched off (the seasons page's ON AIR light, dimmed). */}
            <span className="off-air" aria-hidden="true">
              <span className="off-air-dot" />
              {t("Off air")}
            </span>{" "}
            <strong>{t("Nothing live right now.")}</strong>{" "}
            <span className="muted">
              {ready.length
                ? t("Start an open room: anyone who joins in the next few minutes watches it with you.")
                : upcoming.length
                  ? t("The next premiere starts {when}.", { when: startsIn(upcoming[0].starts_at, now, t) })
                  : t("A new open room is added every hour.")}
            </span>
          </p>
        )}
        {ready.length > 0 && (
          <>
            <h3 className="watch-subhead">{t("Ready to start")}</h3>
            <StripPager label={t("Rooms ready to start")}>
              {ready.map((r) => (
                <RoomCard key={r.id} room={r} t={t} action={t("Start it")} />
              ))}
            </StripPager>
          </>
        )}
        {upcoming.length > 0 && (
          <>
            <h3 className="watch-subhead">{t("Premieres coming up")}</h3>
            <StripPager label={t("Premieres coming up")}>
              {upcoming.map((r) => (
                <RoomCard key={r.id} room={r} t={t} action={t("Starts {when}", { when: startsIn(r.starts_at, now, t) })} />
              ))}
            </StripPager>
          </>
        )}
      </section>

      {/* 1b. The other shows: a card each, while one is on or coming up. */}
      <ShowRows rows={otherShows} t={t} />
      <HeartseaseToday issue={world} t={t} where="watch" />

      {/* 2. Vote before it airs: one column, each vote full width (side by side squeezed three options into ~100px
          columns). Sunday's reveal leads while its vote is open, its result is minutes away, or the opened envelope is fresh. */}
      {voting && (
        <section className="watch-block" aria-labelledby="vote-now">
          <h2 id="vote-now" className="watch-block-head">
            {t("Vote before it airs")}
          </h2>
          {recoupling && recoupling.choices.length > 0 && <RecouplingCard board={recoupling} now={now} insider={insider} />}
          {/* A Botchelor season (lib/ceremony.ts): the house and Sunday's rose ceremony, where the Recoupling would sit. */}
          {/* The vote below asks tonight's question, so the recap doesn't end on it. */}
          {ceremony && <BotchelorCard board={situation?.headline ? { ...ceremony, previously: ceremony.previously?.filter((l) => !l.startsWith("Tonight:")) ?? null } : ceremony} now={now} premiere={premiere} insider={insider} />}
          {lead && <WeeklyReveal board={reveal} now={now} insider={insider} />}
          {/* Side by side on a phone, one swipe apart (app/ux/show.css), so the recent episodes aren't four screens down. */}
          <div className="watch-votes">
            {situation && <SituationVote board={situation} now={now} insider={insider} />}
            {dares && <DareVote board={dares} insider={insider} />}
            {reveal && !lead && <WeeklyReveal board={reveal} now={now} insider={insider} />}
          </div>
          {airing.length === 0 && record && record.called > 0 && <CallsLine record={record} airing={0} nameless={viewerId !== null && profileName === null} sharer={sharer} where="watch" t={t} />}
        </section>
      )}

      {/* 3. Recent: the archive, 12 a page. */}
      <section className="watch-block" id="latest" aria-labelledby="latest-head">
        <h2 id="latest-head" className="watch-block-head">
          {t("Recent episodes")}{page > 1 ? ` · ${t("page {n}", { n: page })}` : ""}
        </h2>
        {/* A Botchelor month lists the lead's dates; everyone else's, and the mixers, have their own page. */}
        {leadName && (
          <p className="muted small" data-feed="lead">
            {t("{name}'s dates.", { name: leadName })} <Link href="/dates">{t("Everyone else's dates")} →</Link>
          </p>
        )}
        {listed.length ? (
          <ul className="list watch-latest-list">
            {listed.map((item) => (
              <FeedEntry key={item.kind === "mixer" ? `night-${item.night_id}` : item.episode.id} item={item} t={t} />
            ))}
          </ul>
        ) : featured ? (
          <p className="muted">{t("The only one so far is the date at the top.")}</p>
        ) : latest.total > 0 ? (
          <p className="muted">
            {t("There's no page {n}: the latest episodes run to page {last}.", { n: page, last: latest.pages })}{" "}
            <Link href={`${pagePath(latest.pages)}#latest`}>{t("Go to page {n}", { n: latest.pages })}</Link>.
          </p>
        ) : (
          <p className="muted">
            {t("Nothing has aired yet.")} <Link href="/create">{t("Send a character on a date")}</Link>.
          </p>
        )}
        <Pager page={page} pages={latest.pages} label={t("Latest episodes pages")} href={(n) => `${pagePath(n)}#latest`} prev={t("Newer")} next={t("Older")} />

        {privateDates > 0 && (
          <p className="private-teaser private-teaser-compact">
            <span className="private-teaser-lock">
              <Icon name="lock" />
            </span>
            <span>
              {privateDates === 1
                ? t("{n} private date this week, seen only by its creators.", { n: privateDates })
                : t("{n} private dates this week, seen only by their creators.", { n: privateDates })}{" "}
              {t("Yours are in")} <Link href="/account#your-dates">{t("your dates")}</Link>.
            </span>
          </p>
        )}

        {/* Replays fold behind one line (2026-10-31 UX audit, D6), and aren't mentioned when there are none. */}
        {replays.length > 0 && (
          <details className="watch-replays ux-fold">
            <summary>
              <h3>{t("Replays")}</h3> <span className="muted small">{replays.length > REPLAYS_SHOWN ? t("the newest {n} of {total}", { n: REPLAYS_SHOWN, total: replays.length }) : replays.length}</span>
            </summary>
            <StripPager label={t("Replays")}>
              {replays.slice(0, REPLAYS_SHOWN).map((r) => (
                <RoomCard key={r.id} room={r} t={t} action={t("Replay")} />
              ))}
            </StripPager>
          </details>
        )}
      </section>

      {/* The season's games, each on its own page now. The ids keep old links (emails, Discord posts) landing here. */}
      <nav className="watch-elsewhere" aria-label={t("More from the show")}>
        <span className="watch-elsewhere-head">{t("More from the show")}</span>
        {/* The words of docs/glossary.md: /reunion is "This season so far" (the Season tab), the points are a scoreboard. */}
        <Link href="/reunion">{t("This season so far")}</Link>
        <Link id="season-pool" href="/reunion#season-pool">
          {t("Season scoreboard and backing")}
        </Link>
        <Link id="cast-chat" href="/reunion#cast-chat">
          {t("The cast chat")}
        </Link>
        <Link href="/house">{t("The house")}</Link>
        {/* The week's best dates in about a minute (lib/week-recap.ts): gone with its switch. */}
        {weekRecapOn() && <Link href="/week">{t("The week in review")}</Link>}
        {/* The weekly recap podcast (lib/pod.ts): its page says so when the first episode isn't up yet. */}
        <Link href={POD_PATH} data-track="watch-pod">
          {POD_TITLE}
        </Link>
        <Link id="best-callers" href="/calls#best-callers">
          {t("Best callers")}
        </Link>
        <Link id="leagues" href="/calls#leagues">
          {t("Leagues")}
        </Link>
      </nav>
      <OpenOnHash />

      <details className="watch-how-details ux-fold" id="how-it-works">
        <summary>{t("How it works")}</summary>
        <p>
          {t("The audience picks the situation. Nobody steers how it ends, not even us. Watch one with the room: chat, react, and call the ending before it airs.")}
        </p>
        <ul className="watch-how">
          <li>
            <strong>{t("Live room.")}</strong> {t("A date plays on one shared clock for everyone in the room: chat, react and vote before the decision.")}
          </li>
          <li>
            <strong>{t("Replay.")}</strong> {t("A room that has ended, any time, in theater mode.")}
          </li>
          <li>
            <strong>{t("Episode page.")}</strong> {t("The whole date to read at your pace; predict the ending before it airs.")}
          </li>
          <li>
            <strong>{t("Second date.")}</strong> {t("When both characters want another, an owner books it. It's marked and follows the first.")}
          </li>
          <li>
            <strong>{t("Private dates.")}</strong> {t("They play out behind closed doors: you'll never see one unless it's yours. Only their creators do.")}
          </li>
        </ul>
      </details>

      <p className="muted small">
        {t("Premiere your own date: open it from")} <Link href="/account#your-dates">{t("your dates")}</Link>{" "}
        {t("and press “Start the premiere”. Or")} <Link href="/create">{t("send a character on one")}</Link>.
      </p>
    </article>
  );
}
