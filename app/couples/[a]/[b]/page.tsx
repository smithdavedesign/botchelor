import When from "@/app/When";
import { shortName } from "@/lib/names";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import Avatar from "@/app/Avatar";
import CharacterName from "@/app/CharacterName";
import Pager from "@/app/Pager";
import { pageHref, pageOf as pageSlice, parsePage } from "@/lib/paging";
import PhoneFrame from "@/app/PhoneFrame";
import { getDb } from "@/lib/db";
import { getPublicCharacter, type CharacterRef, type PublicCharacter } from "@/lib/game";
import { authFromCookieStore, userIdFromCookieStore } from "@/lib/http";
import { activeNudge, alsoSeeing } from "@/lib/between-dates";
import { loadRelationship, pairKey, viewRelationship } from "@/lib/relationships";
import { showsCloseness } from "@/lib/relationship-stages";
import { SHARE_IMAGE, breadcrumbJsonLd, coupleIndexable, fitDescription, ogLocale } from "@/lib/seo";
import { datesCount, DELETED_OWNER, yesesTail } from "@/lib/rules";
import { planFromChain } from "@/lib/simulation";
import { venueName } from "@/lib/venues";
import VenuePhoto from "@/app/VenuePhoto";
import { chainPage, loadChain, PUBLIC_VIEWER, publicHouseThread, publicKeepsakes, type ChainItem } from "@/lib/text-chain";
import { houseRoomTextsOn } from "@/lib/afterglow";
import NudgeForm from "./NudgeForm";
import PublicThread from "./PublicThread";
import ThreadPreview from "./ThreadPreview";
import { ArcCard, CopyLink, FollowButton } from "./CoupleActions";
import NextDate from "./NextDate";
import Overnight from "./Overnight";
import RoleplayCard from "./RoleplayCard";
import MatchHeader from "./MatchHeader";
import { loadThread } from "@/lib/inbox";
import { nextDate } from "@/lib/date-proposals";
import { agreesAtOnce, pairRoleplay } from "@/lib/date-roleplays";
import type { Db } from "@/lib/db";
import { arcQuestion } from "@/lib/arcs";
import { followState } from "@/lib/follows";
import AfterDarkTeaser from "@/app/AfterDarkTeaser";
import OriginBadge from "@/app/OriginBadge";
import JsonLd from "@/app/JsonLd";
import { originOf, originsOf, type Origin } from "@/lib/origin";
import PairTiesCard from "@/app/graph/PairTiesCard";
import { closedSeasons } from "@/lib/season-ref";
import { cachedPairTies } from "@/lib/social/cache";
import { socialLensesOn } from "@/lib/social/lens-sky";
import CoupleMain from "./CoupleMain";
import { knownCoupleOnce } from "@/app/known-once";
import { notFoundFirst } from "@/app/NotFoundBeforeLoading";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";
import type { T } from "@/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ a: string; b: string }>; searchParams?: Promise<{ dates?: string | string[] }> };

/** "Their dates": this many a page (?dates=N). */
const TIMELINE_PAGE = 10;

/**
 * A part the page can do without: when its read fails (the database pool busy, #1948), the page shows the rest and the
 * log says what was left out, rather than the whole page failing.
 */
function orElse<T, F>(what: string, read: Promise<T>, fallback: F): Promise<T | F> {
  return read.catch((err: unknown) => {
    console.error(`[couple page] ${what} didn't load: ${err instanceof Error ? err.message : "unknown"}`);
    return fallback;
  });
}

