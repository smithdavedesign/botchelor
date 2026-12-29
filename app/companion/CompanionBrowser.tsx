"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Avatar from "@/app/Avatar";
import { characterPortrait } from "@/lib/portraits";
import FaceLoop from "@/app/FaceLoop";
import Tilt from "@/app/motion/Tilt";
import Icon from "@/app/Icon";
import EmptyState from "@/app/EmptyState";
import When from "@/app/When";
import { ART_STYLE_LABEL, ART_STYLES } from "@/lib/art-style";
import type { CompanionListItem, CompanionSource } from "@/lib/companion";
import { shortName } from "@/lib/names";
import { byDemand, STATUSES, tagById, tagsIn } from "@/lib/tags";
import { useTagDemand } from "@/app/useTagDemand";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import { clientMsg } from "@/lib/i18n/translate";
import { labelIn } from "@/lib/i18n/words";
import { BondMarkTag } from "@/app/stage/Bond";
import TalkButton from "./TalkButton";

/** The "who" chips: every one but All narrows the list; a chip with nobody in it isn't shown. */
const WHO = [
  { id: "all", label: clientMsg("Everyone") },
  { id: "on_show", label: clientMsg("On the show now") },
  { id: "house", label: clientMsg("House cast") },
  { id: "agent", label: clientMsg("Made by agents") },
  { id: "community", label: clientMsg("Creators'") },
  { id: "yours", label: clientMsg("Yours") },
] as const;
type Who = (typeof WHO)[number]["id"];

const PRONOUNS = [
  { id: "any", label: clientMsg("Any pronouns") },
  { id: "she/her", label: clientMsg("She/her") },
  { id: "he/him", label: clientMsg("He/him") },
  { id: "they/them", label: clientMsg("They/them") },
] as const;
type Pronouns = (typeof PRONOUNS)[number]["id"];

/** How they're drawn (lib/art-style.ts): shown once anyone listed is drawn rather than photographed (the show's anime cast, 2026-11-08; 2.5D, 2026-11-17). */
const STYLES = [{ id: "any", label: clientMsg("Any style") }, ...ART_STYLES.map((id) => ({ id, label: ART_STYLE_LABEL[id] }))] as const;
type Style = (typeof STYLES)[number]["id"];
export const matchesStyle = (c: CompanionListItem, style: Style) => style === "any" || c.style === style;

/** What kind of person (lib/character-tags.ts): the type tags, most wanted first (ours, lib/tag-demand.ts, else the census). */
const typesBy = (demand?: Record<string, number>) => [{ id: "any", label: clientMsg("Any type"), icon: "" }, ...byDemand(tagsIn("type"), "sfw", demand)];
const TYPES = typesBy();
/** Their love life, from the relationship graph's public layer: a private date never counts. */
const LOVE = [{ id: "any", label: clientMsg("Any love life"), icon: "" }, ...STATUSES];
export const matchesType = (c: CompanionListItem, type: string) => type === "any" || c.tags.includes(type as never);
export const matchesLove = (c: CompanionListItem, love: string) => love === "any" || c.status === love;

const SORTS = [
  { id: "suggested", label: clientMsg("Suggested") },
  { id: "az", label: clientMsg("A to Z") },
  { id: "newest", label: clientMsg("Newest") },
] as const;
// No sort by age (2026-12-09 site audit, item 9): on a dating product with an adult side, "Youngest" reads badly.
type Sort = (typeof SORTS)[number]["id"];

/**
 * How many tiles show before "Show more" (2026-11-08 UI audit, item 4: all 173 at once ran 58 phone screens and ~11,700
 * words). Each press shows this many more; a new search or filter starts again from the first page.
 */
export const COMPANIONS_PAGE = 24;

const SOURCE_LABEL: Record<CompanionSource, string> = { yours: clientMsg("Yours"), house: clientMsg("House cast"), agent: clientMsg("Made by agents"), community: clientMsg("A creator's") };

export const matchesWho = (c: CompanionListItem, who: Who) => who === "all" || (who === "on_show" ? c.on_show : c.source === who);

/** Search reads the name, the bio and the traits, every word of the query somewhere in them. */
export function matchesQuery(c: CompanionListItem, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${c.name} ${c.bio} ${c.traits.join(" ")}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export function sorted(list: CompanionListItem[], sort: Sort): CompanionListItem[] {
  if (sort === "suggested") return list;
  const out = [...list];
  if (sort === "az") out.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "newest") out.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  return out;
}

