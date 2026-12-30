import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avatar from "@/app/Avatar";
import CharacterName from "@/app/CharacterName";
import AwardCard from "@/app/AwardCard";
import VenuePhoto from "@/app/VenuePhoto";
import { isInsider } from "@/lib/crowd-threshold";
import { getDb } from "@/lib/db";
import { privateAmong } from "@/lib/directory";
import { ENDING_LABELS } from "@/lib/rules";
import { seasonCastCards } from "@/lib/season-cast";
import { getSeasonRecap, type RecapChar, type RecapPair } from "@/lib/season-recap";
import { liveSeasonFormat, loadSeasonLive, seasonLiveMeta, seasonPageLiveOn, seasonPagePhase } from "@/lib/season-page";
import { seasonIdFromSlug, seasonRef } from "@/lib/season-ref";
import { seasonIdOf, seasonWindow } from "@/lib/season-window";
import { pageMetadata } from "@/lib/seo";
import { venueName } from "@/lib/venues";
import { cookies } from "next/headers";
import { userIdFromCookieStore } from "@/lib/http";
import { PoolBoardList } from "@/app/SeasonPool";
import { freezeSeasonPool, poolBoard } from "@/lib/season-pool";
import { posterCard } from "@/app/seasons/season-poster";
import { heroVenue, venueIdForPlace } from "@/app/seasons/season-visuals";
import SeasonEpisodes from "./SeasonEpisodes";
import SeasonGuide from "./SeasonGuide";
import SeasonLive from "./SeasonLive";
import { PlayNext } from "./Watched";
import { episodeWeeks } from "@/lib/season-episode";
import { seasonGuide } from "@/lib/season-guide";
import { hasTellAll } from "@/lib/tell-all";
import { characterCredits, characterCreditsOn } from "@/lib/profile/credits";
import { flairById, type Flair } from "@/lib/show-flair";
import { soft } from "@/lib/soft";
import { getLocale, getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> };

/** The request's query again ("?utm_source=clip&…", or nothing), for a redirect that keeps it. */
async function queryOf(searchParams: Props["searchParams"]): Promise<string> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries((await searchParams) ?? {})) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) q.append(k, x);
  const s = q.toString();
  return s ? `?${s}` : "";
}

// From the slug and the season's format alone, so the metadata never races the page to freeze the season (lib/season-recap.ts).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const id = seasonIdFromSlug((await params).slug);
  // Not a season: the not-found page's title and robots, as the page itself turns it away (app/not-found.tsx).
  if (!id) notFound();
  const s = seasonRef(id);
  // A season not closed yet: a lead season's live page (lib/season-page.ts) is indexed while it's this season or the
  // next; any other (this month's classic season, or one further ahead) is the Reunion's for now, so it only says its name.
  if (seasonPagePhase(id) || Date.now() < seasonWindow(new Date(`${id}T00:00:00Z`)).end.getTime()) {
    const live = seasonPageLiveOn() ? await liveSeasonFormat(await getDb(), id).catch(() => null) : null;
    // The poster beside this page (opengraph-image.tsx) is its share card, not the site's, linked with the phase in its
    // address (posterCard) so a kept preview is asked for again when the season starts.
    if (live) return pageMetadata({ ...seasonLiveMeta(s, live.def, live.phase), path: s.path, image: posterCard(s.path, live.phase) });
    return { title: t("Season {number}, {label} · Botchelor", { number: s.number, label: s.label }), robots: { index: false, follow: true } };
  }
  return pageMetadata({
    title: t("Season {number}, {label}: the finale · Botchelor", { number: s.number, label: s.label }),
    description: t("Previously on Botchelor: how {label} went. Every couple's season in a line, the dates to rewatch, the awards, and who stayed and who left.", { label: s.label }),
    path: s.path,
    image: posterCard(s.path, "finale"),
  });
}

const pairKey = (p: RecapPair) => (p.a.id < p.b.id ? `${p.a.id}/${p.b.id}` : `${p.b.id}/${p.a.id}`);

/** The finale's parts as they are when the page is the finale, else behind one tap (the round-up folds its ending the same way). */
function Folded({ open, label, hint, children }: { open: boolean; label: string; hint: string; children: ReactNode }) {
  if (open) return <>{children}</>;
  return (
    <details className="season-finale-fold" id="finale">
      <summary>
        {label} <span className="muted small">{hint}</span>
      </summary>
      {children}
    </details>
  );
}