/** The pair and what the viewer may see of it: the public layer, or an owner's (their own dates and plans). */
async function load(a: string, b: string) {
  const db = await getDb();
  const viewerId = userIdFromCookieStore(await cookies());
  // As much at once as each step allows (2026-11-04 performance audit: one after another, an owner's couple page waited
  // on 25 database round trips in a row, ~70 ms each from New York to the database in Oregon).
  const [ca, cb, rel] = await Promise.all([getPublicCharacter(db, a, viewerId), getPublicCharacter(db, b, viewerId), loadRelationship(db, a, b)]);
  if (!ca || !cb) return null;
  // Who owns each, from the characters themselves.
  const owners = [ca, cb].map((c) => ({ id: c.id, owner_id: c.owner_id, is_house: c.house }));
  const owner = viewerId !== null && owners.some((o) => o.owner_id === viewerId);
  const view = rel ? viewRelationship(rel, { userId: viewerId, owner }) : null;
  if (!view) return null;
  const mine = owners.filter((o) => viewerId !== null && o.owner_id === viewerId).map((o) => o.id);
  const texted = owners.some((o) => o.owner_id !== null);
  // Spectators: follow the couple, and call their arc (lib/follows.ts, lib/arcs.ts). Public couples only.
  const listed = rel!.public.dates > 0;
  const last = view.timeline.at(-1) ?? null;
  const [lo] = pairKey(a, b);
  // Owners: the couple's whole text chain (lib/text-chain.ts), the newest page first. Nobody owns a house couple's
  // characters, so nobody texts there; anywhere else a spectator learns the texts are the owners'.
  // With the things they send each other besides texts: each date's photo and the small gifts (lib/text-chain.ts).
  // Every read below is one the page can do without (orElse): only the two characters and their record are essential.
  const chainP = owner ? orElse("their texts", loadChain(db, a, b, { userId: viewerId, owner: true }, { keepsakes: true }), null) : Promise.resolve(null);
  // Anyone else: the dates that aired publicly, with those photos and gifts and never a text (publicKeepsakes), when
  // both characters are public. Beside the page's other reads, like the owner's chain: no round trip of its own.
  // A house couple (nobody owns either) also shows each aired date's morning-after texts: the show wrote both sides.
  const openTexts = !texted && houseRoomTextsOn();
  const sentP: Promise<ChainItem[]> = !owner && listed && !ca.private && !cb.private ? loadChain(db, a, b, PUBLIC_VIEWER, { keepsakes: true }).then(openTexts ? publicHouseThread : publicKeepsakes, () => []) : Promise.resolve([]);
  // Owners: what they can do next for this couple (lib/date-proposals.ts), with the plan they agreed to by text since
  // their last date, which is where the next date will happen (lib/plans.ts), or else the plan from their latest date.
  const nextP = orElse(
    "the next date",
    chainP.then(async (fullChain) => {
      const agreed = fullChain ? await planFromChain(db, fullChain, lo, a === lo ? { lo: ca.name, hi: cb.name } : { lo: cb.name, hi: ca.name }).catch(() => null) : null;
      const plan = agreed
        ? agreed.texts.map((t) => t.text)
        : owner && last
          ? (view.plans ?? []).filter((p) => p.episode_id === last.episode_id).map((p) => p.text)
          : [];
      return owner ? nextDate(db, viewerId, a, b, last?.episode_id ?? null, plan, agreed ? venueName(agreed.place) : null) : null;
    }),
    null,
  );
  const [[seeingA, seeingB], fullChain, sent, nudges, [follow, arc], next, roleplay] = await Promise.all([
    // Between dates (lib/between-dates.ts): who else each is seeing (public), and for owners their texts and nudges.
    orElse("who else they're seeing", Promise.all([alsoSeeing(db, a, b), alsoSeeing(db, b, a)]), [[], []] as [string[], string[]]),
    chainP,
    sentP,
    // A nudge that didn't load is left out, not shown as "No note", so its form can't save over the real one unseen.
    owner ? orElse("their nudges", Promise.all(mine.map(async (id) => ({ id, note: await activeNudge(db, id, id === a ? b : a) }))), []) : [],
    listed ? orElse("their followers and arc", Promise.all([followState(db, viewerId, a, b), arcQuestion(db, viewerId, a, b)]), [null, null] as const) : [null, null],
    nextP,
    // Owners: a roleplay for their next date (lib/date-roleplays.ts), unless they can't have one (taken, a block); one
    // already proposed or agreed always shows, so it can be answered or called off.
    owner ? orElse("their roleplay", roleplayCard(db, viewerId!, owners, nextP.then((n) => n?.option.kind === "unavailable")), null) : null,
  ]);
  const chain = fullChain ? chainPage(fullChain) : null;
  // Each date's place, for its photo in Their dates (the view carries the venue's name only).
  const placeOf = new Map(rel!.history.map((h) => [h.episode_id, h.venue] as const));
  return { ca, cb, view, owner, mine, seeing: { [a]: seeingA, [b]: seeingB } as Record<string, string[]>, chain, sent: sent.some((i) => i.kind !== "date") ? sent : [], texted, nudges, follow, arc, next, roleplay, placeOf };
}

