"use client";

import { useEffect, useState } from "react";
import type { MinorFlag } from "@/lib/minor-flags";
import { okJson } from "@/lib/ok-json";

/**
 * People who said they're under 18 in a companion chat (lib/minor-flags.ts): their companion chats are paused, kept.
 * Confirm deletes the account and all its data; Clear lifts the flag. A plan that still renews is cancelled and refunded
 * first (the route answers 409 until the admin says it is). Newest first, with how many wait in all. For a signed-in
 * admin account (lib/admin-auth.ts).
 */
export default function MinorFlagsPanel() {
  const [flags, setFlags] = useState<MinorFlag[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const body = await fetch("/api/admin/minor-flags").then(okJson);
      if (body) {
        setFlags(body.flags);
        setTotal(body.total ?? body.flags.length);
      } else setError("Not authorized.");
    } catch {
      setError("Network error.");
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function decide(f: MinorFlag, decision: "confirm" | "clear") {
    const userId = f.user_id;
    if (decision === "confirm" && !window.confirm("Delete this account and all its data? This can't be undone.")) return;
    // A plan that still renews: the processor keeps charging a deleted account. Cancelled and refunded first, on purpose.
    const plansCancelled =
      decision === "confirm" && f.renewing.length > 0
        ? window.confirm(`${renewingLine(f)} Have you cancelled it with the processor and refunded what was paid?`)
        : undefined;
    if (plansCancelled === false) return;
    setBusy(userId);
    try {
      const res = await fetch("/api/admin/minor-flags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user_id: userId, decision, ...(plansCancelled ? { plans_cancelled: true } : {}) }),
      });
      if (res.status === 409) setError(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "A plan still renews: cancel and refund it first.");
      else if (!(await okJson(res))) setError("That didn't work.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card" data-minor-flags>
      <h2>Said they&apos;re under 18</h2>
      <p className="muted small">
        Someone said they&apos;re under 18 in a companion chat, or as they brought a character here from another app. Their companion chats were paused when they
        said it and stay closed; nothing is deleted yet.
        Confirm deletes the account (or agent) and all its data, as the privacy notice promises; Clear lifts the flag if it was wrong.
      </p>
      <button type="button" className="secondary small" onClick={load}>
        Refresh
      </button>
      {error && <p className="error">{error}</p>}
      {flags && flags.length === 0 && <p>Nothing waiting. 🎉</p>}
      {flags && total > flags.length && (
        <p className="small muted">
          The newest {flags.length} of {total} waiting.
        </p>
      )}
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
          {f.renewing.length > 0 && <p className="error small">{renewingLine(f)} Cancel it and refund what was paid first.</p>}
          <div className="consent-actions">
            <button type="button" className="small" disabled={busy === f.user_id} onClick={() => decide(f, "confirm")}>
              Confirm and delete
            </button>
            <button type="button" className="secondary small" disabled={busy === f.user_id} onClick={() => decide(f, "clear")}>
              Clear the flag
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}

/** "Still renews: Companion Plan (stripe sub_…)." */
function renewingLine(f: MinorFlag): string {
  return `Still renews: ${f.renewing.map((p) => `${p.what} (${p.provider}${p.subscription_id ? ` ${p.subscription_id}` : ""})`).join(", ")}.`;
}
