import { shortName } from "@/lib/names";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import PhoneFrame from "@/app/PhoneFrame";
import { portraitPathSql } from "@/lib/assets";
import { dayOf } from "@/lib/between-dates";
import { knownToSql } from "@/lib/brought";
import { getDb } from "@/lib/db";
import { getPublicCharacter } from "@/lib/game";
import { userIdFromCookieStore } from "@/lib/http";
import { relationshipsOf, viewRelationship, type End } from "@/lib/relationships";
import { loadCharacterMemory } from "@/lib/memory";
import { venuePhrase } from "@/lib/venues";
import MetTake from "./MetTake";
import { myMatches } from "@/lib/swipes";
import { isText, loadChainsFor } from "@/lib/text-chain";
import { dayLabel, type ChainItem } from "@/lib/text-chain-shared";
import Pager from "@/app/Pager";
import { pageHref, pageOf, parsePage } from "@/lib/paging";
import CharacterName from "@/app/CharacterName";
import { DELETED_OWNER } from "@/lib/rules";
import StageLegend from "@/app/StageLegend";
import { knownCharacterOnce } from "@/app/known-once";
import { notFoundFirst } from "@/app/NotFoundBeforeLoading";
import { getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams?: Promise<{ page?: string | string[] }> };

/** The phone's inbox: this many people a page (?page=N), latest first. */
const BOARD_PAGE = 10;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { id } = await params;
  // An unknown id gets the not-found page's title and robots (app/NotFoundBeforeLoading.tsx notFoundFirst).
  await notFoundFirst(() => knownCharacterOnce(id));
  const c = await getPublicCharacter(await getDb(), id, userIdFromCookieStore(await cookies()));
  if (!c) return { title: t("Character not found · Botchelor"), robots: { index: false, follow: false } };
  return {
    title: t("{name}'s relationships · Botchelor", { name: c.name }),
    description: t("Everyone {name} has dated on Botchelor, and where each of them stands.", { name: c.name }),
    alternates: { canonical: `/characters/${c.id}/relationships` },
    // A list of couple pages, which carry the content: followed, not indexed.
    robots: { index: false, follow: true },
  };
}

type Person = { id: string; name: string; house: boolean; hue: number | null; portrait: string | null; owner_id: string | null; private: boolean };

/**
 * A character's relationship board (David, 2026-10-17): everyone it has dated, like the messages list on its phone,
 * the latest first. Each one opens the couple's page. The characters' owners also see the latest text and go straight
 * to the thread (lib/text-chain.ts); everyone else sees where each pair stands in the public record.
 */