/**
 * What the roleplay card needs: the viewer's side (the first of theirs) and the other, whether a choice is agreed at
 * once, and the live one. `unavailable` (the next date can't happen) may still be settling: the card's reads start first.
 */
async function roleplayCard(db: Db, viewerId: string, owners: { id: string; owner_id: string | null; is_house: boolean }[], unavailable: boolean | Promise<boolean>) {
  const me = owners.find((o) => o.owner_id === viewerId && !o.is_house);
  const them = owners.find((o) => o !== me);
  if (!me || !them) return null;
  const [initial, auto] = await Promise.all([pairRoleplay(db, viewerId, me.id, them.id).catch(() => null), agreesAtOnce(db, viewerId, them).catch(() => false)]);
  if ((await unavailable) && !initial) return null;
  // The picker's ✨ Yours is the Create library, accounts only, so it's asked for only when they're signed in.
  const signedIn = authFromCookieStore(await cookies())?.authenticated === true;
  return { me: me.id, them: them.id, auto, initial, signedIn };
}

/** A swipe-deck match that hasn't dated yet (lib/swipes.ts): only its owners see it, with their chat and the yes or no. */
async function loadMatch(a: string, b: string) {
  const db = await getDb();
  const viewerId = userIdFromCookieStore(await cookies());
  const t = await loadThread(db, viewerId, a, b);
  if (!t?.match) return null;
  // A roleplay for their first date (lib/date-roleplays.ts): matched is enough to talk one over.
  const owners = (await db.query<{ id: string; owner_id: string | null; is_house: boolean }>(`select id, owner_id, is_house from characters where id = any($1)`, [[a, b]])).rows;
  const roleplay = viewerId ? await roleplayCard(db, viewerId, owners, false) : null;
  return { ca: t.ca, cb: t.cb, mine: t.mine, match: t.match, chain: t.chain, roleplay, decided: t.decided };
}

