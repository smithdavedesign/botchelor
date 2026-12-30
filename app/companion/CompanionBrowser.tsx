"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import Avatar from "@/app/Avatar";
import FaceLoop from "@/app/FaceLoop";
import Tilt from "@/app/motion/Tilt";
import Icon from "@/app/Icon";
import EmptyState from "@/app/EmptyState";
import When from "@/app/When";
import type { CompanionListItem, CompanionSource } from "@/lib/companion";
import { companionFilters, COMPANIONS_PAGE, companionsHref, isNarrowed, LOVE, PRONOUNS, searchWords, SORTS, STYLES, TYPES, type CompanionFilters, type CompanionsList } from "@/lib/companion-list";
import { shortName } from "@/lib/names";
import { pronounsIn } from "@/lib/rules";
import { byDemand, tagById, tagsIn } from "@/lib/tags";
import { useTagDemand } from "@/app/useTagDemand";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import { clientMsg } from "@/lib/i18n/translate";
import { labelIn } from "@/lib/i18n/words";
import { BondMarkTag } from "@/app/stage/Bond";
import TalkButton from "./TalkButton";

const SOURCE_LABEL: Record<CompanionSource, string> = { yours: clientMsg("Yours"), house: clientMsg("House cast"), agent: clientMsg("Made by agents"), community: clientMsg("A creator's") };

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
          <span className="muted small">{[c.age, c.pronouns && pronounsIn(t, c.pronouns)].filter(Boolean).join(" · ")}</span>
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

/** The first of the cast as big faces, for somebody who hasn't talked with anyone yet (lib/companion-list.ts castToStartWith). */
export function StartWithCast({ faces, signIn = false }: { faces: CompanionListItem[]; signIn?: boolean }) {
  const t = useT();

  if (!faces.length) return null;

  return (
    <section className="companion-featured" aria-labelledby="companion-featured" data-track-area="companion-featured">
      <h2 id="companion-featured">{t("Start with the cast")}</h2>
      <ul>
        {faces.map((c) => (
          <Featured key={c.id} c={c} signIn={signIn} />
        ))}
      </ul>
    </section>
  );
}

type Option = { id: string; label: string; icon?: string };

/** One of the list's menus. */
function Menu({ name, label, value, options, onPick }: { name: string; label: string; value: string; options: Option[]; onPick: (id: string) => void }) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select name={name} value={value} onChange={(e) => onPick(e.target.value)}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.icon ? `${option.icon} ` : ""}
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** How long typing pauses before the list answers it. */
const TYPING_PAUSE_MS = 300;

/**
 * The companions list (app/companion/(list)/page.tsx) and what narrows it: a search, who they are (on the show now, house
 * cast, agent-made, a creator's, yours), pronouns, how they're drawn, what kind of person and their love life
 * (docs/tags.md), and a sort. Your conversations stay on top, above the filters, and the filters never touch them.
 *
 * What's picked lives in the address and the server answers it (lib/companion-list.ts), so the browser holds the people
 * it shows and not all of them, and Back, a reload and a shared link keep the filters. No history entry a pick.
 */