export default async function RelationshipBoard({ params, searchParams }: Props) {
  const t = await getMetaT();
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const db = await getDb();
  // Its edges and memory start beside the character itself (2026-11-04 performance audit); a private one discards them.
  const edgesP = relationshipsOf(db, id);
  const memoryP = loadCharacterMemory(db, id).catch(() => null);
  edgesP.catch(() => {}); // awaited below; unused (and so unhandled) for a 404 or a private character
  const viewerId = userIdFromCookieStore(await cookies());
  const c = await getPublicCharacter(db, id, viewerId);
  if (!c) notFound();
  // A private character (its owner's choice): everyone but the owner sees only its name, as on its card.
  if (c.private && c.owner_id !== viewerId) {
    return (
      <article className="character-private">
        <p className="kicker">{t("Relationships")}</p>
        <h1>{c.name}</h1>
        <p className="muted">{t("🔒 Their creator keeps this character private.")}</p>
        <p>
          <Link href="/characters">{t("← Every character")}</Link>
        </p>
      </article>
    );
  }
  const edges = await edgesP;
  const people = new Map(
    (
      await db.query<Person>(
        `select c.id, c.name, c.is_house as house, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait, c.owner_id,
                c.visibility = 'private' as private
           from characters c where c.id = any($1) and ${knownToSql("c", "$2::text")}`,
        [[id, ...edges.map((r) => (r.lo === id ? r.hi : r.lo))], viewerId],
      )
    ).rows.map((p) => [p.id, p]),
  );
  const owns = (characterId: string) => viewerId !== null && people.get(characterId)?.owner_id === viewerId;
  // The social graph's other edge (lib/group-dates.ts): people this character MET at a group night (a double date's
  // other table, a mixer rotation it wasn't in) without dating. Public, from aired dates; the owner's take is theirs.
  // A private character among them is left out for everyone but its own owner, a deleted account's for everyone.
  const metAll = (await memoryP)?.met ?? [];
  const metFaces = new Map(
    metAll.length
      ? (
          await db.query<Person>(
            `select c.id, c.name, c.is_house as house, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait, c.owner_id,
                    c.visibility = 'private' as private
               from characters c where c.id = any($1) and ${knownToSql("c", "$2::text")}`,
            [metAll.map((m) => m.id), viewerId],
          )
        ).rows.map((p) => [p.id, p])
      : [],
  );
  const met = metAll.filter((m) => {
    const face = metFaces.get(m.id);
    return face && face.owner_id !== DELETED_OWNER && (!face.private || (viewerId !== null && face.owner_id === viewerId));
  });
  // The latest text with each person, for the pairs whose owner is looking: every chain of this character in one go
  // (lib/text-chain.ts loadChainsFor, three queries at once), where each pair used to load its own (2026-11-29: a round
  // trip per relationship and per match, ~70 ms each across the country). Only an owner's view reads a chain, so the
  // layer is the owner's; nothing is read when the viewer owns none of these pairs.
  const ownerLayer = { userId: viewerId, owner: true };
  let chainsP: Promise<Map<string, ChainItem[]>> | null = null;
  const lastText = async (otherId: string) => {
    chainsP ??= loadChainsFor(db, id, ownerLayer);
    return ((await chainsP).get(otherId) ?? []).filter(isText).at(-1) ?? null;
  };
  const rows = (
    await Promise.all(
      edges.map(async (rel) => {
        const other = people.get(rel.lo === id ? rel.hi : rel.lo);
        // An owner of either character sees the pair's dates and texts; everyone else, the public layer.
        const owner = owns(id) || (other ? owns(other.id) : false);
        // Everyone else never sees a private character here (its owner's choice), nor a deleted account's (kept only so
        // aired dates keep both names): their couple pages stay, the board just doesn't list them.
        if (!other || (!owner && (other.private || other.owner_id === DELETED_OWNER))) return null;
        const view = viewRelationship(rel, { userId: viewerId, owner });
        if (!view) return null;
        const last = owner ? await lastText(other.id) : null;
        const end: End = rel.lo === id ? "lo" : "hi";
        const at = [last?.at ?? null, view.last_at].filter((x): x is string => x !== null).sort().at(-1) ?? null;
        return { other, view, owner, last, sentByThem: last !== null && last.who !== end, at, path: `/couples/${rel.lo}/${rel.hi}` };
      }),
    )
  )
    .filter((r) => r !== null);
  // Its owner also sees its swipe-deck matches that haven't dated yet (lib/swipes.ts): private until a date airs.
  const dated = new Set(rows.map((r) => r.other.id));
  const matched = owns(id) && viewerId ? ((await myMatches(db, viewerId, id)) ?? []).filter((m) => !dated.has(m.with.id)) : [];
  for (const m of matched) {
    const last = await lastText(m.with.id);
    const end: End = id < m.with.id ? "lo" : "hi";
    rows.push({
      other: { id: m.with.id, name: m.with.name, house: m.with.house, hue: m.with.hue, portrait: m.with.portrait, owner_id: null, private: false },
      view: { stage_label: m.agreed ? "📅 Date agreed" : "💘 Matched", dates: 0 } as (typeof rows)[number]["view"],
      owner: true,
      last,
      sentByThem: last !== null && last.who !== end,
      at: [last?.at ?? null, m.matched_at].filter((x): x is string => x !== null).sort().at(-1) ?? null,
      path: m.couple_page,
    });
  }
  rows.sort((x, y) => (y.at ?? "").localeCompare(x.at ?? ""));
  const first = shortName(c.name);
  const selfRef = { id: c.id, name: c.name, hue: c.hue, house: c.house, portrait: c.portrait_asset_id ? `/api/assets/${c.portrait_asset_id}` : null };
  const today = dayOf(new Date());
  const shown = pageOf(rows, parsePage(sp.page), BOARD_PAGE);

  return (
    <article>
      <p className="kicker">{t("Relationship board")}</p>
      <h1>
        {fillNodes(t("{characterName}'s relationships"), { characterName: <CharacterName character={selfRef} label={first} size={32} link={false} /> })}
      </h1>
      <p className="muted">
        {rows.length === 0
          ? t("{first} hasn't been on a date yet.", { first })
          : owns(id)
            ? t("Everyone {first} has dated or matched, latest first, with their newest text. Open one to read their whole thread.", { first })
            : c.house
              ? // A house character's texts with another of the show's own are on their couple's page (lib/afterglow.ts
                // houseRoomTextsOn); with anyone's own character, they're its owner's. It said "private" for all of them.
                t("Everyone {first} has dated, and where they stand. Texts with another of the show's characters are on the couple's page; with anyone else's character, only its owner reads them.", { first })
              : t("Everyone {first} has dated, and where they stand. Their texts are private to the characters' owners.", { first })}
      </p>
      {/* On a phone the board drops the drawn device (2026-10-31 UX audit, C11: a phone inside the phone). */}
      <div className="board-phone">
      <PhoneFrame>
        <div className="phone-inbox-head">
          {/* "Messages" only for an owner, who reads them here; anyone else sees who and where they stand. */}
          <h2 className="phone-title">{owns(id) ? t("Messages") : t("Relationships")}</h2>
          <p className="phone-inbox-sub">
            {fillNodes(t("{characterName}'s phone"), { characterName: <CharacterName character={selfRef} size={18} /> })}
          </p>
        </div>
        {rows.length > 0 ? (
          <ul className="phone-inbox">
            {shown.items.map((r) => (
              <li key={r.other.id}>
                <Link
                  className="phone-row"
                  href={r.owner ? `${r.path.replace("/couples/", "/messages/")}?as=${encodeURIComponent(owns(id) ? id : r.other.id)}` : r.path}
                >
                  <Avatar seed={r.other.id} name={r.other.name} hue={r.other.hue} house={r.other.house} portraitSrc={r.other.portrait} size={46} />
                  <span className="phone-row-main">
                    <span className="phone-row-top">
                      <span className="phone-row-name">{r.other.name}</span>
                      {r.at && <span className="phone-row-day">{dayLabel(r.at.slice(0, 10), today)}</span>}
                    </span>
                    <span className="phone-row-stage">
                      {r.view.stage_label ?? t("Dated")}
                      {r.view.dates > 0 && ` · ${r.view.dates === 1 ? "1 date" : `${r.view.dates} dates`}`}
                    </span>
                    {r.owner && <span className="phone-row-preview">{r.last ? `${r.sentByThem ? "" : "You: "}${r.last.text}` : t("No texts yet")}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="phone-inbox-empty">{fillNodes(t("No one yet. After {first}'s first date, the people they've met show up here."), { first })}</p>
        )}
      </PhoneFrame>
      </div>
      <Pager page={shown.page} pages={shown.pages} label={t("Relationship board pages")} href={(n) => pageHref(`/characters/${c.id}/relationships`, {}, "page", n)} prev="Newer" next="Older" />
      {rows.length > 0 && <StageLegend t={t} />}
      {met.length > 0 && (
        <section className="met-at-nights" aria-labelledby="met-title">
          <h2 id="met-title">{t("Met at a group night")}</h2>
          <p className="muted small">
            {fillNodes(t("People {first} shared a double date's table or a mixer with, without dating them. {x}"), { first, x: owns(id) ? t("Your take on each rides into a first date with them; nobody else sees it.") : t("They'd know each other if they met again.") })}
          </p>
          <ul className="met-list">
            {met.map((m) => {
              const face = metFaces.get(m.id)!;
              return (
                <li key={m.id} className="card met-item">
                  <Link className="met-who" href={`/characters/${m.id}`}>
                    <Avatar seed={m.id} name={face.name} hue={face.hue} house={face.house} portraitSrc={face.portrait} size={38} />
                    <span>
                      <strong>{face.name}</strong>
                      <span className="muted small">
                        {fillNodes(t("· at {venuePhrase}, with {shortName}"), { venuePhrase: venuePhrase(m.venue), shortName: shortName(m.with_name) })}
                      </span>
                    </span>
                  </Link>
                  {owns(id) && !c.house && <MetTake characterId={id} aboutId={m.id} aboutName={shortName(face.name)} initial={m.your_take ?? null} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className="small">
        <Link href={`/characters/${c.id}`}>{fillNodes(t("← Back to {first}'s card"), { first })}</Link>
      </p>
    </article>
  );
}
