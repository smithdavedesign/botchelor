"use client";

import { useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import { okJson } from "@/lib/ok-json";

type Item = { id: string; question: string; asked_for: string | null; status: "new" | "answered" | "published" | "declined"; attempts: number; created_at: string; path: string | null; takes: { who: string; name: string; chair: string; text: string }[] };
type Action = "answer" | "publish" | "unpublish" | "decline" | "edit";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Dear Botchelor's mailbag (lib/advice.ts, /dear-botchelor): the questions viewers sent. Answer has three of the cast
 * write their takes (one call on the free model; press again for another go with the chairs moved on), Publish puts an
 * answered one up, Edit trims the question first (a name, a typo), Decline drops it. Nothing goes up by itself: a few
 * good ones a week. Admin account or password, like the panels around it.
 */
export default function AdvicePanel() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const body = (await fetch("/api/admin/advice").then(okJson)) as { questions?: Item[] } | null;
      if (body) setItems(body.questions ?? []);
    } catch {
      setError("Network error.");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function press(id: string, action: Action, question?: string) {
    setBusy(id);
    setError(null);
    try {
      const { ok, data, message } = await requestJson("/api/admin/advice", { id, action, ...(question ? { question } : {}) });
      if (ok && Array.isArray(data.questions)) setItems(data.questions as Item[]);
      else setError(message || "That didn't work.");
    } catch {
      setError("Network error.");
    }
    setBusy(null);
  }

  function edit(item: Item) {
    const next = window.prompt("The question as it should read (answers written for the old words are cleared):", item.question);
    if (next && next.trim() && next.trim() !== item.question) void press(item.id, "edit", next.trim());
  }

  if (!items) return null;
  const waiting = items.filter((r) => r.status === "new" || r.status === "answered").length;
  return (
    <details className="ux-fold admin-invites" id="advice" open={waiting > 0}>
      <summary>Dear Botchelor ({waiting} waiting)</summary>
      <p className="muted small">
        From /dear-botchelor. Answer, read the three takes, then Publish. Keep it to a few a week, and decline anything that names or could identify a real person.
      </p>
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <p className="muted small">No questions yet.</p>
      ) : (
        <ul className="small admin-invites-list">
          {items.map((r) => (
            <li key={r.id}>
              <span className="badge">{r.status}</span> <span className="muted">{day(r.created_at)}</span>
              {r.asked_for && <span className="muted"> · for {r.asked_for}</span>}
              <br />
              <strong>{r.question}</strong>
              {r.takes.map((x) => (
                <p key={x.who} className="admin-advice-take">
                  <strong>
                    {x.name} ({x.chair}):
                  </strong>{" "}
                  {x.text}
                </p>
              ))}
              {r.path && (
                <>
                  <br />
                  <a href={r.path}>{r.path}</a>
                </>
              )}
              <br />
              {r.status !== "published" && (
                <>
                  <button type="button" className="primary small" disabled={busy === r.id} onClick={() => void press(r.id, "answer")}>
                    {busy === r.id ? "Working…" : r.takes.length ? "Answer again" : "Answer"}
                  </button>{" "}
                </>
              )}
              {r.status === "answered" && (
                <>
                  <button type="button" className="primary small" disabled={busy === r.id} onClick={() => void press(r.id, "publish")}>
                    Publish
                  </button>{" "}
                </>
              )}
              {r.status === "published" && (
                <>
                  <button type="button" className="secondary small" disabled={busy === r.id} onClick={() => void press(r.id, "unpublish")}>
                    Take down
                  </button>{" "}
                </>
              )}
              {r.status !== "published" && (
                <>
                  <button type="button" className="secondary small" disabled={busy === r.id} onClick={() => edit(r)}>
                    Edit
                  </button>{" "}
                </>
              )}
              {r.status !== "declined" && r.status !== "published" && (
                <button type="button" className="secondary small" disabled={busy === r.id} onClick={() => void press(r.id, "decline")}>
                  Decline
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
