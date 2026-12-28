"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { NotInStoreApp } from "@/app/StoreApp";
import { fillNodes } from "@/app/fillNodes";
import { refusedBy, type Refused } from "@/app/request";

type Status = {
  mixer: { id: string; venue: string; singles: number } | null;
  mine_in?: string[];
  recent?: { character_id: string; episode_id: string; venue: string; night_id?: string }[];
  min: number;
  max: number;
  fill_hour?: number;
};

/**
 * "Join tonight's mixer" for one of your characters (group dates M2 on the web): 4–6 singles, each meets its two
 * neighbours for six lines; joining is the consent, and it spends one of your dates when the night runs.
 */
export default function MixerJoin({ characterId, first }: { characterId: string; first: string }) {
  const t = useT();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Refused | null>(null);
  const [shop, setShop] = useState(false);

  async function load() {
    try {
      const res = await fetch("/api/mixer");
      setStatus((await res.json()) as Status);
    } catch {
      setStatus(null);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function act(action: "join" | "leave") {
    setBusy(true);
    setNote(null);
    setShop(false);
    try {
      const res = await fetch("/api/mixer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, character_id: characterId }),
      });
      const body = (await res.json().catch(() => ({}))) as { runs?: string; shop_path?: string };
      if (!res.ok) {
        setNote(refusedBy(body, t));
        setShop(Boolean(body.shop_path));
      } else
        setNote({
          text:
            action === "join"
              ? t("{first} is in. {x} You'll get a notification with {first2}'s date when it runs.", { first, x: body.runs ?? "", first2: first })
              : t("{first} is out; nothing was spent.", { first }),
        });
      await load();
    } catch {
      setNote(refusedBy({}, t));
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  const inIt = status.mine_in?.includes(characterId) ?? false;
  const m = status.mixer;
  // The last night this character went to (within two days): its own date from it, so the result isn't only in a notice.
  const last = status.recent?.find((r) => r.character_id === characterId);
  // A row, not a sentence with a button in it (2026-10-31 UX audit): what it is, where it stands, then the one button.
  return (
    <section className="card invite-row mixer-join" aria-label={t("Tonight's mixer")}>
      <span className="invite-row-icon" aria-hidden="true">
        🍸
      </span>
      <div className="invite-row-text">
        <strong>{t("Tonight's mixer")}</strong>
        <span className="muted small">
          {m
            ? t("{venue} · {singles}/{max} singles in · {x}", { venue: m.venue, singles: m.singles, max: status.max, x: m.singles >= status.min ? t("runs within the hour") : t("runs once {min} are in, or at {hour}:20 UTC with the house topping it up", { min: status.min, hour: status.fill_hour ?? 20 }) })
            : t("None open yet: putting {first} in opens tonight's room", { first })}
        </span>
        <span className="muted small">{t("One room, a bell between rounds: six lines with each of two singles, for one of your dates. They'll remember everyone there.")}</span>
        {last && (
          <span className="small">
            {fillNodes(t("{first}'s last one: {x}{link} · {link2}"), { first, x: last.night_id && <><Link href={`/mixers/${last.night_id}`}>{t("the whole night")}</Link> · </>, link: <Link href={`/episodes/${last.episode_id}`}>{t("their date")}</Link>, link2: <Link href={`/characters/${characterId}/relationships#met-title`}>{t("who they met")}</Link> })}
          </span>
        )}
        {note && (
          <span className="muted small" role="status">
            {note.text} {note.link && <Link href={note.link.href}>{note.link.label}</Link>} {shop && <NotInStoreApp><Link href="/shop">{t("Get dates")}</Link></NotInStoreApp>}
          </span>
        )}
      </div>
      {inIt ? (
        <button type="button" className="button-ghost small" onClick={() => void act("leave")} disabled={busy}>
          {fillNodes(t("Take {first} out"), { first })}
        </button>
      ) : (
        <button type="button" className="secondary small" onClick={() => void act("join")} disabled={busy || (m ? m.singles >= status.max : false)}>
          {busy ? "…" : t("Put {first} in", { first })}
        </button>
      )}
    </section>
  );
}
