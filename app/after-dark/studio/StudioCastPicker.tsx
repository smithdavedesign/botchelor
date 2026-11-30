"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import Avatar from "@/app/Avatar";
import OverlayClose from "@/app/OverlayClose";
import { useOverlay } from "@/app/useOverlay";
import type { StudioCastMember, StudioCastGroup } from "@/lib/adult/characters";
import { fold } from "@/lib/adult/pair-pick";
import { shortName } from "@/lib/names";
import { okJson } from "@/lib/ok-json";

/** How many faces a tab shows before a search: the agent cast is hundreds, and a search finds any of them. */
const SHOWN = 48;

const GROUPS: { id: StudioCastGroup; label: string }[] = [
  { id: "yours", label: "Yours" },
  { id: "originals", label: "Originals" },
  { id: "agents", label: "Agent cast" },
];

/**
 * Who to open the Studio for (David, 2026-11-30: "it's not easy to switch to any original agent made character in
 * afterdark studio. We should have access to the originals and agent made characters and ours"): everyone whose Studio
 * is theirs to use (lib/adult/characters.ts studioCast), as faces under Yours · Originals · Agent cast, found by any
 * part of a name (accents aside). Never another creator's character: the list never holds one.
 *
 * Two ways: on the Studio's own page, `inline` with the cast the server gave it; inside a character's Studio, a
 * ↔ Switch button that opens it as a full-screen sheet, the cast fetched when it's first opened (never with every page).
 */
export default function StudioCastPicker({ cast: given, current, inline = false }: { cast?: StudioCastMember[]; current?: string; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const [cast, setCast] = useState<StudioCastMember[] | null>(given ?? null);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useOverlay(open && !inline, { root, onClose: () => setOpen(false), focus: search });

  useEffect(() => {
    if (inline || !open || cast) return;
    let live = true;
    fetch("/api/admin/after-dark/studio?cast=1")
      .then(okJson)
      .then((body: { cast?: StudioCastMember[] } | null) => {
        if (!live) return;
        if (body?.cast) setCast(body.cast);
        else setError("The characters couldn't be loaded. Close this and try again.");
      })
      .catch((err: unknown) => {
        console.warn("[studio cast]", err);
        if (live) setError("That didn't reach the server. Close this and try again.");
      });
    return () => {
      live = false;
    };
  }, [inline, open, cast]);

  const body = cast ? <CastList cast={cast} current={current} searchRef={search} /> : <p className="small muted" role="status">{error ?? "Loading the characters…"}</p>;

  if (inline) return <div className="ad-cast-picker ad-cast-picker-inline">{body}</div>;
  return (
    <>
      <button type="button" className="button-ghost small ad-cast-switch" onClick={() => setOpen(true)} aria-haspopup="dialog" data-studio-switch>
        ↔ Switch character
      </button>
      {open && (
        <div className="ad-storyboard-backdrop ad-cast-backdrop" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div ref={root} className="ad-storyboard ad-cast-picker" role="dialog" aria-modal="true" aria-label="Switch to another character's Studio">
            <div className="ad-storyboard-head">
              <strong>Whose Studio?</strong>
              <OverlayClose onClose={() => setOpen(false)} label="Close" />
            </div>
            {body}
          </div>
        </div>
      )}
    </>
  );
}

function CastList({ cast, current, searchRef }: { cast: StudioCastMember[]; current?: string; searchRef: React.RefObject<HTMLInputElement | null> }) {
  const groups = GROUPS.map((g) => ({ ...g, n: cast.filter((c) => c.group === g.id).length })).filter((g) => g.n > 0);
  // Open on the tab the character on screen is in, else their own when they have any.
  const start = cast.find((c) => c.id === current)?.group ?? groups[0]?.id ?? "yours";
  const [tab, setTab] = useState<StudioCastGroup>(start);
  const [q, setQ] = useState("");
  const query = fold(q.trim());
  // A search looks through everyone, whatever the tab; without one, the tab's faces.
  const found = useMemo(() => (query ? cast.filter((c) => fold(c.name).includes(query)) : cast.filter((c) => c.group === tab)), [cast, query, tab]);
  const shown = found.slice(0, SHOWN);
  if (!cast.length) return <p className="small muted">Nobody here yet: add one of yours to After Dark below and their Studio opens.</p>;
  return (
    <>
      <input
        ref={searchRef}
        type="search"
        className="ad-cast-search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        maxLength={64}
        placeholder={`Search all ${cast.length} by name`}
        aria-label="Search the characters by name"
      />
      {!query && groups.length > 1 && (
        <div className="ad-chars-filters ad-cast-tabs" role="tablist" aria-label="Whose">
          {groups.map((g) => (
            <button key={g.id} type="button" role="tab" aria-selected={tab === g.id} className={tab === g.id ? "on" : undefined} onClick={() => setTab(g.id)} data-studio-group={g.id}>
              {g.label} <span className="ad-pp-count">{g.n}</span>
            </button>
          ))}
        </div>
      )}
      {shown.length ? (
        <ul className="ad-cast-grid">
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`/after-dark/studio/${encodeURIComponent(c.id)}`} className="ad-cast-tile" aria-current={c.id === current ? "page" : undefined} data-studio-cast={c.id} title={c.name}>
                <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} size={72} decorative />
                <span className="ad-cast-name">{shortName(c.name)}</span>
                {query && <span className="small muted">{GROUPS.find((g) => g.id === c.group)?.label}</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted">Nobody by that name.</p>
      )}
      {found.length > shown.length && <p className="small muted">{`${found.length - shown.length} more: search by name to find them.`}</p>}
    </>
  );
}
