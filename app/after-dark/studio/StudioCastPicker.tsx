"use client";

import { useEffect, useRef, useState } from "react";
import CastList from "@/app/CastList";
import OverlayClose from "@/app/OverlayClose";
import { useOverlay } from "@/app/useOverlay";
import type { StudioCastMember, StudioCastGroup } from "@/lib/adult/characters";
import { okJson } from "@/lib/ok-json";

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

  const body = cast ? (
    <CastList
      cast={cast}
      groups={GROUPS}
      current={current}
      href="/after-dark/studio/"
      cls="ad-cast"
      tabsClass="ad-chars-filters"
      searchRef={search}
      empty="Nobody here yet: add one of yours to After Dark below and their Studio opens."
    />
  ) : (
    <p className="small muted" role="status">
      {error ?? "Loading the characters…"}
    </p>
  );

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