/**
 * A closed season's page. It leads with what there is to watch: its episodes (lib/season-guide.ts, a classic season cut
 * into numbered ones; a lead season's held weeks), and nothing above the fold says how the season ended (Dave,
 * 2026-12-30: seasons to play through, "netflix like"). The finale (lib/season-recap.ts) is folded under them, and is
 * the whole page, as it always was, at ?finale=1 or for a season with nothing to play. The finale is frozen on its first
 * read after the season ends, so it reads the same forever, apart from "Season N starts now" at the bottom, which is
 * live (the season after it, and tonight's vote). A season still running is the Reunion's (/reunion); a month that was
 * never a season is not found.
 *
 * Except a lead season (The Botchelor), this month's or the next: its own watch-first page (SeasonLive.tsx,
 * docs/season-page.md) until it closes. SEASON_PAGE_LIVE=0 puts it back as above, but for the next month's, which then
 * sends to /casting (with the query, so the clips' /december keeps its utm tags) rather than a dead end.
 */
export default async function SeasonPage({ params, searchParams }: Props) {
  const t = await getT();
  const id = seasonIdFromSlug((await params).slug);
  if (!id) notFound();
  const db = await getDb();
  // With it, a lead season's episodes and its Tell All, while it runs and once it's closed.
  const [live, weeks, tellAll] = await Promise.all([
    liveSeasonFormat(db, id).catch(() => null),
    episodeWeeks(db, id).catch(soft("season-page:episodes", [])),
    hasTellAll(db, id).catch(soft("season-page:tell-all", false)),
  ]);
  const episodes = <SeasonEpisodes path={seasonRef(id).path} weeks={weeks} tellAll={tellAll} />;
  if (live) {
    if (seasonPageLiveOn()) {
      const data = await loadSeasonLive(db, id, live.phase, live.def, { t });
      // Who's back from an earlier season, and what they won there (lib/show-flair.ts): closed seasons only, never this one.
      const ids = [data.lead?.id, ...(data.suitors ?? []).map((s) => s.id), ...(data.casting?.cast ?? []).map((s) => s.id)].filter((x): x is string => !!x);
      const flair = ids.length && characterCreditsOn() ? flairById(await characterCredits(db, ids).catch(soft("season-page:flair", new Map()))) : new Map<string, Flair[]>();
      return <SeasonLive t={t} locale={await getLocale()} data={data} flair={flair} episodes={episodes} />;
    }
    if (live.phase === "preseason") redirect(`/casting${await queryOf(searchParams)}`);
  }
  const result = await getSeasonRecap(db, id);
  if (result.status === "running") redirect("/reunion");
  if (result.status !== "closed") notFound();
  const { data: d, narrative } = result.recap;
  // What there is to play: a lead season has its weeks; any other is cut into episodes once its finale is frozen.
  const guide = weeks.length ? [] : await seasonGuide(db, id, t).catch(soft("season-page:guide", []));
  const asked = (await searchParams)?.finale;
  const finale = !(guide.length || weeks.length) || (Array.isArray(asked) ? asked[0] : asked) === "1";
  const toWatch = guide.length ? <SeasonGuide t={t} season={id} path={seasonRef(id).path} episodes={guide} /> : episodes;

  // A character who went private since keeps their name here, unlinked (lib/directory.ts privateAmong).
  const everyone = [
    ...d.cast.map((c) => c.character),
    ...d.arrivals,
    ...d.couples.flatMap((c) => [c.a, c.b]),
    ...d.rewatch.flatMap((e) => [e.a, e.b]),
    ...d.awards.flatMap((a) => a.chars),
    ...[d.finale?.engaged, d.finale?.married].flatMap((p) => (p ? [p.a, p.b] : [])),
  ];
  const hidden = await privateAmong(db, [...new Set(everyone.map((c) => c.id))]);
  const named = (c: RecapChar) => ({ ...c, private: hidden.has(c.id) });
  const open = (p: RecapPair) => !hidden.has(p.a.id) && !hidden.has(p.b.id);

  // Live: the season after this one. When that's the season on now, its cast and tonight's vote.
  const nextId = d.ends_at.slice(0, 10);
  const next = seasonRef(nextId);
  const nextIsNow = seasonIdOf(new Date()) === nextId;
  const nextCast = nextIsNow ? await seasonCastCards(db).catch(() => []) : [];
  const stayedIds = new Set(d.cast.filter((c) => c.stayed).map((c) => c.character.id));
  // The season pool (lib/season-pool.ts): frozen when the season closed (the lobby job), or on this first read after it.
  const viewerId = userIdFromCookieStore(await cookies());
  const pool =
    (await poolBoard(db, id, viewerId).catch(() => null)) ??
    (await freezeSeasonPool(db, id)
      .then(() => poolBoard(db, id, viewerId))
      .catch(() => null));

  const n = d.numbers;
  // The hero's picture: the golden couple's best date's venue, else the season's most-called date's (season-visuals.ts).
  // With something to watch it names no couple: the first episode's place, which gives nothing away.
  const golden = finale ? d.golden : null;
  const venueId = finale ? heroVenue(d) : (guide[0]?.venue ?? heroVenue(d));
  return (
    <article className="season-page page-wide">
      <p className="muted season-back">
        <Link href="/reunion">{t("← This season")}</Link>
      </p>

      {/* The title card. As the finale: the golden couple large over the place of their best date; a season with no golden
          couple opens on its cast instead. With something to watch: the cast over the first episode's place, and Play.
          The words sit on the photo's grade (--on-photo). */}
      <header className={`season-hero${venueId ? "" : " no-venue"}`}>
        <VenuePhoto venue={venueId} className="season-hero-photo" eager>
          <div className="season-hero-inner">
            <p className="season-hero-kicker">
              <span>{finale ? fillNodes(t("Season {number} · the finale"), { number: d.season.number }) : t("Season {number}", { number: d.season.number })}</span>
              {venueId && <span>{t(venueName(venueId))}</span>}
            </p>
            <h1>{d.season.label}</h1>
            {golden ? (
              <div className="season-hero-golden">
                <span className="pair-faces season-hero-faces" aria-hidden="true">
                  <Avatar seed={golden.a.id} name={golden.a.name} hue={golden.a.hue} house={golden.a.house} portraitSrc={golden.a.portrait} size={96} decorative />
                  <Avatar seed={golden.b.id} name={golden.b.name} hue={golden.b.hue} house={golden.b.house} portraitSrc={golden.b.portrait} size={96} decorative />
                </span>
                <div className="season-hero-golden-copy">
                  <p className="season-hero-eyebrow">{t("🏆 Golden couple")}</p>
                  <p className="season-hero-names">
                    {open(golden) ? (
                      <Link href={`/couples/${pairKey(golden)}`}>
                        {golden.a.name} × {golden.b.name}
                      </Link>
                    ) : (
                      <>
                        {golden.a.name} × {golden.b.name}
                      </>
                    )}
                  </p>
                  <p className="season-hero-line">{golden.line}</p>
                </div>
              </div>
            ) : (
              (d.cast.length > 0 || !finale) && (
                <div className="season-hero-golden">
                  <span className="season-faces season-hero-cast" aria-hidden="true">
                    {d.cast.slice(0, 10).map((c) => (
                      <Avatar key={c.character.id} seed={c.character.id} name={c.character.name} hue={c.character.hue} house={c.character.house} portraitSrc={c.character.portrait} size={56} decorative />
                    ))}
                  </span>
                  <p className="season-hero-line">
                    {finale
                      ? fillNodes(t("{length} on the cast, {aired} {x} aired, and no couple made it to a second yes."), { length: d.cast.length, aired: n.aired, x: n.aired === 1 ? t("date") : t("dates") })
                      : fillNodes(t("{aired} {x} aired between {couples} pairings. How it ended stays folded until you open it."), { aired: n.aired, x: n.aired === 1 ? t("date") : t("dates"), couples: n.couples })}
                  </p>
                  {guide.length > 0 && !finale && (
                    <p className="season-hero-play">
                      <PlayNext season={id} path={seasonRef(id).path} episodes={guide.map((e) => e.n)} />
                    </p>
                  )}
                </div>
              )
            )}
          </div>
        </VenuePhoto>
      </header>

      {!finale && toWatch}

      {/* The finale's own parts: the page itself at ?finale=1, else folded under what there is to watch. */}
      <Folded open={finale} label={t("The finale: how the season ended")} hint={t("Spoilers inside: the couples, the awards, and who stayed and who left.")}>
      <section className="card season-previously" aria-labelledby="previously">
        <div className="season-previously-column">
          <h2 id="previously">{t("Previously on Botchelor")}</h2>
          <p className="season-narrative">{narrative}</p>
          {/* The finale's proposal (lib/season-finale.ts): a line when a couple qualified, nothing when none did. */}
          {[
            { pair: d.finale?.married, glyph: "💒", words: "got married at the finale" },
            { pair: d.finale?.engaged, glyph: "💎", words: "got engaged at the finale" },
          ].map(
            ({ pair, glyph, words }) =>
              pair && (
                <p key={words} className="season-finale-news">
                  <span aria-hidden="true">{glyph}</span>{" "}
                  {open(pair) ? (
                    <Link href={`/couples/${pairKey(pair)}`}>
                      {fillNodes(t("{name} and {name2}"), { name: pair.a.name, name2: pair.b.name })}
                    </Link>
                  ) : (
                    <>
                      {fillNodes(t("{name} and {name2}"), { name: pair.a.name, name2: pair.b.name })}
                    </>
                  )}{" "}
                  {words}.
                </p>
              ),
          )}
        </div>
      </section>

      <section aria-labelledby="numbers">
        <h2 id="numbers" className="section">
          {t("The season in numbers")}
        </h2>
        <dl className="season-numbers">
          <div>
            <dt>{t("dates aired")}</dt>
            <dd>{n.aired}</dd>
          </div>
          <div>
            <dt>{t("pairings")}</dt>
            <dd>{n.couples}</dd>
          </div>
          <div>
            <dt>{t("wanted a second date")}</dt>
            <dd>{n.second_dates}</dd>
          </div>
          <div>
            <dt>{t("disasters")}</dt>
            <dd>{n.disasters}</dd>
          </div>
          <div>
            <dt>{t("calls made by viewers")}</dt>
            <dd>{n.calls}</dd>
          </div>
          <div>
            <dt>{t("debuts")}</dt>
            <dd>{n.debuts}</dd>
          </div>
        </dl>
      </section>

      {d.couples.length > 0 && (
        <section aria-labelledby="couples">
          <h2 id="couples" className="section">
            {t("Every couple’s season, in a line")}
          </h2>
          <ul className="list season-couples">
            {d.couples.map((c) => (
              <li key={pairKey(c)} className={`card season-couple${open(c) ? " tap-card" : ""}`}>
                <span className="pair-faces" aria-hidden="true">
                  <Avatar seed={c.a.id} name={c.a.name} hue={c.a.hue} house={c.a.house} portraitSrc={c.a.portrait} size={44} decorative />
                  <Avatar seed={c.b.id} name={c.b.name} hue={c.b.hue} house={c.b.house} portraitSrc={c.b.portrait} size={44} decorative />
                </span>
                <div className="meta">
                  <strong>
                    {open(c) ? (
                      <Link className="stretch" href={`/couples/${pairKey(c)}`}>
                        {c.a.name} × {c.b.name}
                      </Link>
                    ) : (
                      <>
                        <CharacterName character={named(c.a)} avatar={false} /> × <CharacterName character={named(c.b)} avatar={false} />
                      </>
                    )}
                  </strong>
                  {d.golden && pairKey(d.golden) === pairKey(c) && <span className="badge">{t("🏆 Golden couple")}</span>}
                  <p className="muted">{c.line}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.rewatch.length > 0 && (
        <section aria-labelledby="rewatch">
          <h2 id="rewatch" className="section">
            {t("Dates to rewatch")}
          </h2>
          <ol className="list season-rewatch">
            {d.rewatch.map((e) => {
              // The place's photo as the row's thumbnail when the stored place names a venue (season-visuals.ts), with the
              // pair on it; a place of their own has no set, so the pair stands alone.
              const where = venueIdForPlace(e.place);
              const faces = (size: number) => (
                <span className="pair-faces" aria-hidden="true">
                  <Avatar seed={e.a.id} name={e.a.name} hue={e.a.hue} house={e.a.house} portraitSrc={e.a.portrait} size={size} decorative />
                  <Avatar seed={e.b.id} name={e.b.name} hue={e.b.hue} house={e.b.house} portraitSrc={e.b.portrait} size={size} decorative />
                </span>
              );
              return (
                <li key={e.id} className="card tap-card season-episode">
                  {where ? <VenuePhoto venue={where} className="season-episode-photo">{faces(26)}</VenuePhoto> : faces(44)}
                  <div className="meta">
                    <strong>
                      <Link className="stretch" href={`/episodes/${e.id}`}>
                        {e.a.name} × {e.b.name}
                      </Link>
                    </strong>
                    <p className="muted small">
                      {fillNodes(t("Day {day}{x} · {x2}{x3}"), { day: e.day, x: e.place ? ` · ${e.place}` : "", x2: ENDING_LABELS[e.ending], x3: e.calls > 0 ? ` · ${e.calls} ${e.calls === 1 ? "call" : "calls"}` : "" })}
                    </p>
                    {e.best_line && <p className="season-best-line">“{e.best_line}”</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {d.awards.length > 0 && (
        <section aria-labelledby="awards" className="reunion-panel">
          <h2 id="awards" className="section">
            {t("The season’s awards")}
          </h2>
          <div className="boards season-awards">
            {d.awards.map((award) => (
              <AwardCard key={award.title} award={award} line={award.detail} linked={false} />
            ))}
          </div>
        </section>
      )}

      {d.cast.length > 0 && (
        <section aria-labelledby="cast">
          <h2 id="cast" className="section">
            {t("Who stayed, who left")}
          </h2>
          <ul className="season-cast">
            {d.cast.map((c) => (
              <li key={c.character.id} className="card season-cast-member">
                <Avatar seed={c.character.id} name={c.character.name} hue={c.character.hue} house={c.character.house} portraitSrc={c.character.portrait} size={48} decorative />
                <div>
                  <CharacterName character={named(c.character)} avatar={false} strong />{" "}
                  <span className={`chip${c.stayed ? " season-stayed" : ""}`}>{c.stayed ? t("Stays for Season {number}", { number: next.number }) : t("Said goodbye")}</span>
                  {!c.stayed &&
                    (c.goodbye ? (
                      <p className="confessional">
                        “{c.goodbye.line}” <Link href={`/episodes/${c.goodbye.episode_id}`}>{t("their last date")}</Link>
                      </p>
                    ) : (
                      <p className="muted small">{t("Left without a word to the camera.")}</p>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      </Folded>

      {finale && toWatch}

      {pool && (
        <section aria-labelledby="pool" className="season-pool">
          <h2 id="pool" className="section">
            {t("🏆 Season scoreboard")}
          </h2>
          <p className="muted small">
            {t("One score for the whole season: every right call and drama pick, dealbreaker guess, arc, dare, and the cast member each player backed. Revealed when the season closed.")}
          </p>
          <PoolBoardList t={t} board={pool} link={false} insider={await isInsider(db, viewerId)} />
        </section>
      )}

      <section className="card season-next" aria-labelledby="next">
        <p className="kicker">{next.label}</p>
        <h2 id="next">{nextIsNow ? t("Season {number} starts now", { number: next.number }) : t("Then Season {number}", { number: next.number })}</h2>
        {nextIsNow ? (
          <>
            {nextCast.length > 0 && (
              <ul className="season-next-cast">
                {nextCast.map((c) => (
                  <li key={c.id}>
                    <Link href={`/characters/${c.id}`} className="season-next-face">
                      <Avatar seed={c.id} name={c.name} hue={c.hue} house portraitSrc={c.portrait} size={56} decorative />
                      <span>
                        <strong>{c.name}</strong>
                        <span className="muted small">{stayedIds.has(c.id) ? t("Back again") : t(c.archetype)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p>
              <Link className="button" href="/watch#situation">
                {t("Vote on tonight’s situation")}
              </Link>{" "}
              <Link className="button-ghost" href="/reunion">
                {t("This season so far")}
              </Link>
            </p>
          </>
        ) : (
          <p>
            <Link className="button" href={next.path}>
              {fillNodes(t("Watch the {label} finale"), { label: next.label })}
            </Link>
          </p>
        )}
      </section>
    </article>
  );
}
