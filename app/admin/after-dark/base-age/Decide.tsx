"use client";

import { useState } from "react";
import { okJson } from "@/lib/ok-json";
import type { BaseAgeWaiting } from "@/lib/adult/base-age";
import { OWN_VEIL_ATTR } from "@/lib/adult/discreet";

/** Why a character is waiting, in a few words. */
const why = (w: BaseAgeWaiting): string =>
  w.ok === false ? `Refused (${w.by ?? "check"})` : w.held ? "GPU catalog, held" : w.portrait ? "Not checked yet" : "No portrait yet: the show draws one within the hour";

type Done = "opened" | "accepted" | "refused" | "redrawing" | "failed";
const DONE_LINE: Record<Done, string> = {
  opened: "Accepted: in After Dark now",
  accepted: "Accepted",
  refused: "Refused",
  redrawing: "Taken down: a new portrait is being drawn. Reload in a minute or two.",
  failed: "Didn't save, try again",
};

/**
 * The list with an Accept and a Refuse button on each (POST /api/admin/after-dark/base-age). A portrait that's a blur
 * (2026-11-30, David: "the asset is blury or missing") says so and offers Redraw instead of Accept: nobody can tell an
 * age from a blur, nor from no portrait at all, so a card without one has only Refuse. For the same reason the list
 * steps out of After Dark's discreet blur (OWN_VEIL_ATTR, app/after-dark/discreet.css): an admin with blur on saw every
 * face here blurred until tapped, one by one.
 */
export default function Decide({ waiting, show }: { waiting: BaseAgeWaiting[]; show: string }) {
  const [done, setDone] = useState<Record<string, Done>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const post = async (id: string, body: { accept: boolean } | { redraw: true }, after: (b: { opened?: boolean; retired?: number }) => Done) => {
    setBusy(id);
    try {
      const res = await fetch("/api/admin/after-dark/base-age", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ character_id: id, ...body }) });
      const got = (await okJson(res)) as { opened?: boolean; retired?: number } | null;
      setDone((d) => ({ ...d, [id]: got ? after(got) : "failed" }));
    } catch {
      setDone((d) => ({ ...d, [id]: "failed" }));
    } finally {
      setBusy(null);
    }
  };
  // `opened`: one of the show's agent cast whose sheet had passed went straight into After Dark (lib/adult/agent-cast.ts openAccepted).
  const decide = (id: string, accept: boolean) => post(id, { accept }, (b) => (!accept ? "refused" : b.opened ? "opened" : "accepted"));
  const redraw = (id: string) => post(id, { redraw: true }, (b) => ((b.retired ?? 0) > 0 ? "redrawing" : "failed"));
  if (!waiting.length) return <p>Nobody is waiting.</p>;
  return (
    <ul className="base-age-grid" {...{ [OWN_VEIL_ATTR]: "review" }} style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(11rem, 1fr))", gap: "1rem" }}>
      {waiting.map((w) => (
        <li key={w.id} style={{ border: "1px solid var(--line, #ddd)", borderRadius: 8, padding: "0.5rem" }}>
          {w.portrait ? (
            <div style={{ position: "relative" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/assets/${w.portrait}`} alt={`${w.name}'s portrait`} style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 6, display: "block" }} />
              {w.blurred && (
                <p className="base-age-blur-note" style={{ position: "absolute", inset: "auto 0 0 0", margin: 0, padding: "0.4rem", fontSize: "0.85em", background: "rgba(0, 0, 0, 0.7)", color: "#fff", borderRadius: "0 0 6px 6px" }}>
                  A blur, not a picture: the picture model&apos;s safe mode blurred it. Redraw it to see their face.
                </p>
              )}
            </div>
          ) : (
            <div style={{ aspectRatio: "3 / 4", display: "grid", placeItems: "center", textAlign: "center" }} className="muted">
              No portrait yet: the show draws one within the hour. Accept once you can see their face.
            </div>
          )}
          <p style={{ margin: "0.4rem 0 0.2rem" }}>
            <a href={`${show}/characters/${w.id}`} target="_blank" rel="noreferrer">
              {w.name}
            </a>
            {w.age !== null ? `, ${w.age}` : ""}
          </p>
          {w.bio ? (
            <p style={{ margin: "0 0 0.2rem", fontSize: "0.85em" }}>{w.bio.length > 220 ? `${w.bio.slice(0, 217)}...` : w.bio}</p>
          ) : null}
          <p className="muted" style={{ margin: 0, fontSize: "0.85em" }}>
            {why(w)}
          </p>
          {done[w.id] ? (
            <p style={{ margin: "0.4rem 0 0" }}>{DONE_LINE[done[w.id]]}</p>
          ) : (
            <p style={{ display: "flex", gap: "0.4rem", margin: "0.4rem 0 0", flexWrap: "wrap" }}>
              {!w.portrait ? null : w.blurred ? (
                <button type="button" disabled={busy === w.id} onClick={() => redraw(w.id)}>
                  Redraw portrait
                </button>
              ) : (
                <button type="button" disabled={busy === w.id} onClick={() => decide(w.id, true)}>
                  Accept
                </button>
              )}
              <button type="button" disabled={busy === w.id} onClick={() => decide(w.id, false)}>
                Refuse
              </button>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
