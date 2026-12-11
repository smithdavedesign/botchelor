"use client";

import { useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import { okJson } from "@/lib/ok-json";

type Item = { week: string; label: string; title: string; summary: string; turns: { host: "gossip" | "sceptic"; text: string }[]; hosts: Record<"gossip" | "sceptic", { first: string }>; audio: { seconds: number } | null; path: string };

/**
 * The Botchelor Pod's desk (lib/pod.ts, /pod): each week's script and whether its audio is up. "Write last week's
 * script" is one call on the free model; the Mac's weekly job (scripts/pod/weekly-pod.mjs) does the same on its own,
 * then voices the script and uploads it, and only then is the episode public. Admin account or password.
 */
export default function PodPanel() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const body = (await fetch("/api/admin/pod").then(okJson)) as { episodes?: Item[] } | null;
      if (body) setItems(body.episodes ?? []);
    } catch {
      setError("Network error.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function write(week: string | null, again = false) {
    setBusy(true);
    setError(null);
    try {
      const { ok, data, message } = await requestJson("/api/admin/pod", { action: "script", ...(week ? { week } : {}), ...(again ? { again: true } : {}) });
      if (ok && Array.isArray(data.episodes)) setItems(data.episodes as Item[]);
      else setError(message || "That didn't work.");
    } catch {
      setError("Network error.");
    }
    setBusy(false);
  }

  if (!items) return null;
  const drafts = items.filter((e) => !e.audio).length;
  return (
    <details className="ux-fold admin-invites" id="pod" open={drafts > 0}>
      <summary>The Botchelor Pod ({drafts} waiting for audio)</summary>
      <p className="muted small">
        The weekly recap podcast at /pod. A script is a draft until its audio is uploaded from the Mac (<code>node scripts/pod/weekly-pod.mjs --upload</code>); then it&apos;s public and in the feed.
      </p>
      <p>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void write(null)}>
          {busy ? "Writing…" : "Write last week's script"}
        </button>
      </p>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <p className="muted small">No episodes yet.</p>
      ) : (
        <ul className="small admin-invites-list">
          {items.map((e) => (
            <li key={e.week}>
              <span className="badge">{e.audio ? "public" : "draft"}</span> <span className="muted">{e.label}</span> · {e.turns.length} turns
              {e.audio ? <> · {Math.round(e.audio.seconds / 60)} min · <a href={e.path}>open</a></> : null}
              <br />
              <strong>{e.title}</strong>
              <br />
              <span className="muted">{e.summary}</span>
              <details>
                <summary>Read the script</summary>
                {e.turns.map((turn, i) => (
                  <p key={i} className="admin-advice-take">
                    <strong>{e.hosts[turn.host].first}:</strong> {turn.text}
                  </p>
                ))}
              </details>
              <button type="button" className="linklike" disabled={busy} onClick={() => window.confirm(e.audio ? "Write this week's script again? Its audio comes down until a new one is uploaded." : "Write this week's script again?") && void write(e.week, true)}>
                Write it again
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