function Action({ c, signIn }: { c: CompanionListItem; signIn: boolean }) {
  const t = useT();
  if (signIn)
    return (
      <Link className="button secondary small" href="/account?next=%2Fcompanion">
        {t("Sign in to talk")}
      </Link>
    );
  if (c.thread_id)
    return (
      <Link className="button secondary small" href={`/companion/${c.thread_id}`}>
        {t("Open")}
      </Link>
    );
  return <TalkButton characterId={c.id} name={shortName(c.name)} label={t("Talk to {name}", { name: shortName(c.name) })} className="button secondary small" />;
}

/** A conversation you've started: who, their last line, and when. */
function ThreadRow({ c }: { c: CompanionListItem }) {
  return (
    // Not .companion-thread: that's the chat page's message list, and its padding: 0 wiped this card's (2026-11-08).
    <li className="companion-card companion-thread-row tap-card">
      <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={52} />
      <div className="companion-card-body">
        <span className="companion-thread-top">
          <span className="companion-thread-who">
            <Link className="stretch" href={`/companion/${c.thread_id}`}>
              <strong>{c.name}</strong>
            </Link>
            {/* How well the two know each other (lib/companion-bond.ts), as Step in's lists show it: nothing for strangers. */}
            <BondMarkTag mark={c.bond} className="stage-bond-mark" />
          </span>
          {c.last_at && (
            <span className="muted small">
              <When iso={c.last_at} />
            </span>
          )}
        </span>
        <p className="muted small companion-card-line">{c.last ?? c.bio}</p>
      </div>
    </li>
  );
}

/** A tile's face, in px. */
export const TILE_FACE = 96;

/** Your conversations, the page's first thing for anyone who has one, with what goes under them (`children`). */
export function CompanionThreads({ threads, children }: { threads: CompanionListItem[]; children?: ReactNode }) {
  const t = useT();

  return (
    <section className="companion-back" aria-labelledby="companion-threads" data-track-area="companion-threads">
      <h1 id="companion-threads">{t("Your conversations")}</h1>
      <ul className="companion-list">
        {threads.map((c) => (
          <ThreadRow key={c.id} c={c} />
        ))}
      </ul>
      {children}
    </section>
  );
}

/** Someone you could talk with: a face, who they are, a few traits, and the button. */
function Tile({ c, signIn, badges }: { c: CompanionListItem; signIn: boolean; badges: { show: boolean; source: boolean } }) {
  const t = useT();
  // The card leans toward a mouse (the motion kit's tilt, the visual pop audit's "portrait cards").
  return (
    <Tilt as="li" className="companion-tile" max={4}>
      <div className="companion-tile-head">
        {/* A face you can read at a glance (the visual pop audit: past 64 px), moving for the cast with a loop. */}
        <FaceLoop id={c.id} radius={TILE_FACE * 0.28}>
          <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={TILE_FACE} />
        </FaceLoop>
        <div className="companion-tile-who">
          <strong>{c.name}</strong>
          <span className="muted small">{[c.age, c.pronouns].filter(Boolean).join(" · ")}</span>
          <span className="companion-tile-badges">
            {c.on_show && badges.show && (
              <span className="chip">
                <Icon name="tv" /> {t("On the show")}
              </span>
            )}
            {badges.source && <span className="chip chip-quiet">{t(SOURCE_LABEL[c.source])}</span>}
          </span>
        </div>
      </div>
      <p className="companion-tile-bio small">{c.bio}</p>
      {c.tags.length > 0 && (
        <p className="muted small companion-tile-tags">
          {c.tags
            .map((id) => tagById(id))
            .filter(Boolean)
            .map((tag) => `${tag!.icon} ${labelIn(t, tag!)}`)
            .join(" · ")}
        </p>
      )}
      {c.traits.length > 0 && (
        <ul className="chips companion-tile-traits" aria-label={t("Traits")}>
          {c.traits.map((trait) => (
            <li key={trait} className="chip chip-quiet">
              {trait}
            </li>
          ))}
        </ul>
      )}
      <div className="companion-tile-action">
        <Action c={c} signIn={signIn} />
      </div>
    </Tilt>
  );
}

/** How many faces lead the page, big, before the search and the grid (2026-12-06 designer's-eye audit, item 1). */
export const FEATURED_FACES = 6;

/** A big face to start with: the picture, the first name, and the one button. */
function Featured({ c, signIn }: { c: CompanionListItem; signIn: boolean }) {
  return (
    <li className="companion-featured-face">
      <FaceLoop id={c.id} radius={18}>
        <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={144} />
      </FaceLoop>
      <strong>{shortName(c.name)}</strong>
      <Action c={c} signIn={signIn} />
    </li>
  );
}

/** Only people with a face are offered: an initials tile reads as broken in a storefront (yours always stay). */
export const pictured = (list: CompanionListItem[]) => list.filter((c) => Boolean(c.portrait || characterPortrait(c.id)) || c.source === "yours");