export default function CompanionBrowser({
  list,
  filters,
  back = false,
  signIn = false,
}: {
  list: CompanionsList;
  /** What the address asks for, and `list` answers. */
  filters: CompanionFilters;
  /** They have conversations already, so this is somebody new. */
  back?: boolean;
  signIn?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const typeDemand = useTagDemand()?.types;
  const [busy, startAsking] = useTransition();
  // A pick shows at once, while the server works out who that leaves.
  const [picked, pick] = useOptimistic(filters);
  const box = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [offline, setOffline] = useState(false);

  /** Asks for the list `next` says. Not without a connection: the router would leave for the browser's own error page. */
  const show = (next: CompanionFilters): boolean => {
    clearTimeout(pause.current);
    setOffline(!navigator.onLine);

    if (!navigator.onLine) return false;
    startAsking(() => {
      pick(next);
      router.replace(companionsHref(next), { scroll: false });
    });

    return true;
  };

  const typed = () => searchWords(box.current?.value ?? "");
  /** The same list but for this, from its first page. */
  const ask = (change: Partial<Record<keyof CompanionFilters, string>>) => show(companionFilters({ ...picked, q: typed(), page: undefined, ...change }));

  /** The words in the box: when typing pauses, on Enter, and as somebody leaves it for something else on the page. */
  const search = () => {
    clearTimeout(pause.current);

    if (typed() !== picked.q) ask({});
  };

  /** Everybody again. The button goes with the filters, so whoever pressed it is handed on to the list. */
  const clear = () => {
    if (!show(companionFilters({ sort: picked.sort }))) return;
    if (box.current) box.current.value = "";
    heading.current?.focus({ preventScroll: true });
  };

  // The address can lose its words without the box (the header's own link here): the box follows each answer (a new
  // `filters`, also with the same words in it), unless it's being typed in.
  useEffect(() => {
    if (box.current && box.current !== document.activeElement) box.current.value = filters.q;
  }, [filters]);
  useEffect(() => () => clearTimeout(pause.current), []);

  // Most wanted first: ours (lib/tag-demand.ts), else the census.
  const types = [TYPES[0], ...byDemand(tagsIn("type"), "sfw", typeDemand)].filter((tag) => list.types.includes(tag.id));
  const loves = LOVE.filter((l) => list.loves.includes(l.id));
  const more = list.found - list.people.length;

  return (
    <>
      <form
        className="companion-filters"
        role="search"
        action="/companion"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <label className="companion-search">
          <span className="sr-only">{t("Search companions")}</span>
          <input
            ref={box}
            type="search"
            name="q"
            defaultValue={filters.q}
            onChange={() => {
              clearTimeout(pause.current);
              pause.current = setTimeout(search, TYPING_PAUSE_MS);
            }}
            onBlur={search}
            placeholder={t("Search a name, a trait, anything in their bio")}
          />
        </label>
        {list.who.length > 1 && (
          <div className="filter-pills" role="group" aria-label={t("Who")}>
            {list.who.map((w) => (
              <button key={w.id} type="button" aria-pressed={picked.who === w.id} onClick={() => ask({ who: w.id })}>
                {t(w.label)} <span className="filter-n">{w.n}</span>
              </button>
            ))}
          </div>
        )}
        <div className="companion-selects">
          <Menu
            name="pronouns"
            label={t("Pronouns")}
            value={picked.pronouns}
            options={PRONOUNS.map((p) => ({ id: p.id, label: t(p.label) }))}
            onPick={(id) => {
              ask({ pronouns: id });

              // Who people look for (lib/tag-demand.ts lineupDemand): the pick, never anything typed.
              if (id !== "any") queueEvent("pronouns_filter", { pronouns: id, page: "companion" });
            }}
          />
          {list.drawn && (
            <Menu
              name="style"
              label={t("Style")}
              value={picked.style}
              options={STYLES.map((st) => ({ id: st.id, label: t(st.label) }))}
              onPick={(id) => {
                ask({ style: id });

                // How people want them drawn (lib/tag-demand.ts artStyleDemand).
                if (id !== "any") queueEvent("style_filter", { style: id, page: "companion" });
              }}
            />
          )}
          {types.length > 1 && <Menu name="type" label={t("Type")} value={picked.type} options={types.map((tag) => ({ ...tag, label: labelIn(t, tag) }))} onPick={(id) => ask({ type: id })} />}
          {loves.length > 2 && <Menu name="love" label={t("Love life")} value={picked.love} options={loves.map((l) => ({ ...l, label: labelIn(t, l) }))} onPick={(id) => ask({ love: id })} />}
          <Menu name="sort" label={t("Sort")} value={picked.sort} options={SORTS.map((s) => ({ id: s.id, label: t("Sort: {how}", { how: t(s.label) }) }))} onPick={(id) => ask({ sort: id })} />
          {isNarrowed(picked) && (
            <button type="button" className="button-ghost small" onClick={clear}>
              {t("Clear filters")}
            </button>
          )}
        </div>
        {offline && (
          <p className="error" role="alert">
            {t("That didn't load. Check your connection.")}
          </p>
        )}
      </form>

      <section className="companion-cast" aria-labelledby="companion-cast" data-track-area="companion-cast" aria-busy={busy}>
        <h2 id="companion-cast" ref={heading} tabIndex={-1}>
          {back ? t("Someone new") : t("Who you could talk with")}
        </h2>
        <p className="muted small" aria-live="polite">
          {isNarrowed(filters) ? t("{n} of {total}", { n: list.found, total: list.total }) : t("{n} to choose from", { n: list.total })}
        </p>
        {list.people.length ? (
          <>
            <ul className="companion-grid">
              {list.people.map((c) => (
                <Tile key={c.id} c={c} signIn={signIn} badges={list.badges} />
              ))}
            </ul>
            {more > 0 && (
              <p className="companion-more">
                <button type="button" className="button secondary" onClick={() => ask({ page: String(picked.page + 1) })}>
                  {t("Show {n} more", { n: Math.min(COMPANIONS_PAGE, more) })}
                </button>{" "}
                <span className="muted small">{t("{n} of {total} shown", { n: list.people.length, total: list.found })}</span>
              </p>
            )}
          </>
        ) : (
          <EmptyState
            emoji="🔎"
            title={list.total ? t("Nobody matches that") : t("Nobody to talk with just now")}
            action={
              list.total ? (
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
