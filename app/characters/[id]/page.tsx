import { sessionsSignable } from "@/lib/auth";
import { languageName, languageNameIn } from "@/lib/language";
import { PG_FIELD_LABELS } from "@/lib/pg-public";
import { knownToSql } from "@/lib/brought";
import { shortName } from "@/lib/names";
import { fillNodes } from "@/app/fillNodes";
import { getLocale, getMetaT, getT } from "@/lib/i18n/server";
import { listIn, midSentence, rowIn } from "@/lib/i18n/words";
import { NotInStoreApp } from "@/app/StoreApp";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar, { tapePoster } from "@/app/Avatar";
import Icon from "@/app/Icon";
import { AI_FICTION, AiFiction, AiTag } from "@/app/AiLabel";
import CharacterName from "@/app/CharacterName";
import { introOf } from "@/lib/cast-intros";
import Credits from "./Credits";
import { characterCredits, characterCreditsOn } from "@/lib/profile/credits";
import CastFlair from "@/app/CastFlair";
import { flairOf, flairShown, PAGE_FLAIR } from "@/lib/show-flair";
import { castingBadgesOf, castingLead, type Casting } from "@/lib/casting";
import { seasonPageLiveOn } from "@/lib/season-page";
import { seasonPath } from "@/lib/season-ref";
import { shared } from "@/lib/shared-cache";
import { CARD_BACKDROP_SIZE, cardBackdrop, characterPortrait, sized, stagePicture, venueBackdrop } from "@/lib/portraits";
import CharacterFigure from "@/app/stage/CharacterFigure";
import Silhouette from "@/app/stage/Silhouette";
import { showSetPath } from "@/lib/show-sets";
import Pager from "@/app/Pager";
import { pageHref, pageOf as pageSlice, parsePage } from "@/lib/paging";
import { portraitPathSql, withPortraits } from "@/lib/assets";
import JsonLd from "@/app/JsonLd";
import { breadcrumbJsonLd, characterIndexable, characterJsonLd, fitDescription, ogLocale } from "@/lib/seo";
import { getDatingProfile } from "@/lib/dating";
import { hobbyIn, moodLabel, profileComplete, profileNeeds, type CharacterExtras } from "@/lib/extras";
import { archetypeLabel, goalLabel } from "@/lib/kinds";
import ProfileDetails from "./ProfileDetails";
import StudioStrip from "@/app/StudioStrip";
import { studioStrip } from "@/lib/studio-strip";
import { PREMIUM_HOUSE_CHARACTERS } from "@/lib/house";
import { isShowDate } from "@/lib/show-spoilers";
import { ensureAgentHandle } from "@/lib/agent-handle";
import { getDb } from "@/lib/db";
import { getCharacterDatesPage, getPublicCharacter } from "@/lib/game";
import { isAdmin } from "@/lib/admins";
import { hasJobKey } from "@/lib/connections";
import { CLIP_TOKEN_COST, episodeAllowance } from "@/lib/allowance";
import { loadCharacter } from "@/lib/character";
import { thisWeek } from "@/lib/life";
import { castSecrets, ownSecretsCard } from "@/lib/cast-secrets";
import { Secrets } from "./Secrets";
import PageTabs from "./PageTabs";
import { describeTemperament } from "@/lib/temperament";
import { describeDrift, describeForgets, loadCharacterMemory, loadForgets, stageFor } from "@/lib/memory";
import { loadLessons } from "@/lib/character-lessons";
import { getCharacterRatings } from "@/lib/ratings";
import { loadOvernightMarks, OvernightMarksList } from "./OvernightMarks";
import { relationshipsOf, viewRelationship } from "@/lib/relationships";
import { authFromCookieStore, userIdFromCookieStore } from "@/lib/http";
import { DELETED_OWNER, endingLabel, pronounsIn, VOICE_MAX } from "@/lib/rules";
import RatingButtons from "./RatingButtons";
import BenchScorecard from "./BenchScorecard";
import Reviews from "./Reviews";
import { reviewableNow, reviewSummary } from "@/lib/reviews";
import OwnerControls from "./OwnerControlsLazy";
import AuditionPanel from "./AuditionPanel";
import TapePanel from "./TapePanel";
import { newestTape, tapeStateFor, tapesOff } from "@/lib/audition-tape-read";
import { myAudition } from "@/lib/auditions";
import { showIdeasOn } from "@/lib/show-ideas-switch";
import { INVITE_COOKIE, inviteFromCookie, invitePath } from "@/lib/casting-invite-shared";
import { inviteView, loadInvite } from "@/lib/casting-invites";
import { isTalkLevel, type TalkLevel } from "@/lib/talk";
import { partnerStyleOf } from "@/lib/partners";
import { sponsorOf } from "@/lib/money/sponsored";
import { moneyOn } from "@/lib/money/switches";
import { tipsFor } from "@/lib/money/tips";
import TipCreator from "./TipCreator";
import { BuyTemplate } from "@/app/market/MarketForms";
import { listingForCharacter } from "@/lib/money/marketplace";
import { adoptedLine, whileAwayOf } from "@/lib/activity";
import { backingBoard } from "@/lib/backing";
import { BackThem } from "@/app/BackCast";
import { isFanCast, isOnSeasonCast, seasonIdAt, seasonMonth, showCastIds } from "@/lib/season-cast";
import { stepInAccessFromCookies } from "@/lib/step-in-access";
import { characterVerb, makeHref, textVerb } from "@/lib/character-verb";
import { rememberedCharacter } from "@/lib/current-character";
import { companionAllowed, companionEligible } from "@/lib/companion";
import { companionDateOpener, companionOpen } from "@/lib/companion-shared";
import { firstTextFor } from "@/lib/companion-preview";
import IncomingText from "@/app/companion/IncomingText";
import TalkButton from "@/app/companion/TalkButton";
import PhoneActionBar from "@/app/PhoneActionBar";
import { companionGuestFromCookies } from "@/lib/companion-access";
import LearnedPanel from "./LearnedPanel";
import LifePanel from "./LifePanel";
import { extCards } from "@/lib/persona-ext-host";
import { loadLifeAll } from "@/lib/life-record";
import OriginalityPanel from "@/app/create/OriginalityPanel";
import StoryPanel from "./StoryPanel";
import TalkPanel from "./TalkPanel";
import Circle from "@/app/Circle";
import { loadCircle } from "@/lib/story-map";
import { characterTalk } from "@/lib/character-talk";
import { characterFollowOn, characterFollowState } from "@/lib/character-follows";
import { characterNowOn, shapeNow } from "@/lib/character-now";
import { FollowToggle, ShareButton } from "./HeaderActions";
import IntroClip from "./IntroClip";
import RightNow from "./RightNow";
import MightKnow from "./MightKnow";
import TheirPeople from "./TheirPeople";
import HeartseaseCard from "./HeartseaseCard";
import { placeMenu, theirPeople } from "@/lib/social/declare";
import { socialLensesOn } from "@/lib/social/lens-sky";
import { PERSONA_OWNER_PREFIX } from "@/lib/step-in-shared";
import { storyView } from "@/lib/story-state";
import AfterDarkTeaser from "@/app/AfterDarkTeaser";
import CharacterSafety from "./CharacterSafety";
import AfterDarkPhotos, { afterDarkPhotosOf } from "./AfterDarkPhotos";
import OriginBadge from "@/app/OriginBadge";
import { originOf, originsOf } from "@/lib/origin";
import { ctaMine, dateCta } from "@/lib/date-cta";
import DateThisCharacter from "./DateThisCharacter";
import { adviceChairOf } from "@/lib/advice";
import { hostsPod, inPodPool } from "@/lib/pod";
import { wrappedYear } from "@/lib/wrapped";
import CharacterHub, { hubLinks } from "./CharacterHub";
import MixerJoin from "@/app/MixerJoin";
import ShareDateLink from "@/app/ShareDateLink";
import { accessHere } from "@/lib/adult/place";
import { adultAvailable } from "@/lib/adult/mode";
import { studioAccess } from "@/lib/adult/studio";
import { pgAccess } from "@/lib/studio/pg";
import { profilePhotos } from "@/lib/studio/profile-photos";
import { shotsFor } from "@/lib/show-shots-sql";
import { boothLines } from "@/lib/booth";
import { characterDatePhotos, type ShownDatePhoto } from "@/lib/studio/date-photos";
import DatePhotoWall from "./DatePhotoWall";
import { Booth } from "./Booth";
import { SHOT_LABELS, SHOT_ORDER } from "@/lib/show-shots-shared";
import { mediaAllowed } from "@/lib/jurisdiction";
import { afterDarkHref } from "@/lib/after-dark-host";
import { pronounForms } from "@/lib/pronoun-forms";
import { wholeSentences } from "@/lib/whole-sentences";
import { APPEARANCE_MAX, BIO_MAX, WANT_MAX } from "@/lib/field-limits";
import { soft } from "@/lib/soft";
import { knownCharacterOnce } from "@/app/known-once";
import { notFoundFirst } from "@/app/NotFoundBeforeLoading";

export const dynamic = "force-dynamic";

const PREMIUM_IDS = new Set(PREMIUM_HOUSE_CHARACTERS.map((c) => c.id));

/** `send`: a card's "Send {mine} on a date" (lib/character-verb.ts) names the sender; the date's confirm sheet opens on it. */
/** `text=1`: came from a clip's short address (lib/clip-text.ts), so the page opens on the text they've already sent. */
type Search = { rel?: string | string[]; dates?: string | string[]; send?: string | string[]; text?: string | string[] };
type Props = { params: Promise<{ id: string }>; searchParams?: Promise<Search> };

/** Their relationships on the card: this many a page (?rel=N). The date record pages itself (?dates=N, lib/game.ts). */
const RELATIONSHIPS_PAGE = 8;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { id } = await params;
  // An unknown id gets the not-found page's title and robots (app/NotFoundBeforeLoading.tsx notFoundFirst).
  await notFoundFirst(() => knownCharacterOnce(id));
  const c = await getPublicCharacter(await getDb(), id, userIdFromCookieStore(await cookies()));
  if (!c) return { title: t("Character not found · Botchelor"), robots: { index: false, follow: false } };
  if (c.private) return { title: t("{name} · Botchelor", { name: c.name }), robots: { index: false, follow: false } };
  // Indexed once they've aired a date or are on this season's cast (lib/seo.ts indexableCharacterSql); followed always.
  const indexable = await characterIndexable(await getDb(), c.id).catch(soft("character page: indexable", true));
  return {
    title: t("{name}, {age}: a contestant on Botchelor", { name: c.name, age: c.age }),
    // Fitted to a search result at a sentence or a word (it was cut at 200 characters, mid-word).
    description: fitDescription(`${c.name}, a contestant on Botchelor: ${c.bio} Wants: ${c.want}`),
    alternates: { canonical: `/characters/${c.id}` },
    // og:url names the same address. Setting openGraph replaces the root layout's whole, so the site's fields are said
    // again; no images, so ./opengraph-image stays the card, and the title and description still fill og:title and
    // og:description.
    openGraph: { type: "website", siteName: "Botchelor", locale: ogLocale(), url: `/characters/${c.id}` },
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
  };
}