/** The first of the cast as big faces, for somebody who hasn't talked with anyone yet. */
export function StartWithCast({ others, signIn = false }: { others: CompanionListItem[]; signIn?: boolean }) {
  const t = useT();
  const offered = pictured(others);
  if (offered.length <= FEATURED_FACES) return null;

  return (
    <section className="companion-featured" aria-labelledby="companion-featured" data-track-area="companion-featured">
      <h2 id="companion-featured">{t("Start with the cast")}</h2>
      <ul>
        {offered
          .filter((c) => c.house || c.on_show)
          .slice(0, FEATURED_FACES)
          .map((c) => (
            <Featured key={c.id} c={c} signIn={signIn} />
          ))}
      </ul>
    </section>
  );
}

/**
 * The companions list (app/companion/(list)/page.tsx), filterable on the page: a search, who they are (on the show now, house
 * cast, agent-made, a creator's, yours), pronouns, how they're drawn (realistic or anime), what kind of person and their
 * love life (docs/tags.md), and a sort. Your conversations stay on top, above the filters, and the filters never touch them.
 * Everything is client-side: the page sends at most ~170 people.
 */
export type CompanionFilters = { q?: string; who?: string; pronouns?: string; style?: string; type?: string; love?: string; sort?: string };

const oneOf = <T extends string>(list: readonly { id: T }[], v: string | undefined, fallback: T): T => list.find((x) => x.id === v)?.id ?? fallback;

