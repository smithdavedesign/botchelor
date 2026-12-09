import Link from "next/link";
import Avatar from "@/app/Avatar";
import VenuePhoto from "@/app/VenuePhoto";
import type { AiringSoon } from "@/lib/game";
import { english, type T } from "@/lib/i18n/translate";
import { dateBadge, dateNumberOf, endingLabel } from "@/lib/rules";
import type { LobbyEntry } from "@/lib/watch";

/** The lobby's cards, Watch's and /dates'. */

/** "in 2h 10m", "in 4 min", for a premiere's start. */
export function startsIn(iso: string | null, now: number, t: T = english): string {
  if (!iso) return t("soon");
  const mins = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60_000));
  return mins >= 60 ? t("in {h}h {m}m", { h: Math.floor(mins / 60), m: mins % 60 }) : t("in {m} min", { m: mins });
}

/** "Airs in 6 min", or "Airs any minute" once its window has closed and it's waiting for its turn on air. */
export function airsIn(iso: string, now: number, t: T = english): string {
  const mins = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (mins < 1) return t("Airs any minute");
  return mins >= 60 ? t("Airs in {h}h {m}m", { h: Math.floor(mins / 60), m: mins % 60 }) : t("Airs in {m} min", { m: mins });
}

export function RoomCard({ room, action, t = english }: { room: LobbyEntry; action: string; t?: T }) {
  const [a, b] = room.characters;
  return (
    // "Start it" starts it (lib/watch.ts syncRoom `start`); any other way into a waiting room asks first. Not prefetched:
    // every card on the lobby used to render its room in the background, whether anyone opened it or not.
    <Link href={room.status === "ready" ? `${room.room_path}?start=1` : room.room_path} prefetch={false} className={`card watch-lobby-card is-${room.status}`}>
      {/* A room still to start shows where the date is, across its top (pass 2 of the visual pop audit). */}
      {(room.status === "ready" || room.status === "upcoming") && room.venue && <VenuePhoto venue={room.venue} className="watch-lobby-top" />}
      <div className="watch-lobby-avatars">
        <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={44} />
        <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={44} />
      </div>
      <div className="watch-lobby-meta">
        <strong>
          <span className="nowrap">{a.name} ×</span> <span className="nowrap">{b.name}</span>
        </strong>
        <span className="muted">
          {room.kind === "template" ? t("Open room") : t("Premiere")} · {room.phase_label}
          {/* "Date 7", as every badge numbers a date (lib/rules.ts dateBadge): "SEVENTH DATE" was cut off on a phone. */}
          {room.date_number && <span className="badge watch-lobby-second">{dateBadge(room.date_number)}</span>}
        </span>
      </div>
      {/* A room to start or replay: its action looks like the button it is (the whole card is the link). */}
      <span className={`watch-lobby-live${room.status === "live" ? " on" : ""}${room.status === "ready" || room.status === "replay" ? " is-action" : ""}`}>{action}</span>
    </Link>
  );
}

/** One unaired date in the "Airing soon" strip: the pair, when it airs, and the call to predict it. */
export function AiringCard({ episode, now, t = english }: { episode: AiringSoon; now: number; t?: T }) {
  const [a, b] = episode.characters;
  return (
    <li>
      <Link href={episode.share_path} className="card watch-airing-card">
        <span className="watch-airing-avatars">
          <Avatar seed={a.id} name={a.name} hue={a.hue} house={a.house} portraitSrc={a.portrait} size={36} />
          <Avatar seed={b.id} name={b.name} hue={b.hue} house={b.house} portraitSrc={b.portrait} size={36} />
        </span>
        <strong className="watch-airing-names">
          {a.name} × {b.name}
        </strong>
        <span className="chip watch-airing-when">{airsIn(episode.airs_at, now, t)}</span>
        <span className="watch-airing-call">
          {episode.my_pick ? t("You picked {ending}", { ending: t(endingLabel(episode.my_pick, dateNumberOf(episode))) }) : `${t("Call it")} →`}
        </span>
      </Link>
    </li>
  );
}