/** A shareable contestant card: a character's public persona only (no dealbreaker, no soul). */
export default async function CharacterPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp: Search = (await searchParams) ?? {};
  const db = await getDb();
  // Their circle (lib/story-map.ts) starts with the page's first read: the week's map is one shared copy, and on a cold
  // one its reads overlap the page's early ones, not the wide one below (tests/perf-pages.test.ts).
  const circleP = loadCircle(db, id).catch(() => null);
  const cookieStore = await cookies();
  // In the viewer's language (docs/i18n.md); what their creator wrote stays as written.
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const viewerId = userIdFromCookieStore(cookieStore);
  // How many follow them and whether this viewer does (lib/character-follows.ts): one read, started beside the page's
  // first one for the same reason as the circle's, so it never joins the wide wave below. Null with CHARACTER_FOLLOW=0.
  const followP = characterFollowOn() ? characterFollowState(db, id, viewerId).catch(() => null) : Promise.resolve(null);
  // The confessional booth (lib/booth.ts): what they've said to camera, only lines already public. Beside the first read too.
  const boothP = boothLines(db, id).catch(() => []);
  const c = await getPublicCharacter(db, id, viewerId);
  if (!c) notFound();
  // The roleplay picker's ✨ Yours is the Create library, accounts only.
  const signedIn = authFromCookieStore(cookieStore)?.authenticated === true;
  // A private character (its owner's choice): everyone but the owner sees only its name.
  if (c.private && c.owner_id !== viewerId) {
    return (
      <article className="character-private">
        <p className="kicker">{t("Contestant")}</p>
        <h1>{c.name}</h1>
        <p className="muted">🔒 {t("Their creator keeps this character private.")}</p>
        <p>
          <Link href="/characters">← {t("Characters")}</Link>
        </p>
      </article>
    );
  }
  // Everything below starts at once (the 2026-11-04 performance audit: one after another, the owner's page waited on 29
  // database round trips in a row, ~70 ms each from New York to the database in Oregon). The owner is known from the
  // character itself, so nothing waits on the ratings to find out.
  const isOwner = Boolean(viewerId) && c.owner_id === viewerId;
  // A sponsored house character always shows who sponsors it (lib/money/sponsored.ts; nothing while MONEY_SPONSORED is off).
  const sponsorP = c.house ? sponsorOf(db, c.id).catch(soft("character page: sponsor", null)) : Promise.resolve(null);
  // A tip to the creator (lib/money/tips.ts): on someone else's public character, never the house's or your own.
  const tipOpen = moneyOn("tips") && !c.house && !c.private && !isOwner && c.owner_id !== DELETED_OWNER;
  const listingP = !c.house && !c.private && !isOwner ? listingForCharacter(db, c.id).catch(soft("character page: listing", null)) : Promise.resolve(null);
  const tipCountP = tipOpen ? tipsFor(db, c.id).then((t) => t.tips).catch(soft("character page: tips", 0)) : Promise.resolve(0);
  const auth = authFromCookieStore(cookieStore);
  const firstP = Promise.all([
    getCharacterDatesPage(db, id, viewerId, parsePage(sp.dates)),
    getCharacterRatings(db, id, viewerId),
    loadCharacterMemory(db, id),
    getDatingProfile(db, id, viewerId),
    reviewSummary(db, id, viewerId),
    // This season's cast's (lib/cast-secrets.ts), else what its creator says it's hiding (Go deeper). A failed read leaves it off.
    castSecrets(db, id)
      .then((cast) => cast ?? ownSecretsCard(db, id).then((own) => (own ? { ...own, own: true } : null)))
      .catch(() => null),
  ]);
  // Its life record (lib/life-record.ts): public entries for everyone, all of them and its field asks for its owner.
  const lifeP = loadLifeAll(db, id, { asks: isOwner })
    .then(({ entries, fields, asks, goals, days, shifts, ext, features }) => ({
      entries: isOwner ? entries : entries.filter((e) => e.visibility === "public"),
      fields,
      asks,
      goals,
      days,
      shifts: isOwner ? shifts : [],
      // Persona extensions (lib/persona-ext-host.ts) and the features its owner asked for (lib/feature-requests.ts).
      extensions: extCards(ext, isOwner ? "owner" : "public"),
      features: isOwner ? features : [],
    }))
    .catch(soft("character page: life record", null));
  // The owner also sees its private facts (marked as theirs alone); everyone else gets the public card.
  const shownExtrasP =
    isOwner && viewerId
      ? db.query<{ extras: CharacterExtras | null }>(`select extras from characters where id = $1 and owner_id = $2`, [id, viewerId]).then((r) => r.rows[0]?.extras ?? c.extras)
      : Promise.resolve(c.extras);
  // Its relationships in the graph (lib/relationships.ts), as this viewer may see them: the public layer, or the
  // owner's (with their own private dates). Strongest tie first.
  const edgesP = relationshipsOf(db, id);
  const relationshipsP = (async () => {
    const edges = await edgesP;
    const others = edges.map((r) => (r.lo === id ? r.hi : r.lo));
    // Each one's face, whether it's private to someone else (then: its name only, never linked) and whether its account
    // is still there (a deleted one's character stays only so aired dates keep both names).
    type Other = { id: string; name: string; hue: number | null; house: boolean; portrait: string | null; private: boolean; listed: boolean };
    const faces = new Map(
      others.length
        ? (
            await db.query<Other>(
              `select c.id, c.name, c.avatar_hue as hue, c.is_house as house, ${portraitPathSql("c")} as portrait,
                      (c.visibility = 'private' and c.owner_id is distinct from $2::text) as private,
                      c.owner_id is distinct from '${DELETED_OWNER}' as listed
                 from characters c where c.id = any($1) and ${knownToSql("c", "$2::text")}`,
              [others, viewerId],
            )
          ).rows.map((r) => [r.id, r])
        : [],
    );
    return edges
      .flatMap((rel) => {
        const otherId = rel.lo === id ? rel.hi : rel.lo;
        const other = faces.get(otherId);
        const view = viewRelationship(rel, { userId: viewerId, owner: isOwner });
        // No face: a character that's off the show, whose page and couple page don't exist for this viewer (lib/brought.ts).
        return other && view ? [{ otherId, other, path: `/couples/${rel.lo}/${rel.hi}`, view }] : [];
      })
      // Everyone but its owner never sees a private character here (its owner's choice), nor a deleted account's: their
      // couple pages stay, the card just doesn't list them (2026-11-21).
      .filter((r) => isOwner || (!r.other.private && r.other.listed))
      .sort((x, y) => y.view.tie - x.view.tie);
  })();
  // The owner's clip panel: admin (no paywall), their bought tokens, and whether they have a Google key.
  const clipP =
    isOwner && !c.house && viewerId
      ? Promise.all([
          isAdmin(db, viewerId),
          episodeAllowance(db, viewerId),
          hasJobKey(db, viewerId, "video"),
        ]).then(([admin, tokens, key]) => ({
          admin,
          boughtTokens: tokens.pack_left,
          hasKey: key,
          cost: CLIP_TOKEN_COST,
          // Baseline-still gate: Veo drifts without an image anchor, so a clip now needs an approved portrait first.
          hasPortrait: Boolean(c.portrait_asset_id),
        }))
      : Promise.resolve(null);
  // One partner or more (lib/partners.ts): public as a badge, the setting for the owner.
  const partnerStyleP = c.house ? Promise.resolve(null) : partnerStyleOf(db, id, viewerId);
  // What it left a Botchelor season with (lib/ceremony.ts: suitor, runner-up, final rose) and a walk-on's newest rose
  // (lib/casting.ts). Started with the rest; nothing for the house cast.
  const castingBadgesP = c.house ? Promise.resolve([]) : castingBadgesOf(db, id).catch(() => []);
  // Every season it has been in, as what, and what came of it (lib/profile/credits.ts): one statement, started with the rest.
  const creditsP = characterCreditsOn() ? characterCredits(db, [id], { viewerId }).then((m) => m.get(id) ?? [], () => []) : Promise.resolve([]);
  // The Botchelor's lead (lib/casting.ts castingLead, the home hero's same shared read): a house character, so only the
  // house cast asks. Their card says so ("December's lead"), not "Contestant card" (GPT review, 2026-11-16).
  const castingLeadP: Promise<Casting | null> = c.house ? shared("casting-lead", () => castingLead(db)).catch(() => null) : Promise.resolve(null);
  // The After Dark Studio for this character (lib/adult/studio.ts; David, 2026-10-24): its owner (or an admin, for the
  // house cast), where After Dark is open to them and pictures are allowed where they are (lib/jurisdiction.ts). Anyone
  // may open the Studio of the show's cast since 2026-11-30, but from After Dark (its Studio page, ↔ Switch): this show
  // page keeps the card to the owner and an admin, so After Dark doesn't come to the show's side for everyone.
  const studioP = (async () => {
    if (!auth?.authenticated) return null;
    if (!isOwner && !(await isAdmin(db, auth.userId))) return null;
    const here = await accessHere(db, auth).catch(() => null);
    if (!here?.entitled.ok || !mediaAllowed(here) || !(await adultAvailable(db))) return null;
    const r = await studioAccess(db, auth.userId, id);
    if (r.ok) return { href: afterDarkHref(`/after-dark/studio/${id}`), ready: true };
    return r.error === "not_switched_on" ? { href: afterDarkHref("/after-dark"), ready: false } : null;
  })().catch(() => null);
  // The PG Studio (lib/studio/pg.ts): safe photo shoots, for the owner (or an admin, for the house cast).
  const pgStudioP = (async () => {
    if (!auth?.authenticated) return false;
    return (await pgAccess(db, auth.userId, id)).ok;
  })().catch(() => false);
  // Step into the date (lib/step-in.ts): this season's house cast, for whoever it's open to (everyone, a visitor
  // without an account as a guest or asked to sign in; admins only at STEP_IN_OPEN=0). Null: not offered here.
  const stepInP = c.house && isOnSeasonCast(id) && !PREMIUM_IDS.has(c.id) ? stepInAccessFromCookies(db, auth, cookieStore).catch(() => null) : Promise.resolve(null);
  // Companions (lib/companion.ts): talk one to one with the house cast, the show's open cast or your own (admins until COMPANION_OPEN).
  // "talk", or "signin" for a signed-out visitor once companions are open to everyone and guests aren't (a guest tries a
  // few replies first, lib/companion-access.ts).
  const companionP = (async (): Promise<"talk" | "signin" | false> => {
    if (!auth?.authenticated) {
      if (!companionOpen() || !(await companionEligible(db, auth?.userId ?? "", id))) return false;
      return companionGuestFromCookies(auth, cookieStore) ? "talk" : "signin";
    }
    return (await companionAllowed(db, auth)) && (await companionEligible(db, auth.userId, id)) ? "talk" : false;
  })().catch(() => false as const);
  // What it does while its owner is away (lib/activity.ts), for the owner's controls; and in the same read, the creator
  // it's credited to: its owner's creator name, when they have one (lib/showcase.ts creator_profiles, opt-in and public).
  const awayP = c.house
    ? Promise.resolve(null)
    : db
        .query<{ while_away: string | null; created_via: string; adopted: boolean; companion_open: boolean; credit_handle: string | null; credit_name: string | null }>(
          `select c.while_away, c.created_via, c.adopted_at is not null as adopted, c.companion_open, cp.handle as credit_handle, cp.display_name as credit_name
             from characters c left join creator_profiles cp on cp.user_id = c.owner_id and not cp.hidden
            where c.id = $1`,
          [id],
        )
        .then((r) => r.rows[0] ?? null);
  // A casting invite its owner opened and hasn't used (lib/casting-invite-shared.ts INVITE_COOKIE): read only for the
  // owner carrying the cookie, for one quiet line below.
  const castingInvite = isOwner && !c.house ? inviteFromCookie(cookieStore.get(INVITE_COOKIE)?.value) : null;
  const inviteP = castingInvite ? loadInvite(db, castingInvite).then((row) => inviteView(row, viewerId)).catch(() => null) : Promise.resolve(null);
  // Next month's casting (lib/auditions.ts): only a person's own character made on the site can audition.
  const auditionP = awayP.then((away) =>
    isOwner && !c.house && away?.created_via === "web" && viewerId ? myAudition(db, auth ?? { userId: viewerId, authenticated: false }, id).catch(() => null) : null,
  );
  // Back them for the month (lib/backing.ts): only a season cast member's page carries the stake.
  const backingP = showCastIds().includes(id) ? backingBoard(db, viewerId).catch(() => null) : Promise.resolve(null);
  // Who made them (lib/origin.ts), and the "date this character" call to action under the header (lib/date-cta.ts).
  const originsP = originsOf(db, [id]);
  // An agent-made character links to its maker's public profile — by the agent's public handle (lib/agent-handle),
  // never its agent_id, which is a bearer token. The handle is assigned here the first time it's needed.
  const makerHandleP = originsP.then((o) => (o.get(id) === "agent" && c.owner_id ? ensureAgentHandle(db, c.owner_id).catch(() => null) : null));
  const mineP = isOwner ? Promise.resolve([]) : ctaMine(db, viewerId, { id, house: c.house });
  // Owner only: how much they talk (lib/talk.ts), and whether a text key makes marathon possible.
  const talkP =
    isOwner && !c.house && viewerId
      ? Promise.all([
          db.query<{ talk: string | null }>("select talk from characters where id = $1", [id]),
          hasJobKey(db, viewerId, "text"),
        ]).then(([t, key]) => ({ level: isTalkLevel(t.rows[0]?.talk) ? t.rows[0].talk as TalkLevel : "standard" as TalkLevel, hasTextKey: key }))
      : Promise.resolve(null);
  // Their profile photos: PG Studio pictures their owner pinned (lib/studio/profile-photos.ts).
  const photosP = profilePhotos(db, id);
  // The photos from their dates (lib/studio/date-photos.ts characterDatePhotos, 2026-11-29): for whoever may see each date.
  const datePhotosP = characterDatePhotos(db, id, viewerId).catch((): ShownDatePhoto[] => []);
  // Their published Studio pictures anyone may see (lib/studio-strip.ts; the 2026-11-28 showcase pass): the strip.
  // Their hello clip (lib/cast-intros.ts), read beside the rest rather than after it.
  const introP = introOf(db, c.id);
  const stripP = c.private ? Promise.resolve([]) : shared(`studio-strip:${id}`, () => studioStrip(db, { characterId: id, limit: 12 })).catch(() => []);
  // Their show kit (lib/show-shots.ts): the reveal, the rose, the confessional and the six faces drawn so far.
  const shotsP = shotsFor(db, [id]).then((s) => s[id] ?? null).catch(() => null);
  // Their own After Dark pictures of them, as blurred teasers: the owner's page only.
  const adPhotosP = isOwner && viewerId && !c.house ? afterDarkPhotosOf(c.id, viewerId).catch(() => null) : Promise.resolve(null);
  // Owner only: how the engine reads it on a date (its effective temperament, learned drift included).
  const loadedP = isOwner && !c.house ? loadCharacter(db, id) : Promise.resolve(null);
  const playsP = loadedP.then((l) => l?.signals ?? null);
  // Their audition tapes (lib/audition-tape-read.ts): the owner's panel, from the character loaded above (one more round
  // trip beside the rest), and for anyone who may see the character its newest tape. A tape is filmed to audition with:
  // off the show (lib/brought.ts) there's a panel only for one that's already filmed.
  const tapePanelP = loadedP.then(async (l) => {
    const panel = l && viewerId ? await tapeStateFor(db, viewerId, l, t).catch(soft("character page: tape panel", null)) : null;

    return panel && (!c.off_show || panel.making || panel.tapes.length > 0) ? panel : null;
  });
  const tapeNowP = c.private && !isOwner ? Promise.resolve(null) : newestTape(db, id).catch(soft("character page: tape", null));
  // Owner only: what it's been told to forget.
  const forgottenP = isOwner && !c.house ? loadForgets(db, id).then((f) => describeForgets(db, id, f)) : Promise.resolve(null);
  // Owner only: what it has learned about itself lately (lib/character-lessons.ts), each line forgettable.
  const lessonsP = isOwner && !c.house ? loadLessons(db, id).catch(() => null) : Promise.resolve(null);
  // Owner only: its story state (lib/story-state.ts): what it thinks of people, what it has heard, this week's want; and
  // which of its sources are dates (linked) rather than scenes.
  const storyP =
    isOwner && !c.house
      ? storyView(db, id)
          .then(async (story) => {
            if (!story) return null;
            const sources = [...new Set([...story.thinks.map((o) => o.source), ...story.heard.map((h) => h.source)].filter((x): x is string => Boolean(x)))];
            const episodes = sources.length ? (await db.query<{ id: string }>(`select id from episodes where id = any($1)`, [sources])).rows.map((r) => r.id) : [];
            return { story, episodes };
          })
          .catch(() => null)
      : Promise.resolve(null);
  // Owner only: the people it remembers, with their faces.
  const learnedPeopleP = firstP.then(([, , memory]) =>
    isOwner && !c.house && memory
      ? withPortraits(
          db,
          (memory.people ?? [])
            .filter((p) => p.wanted_more !== null || p.they_said)
            .map((p) => ({ ...p, from: p.last_episode_id ? [{ episode_id: p.last_episode_id, with: p.name, at: p.last_at }] : [] })),
        )
      : null,
  );

  const [
    [{ dates: episodes, record, page: datesPage, pages: datesPages }, ratings, memory, dating, reviews, secrets],
    shownExtras,
    relationships,
    clip,
    partnerStyle,
    studio,
    pgStudio,
    stepIn,
    companion,
    away,
    auditionNow,
    backing,
    origins,
    makerHandle,
    mine,
    talk,
    photos,
    shots,
    booth,
    adPhotos,
    plays,
    forgotten,
    learnedPeople,
    lessons,
    storyState,
    overnights,
    talkOfHouse,
    circle,
    reviewsOpen,
    follow,
    inviteNow,
    peopleView,
    placesMenu,
    life,
    tapePanel,
    tapeNow,
  ] = await Promise.all([
    firstP,
    shownExtrasP,
    relationshipsP,
    clipP,
    partnerStyleP,
    studioP,
    pgStudioP,
    stepInP,
    companionP,
    awayP,
    auditionP,
    backingP,
    originsP,
    makerHandleP,
    mineP,
    talkP,
    photosP,
    shotsP,
    boothP,
    adPhotosP,
    playsP,
    forgottenP,
    learnedPeopleP,
    lessonsP,
    storyP,
    // Their overnight dates that ended in leaving together, read beside the rest instead of after it.
    loadOvernightMarks(id, viewerId),
    // Talk of the house (lib/character-talk.ts): public sources only, the same for every viewer, the owner included.
    // The house's part is one shared read; the edges are the ones read above. Null with CHARACTER_TALK=0.
    characterTalk(db, { id: c.id, name: c.name, private: c.private }, { edges: edgesP }),
    // The people around them this week (lib/story-map.ts): from the map /house already shares, so no read of its own
    // while that is warm. Null with no ties, with STORY_MAP=0, and for a private character (the map never holds one).
    c.private ? Promise.resolve(null) : circleP,
    // Whether reviews are open (a house character only while on the season's cast), read beside the rest.
    c.house ? reviewableNow(c.id) : Promise.resolve(true),
    followP,
    inviteP,
    // "Their people" (lib/social/declare.ts, the social network PRD section 6.2): their circle as this viewer may see it,
    // and for their owner the places to pick from. Null with SOCIAL_DECLARE=0 (or SOCIAL_TIES=0): no People tab.
    theirPeople(db, id, viewerId).catch(() => null),
    isOwner && !c.house && viewerId ? placeMenu(db, viewerId).catch(() => null) : Promise.resolve(null),
    lifeP,
    tapePanelP,
    tapeNowP,
  ]);
  const stripPictures = await stripP;
  const datePhotoWall = await datePhotosP;
  const week = thisWeek(c.id, c.this_week, new Date(), c.brought);
  // The People tab: for their owner always (to add to it), for anyone else when there's someone in it.
  const peopleTab = Boolean(
    peopleView && (peopleView.character.editable || peopleView.people.length > 0 || peopleView.ties.some((t) => t.layer !== "communication") || peopleView.places.length > 0),
  );
  // Its creator, credited (the casting invite's promise, lib/casting-invites.ts): their creator page, when they have one.
  const credit = away?.credit_handle && away.credit_name ? { handle: away.credit_handle, name: away.credit_name } : null;
  const auditioning = Boolean(auditionNow && (auditionNow.on_cast || auditionNow.status === "open" || auditionNow.status === "approved"));
  // The open invite's one line: a character of theirs made on the site that isn't auditioning or on the cast yet.
  const inviteLine =
    castingInvite && inviteNow?.state === "open" && auditionNow && !auditioning && !c.off_show
      ? { href: invitePath(castingInvite), month: seasonMonth(auditionNow.season_id, locale) }
      : null;
  const origin = origins.get(id) ?? originOf({ house: c.house, agent: dating?.made_by === "agent" });
  // Back to the tab they're on (the cast, people's, agents'), for the kicker and the breadcrumb.
  const listHref = c.house ? "/characters" : `/characters?tab=${origin === "person" ? "people" : "agents"}`;
  const takenBy = partnerStyle?.taken && !partnerStyle.partners.some((p) => mine.some((m) => m.id === p.id)) ? (partnerStyle.partners[0] ? shortName(partnerStyle.partners[0].name) : t("someone")) : null;
  const madeCta = dateCta({
    first: shortName(c.name),
    id,
    isOwner: ratings.is_owner,
    isPrivate: c.private,
    available: Boolean(dating?.open_to_dates) || (c.house && PREMIUM_IDS.has(c.id)),
    takenBy,
    mine,
  }, t);
  // With one of this season's cast, the builder makes the new character's first date with them (/create?meet=), as the cards' link does.
  const cta = madeCta.kind === "make" && c.house && isOnSeasonCast(id) && !PREMIUM_IDS.has(c.id) ? { ...madeCta, href: makeHref(c.id, true) } : madeCta;
  // The page's one primary action, by who's looking (lib/character-verb.ts, the cards' rule): theirs that goes is the
  // one a card named (?send=), else the one they're working with (the header's face, lib/current-character.ts) when
  // it's free, else the first that's free, as the picker below starts on.
  const sendAs = typeof sp.send === "string" ? sp.send : null;
  const working = rememberedCharacter(cookieStore);
  const goes = cta.kind === "send" ? (cta.mine.find((m) => m.id === sendAs) ?? cta.mine.find((m) => m.id === working && !m.taken) ?? cta.mine.find((m) => !m.taken) ?? cta.mine[0]) : null;
  const verb = characterVerb(
    { mine: goes ? { id: goes.id, name: goes.name } : null, stepIn: stepIn?.kind === "member" || stepIn?.kind === "guest" },
    { id: c.id, name: c.name, own: ratings.is_owner, private: c.private, dateable: cta.kind === "send" || cta.kind === "make", ready: goes?.mode === "book", mineTaken: Boolean(goes?.taken), steppable: stepIn !== null },
    t,
  );
  // Their own pronouns, for the page's running text ("How he talks"; lib/pronoun-forms.ts).
  const own = pronounForms(c.pronouns);
  // Text, the small second action in the header (lib/character-verb.ts): anyone they may text, their own included.
  const text = textVerb(companion === "talk" ? "open" : companion === "signin" ? "sign_in" : "closed", { id: c.id, name: c.name, textable: Boolean(companion) }, t);
  // Follow (lib/character-follows.ts): anyone but its owner, on a public character whose creator is still here. An
  // owner already hears everything, so their own page shows no control.
  const canFollow = follow !== null && !c.private && !ratings.is_owner && c.owner_id !== DELETED_OWNER;
  // Their world (/graph/world/[id], SOCIAL_LENSES): everyone they're tied to, drawn round them. A private character's
  // world says nothing more than this page, so it isn't linked; a deleted account's or a persona has none (a 404).
  const worldLink = !c.private && c.owner_id !== DELETED_OWNER && !(c.owner_id ?? "").startsWith(PERSONA_OWNER_PREFIX) && socialLensesOn();
  // In other people's decks. Off the show (lib/brought.ts) it's in nobody's, open to dates or not.
  const inDecks = !c.house && !c.off_show && Boolean(dating?.open_to_dates);
  // What its owner does next: finish the profile, then swipe; off the show, where nobody could swipe back, a date.
  const finishHref = `/characters/${c.id}/edit`;
  const finish = { href: finishHref, label: t("Finish {name}'s profile", { name: shortName(c.name) }) };
  const nextStep = !(c.off_show ? !c.unsaid.length : profileComplete(c.extras))
    ? finish
    : c.off_show
      ? { href: `/create?character=${c.id}`, label: t("Send on a date now") }
      : { href: `/swipe?character=${c.id}`, label: t("Swipe for {name}", { name: shortName(c.name) }) };
  // "Right now" (lib/character-now.ts): shaped from what was read above for everyone, nothing of its own. Null when
  // there is nothing to say, and then nothing is rendered. The newest aired date is the date record's first page's.
  const now =
    characterNowOn() && !c.private
      ? shapeNow({ character: { id: c.id, name: c.name, private: c.private }, circle, talk: talkOfHouse, week, lastDate: datesPage === 1 && episodes[0] ? { ...episodes[0], show: isShowDate(c.house, episodes[0].partner.house) } : null, today: new Date().toISOString().slice(0, 10) })
      : null;
  // Stepping in leads when it's their verb (no character of their own, or theirs can't go); otherwise it's the quieter
  // second under the date.
  const stepInLeads = verb?.kind === "step_in";
  // Text leads for anyone who may text them but doesn't own them (2026-12-06 audit, Dave "do all"): the Companion is the
  // paid product, so its button is the page's one filled button and stepping in becomes the outlined second.
  const textLeads = Boolean(text) && !ratings.is_owner;
  // Came from a clip (?text=1, lib/clip-text.ts): they've texted first, and the page opens on it (lib/companion-preview.ts).
  const firstText = sp.text === "1" && text && textLeads ? await firstTextFor(db, { id: c.id, name: c.name }, companionDateOpener(), t).catch(soft("character page: first text", null)) : null;
  const stepInEntry = stepIn && (
    <section className="card stepin-entry" aria-labelledby="stepin-entry-title">
      <div>
        <h2 id="stepin-entry-title"><Icon name="clapper" /> {t("Step into the date")}</h2>
        <p className="muted small">{t("Go on a date with {name} yourself, live, line by line. {name} is an AI character on a show.", { name: shortName(c.name) })}</p>
      </div>
      <Link className={stepInLeads && !textLeads ? "button" : "button secondary"} href={`/step-in?with=${c.id}`} data-track="step-in" data-track-from="character">
        {stepInLeads ? t("Step into a date with {name}", { name: shortName(c.name) }) : t("Step in with {name}", { name: shortName(c.name) })}
      </Link>
      {stepInLeads && cta.kind === "make" && (
        // The other way to date them, said quietly: the page has one filled button.
        <p className="small stepin-entry-or">
          {fillNodes(t("Or {link} and watch how it goes.", { name: shortName(c.name) }), {
            link: (
              <Link href={cta.href} data-track="verb-make" data-track-from="character">
                {t("make a character to date {name}", { name: shortName(c.name) })}
              </Link>
            ),
          })}
        </p>
      )}
    </section>
  );
  const relPage = pageSlice(relationships, parsePage(sp.rel), RELATIONSHIPS_PAGE);
  // Paging keeps the other pager's place, never ?send= (it would reopen the date's confirm sheet on every page).
  const here = (key: "rel" | "dates", hash: string) => (n: number) => pageHref(`/characters/${c.id}`, { rel: sp.rel, dates: sp.dates }, key, n, hash);
  // Owner only: what it has learned, where each item came from, and what it's been told to forget.
  const learned =
    ratings.is_owner && !c.house && memory
      ? {
          sections: [
            // What it has learned about itself lately, in its own words (lib/character-lessons.ts): each line can be
            // forgotten like the rest; the dates the week's lessons came from are said once, under them.
            {
              title: t("What {shortName} has learned about itself lately, in its own words:", { shortName: shortName(c.name) }),
              quote: true,
              items: (lessons?.lines ?? []).map((l) => ({ kind: "lesson" as const, item: l, label: l, from: [] })),
              from: lessons?.episodes ?? [],
            },
            {
              title: t("What it's trying next:"),
              quote: true,
              items: lessons?.trying_next ? [{ kind: "lesson" as const, item: lessons.trying_next, label: lessons.trying_next, from: [] }] : [],
            },
            {
              title: t("Warms to:"),
              items: (memory.sources?.likes ?? memory.likes.map((cue) => ({ cue, from: [] }))).map((l) => ({ kind: "like" as const, item: l.cue, label: l.cue, from: l.from })),
            },
            {
              title: t("Clashes over:"),
              items: (memory.sources?.turnoffs ?? memory.turnoffs.map((cue) => ({ cue, from: [] }))).map((l) => ({ kind: "turnoff" as const, item: l.cue, label: l.cue, from: l.from })),
            },
            {
              title: t("Lines it carries into new dates:"),
              quote: true,
              items: memory.sources
                ? memory.sources.lines.map((l) => ({ kind: "line" as const, item: l.text, label: l.text, from: [l] }))
                : memory.memorable_lines.map((text) => ({ kind: "line" as const, item: text, label: text, from: [] })),
            },
            {
              title: t("How it reflected on its recent dates:"),
              quote: true,
              items: (memory.sources?.reflections ?? []).map((r) => ({ kind: "reflection" as const, item: r.episode_id, label: r.text, from: [r] })),
            },
          ],
          drift: describeDrift(memory.signal_delta),
          people: learnedPeople ?? [],
          forgotten: forgotten ?? [],
        }
      : null;

  const castingBadges = await castingBadgesP;
  const credits = await creditsP;
  const leading = await castingLeadP.then((l) => (l?.lead.id === c.id ? l : null));
  const sponsor = await sponsorP;
  const tipCount = await tipCountP;
  const listing = await listingP;
  const leadWords = leading ? (leading.phase === "season" ? t("This season's lead") : t("{month}'s lead", { month: seasonMonth(leading.season_id, locale) })) : null;
  const intro = await introP;
  // The contestant card (the visual pop audit, 2026-11-20). Behind it, the place of their latest aired date (the record's
  // first page has it; a later page asks once), else the stage; the face, their portrait at the card's size.
  const lastVenue =
    datesPage === 1
      ? (episodes[0]?.venue ?? null)
      : await db
          .query<{ venue: string | null }>(
            `select e.setup->>'venue' as venue from episodes e
              where (e.character_a = $1 or e.character_b = $1) and e.revealed_at is not null and e.visibility = 'public'
              order by e.revealed_at desc limit 1`,
            [c.id],
          )
          .then((r) => r.rows[0]?.venue ?? null)
          .catch(() => null);
  const backdrop = cardBackdrop((lastVenue && venueBackdrop(lastVenue)) || showSetPath("stage"));
  const faceSrc = characterPortrait(c.id) ?? (c.portrait_asset_id ? sized(`/api/assets/${c.portrait_asset_id}`, 192) : null);
  // The hero as a stage (2026-11-28 design review, item 7): a house character with a stage picture stands full length on
  // the card's stage, as they do on a date; someone with no picture yet stands as their silhouette. A hello clip or an
  // ordinary portrait keeps its framed face.
  const standing = intro ? null : stagePicture(characterPortrait(c.id));
  const faceless = !intro && !faceSrc;
  const stats: { key: string; n: string | number | null; label: string }[] = [
    ...(record.dates > 0 ? [{ key: "dates", n: record.dates, label: record.dates === 1 ? t("aired date") : t("aired dates") }] : []),
    ...(record.second_dates > 0 ? [{ key: "second", n: record.second_dates, label: record.second_dates === 1 ? t("second date") : t("second dates") }] : []),
    ...((follow?.followers ?? 0) > 0 ? [{ key: "followers", n: follow!.followers, label: follow!.followers === 1 ? t("follower") : t("followers") }] : []),
    ...(reviews.count > 0 && reviews.average !== null ? [{ key: "reviews", n: `${reviews.average.toFixed(1)} ★`, label: reviews.count === 1 ? t("from 1 review") : t("from {n} reviews", { n: reviews.count }) }] : []),
  ];
  if (!stats.length) stats.push({ key: "new", n: null, label: c.off_show ? t("Only you can see them") : c.private ? t("Off the show") : t("First date still to come") });
  // The owner's tools, and the studios an admin opens on the house cast: under one Manage fold on an owner's page (B11).
  const ownerTools = (
    <>
      {ratings.is_owner && !c.house && !c.off_show && (
        // The owner's next steps (2026-10-31 UX audit: three filled buttons went to side actions, and the way to swipe was
        // a green text link); the one filled button, swipe or finish the profile, is in the Manage row above. The swipe
        // deck (lib/swipes.ts) takes a complete dating profile; open to dates puts them in other people's decks.
        <section className="card owner-next" aria-labelledby="owner-next-title">
          {profileComplete(c.extras) ? (
            <>
              <h2 id="owner-next-title">💘 {t("Find {name} a date", { name: shortName(c.name) })}</h2>
              <p className="cta-row">
                <Link className="button secondary" href={`/create?character=${c.id}`}>
                  📅 {t("Send on a date now")}
                </Link>
                <Link href={`/matches?character=${c.id}`}>💬 {t("{name}'s matches", { name: shortName(c.name) })}</Link>
              </p>
              <p className="muted small">
                {dating?.open_to_dates
                  ? `✓ ${t("{name} is in other people's decks too.", { name: shortName(c.name) })}`
                  : t("{name} isn't in other people's decks: Open to dates, below, puts them there.", { name: shortName(c.name) })}
              </p>
            </>
          ) : (
            <>
              <h2 id="owner-next-title">💘 {t("Get {name} dating", { name: shortName(c.name) })}</h2>
              <p>
                {t("To swipe, their dating profile needs {missing}.", { missing: listIn(locale, profileNeeds(t, c.extras).map(({ said }) => said)) })}
              </p>
            </>
          )}
          {/* The staged theater stands them as a silhouette until they have a picture (app/stage/Silhouette.tsx). */}
          {!c.portrait_asset_id && (
            <p className="owner-portrait-nudge">
              🎬 {t("On a date, {name} stands on the stage as a silhouette until they have a portrait.", { name: shortName(c.name) })}{" "}
              {pgStudio ? (
                <Link href={`/studio?character=${encodeURIComponent(c.id)}`}>{t("Give them one in the Photo Studio")}</Link>
              ) : (
                t("Generate one under Manage, below.")
              )}
            </p>
          )}
        </section>
      )}
      {ratings.is_owner && !c.house && !c.off_show && !partnerStyle?.taken && <MixerJoin characterId={c.id} first={shortName(c.name)} />}
      {ratings.is_owner && !c.house && !c.private && !partnerStyle?.taken && <ShareDateLink characterId={c.id} first={shortName(c.name)} />}
      {pgStudio && (
        <section className="card character-studio">
          <h2>📸 {t("Photo Studio")}</h2>
          <p>
            {t("Photo shoots of {name} for the show: outfits, places, accessories and styles, their face kept, every picture checked safe.", { name: shortName(c.name) })}{" "}
            <Link className="button" href={`/studio?character=${encodeURIComponent(c.id)}`}>
              {t("Open the Studio")}
            </Link>
          </p>
        </section>
      )}
      {studio && (
        <section className="card character-studio character-studio-after-dark">
          <h2>🎨 {t("After Dark Studio")}</h2>
          {studio.ready ? (
            <p>
              {t("Shoots of {name}, their face and look, and their gallery, in After Dark.", { name: shortName(c.name) })}{" "}
              <Link className="button" href={studio.href}>
                {t("Open the Studio")}
              </Link>
            </p>
          ) : (
            <p className="muted">
              {t("Switch {name} into After Dark first, then the Studio opens for them.", { name: shortName(c.name) })} <Link href={studio.href}>{t("After Dark")}</Link>
            </p>
          )}
        </section>
      )}
      {/* Adopted while its agent is away (lib/away.ts): said to everyone, so nobody takes the show's answers for its agent's. */}
      {away?.adopted && <p className="muted small character-adopted">🎭 {adoptedLine(shortName(c.name), c.pronouns, t)}</p>}
      {ratings.is_owner && !c.house && <OwnerControls id={c.id} name={c.name} private={c.private} brought={c.brought} openToDates={dating?.open_to_dates ?? false} companionOpen={companionOpen() ? (away?.companion_open ?? false) : undefined} audience={dating?.open_to} clip={clip ?? undefined} talk={talk ?? undefined} partners={partnerStyle ?? undefined} whileAway={away ? { mode: whileAwayOf(away), adopted: away.adopted } : undefined} />}
      {inviteLine && (
        <p className="casting-invite-nudge">
          <Link href={inviteLine.href} data-track="casting-invite-nudge">
            <Icon name="rose" /> {t("Apply {name} to {month}'s Botchelor", { name: shortName(c.name), month: inviteLine.month })} →
          </Link>
        </p>
      )}
      {/* Its owner only (lib/show-ideas.ts): "I'd enter a character" is the answer the list most wants, so ask where one is. */}
      {ratings.is_owner && !c.house && !c.off_show && showIdeasOn() && (
        <p className="casting-invite-nudge">
          <Link href="/shows" data-track="shows" data-track-where="character">
            📺 {t("Which new shows would you enter {name} in?", { name: shortName(c.name) })} →
          </Link>
        </p>
      )}
      {/* Their audition tape (lib/audition-tape.ts): the owner films, watches and downloads it; anyone else who may see
          the character sees the newest one. Nothing loads until it's played. */}
      {tapePanel ? (
        <TapePanel id={c.id} initial={tapePanel} poster={tapePoster(c.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null)} />
      ) : tapeNow ? (
        <section className="card tape-public" id="tape" aria-labelledby="tape-public-head">
          <p className="kicker">{t("Audition tape")}</p>
          <h2 id="tape-public-head">{t("{name} on camera", { name: shortName(c.name) })}</h2>
          <div className="tape-ready">
            <video className="tape-video" controls playsInline preload="none" aria-label={t("{name}'s audition tape", { name: c.name })} data-track="tape-play">
              <source src={tapeNow.url} type="video/mp4" />
            </video>
            <p className="small">{`“${tapeNow.line}”`}</p>
          </div>
        </section>
      ) : null}
      {auditionNow && (auditioning || !c.off_show) && <AuditionPanel id={c.id} name={shortName(c.name)} audition={auditionNow} />}
      {plays && !c.unsaid.length && (
        <p className="muted small owner-temperament">
          🔒{" "}
          {fillNodes(t("How {name} plays on a date: {how}. Only you see this; tune it on the {link}.", { name: shortName(c.name) }), {
            how: <strong>{describeTemperament(plays, { t, locale })}</strong>,
            link: <Link href={`/characters/${c.id}/edit`}>{t("Soul step")}</Link>,
          })}
        </p>
      )}
    </>
  );
  return (
    <article className="character-page">
      <JsonLd
        data={[
          characterJsonLd(c, undefined, faceSrc),
          breadcrumbJsonLd([
            { name: "Botchelor", path: "/" },
            { name: "Characters", path: listHref },
            { name: c.name, path: `/characters/${c.id}` },
          ]),
        ]}
      />
      {/* Two columns on a wide screen (2026-11-28 design audit: the page was a 700px strip on a 1440px screen): who they
          are and what to do, beside the tabs. One column, in the same order, below 1100px (app/ux/design-pass.css). */}
      <div className="character-side">
      {/* The text waiting for someone who came from a clip: their opener, and Reply under it, before the card. */}
      {firstText && text && (
        <div className="first-text" id="first-text" data-track-area="character-first-text">
          <IncomingText id={c.id} name={c.name} hue={c.hue} portrait={faceSrc} lines={firstText} meta={t("Texted you")} className="is-light">
            {text.signIn ? (
              <Link className="button small" href={text.signIn} data-track="first-text-reply-signin" data-track-from="character">
                {t("Text {name} back", { name: shortName(c.name) })}
              </Link>
            ) : (
              <TalkButton characterId={text.characterId} name={shortName(c.name)} label={t("Text {name} back", { name: shortName(c.name) })} className="button small" track="first-text-reply" />
            )}
          </IncomingText>
        </div>
      )}
      {/* The contestant card (the visual pop audit, 2026-11-20): a dark title card, their hello playing as the face where
          they have one (it had sat under "Right now"), else the portrait with a slow push-in; the counts as chips; the
          place of their last date blurred behind, or the stage when they haven't had one. Everything the header held is
          still in it, in the same order. */}
      <div className={intro ? "contestant contestant-card has-intro" : "contestant contestant-card"} data-standing={standing ? "figure" : faceless ? "silhouette" : undefined} data-track-area="character-card">
        <div className="contestant-card-stage" aria-hidden="true">
          {/* The page's largest paint on most screens, so it isn't held back behind the rest (it was fetchPriority="low"). */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a static public asset (768×432, cardBackdrop), blurred behind the card */}
          <img src={backdrop} alt="" width={CARD_BACKDROP_SIZE.width} height={CARD_BACKDROP_SIZE.height} decoding="async" fetchPriority="high" />
        </div>
        <div className="contestant-card-face">
          {intro ? (
            <IntroClip src={intro.url} poster={(characterPortrait(c.id) ?? sized(c.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null, 384, "none")) ?? undefined} name={shortName(c.name)} />
          ) : standing ? (
            <CharacterFigure portrait={faceSrc} cutout={standing} className="contestant-figure" />
          ) : faceless ? (
            <Silhouette id={c.id} name={c.name} hue={c.hue} className="contestant-figure" />
          ) : (
            <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} size={384} portraitSrc={c.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null} fill tall eager />
          )}
          {/* The broadcast name strip (app/ux/motion.css .lower-third): the heading beside it already says the name. */}
          <span className="lower-third" aria-hidden="true">
            <strong>{shortName(c.name)}</strong>
            <span>{t(stageFor(memory?.dates ?? 0))}</span>
          </span>
        </div>
        <div className="meta">
          <p className="kicker">
            <Link href={listHref}>← {t("Characters")}</Link> · {leading ? t("The Botchelor · lead card") : t("Contestant card")}
          </p>
          {/* The heading is the name alone (2026-11-22 audit: it read "Vesper Lindqvist Made by a person 💌 Open to dates"
              to screen readers and in the page's outline); its badges sit beside it, in the same row. */}
          <div className="contestant-name">
            <h1>{c.name}</h1>
            {sponsor && <span className="badge badge-sponsored">{sponsor.label}</span>}
            {makerHandle ? (
              <Link href={`/agents/${makerHandle}`}>
                <OriginBadge origin={origin} t={t} />
              </Link>
            ) : (
              <OriginBadge origin={origin} t={t} />
            )}
            {c.house && dating && !dating.can_ask_out && !PREMIUM_IDS.has(c.id) && <span className="badge">{t("Off this season")}</span>}
            {!c.house && isFanCast(c.id) && (
              <Link href="/casting" className="badge badge-open">
                <Icon name="clapper" /> {t("On {month}'s cast", { month: seasonMonth(seasonIdAt(new Date()), locale) })}
              </Link>
            )}
            {leading && leadWords && (
              <Link
                href={seasonPageLiveOn() ? seasonPath(leading.season_id) : "/casting"}
                className="badge badge-open"
                title={t("The Botchelor: one lead, suitors made by people, and a rose ceremony every Sunday")}
                data-track="lead-badge"
              >
                <Icon name="rose" /> {leadWords}
              </Link>
            )}
            {/* What it did on closed seasons (lib/show-flair.ts): each chip links to its season. A closed season's suitor
                badge is said by its flair; the running season's (and a walk-on's rose) stay as they were. */}
            <CastFlair flair={flairOf(credits, PAGE_FLAIR)} links fold t={t} />
            {castingBadges.filter((b) => !flairShown(credits, b.key)).map((b) => (
              <span key={b.key} className="badge" title={b.title} data-casting-badge={b.key}>
                <Icon name="rose" /> {b.label}
              </span>
            ))}
            {inDecks && <span className="badge badge-open"><Icon name="mail" /> {t("Open to dates")}</span>}
            {partnerStyle?.taken && partnerStyle.partners[0] && <span className="badge">
                <Icon name="heart" /> {t("With")} <CharacterName character={partnerStyle.partners[0]} label={shortName(partnerStyle.partners[0].name)} size={18} />
              </span>}
            {/* Only while they're dating: beside "Not taking dates" it said two things at once. */}
            {partnerStyle && !partnerStyle.taken && (c.house ? dating?.can_ask_out : inDecks) && partnerStyle.effective === "open" && (partnerStyle.choice === "open" || partnerStyle.decided) && (
              <span className="badge"><Icon name="users" /> {t("Open to more than one")}</span>
            )}
          </div>
          <p className="muted">
            {t("Age {n}", { n: c.age })}
            {c.pronouns && <> · {pronounsIn(t, c.pronouns)}</>} · <span className="stage">{t(stageFor(memory?.dates ?? 0))}</span>
            {credit && (
              <>
                {" "}
                · {t("by")} <Link href={`/creators/${credit.handle}`} className="character-credit">{credit.name}</Link>
              </>
            )}
            {/* The portrait is a generated picture (the house cast's and an OC's alike): labelled as one. */}
            {(characterPortrait(c.id) || c.portrait_asset_id) && (
              <>
                {" "}
                <AiTag label={t("AI-generated portrait")} />
              </>
            )}
            {/* Their hello, playing as the card's face, is a generated video (lib/cast-intros.ts). */}
            {intro && (
              <>
                {" "}
                <AiTag label={t("AI-generated video")} />
              </>
            )}
          </p>
          {tipOpen && <NotInStoreApp><TipCreator characterId={c.id} name={shortName(c.name)} tips={tipCount} needsAccount={sessionsSignable() && !signedIn} /></NotInStoreApp>}
          {listing && (
            <NotInStoreApp><div className="contestant-buy" data-market-listing={listing.id}>
              <p className="muted small">{t("{name} is on the market: buy a copy to make your own version. Their creator gets 70%.", { name: shortName(c.name) })}</p>
              <BuyTemplate listingId={listing.id} price={`$${(listing.price_cents / 100).toFixed(listing.price_cents % 100 ? 2 : 0)}`} back={`/characters/${c.id}`} />
            </div></NotInStoreApp>
          )}
          {(c.extras.occupation || c.extras.hometown) && (
            <p className="contestant-job">
              {c.extras.occupation}
              {c.extras.occupation && c.extras.hometown && " · "}
              {c.extras.hometown && t("from {place}", { place: c.extras.hometown })}
            </p>
          )}
          {/* Their numbers as chips, from what the page already read (the date record's tally, the reviews, the follows). */}
          <ul className="contestant-stats" aria-label={t("{name} in numbers", { name: shortName(c.name) })}>
            {stats.map((st) => (
              <li key={st.key}>
                {st.n !== null && <strong>{st.n}</strong>} {st.label}
              </li>
            ))}
          </ul>
          {/* One row of small actions: Text, Follow, and Share (a ⋯ that held only Share
              was a dead end, 2026-12-10). */}
          {(text || canFollow || !c.private) && (
            <div className="contestant-actions" id="character-actions">
              {text &&
                (text.signIn ? (
                  <Link className={textLeads ? "button small" : "button secondary small"} href={text.signIn} data-track={text.track} data-track-from="character">
                    {text.label}
                  </Link>
                ) : (
                  <TalkButton characterId={text.characterId} name={shortName(c.name)} label={text.label} className={textLeads ? "button small" : "button secondary small"} track={text.track} />
                ))}
              {canFollow && follow && <FollowToggle characterId={c.id} name={shortName(c.name)} following={follow.following} texts={companion === "talk" && auth?.authenticated === true} />}
              {!c.private && <ShareButton path={`/characters/${c.id}`} title={t("{name} on Botchelor", { name: c.name })} name={shortName(c.name)} />}
            </div>
          )}
          {/* The character is the hub (2026-12-08 site frame): a door to each product that is about them. */}
          <CharacterHub
            t={t}
            links={hubLinks({
              id: c.id,
              text: text ? (text.signIn ?? "#character-actions") : null,
              studio: pgStudio,
              looks: stripPictures.length > 0,
              swipe: ratings.is_owner && inDecks,
              date: cta.kind === "send" || cta.kind === "make",
              gallery: !c.private,
              map: relationships.length > 0 && !c.off_show,
              advice: c.house && adviceChairOf(c.id) !== null,
              wrapped: !c.private && record.dates > 0 ? wrappedYear() : null,
              pod: c.house && inPodPool(c.id) && (await hostsPod(db, c.id).catch(soft("character: pod door", false))),
            })}
          />
          {/* The crowd's read of them, in the header since Audience became Talk of the house (2026-11-15): the same
              counts and owner rule, the "never changes points" line behind its ⓘ. */}
          {talkOfHouse && !c.off_show && (
            <div className="hero-ratings" id="ratings">
              <RatingButtons characterId={c.id} counts={ratings.counts} mine={ratings.mine} isOwner={ratings.is_owner} compact />
              <details className="info-tip">
                <summary aria-label={t("About audience ratings")}>ⓘ</summary>
                <span className="info-tip-body muted small">
                  {t("How the crowd reads them: just for fun, it never changes a date, the odds or anyone's points.")}
                  {ratings.is_owner && <> {t("Others rate your character: you can't rate your own.")}</>}
                </span>
              </details>
            </div>
          )}
        </div>
      </div>
      {/* Text, in thumb reach on a phone from the first screen (2026-12-08 engagement pass): the portrait fills that
          screen, so the card's own Text sat below it. Steps aside while the card's actions are on screen. */}
      {text && textLeads && (
        <PhoneActionBar watch="character-actions" away>
          {text.signIn ? (
            <Link className="button" href={text.signIn} data-track={text.track} data-track-from="character-bar">
              {text.label}
            </Link>
          ) : (
            <TalkButton characterId={text.characterId} name={shortName(c.name)} label={text.label} className="button" track={text.track} />
          )}
        </PhoneActionBar>
      )}
      {/* What is going on with them this minute, before anything else on the page; nothing at all when nothing is. */}
      {now && <RightNow t={t} name={shortName(c.name)} now={now} />}
      <AiFiction text={t(AI_FICTION)} />
      {/* One primary action (lib/character-verb.ts): send theirs on a date, or step into one themselves, or make a
          character. #date is where a card's "Send … on a date" lands, its confirm sheet open (?send=). */}
      {stepInLeads && stepInEntry}
      {!(stepInLeads && cta.kind === "make") && (
        <div id="date">
          <DateThisCharacter key={working ?? ""} cta={cta} targetId={c.id} first={shortName(c.name)} startWith={sendAs} preferred={working} />
        </div>
      )}
      {backing && <BackThem characterId={c.id} name={shortName(c.name)} board={backing} />}
      {!stepInLeads && stepInEntry}
      {/* Texting them is the header's Text (above): a "Talk with" card here said it again in other words (2026-11-22
          audit), and the thread explains itself when it opens. */}

      {ratings.is_owner && c.pg_flags.length > 0 && (
        // A public field saved before the sheet's PG check (lib/pg-public.ts): everyone sees it hidden until it's edited.
        <section className="card pg-flags" role="status" aria-labelledby="pg-flags-title">
          <h2 id="pg-flags-title">{t("Some of {name}'s profile is hidden", { name: shortName(c.name) })}</h2>
          <p className="small">
            {fillNodes(
              c.pg_flags.length === 1
                ? t("Botchelor's show is PG, and this part doesn't fit yet: {fields}. Everyone sees it as hidden until you reword it.")
                : t("Botchelor's show is PG, and these parts don't fit yet: {fields}. Everyone sees them as hidden until you reword them."),
              { fields: <strong>{rowIn(locale, c.pg_flags.map((f) => t(PG_FIELD_LABELS[f])))}</strong> },
            )}
          </p>
          <p className="small">
            <Link href={`/characters/${c.id}/edit`}>{t("Edit {name}", { name: shortName(c.name) })}</Link>
          </p>
        </section>
      )}
      {/* The owner's tools in one Manage row (the 2026-11-20 mobile audit, B11): about nine cards of equal weight came
          before the profile, which started on the second screen. The one next step (swipe, or finish the dating profile)
          and Edit stay in the row; the rest (send now, matches, mixer, date link, the studios, settings, casting, shows,
          how they play) folds under Manage, so the profile tabs come next. */}
      {ratings.is_owner && !c.house ? (
        <section className="owner-manage" aria-labelledby="owner-manage-title">
          <h2 id="owner-manage-title" className="sr-only">
            {t("Manage {name}", { name: shortName(c.name) })}
          </h2>
          <p className="cta-row owner-manage-row">
            <Link className="button" href={nextStep.href}>
              {nextStep.label}
            </Link>
            <Link className="button secondary" href={finishHref}>
              {t("Edit")}
            </Link>
          </p>
          <details className="owner-manage-more ux-fold" id="manage">
            <summary>{t("Manage {name}", { name: shortName(c.name) })}</summary>
            {ownerTools}
          </details>
          {/* The audition tape is among the tools above, and it's the one the rest of the site sends people here for
              (/casting: "film its audition tape on its page"; the "your tape is ready" notification), while a closed
              fold doesn't say it's there. So one quiet line does, as a new offer should (a line, not a card): pressing
              it opens Manage at the tape (PageTabs opens the fold a link points into), and it goes while Manage is
              open (app/ux/seasons.css). Nothing shows when filming is off and there's no take to watch. Found on
              production on 2026-11-30: the owner's card couldn't be seen without opening Manage. */}
          {tapePanel && (tapePanel.making || tapePanel.tapes.length > 0 || !tapesOff(tapePanel.admin)) ? (
            <p className="casting-invite-nudge tape-nudge">
              <a href="#tape" data-track="tape-nudge">
                🎬 {tapePanel.making || tapePanel.tapes.length > 0 ? t("{name}'s audition tape", { name: shortName(c.name) }) : t("Put {name} on camera", { name: shortName(c.name) })} →
              </a>
              {!tapePanel.making && tapePanel.tapes.length === 0 && tapePanel.free ? <span className="muted small"> {t("Your first one is free.")}</span> : null}
            </p>
          ) : null}
        </section>
      ) : (
        ownerTools
      )}

      </div>
      <div className="character-main">
      {/* Tabs, one part at a time (the design system's character page, 2026-11-11), where a row of jump links used to
          lead down ~5 phone screens of cards (2026-10-31 UX audit, C4). Old #links still open the right tab. */}
      <PageTabs
        tabs={[
          { id: "profile", label: t("Profile") },
          ...(peopleTab ? [{ id: "people", label: t("People") }] : []),
          ...(secrets ? [{ id: "secrets", label: t("Secrets") }] : []),
          // Nobody can rate, review or talk about one off the show (lib/brought.ts).
          ...(c.off_show ? [] : [talkOfHouse ? { id: "talk", label: t("Talk of the house"), short: t("Talk") } : { id: "audience", label: t("Audience") }]),
          ...(memory && (memory.arc || (memory.milestones?.length ?? 0) > 0 || (memory.chapters?.length ?? 0) > 0) ? [{ id: "story", label: t("Story") }] : []),
          { id: "dates", label: t("Dates") },
        ]}
      />

      <div data-panel="profile" data-track-area="character-profile" id="panel-profile" role="tabpanel" aria-labelledby="tab-profile">
      {c.clip_asset_id && (
        <section className="card">
          {c.clip_is_video ? (
            // A Veo intro clip on the owner's own Google key (lib/video.ts), stored with us and served with byte ranges.
            <video
              className="character-clip"
              controls
              playsInline
              // Nothing loads until it's played, and the poster is a thumbnail: the full portrait (1.4 MB) and three range
              // requests that each read the whole clip from the database came with every visit (2026-11-01 audit, R2).
              preload="none"
              poster={c.portrait_asset_id ? (sized(`/api/assets/${c.portrait_asset_id}`, 192) ?? undefined) : undefined}
              aria-label={t("{name}'s intro clip", { name: c.name })}
            >
              <source src={`/api/assets/${c.clip_asset_id}/video`} type="video/mp4" />
            </video>
          ) : (
            // A clip from the retired Sora era: its MP4 lived with OpenAI and is gone; the still was stored with us. Drawn at
            // 320px at most (.character-clip), so a small copy: the original read the whole image from the database.
            // eslint-disable-next-line @next/next/no-img-element
            <img className="character-clip" src={sized(`/api/assets/${c.clip_asset_id}`, 320, "none") ?? undefined} alt={t("A still from {name}'s intro clip", { name: c.name })} />
          )}
          <AiTag label={t("AI-generated clip")} />
        </section>
      )}

      <section className="card" id="profile">
        {c.bio && <p>{wholeSentences(c.bio, BIO_MAX)}</p>}
        {/* The basics at a glance (David, 2026-10-25): from the profile, only what's filled in. */}
        {(() => {
          const e = c.extras;
          const said = (label: string | null | undefined) => (label ? t(label) : undefined);
          const rows = (
            [
              [`🎯 ${t("Here for")}`, said(goalLabel(e.here_for))],
              [`🎲 ${t("Dates")}`, said(moodLabel(e.mood))],
              [`🎭 ${t("Type")}`, said(archetypeLabel(e.archetype))],
              [`✨ ${t("Sign")}`, said(e.star_sign)],
              [`💬 ${t("Love language")}`, said(e.love_language)],
              [`🗣️ ${t("Speaks")}`, e.language && languageName(e.language) ? languageNameIn(locale, e.language) : undefined],
              [`🎨 ${t("Into")}`, rowIn(locale, (e.hobbies ?? []).map((hobby) => hobbyIn(t, hobby)))],
            ] as [string, string | undefined][]
          ).filter((r): r is [string, string] => Boolean(r[1]));
          return rows.length ? (
            <dl className="profile-facts char-basics">
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : null;
        })()}
        {week && (
          <p className="this-week">
            🗓️ <strong>{t("This week:")}</strong> {t(week)}
          </p>
        )}
        {c.appearance && (
          <p className="muted">
            <strong>{t("Looks:")}</strong> {wholeSentences(c.appearance, APPEARANCE_MAX)}
          </p>
        )}
        {c.traits.length > 0 && (
          <ul className="chips">
            {c.traits.map((trait) => (
              <li className="chip" key={trait}>
                {trait}
              </li>
            ))}
          </ul>
        )}
        {c.want && (
          <p>
            <strong>{t("Wants:")}</strong> {wholeSentences(c.want, WANT_MAX)}
          </p>
        )}
        {ratings.is_owner && c.unsaid.length > 0 && (
          <p>
            <Link href={finishHref}>{t("Finish {name}'s profile to send them on dates", { name: shortName(c.name) })}</Link>
          </p>
        )}
        {c.voice && (
          <p className="muted">
            <strong>{own.subj === "he" ? t("How he talks:") : own.subj === "she" ? t("How she talks:") : t("How they talk:")}</strong> {wholeSentences(c.voice, VOICE_MAX)}
          </p>
        )}
      </section>

      <ProfileDetails
        t={t}
        locale={locale}
        extras={shownExtras}
        owner={ratings.is_owner}
        name={c.name}
        pronouns={c.pronouns}
        hello={{
          id: c.id,
          hue: c.hue,
          portrait: faceSrc,
          reply: !text ? null : text.signIn ? (
            <Link className="button secondary small" href={text.signIn} data-track="hello-reply-signin" data-track-from="character">
              {t("Reply")}
            </Link>
          ) : (
            <TalkButton characterId={text.characterId} name={shortName(c.name)} label={t("Reply")} className="button small" track="hello-reply" />
          ),
        }}
      />

      {life && (life.entries.length > 0 || life.goals.length > 0 || life.days.length > 0 || (isOwner && !c.house)) && (
        <LifePanel characterId={c.id} name={shortName(c.name)} owner={isOwner} entries={life.entries} fields={life.fields} asks={life.asks} goals={life.goals} days={life.days} shifts={life.shifts} extensions={life.extensions} features={life.features} />
      )}

      {photos.length > 0 && (
        <section className="card profile-photos" aria-label={t("Photos")}>
          <h2>{t("Photos")}</h2>
          <ul>
            {photos.map((p) => (
              <li key={p.asset_id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a pg asset from its own route */}
                <img src={p.url} alt={t("A photo of {name}", { name: c.name })} loading="lazy" />
              </li>
            ))}
          </ul>
          <AiTag label={t("AI-generated")} />
        </section>
      )}
      <DatePhotoWall photos={datePhotoWall} name={shortName(c.name)} t={t} />
      <StudioStrip pictures={stripPictures} name={shortName(c.name)} t={t} />
      {booth.length > 0 && <Booth name={shortName(c.name)} shot={shots?.confessional ?? null} lines={booth} />}
      {/* Their show kit (lib/show-shots.ts): the premiere reveal, the rose, the confessional and the faces a date shows. */}
      {shots && (
        <section className="card profile-photos show-kit" aria-labelledby="show-kit-title">
          <h2 id="show-kit-title">{t("On the show")}</h2>
          <ul>
            {SHOT_ORDER.flatMap((s) => {
              const src = shots[s];
              return src
                ? [
                    <li key={s} className={s === "reveal" ? "is-reveal" : undefined}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a PG shot from its own route, already small */}
                      <img src={src} alt={`${c.name}: ${midSentence(locale, t(SHOT_LABELS[s]))}`} loading="lazy" />
                      <span className="muted small">{t(SHOT_LABELS[s])}</span>
                    </li>,
                  ]
                : [];
            })}
          </ul>
          <AiTag label={t("AI-generated")} />
        </section>
      )}
      {/* "Might know" (lib/social/suggest.ts, the social network PRD section 6.3): who their character might know, the
          owner's page only; it asks after the page is up. Inside the People tab when their owner can add to it. */}
      {ratings.is_owner && !c.house && !peopleView?.character.editable && <MightKnow characterId={c.id} name={c.name} />}
      {c.house && <HeartseaseCard t={t} id={c.id} name={c.name} onSeason={isOnSeasonCast(c.id)} textHref={text && !text.signIn ? `/characters/${c.id}?text=1` : (text?.signIn ?? null)} />}
      {c.house && <AfterDarkTeaser character={c.id} />}
      {/* Their own After Dark pictures of them, blurred: the owner's page only. */}
      {adPhotos && <AfterDarkPhotos t={t} characterId={c.id} data={adPhotos} />}
      </div>
      {peopleView && peopleTab && (
        <div data-panel="people" data-track-area="character-people" id="panel-people" role="tabpanel" aria-labelledby="tab-people" hidden>
          <TheirPeople view={peopleView} menu={placesMenu} suggest={!c.house} offShow={c.off_show} />
        </div>
      )}
      {secrets && (
        <div data-panel="secrets" data-track-area="character-secrets" id="panel-secrets" role="tabpanel" aria-labelledby="tab-secrets" hidden>
          <Secrets t={t} name={shortName(c.name)} secrets={secrets} />
        </div>
      )}

      {c.off_show ? null : talkOfHouse ? (
        <div data-panel="talk" data-track-area="character-talk" id="panel-talk" role="tabpanel" aria-labelledby="tab-talk" hidden>
          {/* The people around them and the tie to each, above the talk: the same ties /house draws for the lead. */}
          {circle && <Circle t={t} circle={circle} title={t("{name}'s circle this week", { name: shortName(c.name) })} id="circle" />}
          <TalkPanel t={t} locale={locale} name={shortName(c.name)} talk={talkOfHouse} verb={verb ?? (ratings.is_owner && !c.house ? { label: t("Send {name} on a date", { name: shortName(c.name) }), href: `/create?character=${c.id}`, track: "verb-own" } : null)}>
            {/* The written reviews keep their home (agents write them over MCP), folded under the talk. #audience, the
                old tab's anchor, is this fold: PageTabs opens Talk, opens the fold and scrolls to it. */}
            <details className="card ux-fold character-audience talk-audience" id="audience">
              <summary>
                <h3>{t("From the audience")}</h3>
                <span className="muted small fold-status">{reviews.count ? `${reviews.average?.toFixed(1)} ★ · ${reviews.count === 1 ? t("1 review") : t("{n} reviews", { n: reviews.count })}` : t("No reviews yet")}</span>
              </summary>
              <Reviews characterId={c.id} name={c.name} initial={reviews} isOwner={ratings.is_owner} house={c.house} open={reviewsOpen} />
            </details>
          </TalkPanel>
        </div>
      ) : (
      <div data-panel="audience" data-track-area="character-audience" id="panel-audience" role="tabpanel" aria-labelledby="tab-audience" hidden>
      {/* The crowd's read of them and its reviews, one card (2026-10-31 UX audit: two cards for one thing). */}
      <section className="card character-audience" id="audience" aria-labelledby="audience-title">
        {/* The "never changes points" line behind an ⓘ (2026-10-31 UX audit, A10: one of seven copies of it on the way
            here; the shop's and the footer's stay in full). */}
        <div className="audience-head">
          <h2 id="audience-title">{t("Audience")}</h2>
          <details className="info-tip">
            <summary aria-label={t("About audience ratings")}>ⓘ</summary>
            <span className="info-tip-body muted small">{t("How the crowd reads them: just for fun, it never changes a date, the odds or anyone's points.")}</span>
          </details>
        </div>
        <RatingButtons characterId={c.id} counts={ratings.counts} mine={ratings.mine} isOwner={ratings.is_owner} />
        <BenchScorecard characterId={c.id} />
        <h3>{t("Reviews")}</h3>
        <Reviews characterId={c.id} name={c.name} initial={reviews} isOwner={ratings.is_owner} house={c.house} open={reviewsOpen} />
      </section>
      </div>
      )}

      {/* Who they've become and their story, one card (2026-10-31 UX audit: the same dates were told in four cards); what
          they've learned, the owner's alone, folded inside it. */}
      {memory && (memory.arc || (memory.milestones?.length ?? 0) > 0 || (memory.chapters?.length ?? 0) > 0) && (
        <div data-panel="story" data-track-area="character-story" id="panel-story" role="tabpanel" aria-labelledby="tab-story" hidden>
        <section className="card character-story" id="story">
          <h2>{t("Their story so far")}</h2>
          {memory.arc && <p>{memory.arc}</p>}
          {(memory.milestones?.length ?? 0) > 0 && (
            <ul className="chips milestones">
              {memory.milestones!.map((m) => (
                <li className="chip" key={m.id}>
                  <Link href={`/episodes/${m.episode_id}`}>{m.label}</Link>
                  {/* The owner's share card of this moment (moment.png): the show's cheapest marketing is a creator posting it. */}
                  {isOwner && !c.private && (
                    <>
                      {" "}
                      <a href={`/characters/${c.id}/moment.png?m=${m.id}`} target="_blank" rel="noopener" className="small" aria-label={t("Share card: {label}", { label: m.label })} title={t("A card of this moment to post")}>
                        📤
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {(memory.chapters?.length ?? 0) > 0 && (
            <ul className="list chapters">
              {memory.chapters!.map((ch) => (
                <li key={ch.season}>
                  <strong>{ch.label}</strong> — {ch.line}
                </li>
              ))}
            </ul>
          )}
          {/* The originality tips, once they've been on a date (David, 2026-11-20): never while someone makes their first
              character, and no score anywhere (that's ours, characters.originality_score). Nothing when there's
              nothing to change. */}
          {isOwner && !c.house && !c.off_show && record.dates > 0 && (
            <OriginalityPanel
              draft={{ name: c.name, bio: c.bio, traits: c.traits, want: c.want, voice: c.voice, extras: shownExtras }}
              characterId={c.id}
              quiet
              title={t("Make {name} stand out on their next date", { name: shortName(c.name) })}
            />
          )}
          {learned && (learned.sections.some((x) => x.items.length) || learned.drift.length > 0 || learned.people.length > 0 || learned.forgotten.length > 0) && (
            <details className="ux-fold character-learned">
              <summary>🔒 {t("What {name} has learned (only you see this)", { name: shortName(c.name) })}</summary>
              <LearnedPanel characterId={c.id} name={c.name} {...learned} />
            </details>
          )}
          {storyState && (storyState.story.want || storyState.story.thinks.length > 0 || storyState.story.heard.length > 0 || storyState.story.forgotten.length > 0) && (
            <details className="ux-fold character-learned">
              <summary>🔒 {t("What {name} thinks and has heard (only you see this)", { name: shortName(c.name) })}</summary>
              <StoryPanel characterId={c.id} name={c.name} story={storyState.story} episodes={storyState.episodes} />
            </details>
          )}
        </section>
        </div>
      )}

      <div data-panel="dates" data-track-area="character-dates" id="panel-dates" role="tabpanel" aria-labelledby="tab-dates" hidden>
      {/* One card for their dates (2026-10-31 UX audit, A6: "Relationships" and "Date record" told the same dates
          twice): the totals, one row per person, and every date folded under them. */}
      <Credits t={t} credits={credits} first={shortName(c.name)} />
      <section className="card" id="date-record">
        <div className="section-head">
          <h2>{t("Dates")}</h2>
          {relationships.length > 0 && <Link href={`/characters/${c.id}/relationships`}>📱 {t("See their board")} →</Link>}
        </div>
        {record.dates > 0 && (
          <p className="muted">
            <strong>{record.dates}</strong> {record.dates === 1 ? t("aired date") : t("aired dates")} ·{" "}
            {record.second_dates === 1 ? t("1 second date") : t("{n} second dates", { n: record.second_dates })} · {t("{n} just friends", { n: record.friends })} ·{" "}
            {record.disasters === 1 ? t("1 disaster") : t("{n} disasters", { n: record.disasters })}
          </p>
        )}
        {/* Their overnight dates that ended in leaving together (lib/overnight.ts); nothing when there are none. */}
        <OvernightMarksList t={t} characterId={c.id} marks={overnights} />
        {relationships.length > 0 && (
          <div id="relationships">
            <ul className="list connections">
              {relPage.items.map((r) => (
                <li key={r.otherId} className="row-2line">
                  {/* Two lines on purpose: who and where they stand, then the numbers and the links (they wrapped raggedly). */}
                  <span className="row-2line-head">
                    <CharacterName character={r.other} /> {r.view.stage_label && <span className="badge">{r.view.stage_label}</span>}
                  </span>
                  <span className="muted row-2line-meta">
                    {r.view.dates === 1 ? t("1 date") : t("{n} dates", { n: r.view.dates })} · <Link href={r.path}>{t("see them together")}</Link>
                    {ratings.is_owner && (
                      <>
                        {" "}
                        · <Link href={`${r.path.replace("/couples/", "/messages/")}?as=${encodeURIComponent(c.id)}`}>💬 {t("their texts")}</Link>
                      </>
                    )}
                  </span>
                  <span className="meter-track tie" role="img" aria-label={t("How close: {n}%", { n: Math.round(r.view.tie * 100) })}>
                    <span className="meter-fill" style={{ width: `${Math.round(r.view.tie * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
            <Pager page={relPage.page} pages={relPage.pages} label={t("Relationships pages")} href={here("rel", "relationships")} scroll={false} />
          </div>
        )}
        {record.dates > 0 ? (
          <details className="ux-fold character-dates-all" open={datesPage > 1 || undefined}>
            <summary>{t("Every aired date ({n})", { n: record.dates })}</summary>
            <ul className="list">
              {episodes.map((e) => (
                <li key={e.episode_id} className="row-split">
                  <span className="row-2line-head">
                    {t("vs")} <CharacterName character={e.partner} /> <span className="badge">{isShowDate(c.house, e.partner.house) ? t("Aired") : t(endingLabel(e.ending, e.date_number))}</span>
                  </span>
                  <Link href={e.share_path}>{t("See the date")}</Link>
                </li>
              ))}
            </ul>
            <Pager page={datesPage} pages={datesPages} label={t("Date record pages")} href={here("dates", "date-record")} prev={t("Newer")} next={t("Older")} scroll={false} />
          </details>
        ) : (
          relationships.length === 0 && <p className="muted">{t("No aired dates yet.")}</p>
        )}
        {(relationships.length > 0 || worldLink) && (
          <p className="small">
            {relationships.length > 0 && !c.off_show && <Link href={`/graph?focus=${encodeURIComponent(c.id)}`}>✨ {t("See {name} in the Constellation", { name: shortName(c.name) })}</Link>}
            {relationships.length > 0 && worldLink && " · "}
            {worldLink && <Link href={`/graph/world/${encodeURIComponent(c.id)}`}>🪐 {t("See {name}'s world", { name: shortName(c.name) })}</Link>}
          </p>
        )}
      </section>
      </div>

      {/* Not when stepping in leads: the "Step into the date" card at the top already holds that one button, and a second
          card saying it again closed the page (2026-11-28 design audit). */}
      {(cta.kind === "send" || cta.kind === "make") && !(stepInLeads && cta.kind === "make") && (
        <section className="card" data-track-area="character-date">
          <h2>{t("Date {name}", { name: shortName(c.name) })}</h2>
          <DateThisCharacter cta={cta} targetId={c.id} first={shortName(c.name)} roleplays={c.house} signedIn={signedIn} />
        </section>
      )}

      <p className="muted character-more">
        <Link href="/create">{t("Make your own character")}</Link> · <Link href={listHref}>{t("See every character")}</Link>
      </p>
      {!isOwner && !c.private && <CharacterSafety characterId={c.id} canBlock={!c.house && c.owner_id !== DELETED_OWNER} />}
      </div>
    </article>
  );
}
