"use client";

import { useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import { okJson } from "@/lib/ok-json";
import type { ArtRow } from "@/lib/showcase-art";

const API = "/api/admin/showcase-art";

/** Admin: the original art waiting to go up (strike any), what's up, and what the PG check refused. */
export default function ArtPanel() {
  const [rows, setRows] = useState<ArtRow[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [show, setShow] = useState<"waiting" | "posted" | "refused" | "struck">("waiting");

  async function load() {
    const res = await fetch(API);
    if (!res.ok) {
      setError(`Couldn't load the list (${res.status}). Nothing here means it's empty.`);
      return;
    }
    const data = (await okJson(res)) as { rows: ArtRow[]; counts: Record<string, number> };
    setRows(data.rows);
    setCounts(data.counts);
  }
  useEffect(() => {
    void load();
  }, []);

  async function strike(id: string) {
    setBusy(id);
    const r = await requestJson(API, { action: "strike", id });
    setBusy(null);
    if (!r.ok) return setError(r.message);
    setRows((list) => list?.map((x) => (x.id === id ? { ...x, status: "struck" } : x)) ?? null);
  }

  async function postNow() {
    setBusy("post");
    const r = await requestJson(API, { action: "post_now" });
    setBusy(null);
    if (!r.ok) return setError(r.message);
    await load();
  }

  if (error) return <p className="error">{error}</p>;
  if (!rows) return <p className="muted">Loading…</p>;
  const shown = rows.filter((r) => r.status === show);
  return (
    <section>
      <p className="muted">
        {counts.waiting ?? 0} waiting, {counts.posted ?? 0} up, {counts.refused ?? 0} refused by the PG check, {counts.struck ?? 0} struck. 25 go up a day on
        the daily job, oldest first. Strike any you don&apos;t want; striking one that&apos;s up takes it off the showcase.
      </p>
      <p>
        {(["waiting", "posted", "refused", "struck"] as const).map((s) => (
          <button key={s} type="button" className={s === show ? "primary" : "secondary"} onClick={() => setShow(s)} style={{ marginRight: 8 }}>
            {s === "posted" ? "Up" : s[0].toUpperCase() + s.slice(1)} ({counts[s] ?? 0})
          </button>
        ))}
        {show === "waiting" && (counts.waiting ?? 0) > 0 && (
          <button type="button" className="secondary" disabled={busy === "post"} onClick={postNow}>
            Put the next 25 up now
          </button>
        )}
      </p>
      {!shown.length && <p className="muted">Nothing here.</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12 }}>
        {shown.map((r) => (
          <figure key={r.id} style={{ margin: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- an admin-only picture served by its own route */}
            {r.status !== "refused" && <img src={`${API}?image=${encodeURIComponent(r.id)}`} alt={r.title} loading="lazy" style={{ width: "100%", borderRadius: 8 }} />}
            <figcaption>
              <strong>{r.title}</strong>
              <br />
              <span className="muted small">{r.source}</span>
              {r.reason && (
                <>
                  <br />
                  <span className="muted small">{r.reason}</span>
                </>
              )}
              {(r.status === "waiting" || r.status === "posted") && (
                <>
                  <br />
                  <button type="button" className="secondary small" disabled={busy === r.id} onClick={() => strike(r.id)}>
                    Strike
                  </button>
                </>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
