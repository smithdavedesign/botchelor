"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Avatar from "@/app/Avatar";
import RoseSeal from "@/app/RoseSeal";
import { requestJson } from "@/app/request";
import { countdown } from "@/lib/countdown";
import { showCrowd } from "@/lib/crowd-threshold";
import type { FantasyBoard } from "@/lib/fantasy";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/**
 * The fantasy league (lib/fantasy.ts): draft three suitors before the first rose ceremony's vote opens, then watch the
 * points come in every Sunday. Loaded for this viewer from /api/fantasy (the season page itself is the same for everyone).
 */
export default function FantasyLeague() {
  const t = useT();
  const [board, setBoard] = useState<FantasyBoard | null | undefined>(undefined);
  const [picks, setPicks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const load = async () => {
    const res = await fetch("/api/fantasy").catch(() => null);
    const data = res?.ok ? ((await res.json()) as FantasyBoard) : null;
    setBoard(data);
    if (data?.mine) setPicks(data.mine.picks);
  };
  useEffect(() => {
    void load();
  }, []);
  if (!board) return null;
  const want = Math.min(3, board.suitors.filter((s) => !s.out).length);
  const toggle = (id: string) => setPicks((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < want ? [...p, id] : p));
  const save = async () => {
    setBusy(true);
    setError(null);
    const r = await requestJson("/api/fantasy", { picks }).catch(() => null);
    setBusy(false);
    if (!r?.ok) setError(r?.message ?? t("Network error. Try again."));
    else await load();
  };
  const crowd = showCrowd(board.players);
  return (
    <section id="fantasy" className="card fantasy-league" aria-labelledby="fantasy-head" data-track-area="fantasy">
      <p className="kicker">{t("Fantasy league")}</p>
      <h2 id="fantasy-head">{board.open ? t("Draft three suitors") : t("Your three")}</h2>
      <p className="muted small">
        {fillNodes(t("{rose} point for every rose they keep, {final_two} for the final two, {final_rose} for the final rose. {x}{x2}"), { rose: board.points.rose, final_two: board.points.final_two, final_rose: board.points.final_rose, x: board.open ? t("The draft closes {countdown}, when the first ceremony's vote opens.", { countdown: countdown(board.locks_at, now) }) : t("The draft is closed."), x2: crowd ? t(" {players} playing.", { players: board.players }) : "" })}
      </p>
      {board.mine && (
        <p className="small" data-fantasy-score>
          <strong>
            {board.mine.points} {board.mine.points === 1 ? t("point") : t("points")}
          </strong>
          {crowd ? t(" · #{rank} of {players}", { rank: board.mine.rank, players: board.players }) : ""}
        </p>
      )}
      <ul className="casting-slots season-live-faces fantasy-suitors">
        {board.suitors.map((s) => {
          const mine = picks.includes(s.id);
          return (
            <li key={s.id} className={`casting-slot is-taken${mine ? " is-picked" : ""}${s.out ? " is-out" : ""}`}>
              <Avatar seed={s.id} name={s.name} hue={s.hue} house={s.house} portraitSrc={s.portrait} size={48} decorative />
              {mine && <RoseSeal size="sm" className="fantasy-stamp" />}
              <span className="casting-slot-text">
                <Link href={`/characters/${s.id}`}>
                  <strong>{s.name}</strong>
                </Link>
                <span className="muted small">
                  {s.points} {s.points === 1 ? t("point") : t("points")}
                  {crowd && s.drafted ? (s.drafted === 1 ? t(" · in {drafted} draft", { drafted: s.drafted }) : t(" · in {drafted} drafts", { drafted: s.drafted })) : ""}
                </span>
                {board.open && !s.out && (
                  <button type="button" className={mine ? "primary small" : "button-ghost small"} aria-pressed={mine} onClick={() => toggle(s.id)} data-track="fantasy-pick">
                    {mine ? t("Drafted") : t("Draft")}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {board.open && (
        <p className="cta-row">
          <button type="button" className="primary" disabled={busy || picks.length !== want} onClick={save} data-track="fantasy-save">
            {board.mine ? t("Change my draft") : t("Lock in my {want}", { want })}
          </button>
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
