"use client";

import { useEffect, useState } from "react";
import type { MinorFlag } from "@/lib/minor-flags";

/**
 * People who said they're under 18 in a companion chat (lib/minor-flags.ts): their conversations are already deleted.
 * Confirm deletes the account and all its data; Clear lifts the flag. For a signed-in admin account (lib/admin-auth.ts).
 */
export default function MinorFlagsPanel() {
  const [flags, setFlags] = useState<MinorFlag[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const res = await fetch("/api/admin/minor-flags");
      const body = await res.json();
      if (res.ok) setFlags(body.flags);
      else setError(body.message ?? "Not authorized.");
    } catch {
      setError("Network error.");
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function decide(userId: string, decision: "confirm" | "clear") {
    if (decision === "confirm" && !window.confirm("Delete this account and all its data? This can't be undone.")) return;
    setBusy(userId);
    try {
      const res = await fetch("/api/admin/minor-flags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user_id: userId, decision }),
      });
      if (!res.ok) setError((await res.json().catch(() => ({}))).message ?? "That didn't work.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card" data-minor-flags>
      <h2>Said they&apos;re under 18</h2>
      <p className="muted small">
        Someone said they&apos;re under 18 in a companion chat. Their conversations were deleted when they said it and their companion chats are closed.
        Confirm deletes the account (or agent) and all its data, as the privacy notice promises; Clear lifts the flag if it was wrong.
      </p>
      <button type="button" className="secondary small" onClick={load}>
        Refresh
      </button>
      {error && <p className="error">{error}</p>}
      {flags && flags.length === 0 && <p>Nothing waiting. 🎉</p>}
      {flags?.map((f) => (
        <article key={f.user_id} className="card">
          <p>
            <strong>{f.account ? "An account" : f.surface === "mcp_companion" ? "An agent" : "A visitor without an account"}</strong> ·{" "}
            {f.surface === "mcp_companion" ? "over MCP" : "on the site"} · {new Date(f.declared_at).toLocaleString()} · {f.characters} character
            {f.characters === 1 ? "" : "s"}
          </p>
          <p className="small muted">
            <code>{f.user_id}</code>
          </p>
          <div className="consent-actions">
            <button type="button" className="small" disabled={busy === f.user_id} onClick={() => decide(f.user_id, "confirm")}>
              Confirm and delete
            </button>
            <button type="button" className="secondary small" disabled={busy === f.user_id} onClick={() => decide(f.user_id, "clear")}>
              Clear the flag
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
