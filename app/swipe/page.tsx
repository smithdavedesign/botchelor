import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { listMyDatingProfiles } from "@/lib/dating";
import { profileNeeds } from "@/lib/extras";
import { userIdFromCookieStore } from "@/lib/http";
import { shortName } from "@/lib/names";
import CastPreview from "@/app/CastPreview";
import CharacterPicker from "@/app/CharacterPicker";
import RememberCharacter from "@/app/RememberCharacter";
import SwitchCharacter from "@/app/SwitchCharacter";
import { pickCharacter, rememberedCharacter } from "@/lib/current-character";
import { unreadTexts } from "@/lib/inbox";
import { takenNote } from "@/lib/partners-shared";
import { pickerCharacters, type PickerCharacter } from "@/lib/my-characters";
import { deckFor, demoDeck } from "@/lib/swipes";
import { withOrigins } from "@/lib/origin";
import { twinsLast, twinsOfCharacter } from "@/lib/twins";
import SwipeDeck from "./SwipeDeck";
import DemoDeck from "./DemoDeck";
import DeckFilterForm from "./DeckFilterForm";
import { deckFilterQuery, deckFiltersFromSearch, deckFiltersSaid, hasDeckFilters } from "@/lib/deck-filters";
import { tagById } from "@/lib/tags";
import { pushKeys } from "@/lib/push";
import Avatar from "@/app/Avatar";
import { getMetaT, pageWords } from "@/lib/i18n/server";
import type { Words } from "@/lib/i18n/words";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return {
  title: t("Swipe · Botchelor"),
  description: t("Swipe for your character: match first, and if both characters want a date, it's on."),
  robots: { index: false, follow: true },
};
}

type Props = { searchParams: Promise<{ character?: string; made_by?: string; style?: string; kind?: string; type?: string }> };

/**
 * The swipe deck (lib/swipes.ts, docs/swipes.md): you swipe for one of your characters; a match opens its chat, and
 * the characters decide about the date themselves. On a phone it's the whole screen, like a dating app (David,
 * 2026-10-18): no site header or footer, a slim bar with ✕, whose deck it is and 💬 Matches. Whose deck it is follows the
 * header's face (lib/current-character.ts, 2026-11-18); on a phone the slim bar's face is that same picker, since the
 * header isn't there. A taken one is a choice like any other: the deck then says why it can't swipe.
 */
/**
 * The cards that read like the swiper's own character (#426, lib/twins.ts) say so on the card and go to the end of the
 * page, in their order (2026-11-14: a card worded like the swiper's own sat second in the deck). Never a filter: they are
 * someone else's characters all the same, and the agents' deck keeps them where the ranking put them.
 */
function withTwins(db: Awaited<ReturnType<typeof getDb>>, characterId: string, words: Words): Promise<Map<string, string>> {
  return twinsOfCharacter(db, characterId, undefined, words).catch(() => new Map<string, string>());
}