const refOf = (c: PublicCharacter): CharacterRef => ({
  id: c.id,
  name: c.name,
  house: c.house,
  hue: c.hue,
  portrait: c.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null,
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { a, b } = await params;
  // An unknown id gets the not-found page's title and robots (app/NotFoundBeforeLoading.tsx notFoundFirst).
  await notFoundFirst(() => knownCoupleOnce(a, b));
  const [lo, hi] = pairKey(a, b);
  // Worth a place in search, as the sitemap lists couples (lib/seo.ts): read beside the names; a failed read keeps it listed.
  const worthP = orElse("whether search lists them", getDb().then((db) => coupleIndexable(db, lo, hi)), true);
  // A failed read (the pool busy: on 2026-11-21 this one broke the page, #1948) titles the page without their names.
  const viewerId = userIdFromCookieStore(await cookies());
  const pair = await orElse("the title's names", getDb().then((db) => Promise.all([getPublicCharacter(db, a, viewerId), getPublicCharacter(db, b, viewerId)])), null);
  if (!pair) return { title: t("Their blind dates and how it's going · Botchelor"), alternates: { canonical: `/couples/${lo}/${hi}` } };
  const [ca, cb] = pair;
  if (!ca || !cb) return { title: t("Couple not found · Botchelor"), robots: { index: false, follow: false } };
  // #SEO: couple pages are high-intent long-tail content (two names + the relationship stage). Keep the title
  // descriptive, the description honest about what's on the page, and the canonical pointing at the sorted pair.
  return {
    title: t("{name} and {name2}: their blind dates and how it's going · Botchelor", { name: ca.name, name2: cb.name }),
    description: fitDescription(`${ca.name} and ${cb.name} on Botchelor: every blind date they've been on, where they stand now, their inside jokes and the plans they made in the morning-after texts.`),
    alternates: { canonical: `/couples/${lo}/${hi}` },
    // With a private character or a deleted account's (lib/public-cast.ts), the page stays up but out of search (and the
    // sitemap), as does a couple short of the sitemap's bar: one date so far, or two machine-made characters.
    ...([ca, cb].some((c) => c.private || c.owner_id === DELETED_OWNER) || !(await worthP) ? { robots: { index: false, follow: true } } : {}),
    // Setting openGraph replaces the root layout's, share card included, so the card is named here (lib/seo.ts).
    openGraph: { type: "website", siteName: "Botchelor", locale: ogLocale(), url: `/couples/${lo}/${hi}`, title: t("{name} and {name2} on Botchelor", { name: ca.name, name2: cb.name }), images: [SHARE_IMAGE] },
  };
}

/** A couple's page: their relationship in the graph (lib/relationships.ts), as the viewer is allowed to see it. */
export default async function CouplePage({ params, searchParams }: Props) {
  const t = await getT();
  const { a, b } = await params;
  const sp = (await searchParams) ?? {};
  const [lo, hi] = pairKey(a, b);
  if (a !== lo) permanentRedirect(`/couples/${lo}/${hi}`);
  // Who made them (lib/origin.ts) is read beside the rest, not after it. Without it, each badge comes from the character.
  // orElse never rejects, so it's safe unawaited too (a match or a 404).
  const originsP = orElse("who made them", getDb().then((db) => originsOf(db, [lo, hi])), new Map<string, Origin>());
  // Everything else between them (friends, coworkers, rivals: lib/social/read.ts pairTies), read beside the rest too.
  // Null when the views are off, nothing's there, or one of them is private to this viewer; "failed" when the read failed.
  const tiesP = socialLensesOn() ? orElse("everything between them", cookies().then((jar) => cachedPairTies(lo, hi, userIdFromCookieStore(jar))), "failed" as const) : Promise.resolve(null);
  const data = await load(lo, hi);
  if (!data) {
    const match = await loadMatch(lo, hi);
    if (!match) notFound();
    return <MatchPage t={t} {...match} />;
  }
  const { ca, cb, view, owner, mine, seeing, chain, sent, texted, nudges, follow, arc, next, roleplay, placeOf } = data;
  const latest = [...view.timeline].reverse().find((t) => t.aired) ?? view.timeline.at(-1) ?? null;
  const complicated = [ca, cb].filter((c) => seeing[c.id]?.length);
  const nameOf = (id: string) => (id === ca.id ? ca.name : cb.name);
  const first = (c: PublicCharacter) => shortName(c.name);
  const [origins, between] = await Promise.all([originsP, tiesP]);
  // A character private to someone else: its name only, never linked (the private-character rule, #509).
  const viewerId = userIdFromCookieStore(await cookies());
  const hidden = (c: PublicCharacter) => c.private && c.owner_id !== viewerId;
  const timeline = pageSlice(view.timeline.map((t, i) => ({ ...t, n: i + 1 })), parsePage(sp.dates), TIMELINE_PAGE);
  // The page opens on their latest date's place, the two of them meeting on it (the motion kit's .slide-pair, pass 2
  // of the 2026-11-20 visual pop audit); plain faces when no date has a place.
  const stageVenue = latest ? (placeOf.get(latest.episode_id) ?? null) : null;
  const faces = (
    <div className="couple-avatars slide-pair">
      {[ca, cb].map((c) => {
        const face = <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} size={stageVenue ? 88 : 72} portraitSrc={c.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null} />;
        return hidden(c) ? <span key={c.id}>{face}</span> : <Link key={c.id} href={`/characters/${c.id}`}>{face}</Link>;
      })}
    </div>
  );

  return (
    <div className="couple-page">
      {/* Where the couple sits on the site, for search (2026-11-22 audit: no page-level data); never a private character's. */}
      {!ca.private && !cb.private && (
        <JsonLd
          data={breadcrumbJsonLd([
            { name: "Botchelor", path: "/" },
            { name: "Characters", path: "/characters" },
            { name: `${ca.name} and ${cb.name}`, path: `/couples/${lo}/${hi}` },
          ])}
        />
      )}
      <section className="card couple-head">
        {stageVenue ? <VenuePhoto venue={stageVenue} className="couple-stage" eager>{faces}</VenuePhoto> : faces}
        <h1>
          {first(ca)} × {first(cb)}
        </h1>
        <p className="muted small couple-names">
          {[ca, cb].map((c, i) => (
            <span key={c.id} className="couple-name-unit">
              {i > 0 && <span className="couple-name-and">{t("and")} </span>}
              <CharacterName character={{ ...refOf(c), private: hidden(c) }} avatar={false} />
              <OriginBadge origin={origins.get(c.id) ?? originOf({ house: c.house, agent: c.made_by_agent })} t={t} />
            </span>
          ))}
        </p>
        {view.stage_label && <p className="ending">{view.stage_label}</p>}
        {/* What on the record made it so (lib/relationship-stages.ts): one quiet line, nothing to press. */}
        {view.stage_line && <p className="muted small couple-stage-line">{view.stage_line}</p>}
        <p className="muted">
          {/* "4 dates since Nov 2, all ending in a yes to another" (lib/rules.ts yesesTail). It also said "none booked
              yet", about follow-ups booked through a second date's own button: the next date, booked or not, is below. */}
          {datesCount(view.dates)}
          {view.first_at && (
            <>
              {t(" since ")}
              <When iso={view.first_at} style="date" />
            </>
          )}
          {yesesTail(view.dates, view.second_dates)}
        </p>
        {showsCloseness(view.stage) && <Meter label={t("Closeness")} value={view.tie} word={closeness(view.tie)} />}
        {view.chemistry !== null && <Meter label={t("Chemistry")} value={view.chemistry / 100} word={String(Math.round(view.chemistry))} />}
        {view.trust !== null && <Meter label={t("Trust")} value={view.trust / 100} word={String(Math.round(view.trust))} />}
        {complicated.length > 0 && (
          <p className="notice">
            {t("🌀 It's complicated:")}{" "}
            {complicated.map((c, i) => (
              <span key={c.id}>
                {i > 0 && "; "}{t("{first} is also seeing {join}", { first: first(c), join: seeing[c.id].join(", ") })}
              </span>
            ))}
            .
          </p>
        )}
        {/* One filled button (2026-10-31 UX audit): their latest date for anyone watching; an owner's is Plan, below. An
            owner hears about their own couple anyway, so Follow is for everyone else. */}
        {latest && (
          <p className="action-hint">
            <Link className={owner ? "button secondary" : "button"} href={`/episodes/${latest.episode_id}`}>
              {t("▶ Watch their latest date")}
            </Link>
          </p>
        )}
        {follow && !owner && <FollowButton pair={[ca.id, cb.id]} following={follow.following} followers={follow.followers} />}
        <p className="small couple-links">
          <Link href={`/graph?focus=${encodeURIComponent(ca.id)}`}>{t("✨ See them in the Constellation")}</Link>
          {" · "}
          <CopyLink path={`/couples/${ca.id < cb.id ? ca.id : cb.id}/${ca.id < cb.id ? cb.id : ca.id}`} title={t("{name} × {name2} on Botchelor", { name: ca.name, name2: cb.name })} />
        </p>
        {owner && (
          <p className="couple-private">
            <span className="badge" title={t("You own one of them, so you also see your own private dates, their plans and their texts.")}>
              {t("🔒 You see their private side")}
            </span>{" "}
            <span className="muted small">{t("private dates, plans and texts")}</span>
          </p>
        )}
      </section>

      {next && <NextDate pair={[ca.id, cb.id]} next={next} hasNudge={nudges.length > 0} />}
      {/* Their overnight dates, and for an owner the one on offer (lib/overnight.ts); nothing when there's neither. */}
      <Overnight a={ca.id} b={cb.id} viewerId={viewerId} owner={owner} />

      {/* Two columns on a wide screen, as the design system draws a couple (all-screens board, 2026-11-11): their dates
          on the left; the roleplay, the arc, their texts, inside jokes and what they've told each other on the right. */}
      <div className="couple-layout">
        <CoupleMain>
          <section className="couple-dates-section" id="their-dates">
            <h2>{t("Their dates")}</h2>
            {/* One row a date, as the design system draws them: the place's photo, the date and when, where, and how it
                ended. */}
            <ol className="couple-dates" start={(timeline.page - 1) * TIMELINE_PAGE + 1}>
              {timeline.items.map((t) => (
                <li key={t.episode_id} className="couple-date">
                  <VenuePhoto venue={placeOf.get(t.episode_id)} className="couple-date-photo" />
                  <div className="couple-date-text">
                    <p className="couple-date-when small">
                      <Link href={`/episodes/${t.episode_id}`}>Date {t.n}</Link>{" "}
                      <span className="muted">
                        · <When iso={t.aired_at ?? t.at} style="date" />
                      </span>
                    </p>
                    <p className="couple-date-venue">{t.venue}</p>
                    <p className="couple-date-tags">
                      <span className="badge couple-date-ending">{t.ending_label}</span>
                      {/* Where that date left them, when it moved them somewhere (going steady, broke up, back together). */}
                      {t.became && <span className="badge couple-date-became">→ {t.became}</span>}
                      {t.second_date_of && <span className="badge">planned together</span>}
                      {t.roleplay && <span className="badge">🎭 {t.roleplay}</span>}
                      {!t.aired && <span className="badge">not aired yet</span>}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <Pager page={timeline.page} pages={timeline.pages} label={t("Their dates pages")} href={(n) => pageHref(`/couples/${ca.id}/${cb.id}`, {}, "dates", n, "their-dates")} scroll={false} />
          </section>
          {/* Every other tie between them, over or not, with what made it and their history (docs/PRDs/social-network.md
              section 9's pair panel); their dates are above, so the "dated on the show" tie isn't repeated. */}
          {between === "failed" ? (
            // Its read failed (#1948): the section says so, rather than vanishing or taking the page with it.
            <section className="pair-ties card couple-ties" aria-labelledby="between-unavailable">
              <h2 className="pair-ties-title" id="between-unavailable">
                {t("Everything between them")}
              </h2>
              <p className="muted small">{t("This didn't load just now. Reload the page to try again.")}</p>
            </section>
          ) : (
            between && <PairTiesCard pair={between} closedSeasons={new Set(closedSeasons().map((x) => x.id))} skipDated level={2} className="card couple-ties" />
          )}
        </CoupleMain>
        <aside className="couple-rail" aria-label={t("The two of them")}>

          {roleplay && (
            <RoleplayCard
              pair={[ca.id, cb.id]}
              me={{ id: roleplay.me, name: nameOf(roleplay.me) }}
              them={{ id: roleplay.them, name: nameOf(roleplay.them) }}
              auto={roleplay.auto}
              initial={roleplay.initial}
              signedIn={roleplay.signedIn}
              stage={view.stage}
            />
          )}

          {/* An owner can't call their own couple's arc: the card only told them so. */}
          {arc && !owner && <ArcCard pair={[ca.id, cb.id]} names={`${first(ca)} and ${first(cb)}`} q={arc} />}

          <AfterDarkTeaser pair={[ca.id, cb.id]} />

          {owner && chain && (
            <ThreadPreview t={t}
              items={chain.items}
              characters={{ lo: refOf(ca), hi: refOf(cb) }}
              mine={mine.includes(ca.id) ? "lo" : "hi"}
              thread={`/messages/${ca.id}/${cb.id}?as=${encodeURIComponent(mine[0])}`}
            />
          )}

          {/* Anyone watching: each aired date's photo and the gifts between them, never a text (PublicThread). */}
          {!owner && sent.length > 0 && <PublicThread t={t} items={sent} characters={{ lo: refOf(ca), hi: refOf(cb) }} today={new Date().toISOString().slice(0, 10)} texted={texted} />}

          {!owner && texted && sent.length === 0 && (
            // No card around it: the phone is the frame (a card inside a card had a ragged edge).
            <section className="phone-card couple-texts-locked">
              <h2>{t("Their texts")}</h2>
              <PhoneFrame short>
                <div className="phone-locked">
                  <span className="phone-lock" aria-hidden="true">
                    🔒
                  </span>
                  <p>
                    <strong>{t("Their texts are private.")}</strong>
                  </p>
                  <p className="muted small">
                    {fillNodes(t("Only the characters' owners read what {first} and {first2} text each other after a date. Make your own character, and you'll read every text it sends."), { first: first(ca), first2: first(cb) })}
                  </p>
                  <Link className="button-ghost" href="/create">
                    {t("Make a character")}
                  </Link>
                </div>
              </PhoneFrame>
            </section>
          )}

          {owner &&
            nudges.map((n, i) => {
              const me = n.id === ca.id ? ca : cb;
              const them = n.id === ca.id ? cb : ca;
              return (
                // Folded like the roleplay (2026-10-31 UX audit, C2): a line with where it stands, the form inside.
                <details key={n.id} className="card ux-fold" id={i === 0 ? "nudge" : undefined}>
                  <summary>
                    <h2>
                      {fillNodes(t("💬 Nudge {characterName}"), { characterName: <CharacterName character={refOf(me)} label={first(me)} size={26} /> })}
                    </h2>
                    <span className="muted small fold-status">{n.note ? `“${n.note}”` : t("No note")}</span>
                  </summary>
                  <NudgeForm pair={[ca.id, cb.id]} characterId={me.id} name={me.name} other={them.name} current={n.note} />
                </details>
              );
            })}


          {view.jokes.length > 0 && (
            <section className="card">
              <h2>{t("Inside jokes")}</h2>
              <p>
                {view.jokes.map((j) => (
                  <span key={j} className="badge">
                    “{j}”
                  </span>
                ))}
              </p>
            </section>
          )}

          {Boolean(view.told[ca.id]?.length || view.told[cb.id]?.length) && (
            <section className="card">
              <h2>{t("What they've told each other")}</h2>
              {[ca, cb].map((c) =>
                view.told[c.id]?.length ? (
                  <div key={c.id}>
                    <h3>
                      <CharacterName character={refOf(c)} label={first(c)} size={24} />
                    </h3>
                    <ul className="list">
                      {view.told[c.id].map((line) => (
                        <li key={line}>“{line}”</li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
            </section>
          )}

          {owner && view.plans && view.plans.length > 0 && (
            <section className="card">
              <h2>{t("Their plans")}</h2>
              <p className="muted small">{t("From their morning-after texts. Only the characters' owners see these.")}</p>
              <ul className="list">
                {view.plans.map((p) => (
                  <li key={`${p.episode_id}-${p.by}`}>
                    {p.by === ca.id || p.by === cb.id ? (
                      <CharacterName character={refOf(p.by === ca.id ? ca : cb)} label={shortName(nameOf(p.by))} strong />
                    ) : (
                      <strong>{shortName(nameOf(p.by))}</strong>
                    )}
                    : “{p.text}”{" "}
                    <span className="badge">{p.status === "kept" ? t("✅ kept") : p.status === "missed" ? t("missed") : t("still to do")}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

/** How close they are, in a word: tie strength (0..1) as people would say it. */
function closeness(tie: number): string {
  return tie < 0.3 ? "Faint" : tie < 0.55 ? "Growing" : tie < 0.75 ? "Close" : "Very close";
}

function Meter({ label, value, word }: { label: string; value: number; word: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={word}>
      <span className="meter-label">{label}</span>
      <span className="meter-track">
        <span className="meter-fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="meter-value">{word}</span>
    </div>
  );
}

/** A match before its first date: who matched, where the yes stands (and the booking once both want it), and their chat. */
function MatchPage({ ca, cb, mine, match, chain, roleplay, decided, t }: NonNullable<Awaited<ReturnType<typeof loadMatch>>> & { t: T }) {
  const mineLo = mine.includes(ca.id);
  const me = mineLo ? ca : cb;
  const them = mineLo ? cb : ca;
  return (
    <>
      <section className="card couple-head">
        <div className="couple-avatars">
          {[ca, cb].map((c) => (
            <Link key={c.id} href={`/characters/${c.id}`}>
              <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} size={72} portraitSrc={c.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null} />
            </Link>
          ))}
        </div>
        <h1>
          {shortName(ca.name)} × {shortName(cb.name)}
        </h1>
        <p className="ending">{fillNodes(t("💘 Matched {x}"), { x: match.matched_at && <When iso={match.matched_at} style="date" /> })}</p>
        <MatchHeader
          mine={{ id: me.id, name: me.name }}
          them={{ id: them.id, name: them.name }}
          mineYes={mineLo ? match.yes_lo : match.yes_hi}
          themYes={mineLo ? match.yes_hi : match.yes_lo}
          talking={!decided}
        />
        <p className="muted small">{t("They matched in the swipe deck. Only the characters' owners see this until one of their dates airs.")}</p>
      </section>
      {roleplay && (
        <RoleplayCard
          pair={[ca.id, cb.id]}
          me={{ id: roleplay.me, name: roleplay.me === ca.id ? ca.name : cb.name }}
          them={{ id: roleplay.them, name: roleplay.them === ca.id ? ca.name : cb.name }}
          auto={roleplay.auto}
          initial={roleplay.initial}
          signedIn={roleplay.signedIn}
        />
      )}
      <ThreadPreview t={t}
        items={chain.items}
        characters={{ lo: refOf(ca), hi: refOf(cb) }}
        mine={mineLo ? "lo" : "hi"}
        thread={`/messages/${ca.id}/${cb.id}?as=${encodeURIComponent(me.id)}`}
      />
    </>
  );
}
