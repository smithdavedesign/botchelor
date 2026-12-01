"use client";

import { useState } from "react";
import { okJson } from "@/lib/ok-json";
import type { BaseAgeWaiting } from "@/lib/adult/base-age";

/** Why a character is waiting, in a few words. */
const why = (w: BaseAgeWaiting): string =>
  w.ok === false ? `Refused (${w.by ?? "check"})` : w.held ? "GPU catalog, held" : w.portrait ? "Not checked yet" : "No portrait";

/** The list with an Accept and a Refuse button on each (POST /api/admin/after-dark/base-age). */
export default function Decide({ waiting, show }: { waiting: BaseAgeWaiting[]; show: string }) {
  const [done, setDone] = useState<Record<string, "opened" | "accepted" | "refused" | "failed">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (id: string, accept: boolean) => {
    setBusy(id);
    try {
      const res = await fetch("/api/admin/after-dark/base-age", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ character_id: id, accept }) });
      // `opened`: one of the show's agent cast whose sheet had passed went straight into After Dark (lib/adult/agent-cast.ts openAccepted).
      const body = (await okJson(res)) as { opened?: boolean } | null;
      setDone((d) => ({ ...d, [id]: !body ? "failed" : !accept ? "refused" : body.opened ? "opened" : "accepted" }));
    } catch {
      setDone((d) => ({ ...d, [id]: "failed" }));
    } finally {
      setBusy(null);
    }
  };
  if (!waiting.length) return <p>Nobody is waiting.</p>;
  return (
    <ul className="base-age-grid" style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(11rem, 1fr))", gap: "1rem" }}>
      {waiting.map((w) => (
        <li key={w.id} style={{ border: "1px solid var(--line, #ddd)", borderRadius: 8, padding: "0.5rem" }}>
          {w.portrait ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/assets/${w.portrait}`} alt={`${w.name}'s portrait`} style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 6 }} />
          ) : (
            <div style={{ aspectRatio: "3 / 4", display: "grid", placeItems: "center" }} className="muted">
              No portrait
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
            <p style={{ margin: "0.4rem 0 0" }}>{done[w.id] === "opened" ? "Accepted: in After Dark now" : done[w.id] === "accepted" ? "Accepted" : done[w.id] === "refused" ? "Refused" : "Didn't save, try again"}</p>
          ) : (
            <p style={{ display: "flex", gap: "0.4rem", margin: "0.4rem 0 0" }}>
              <button type="button" disabled={busy === w.id} onClick={() => decide(w.id, true)}>
                Accept
              </button>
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
