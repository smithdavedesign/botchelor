import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { CastingProvider, type CastingForClient } from "@/app/CastingContext";
import { canAfterDark } from "@/lib/adult/entitlement";
import { TEXT_DETAILS } from "@/lib/extras";
import { pastPgDoorFor } from "@/lib/adult/past-pg-viewer";
import { ADULT_COOKIE, safeFrom } from "@/lib/age";
import { episodeAllowance, freshAllowance } from "@/lib/allowance";
import { offShowSql } from "@/lib/brought";
import { formatPrice, PACK_5 } from "@/lib/catalog";
import { castIn } from "@/lib/cast-words";
import { castingLead, leadBilling } from "@/lib/casting";
import { INVITE_COOKIE, inviteFromCookie, invitePath, isInvitePath } from "@/lib/casting-invite-shared";
import { CEREMONY_RUNS_AT_MINUTE, ceremonyHourUtc } from "@/lib/ceremony";
import { createPairHref, readChemistry } from "@/lib/chemistry-test";
import { listOpenCharacters } from "@/lib/dating";
import { firstDateFormat } from "@/lib/first-date";
import { expressCreateOn, EXPRESS_TEXT_MAX } from "@/lib/express-create";
import { claimableArt } from "@/lib/showcase-art";
import { soft } from "@/lib/soft";
import { getDb } from "@/lib/db";
import { listMyCharacters } from "@/lib/game";
import { PREMIUM_HOUSE_CHARACTERS } from "@/lib/house";
import { seasonCastCards, seasonMonth } from "@/lib/season-cast";
import { swipeGateOn } from "@/lib/swipe-gate";
import { authFromCookieStore } from "@/lib/http";
import { builderLooks } from "@/lib/looks-draw";
import { takenWith } from "@/lib/partners";
import { ownedSkus } from "@/lib/payments";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { pageWords, urlMetaT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { pageMetadata } from "@/lib/seo";
import { paymentLinkFromEnv, priceLabelFromEnv } from "@/lib/stripe";
import CreateWizard, { type Partner } from "./CreateWizard";
import { houseDeckCards } from "@/lib/house-deck";
import { samplesIn } from "@/lib/samples";

export const dynamic = "force-dynamic";

// Each language has its own address (lib/i18n/paths.ts): the canonical names the one asked for.
export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await urlMetaT();
  return pageMetadata({
    title: t("Create an AI character (OC) for a blind date · Botchelor"),
    description: t("Build an original character — an AI agent you send on blind dates nobody can steer. A few fields, a live preview, done in a minute."),
    path: "/create",
    lang,
    locale: lang,
  });
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The dedicated character / AI-agent builder. A stepped wizard, not a wall of fields. */
export default async function CreatePage({ searchParams }: { searchParams: SearchParams }) {
  const [sp, cookieStore, { t, locale }] = await Promise.all([searchParams, cookies(), pageWords()]);
  const auth = authFromCookieStore(cookieStore);
  const viewerId = auth?.userId ?? null;
  const db = viewerId ? await getDb() : null;
  const owned = db && viewerId ? await ownedSkus(db, viewerId) : [];
  const dates = db && viewerId ? await episodeAllowance(db, viewerId) : freshAllowance();
  const myCharacters = db && viewerId ? await listMyCharacters(db, viewerId) : [];
  // Half a sheet can't go on a date (lib/brought.ts unsaidOf): the page that asks for the rest.
  const unfinished = myCharacters.find((c) => c.id === sp.character && c.unfinished);

  if (unfinished) redirect(`/characters/${unfinished.id}/edit`);

  // Which of theirs are with someone and want only them (lib/partners.ts takenWith): those date only their partner, so
  // the date step says so up front instead of offering dates the booking would refuse.
  const taken = db && myCharacters.length ? await takenWith(db, myCharacters.map((c) => c.id)) : new Map<string, { id: string; name: string }[]>();
  // Characters other creators (people and agents) opened to dates: who you can ask out by name. Behind the swipe
  // gate (lib/swipe-gate.ts) a first date with them takes a match, so the builder points to the swipe deck instead.
  const swipeGate = swipeGateOn();
  const openCharacters = (swipeGate ? [] : await listOpenCharacters(db ?? (await getDb()), viewerId)).map((c) => ({
    id: c.id,
    name: c.name,
    age: c.age,
    bio: c.bio,
    traits: c.traits,
    hue: c.hue,
    portrait: c.portrait,
    agent: c.made_by === "agent",
  }));

  // This season's house cast (a handful; lib/season-cast.ts), plus any premium one this viewer owns.
  const cast: Partner[] = [
    // With the face from the portrait ledger (the audit of 2026-11-22: a newcomer to the house cast, whose face isn't a
    // committed file in lib/portraits.ts, showed as initials here).
    ...(await seasonCastCards(db ?? (await getDb()))).map(({ id, name, age, bio, traits, archetype, hue, portrait }) => ({
      id,
      name,
      age,
      bio,
      traits: [...traits],
      archetype: t(archetype),
      hue,
      portrait,
    })),
    ...PREMIUM_HOUSE_CHARACTERS.filter((c) => owned.includes(c.sku)).map(({ id, name, age, bio, traits, archetype, hue }) => ({
      id,
      name,
      age,
      bio,
      traits: [...traits],
      archetype: t(archetype),
      hue,
      premium: true,
    })),
  ];
  const partners = cast.map((c) => castIn(t, c));
  // The past-PG door (lib/adult/past-pg.ts): asked beside the looks, so it adds no round trip; null for most visitors.
  const [looks, pastPgDoor] = await Promise.all([
    builderLooks(db ?? (await getDb()), auth),
    headers()
      .then(async (h) => pastPgDoorFor(db ?? (await getDb()), auth, h, cookieStore.get(ADULT_COOKIE)?.value === "1"))
      .catch(() => null),
  ]);
  // #1176: After Dark open to them (text-only places too, unlike the looks' tiles): the finish screen says how to bring one in.
  const afterDarkOpen = db && auth ? (await canAfterDark(db, auth).catch(() => ({ ok: false }))).ok : false;
  // The label set for the buy button is in English, so another language has the catalog's own offer.
  const packOffer = t("{n} more dates for {price}", { n: PACK_5.episodes ?? "", price: formatPrice(PACK_5.price_cents) });
  const offerLabel = locale === DEFAULT_LOCALE ? priceLabelFromEnv(process.env, packOffer) : packOffer;
  const offer = paymentLinkFromEnv() ? offerLabel : null;

  // No ?next=, but a casting invite they opened (lib/casting-invite-shared.ts INVITE_COOKIE: the import's way here
  // carries none): back to it once the character is made.
  const castingInvite = inviteFromCookie(cookieStore.get(INVITE_COOKIE)?.value);
  const returnTo = await backTo(db ?? (await getDb()), typeof sp.next === "string" ? sp.next : castingInvite ? invitePath(castingInvite) : null, t);
  // Two characters from the OC chemistry test's "Watch the real date" (app/tools/oc-chemistry-test/result): the first
  // in the builder, the second alongside. Only a pair the test itself takes; anything else opens the builder as usual.
  const pair = readChemistry(sp);
  // "Make them yours" from a picture of original art on the showcase (lib/showcase-art.ts): it's their face, if still free.
  const art = typeof sp.art === "string" ? await claimableArt(db ?? (await getDb()), sp.art.slice(0, 64)).catch(soft("create: original art", null)) : null;
  // Open casting (lib/casting.ts): while a Botchelor lead is taking walk-ons, the send card's first date is with the lead.
  const lead = await castingLead(db ?? (await getDb())).catch(() => null);
  const casting: CastingForClient | null = lead ? { phase: lead.phase, billing: leadBilling({ phase: lead.phase, month: seasonMonth(lead.season_id, locale) }, t), lead: lead.lead, hour: ceremonyHourUtc(), minute: CEREMONY_RUNS_AT_MINUTE } : null;
  return (
    <CastingProvider value={casting}>
    <CreateWizard
      returnTo={returnTo}
      partners={partners}
      openCharacters={openCharacters}
      swipeGate={swipeGate}
      tokens={dates}
      offer={offer}
      myCharacters={myCharacters.map((c) => ({ id: c.id, name: c.name, hue: c.hue, portrait: c.portrait, private: c.private, unfinished: c.unfinished, taken: taken.get(c.id)?.[0] ?? null }))}
      startSample={sp.sample === "1"}
      startCharacterId={typeof sp.character === "string" ? sp.character : null}
      startName={typeof sp.name === "string" ? sp.name.trim().slice(0, 40) || null : null}
      startHometown={typeof sp.hometown === "string" ? sp.hometown.trim().slice(0, TEXT_DETAILS.hometown.max) || null : null}
      startPair={pair.ok ? { a: pair.a, b: pair.b, otherHref: createPairHref(pair.b, pair.a) } : null}
      startImported={sp.imported === "1"}
      startMeet={typeof sp.meet === "string" ? sp.meet.slice(0, 64) : null}
      startArt={art ? { id: art.id, title: art.title, image: `/api/showcase/${encodeURIComponent(art.post_id)}/media?size=tile` } : null}
      // A first character's instant first date plays in this format (the speed date unless FIRST_DATE_FORMAT says otherwise).
      firstFormat={firstDateFormat(process.env)}
      lookTiles={looks.tiles}
      afterDark={looks.afterDark}
      afterDarkOpen={afterDarkOpen}
      pastPgDoor={pastPgDoor}
      signedIn={auth?.authenticated === true}
      // One-sentence create (EXPRESS_CREATE, on unless "0"): a first character's first screen is one box.
      express={expressCreateOn(process.env)}
      // The home page's sentence box (lib/home-clip.ts homeExpressBoxOn): the same limits as the box here.
      startSay={typeof sp.say === "string" ? sp.say.trim().slice(0, EXPRESS_TEXT_MAX) || null : null}
      startSaid={sp.said === "home"}
      // Three of the house cast as the example card (lib/house-deck.ts), built here so the client never carries the cast.
      houseDeck={houseDeckCards(t)}
      samples={samplesIn(t)}
    />
    </CastingProvider>
  );
}

/**
 * Where they were when something needed a character (?next=, a local path): the button that takes them back once it
 * exists (David, 2026-10-22: "drive them there if they try and do anything on the site as a new user without a
 * character"). A character page names the character, since its call to action now sends one of theirs on the date.
 */
async function backTo(db: Awaited<ReturnType<typeof getDb>>, next: string | null, t: T): Promise<{ href: string; label: string } | null> {
  const href = safeFrom(next);
  if (href === "/" || href.startsWith("/create")) return null;
  if (href.startsWith("/swipe")) return { href, label: t("Start swiping") };
  if (href.startsWith("/matches")) return { href, label: t("Go to your matches") };
  const character = /^\/characters\/([^/?#]+)/.exec(href)?.[1];
  if (character) {
    const name = (await db.query<{ name: string }>(`select name from characters c where id = $1 and not ${offShowSql("c")}`, [decodeURIComponent(character)]).catch(() => ({ rows: [] }))).rows[0]?.name;
    if (name) return { href, label: t("Back to {name}", { name: name.split(/\s+/)[0] }) };
  }
  if (href.startsWith("/couples/")) return { href, label: t("Back to the couple") };
  // A creator's casting invite (lib/casting-invites.ts): back to it, where one click applies with the new character.
  if (isInvitePath(href)) return { href, label: t("Back to your casting invite") };
  // A "date my OC" link (lib/date-invites.ts): back to it, where one click makes the match.
  const invite = /^\/date\/([a-z0-9]+)/.exec(href)?.[1];
  if (invite) {
    const name = (await db.query<{ name: string }>(`select c.name from date_invites i join characters c on c.id = i.character_id where i.code = $1 and not ${offShowSql("c")}`, [invite]).catch(() => ({ rows: [] }))).rows[0]?.name;
    return { href, label: name ? t("Go on your date with {name}", { name: name.split(/\s+/)[0] }) : t("Back to your date") };
  }
  // A "bring a friend" double-date link (lib/double-links.ts): back to it, where one click books both tables.
  const double = /^\/double\/([a-z0-9]+)/.exec(href)?.[1];
  if (double) {
    const names = (
      await db
        .query<{ a: string; b: string }>(`select a.name as a, b.name as b from double_links l join characters a on a.id = l.character_id join characters b on b.id = l.partner_id where l.code = $1 and not ${offShowSql("a")} and not ${offShowSql("b")}`, [double])
        .catch(() => ({ rows: [] as { a: string; b: string }[] }))
    ).rows[0];
    return { href, label: names ? t("Go on the double date with {a} and {b}", { a: names.a.split(/\s+/)[0], b: names.b.split(/\s+/)[0] }) : t("Back to your double date") };
  }
  return { href, label: t("Back to where you were") };
}