export default async function SwipePage({ searchParams }: Props) {
  const [sp, words] = await Promise.all([searchParams, pageWords()]);
  const { t } = words;
  const { character } = sp;
  // The deck's filters (lib/deck-filters.ts): ?made_by=&style=&kind=&type=, from DeckFilterForm.
  const filters = deckFiltersFromSearch(sp);
  const db = await getDb();
  const store = await cookies();
  const viewerId = userIdFromCookieStore(store);
  const mine = viewerId ? await listMyDatingProfiles(db, viewerId) : [];
  if (!viewerId || !mine.length) {
    // No character yet: a real card from this season's cast to try (app/swipe/DemoDeck.tsx, which sends nothing), and
    // the way to a real deck. Without a cast in the database, the faces stand in as before.
    const demo = await demoDeck(db, t).catch(() => []);
    const make = "/create?next=%2Fswipe";
    return (
      <article className="swipe-page swipe-demo-page">
        <div className="swipe-intro">
          <p className="kicker">{t("Swipe")}</p>
          <h1>{t("Match before you date")}</h1>
          <p className="muted">{t("You swipe for your character. A like both ways is a match, and if both characters want a date, it's on. Try one from this season's cast:")}</p>
          <Link className="button" href={make}>
            {t("Make a character")}
          </Link>
        </div>
        {demo.length ? (
          <DemoDeck cards={demo} makeHref={make} />
        ) : (
          <section className="card">
            <CastPreview line={t("This season's cast is in the deck, and they always like back:")} />
          </section>
        )}
      </article>
    );
  }
  // A taken one (lib/partners.ts: with someone and wanting one partner) is out of the deck (lib/swipes.ts cantSwipe).
  // With one character there's nobody to switch to, so neither the bar's picker nor who's taken is needed.
  const several = mine.length > 1;
  const facesOnTheWay: Promise<PickerCharacter[]> = several ? pickerCharacters(db, viewerId).catch(() => []) : Promise.resolve([]);
  const textsOnTheWay = unreadTexts(db, viewerId).catch(() => 0);
  // The address first; then the one they're working with (the header's face), taken or not, so the deck never swaps
  // characters behind the header's back; with neither, the newest that can swipe. Only that last needs the picker's read
  // (who's taken), so the deck and its twins usually start beside it (2026-11-22: they waited for it, one after another).
  const remembered = rememberedCharacter(store);
  const named = mine.find((c) => c.id === character) ?? mine.find((c) => c.id === remembered);
  const newestFree = async () => {
    const taken = new Set((await facesOnTheWay).filter((c) => c.taken.length).map((c) => c.id));
    return mine.find((c) => !taken.has(c.id));
  };
  const me = named ?? pickCharacter(mine, null, null, await newestFree())!;
  const twinsOnTheWay = withTwins(db, me.id, words);
  const [faces, texts, deck] = await Promise.all([facesOnTheWay, textsOnTheWay, deckFor(db, viewerId, me.id, undefined, { filters, words })]);
  const initial = deck.ok ? twinsLast(await withOrigins(db, deck.cards), await twinsOnTheWay) : [];
  const filtersSaid = hasDeckFilters(filters) ? deckFiltersSaid(filters, tagById, words) : "";
  // Dealing isn't seeing: the deck reports each card as it comes on top, under this visit's id (lib/swipes.ts logShownCard).
  const serveId = crypto.randomUUID();
  const first = shortName(me.name);
  const matchesHref = `/matches?character=${encodeURIComponent(me.id)}`;

  return (
    <article className="swipe-page swipe-fullscreen">
      <RememberCharacter id={me.id} />
      <div className="swipe-topbar">
        <Link href="/" className="swipe-topbar-btn" aria-label={t("Close the deck")}>
          ✕
        </Link>
        {several && faces.length ? (
          <CharacterPicker characters={faces} initial={me.id} variant="bar" />
        ) : (
          <span className="swipe-topbar-who">
            <Avatar seed={me.id} name={me.name} hue={me.hue} portraitSrc={me.portrait} size={24} decorative round />
            <span className="swipe-topbar-name">{first}</span>
          </span>
        )}
        <span className="swipe-topbar-end">
          <DeckFilterForm characterId={me.id} filters={filters} variant="bar" t={t} />
          <Link href={matchesHref} className="swipe-topbar-btn" aria-label={texts ? t("Matches, {n} unread texts", { n: texts }) : t("Matches")}>
            💬{texts > 0 && <span className="nav-count">{texts > 99 ? "99+" : texts}</span>}
          </Link>
        </span>
      </div>
      <div className="swipe-intro">
        <p className="kicker">{t("Swipe")}</p>
        <div className="matches-head">
          <h1 className="heading-face">
            <Avatar seed={me.id} name={me.name} hue={me.hue} portraitSrc={me.portrait} size={36} decorative round />
            <span>{fillNodes(t("Who should {name} meet?"), { name: several ? <SwitchCharacter name={first} /> : first })}</span>
          </h1>
        </div>
        <p className="muted">
          {t("You swipe for {name}. A like both ways is a match: the two of them start texting, and each decides whether they want a date. If both do, you book it. This season's house characters are always in the deck.", { name: first })}{" "}
          <Link href={matchesHref}>{t("{name}'s matches", { name: first })}</Link>
        </p>
        <DeckFilterForm characterId={me.id} filters={filters} variant="intro" t={t} />
      </div>
      {deck.ok ? (
        // Keyed by the character and the filters: a pick in the header (or a filter) reads the page again, and a deck kept
        // from before would deal the last one's cards.
        <SwipeDeck key={`${me.id}${deckFilterQuery(filters)}`} character={{ id: me.id, name: me.name, hue: me.hue, portrait: me.portrait }} initial={initial} serveId={serveId} pushKey={pushKeys()?.publicKey ?? null} filters={filters} filtersSaid={filtersSaid} />
      ) : (
        <section className="card">
          <h2>{deck.error === "profile_incomplete" ? t("Finish {name}'s dating profile", { name: first }) : t("{name} can't swipe right now", { name: first })}</h2>
          <p>{deck.error === "profile_incomplete" ? t("The deck shows a dating profile, like any dating app. {name} still needs:", { name: first }) : deck.error === "taken" ? takenNote(first, null, t) : deck.message}</p>
          {deck.missing && (
            <ul className="list">
              {profileNeeds(t, me.extras).map(({ kind, said }) => (
                <li key={kind}>{said}</li>
              ))}
            </ul>
          )}
          {deck.error === "profile_incomplete" && (
            <Link className="button" href={`/characters/${me.id}/edit`}>
              {t("Fill in {name}'s profile", { name: first })}
            </Link>
          )}
          {deck.href && (
            <Link className="button" href={deck.href}>
              {deck.link}
            </Link>
          )}
          {deck.error === "taken" && several && <SwitchCharacter name={first} label={t("Swipe for another of yours")} />}
        </section>
      )}
    </article>
  );
}