export default function CompanionBrowser({
  others: offered,
  back = false,
  signIn = false,
  initial = {},
}: {
  others: CompanionListItem[];
  /** They have conversations already, so this is somebody new. */
  back?: boolean;
  signIn?: boolean;
  /** The filters from the URL (?q=&who=&pronouns=&style=&type=&love=&sort=), so Back and a shared link keep them. */
  initial?: CompanionFilters;
}) {
  const t = useT();
  const others = useMemo(() => pictured(offered), [offered]);
  const [q, setQ] = useState(initial.q ?? "");
  const [who, setWho] = useState<Who>(oneOf(WHO, initial.who, "all"));
  const [pronouns, setPronouns] = useState<Pronouns>(oneOf(PRONOUNS, initial.pronouns, "any"));
  const [style, setStyle] = useState<Style>(oneOf(STYLES, initial.style, "any"));
  const [type, setType] = useState<string>(oneOf(TYPES, initial.type, "any"));
  const [love, setLove] = useState<string>(oneOf(LOVE, initial.love, "any"));
  const [sort, setSort] = useState<Sort>(oneOf(SORTS, initial.sort, "suggested"));
  // How far down "Show more" has gone, for these filters: a new search, filter or sort starts from the first page again.
  const filterKey = `${q.trim()}|${who}|${pronouns}|${style}|${type}|${love}|${sort}`;
  const [paging, setPaging] = useState({ key: filterKey, limit: COMPANIONS_PAGE });
  const limit = paging.key === filterKey ? paging.limit : COMPANIONS_PAGE;

  // The filters live in the URL (replaceState: no history entry a keystroke), so Back to this page keeps them.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const set = (k: string, v: string, def: string) => (v && v !== def ? params.set(k, v) : params.delete(k));
    set("q", q.trim(), "");
    set("who", who, "all");
    set("pronouns", pronouns, "any");
    set("style", style, "any");
    set("type", type, "any");
    set("love", love, "any");
    set("sort", sort, "suggested");
    const next = `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, "", next);
  }, [q, who, pronouns, style, type, love, sort]);

  const counts = useMemo(() => new Map(WHO.map((w) => [w.id, others.filter((c) => matchesWho(c, w.id)).length])), [others]);
  const shown = useMemo(
    () => sorted(others.filter((c) => matchesWho(c, who) && (pronouns === "any" || c.pronouns === pronouns) && matchesStyle(c, style) && matchesType(c, type) && matchesLove(c, love) && matchesQuery(c, q)), sort),
    [others, who, pronouns, style, type, love, q, sort],
  );
  // A chip that leaves the list as it is narrows nothing (2026-11-28 design audit: "Everyone 15 · On the show now 15 ·
  // House cast 15"): shown only when it holds some and not all; and no row at all for Everyone alone.
  const whoShown = WHO.filter((w) => w.id === "all" || w.id === who || ((counts.get(w.id) ?? 0) > 0 && (counts.get(w.id) ?? 0) < (counts.get("all") ?? 0)));
  // The same for a tile's badges: said where they tell people apart, not on every card alike.
  const badges = useMemo(() => ({ show: others.some((c) => !c.on_show), source: new Set(others.map((c) => c.source)).size > 1 }), [others]);
  const anyDrawn = useMemo(() => others.some((c) => c.style !== "realistic"), [others]);
  const filtered = q.trim() !== "" || who !== "all" || pronouns !== "any" || style !== "any" || type !== "any" || love !== "any";
  // Only the types and love lives someone listed has: a menu entry with nobody behind it is a dead end.
  const typeDemand = useTagDemand()?.types;
  const typesShown = useMemo(() => typesBy(typeDemand).filter((tag) => tag.id === "any" || tag.id === type || others.some((c) => c.tags.includes(tag.id as never))), [others, type, typeDemand]);
  const lovesShown = useMemo(() => LOVE.filter((l) => l.id === "any" || l.id === love || others.some((c) => c.status === l.id)), [others, love]);
  const clear = () => {
    setQ("");
    setWho("all");
    setPronouns("any");
    setStyle("any");
    setType("any");
    setLove("any");
  };

  return (
    <>
      <div className="companion-filters" role="search">
        <label className="companion-search">
          <span className="sr-only">{t("Search companions")}</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search a name, a trait, anything in their bio")} />
        </label>
        {whoShown.length > 1 && (
        <div className="filter-pills" role="group" aria-label={t("Who")}>
          {whoShown.map((w) => (
            <button key={w.id} type="button" aria-pressed={who === w.id} onClick={() => setWho(w.id)}>
              {t(w.label)} <span className="filter-n">{counts.get(w.id)}</span>
            </button>
          ))}
        </div>
        )}
        <div className="companion-selects">
          <label>
            <span className="sr-only">{t("Pronouns")}</span>
            <select
              value={pronouns}
              onChange={(e) => {
                setPronouns(e.target.value as Pronouns);
                // Who people look for (lib/tag-demand.ts lineupDemand): the pick, never anything typed.
                if (e.target.value !== "any") queueEvent("pronouns_filter", { pronouns: e.target.value, page: "companion" });
              }}
            >
              {PRONOUNS.map((p) => (
                <option key={p.id} value={p.id}>
                  {t(p.label)}
                </option>
              ))}
            </select>
          </label>
          {(anyDrawn || style !== "any") && (
            <label>
              <span className="sr-only">{t("Style")}</span>
              <select
                value={style}
                onChange={(e) => {
                  setStyle(e.target.value as Style);
                  // How people want them drawn (lib/tag-demand.ts artStyleDemand).
                  if (e.target.value !== "any") queueEvent("style_filter", { style: e.target.value, page: "companion" });
                }}
              >
                {STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {t(st.label)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {typesShown.length > 1 && (
            <label>
              <span className="sr-only">{t("Type")}</span>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {typesShown.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.icon ? `${tag.icon} ` : ""}
                    {labelIn(t, tag)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {lovesShown.length > 2 && (
            <label>
              <span className="sr-only">{t("Love life")}</span>
              <select value={love} onChange={(e) => setLove(e.target.value)}>
                {lovesShown.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.icon ? `${l.icon} ` : ""}
                    {t(l.label)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="sr-only">{t("Sort")}</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {t("Sort: {how}", { how: t(s.label) })}
                </option>
              ))}
            </select>
          </label>
          {filtered && (
            <button type="button" className="button-ghost small" onClick={clear}>
              {t("Clear filters")}
            </button>
          )}
        </div>
      </div>

      <section aria-labelledby="companion-cast" data-track-area="companion-cast">
        <h2 id="companion-cast">{back ? t("Someone new") : t("Who you could talk with")}</h2>
        <p className="muted small" aria-live="polite">
          {filtered ? t("{n} of {total}", { n: shown.length, total: others.length }) : t("{n} to choose from", { n: others.length })}
        </p>
        {shown.length ? (
          <>
            <ul className="companion-grid">
              {shown.slice(0, limit).map((c) => (
                <Tile key={c.id} c={c} signIn={signIn} badges={badges} />
              ))}
            </ul>
            {shown.length > limit && (
              <p className="companion-more">
                <button type="button" className="button secondary" onClick={() => setPaging({ key: filterKey, limit: limit + COMPANIONS_PAGE })}>
                  {t("Show {n} more", { n: Math.min(COMPANIONS_PAGE, shown.length - limit) })}
                </button>{" "}
                <span className="muted small">
                  {t("{n} of {total} shown", { n: limit, total: shown.length })}
                </span>
              </p>
            )}
          </>
        ) : (
          <EmptyState
            emoji="🔎"
            title={others.length ? t("Nobody matches that") : t("Nobody to talk with just now")}
            action={
              others.length ? (
                <button type="button" className="button small" onClick={clear}>
                  {t("Clear filters")}
                </button>
              ) : undefined
            }
            secondary={{ href: "/watch", label: t("Watch the show") }}
          />
        )}
      </section>
    </>
  );
}
