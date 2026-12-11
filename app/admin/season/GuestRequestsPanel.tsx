"use client";

import { useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import { okJson } from "@/lib/ok-json";

type GuestRequest = { id: string; name: string; email: string; link: string; about: string; status: "new" | "invited" | "declined"; invite_url: string | null; emailed: boolean; created_at: string };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Asks for a guest spot (lib/guest-requests.ts, /guest): creators with an audience who want a character on the show.
 * Invite makes one creator invite for them and emails its link (or shows it to send by hand when email isn't set up);
 * Decline only marks the ask. Admin account or password, like the panels around it.
 */
export default function GuestRequestsPanel() {
  const [requests, setRequests] = useState<GuestRequest[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const body = (await fetch("/api/admin/guest-requests").then(okJson)) as { requests?: GuestRequest[] } | null;
      if (body) setRequests(body.requests ?? []);
    } catch {
      setError("Network error.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function decide(id: string, action: "invite" | "decline") {
    setBusy(id);
    setError(null);
    try {
      const { ok, message } = await requestJson("/api/admin/guest-requests", { id, action });
      if (!ok) setError(message || "That didn't work.");
      await load();
    } catch {
      setError("Network error.");
    }
    setBusy(null);
  }

  if (!requests) return null;
  const waiting = requests.filter((r) => r.status === "new").length;
  return (
    <details className="ux-fold admin-invites" id="guest-requests" open={waiting > 0}>
      <summary>Guest spot asks ({waiting} waiting)</summary>
      <p className="muted small">
        From /guest. Invite makes a creator invite and emails them the link; Decline sends nothing. Check where they post before inviting.
      </p>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {requests.length === 0 ? (
        <p className="muted small">Nobody has asked yet.</p>
      ) : (
        <ul className="small admin-invites-list">
          {requests.map((r) => (
            <li key={r.id}>
              <strong>{r.name}</strong> <span className="badge">{r.status}</span> <span className="muted">{day(r.created_at)}</span>
              <br />
              {/^https?:\/\//.test(r.link) ? (
                <a href={r.link} target="_blank" rel="noopener noreferrer nofollow">
                  {r.link}
                </a>
              ) : (
                <code>{r.link}</code>
              )}{" "}
              · <a href={`mailto:${r.email}`}>{r.email}</a>
              {r.about && (
                <>
                  <br />
                  <span className="muted">{r.about}</span>
                </>
              )}
              <br />
              {r.status === "new" ? (
                <>
                  <button type="button" className="primary small" disabled={busy === r.id} onClick={() => void decide(r.id, "invite")}>
                    {busy === r.id ? "Working…" : "Invite"}
                  </button>{" "}
                  <button type="button" className="secondary small" disabled={busy === r.id} onClick={() => void decide(r.id, "decline")}>
                    Decline
                  </button>
                </>
              ) : r.status === "invited" && r.invite_url ? (
                <span>
                  <code>{r.invite_url}</code> {r.emailed ? <span className="muted">emailed</span> : <strong>not emailed: send this link yourself</strong>}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
