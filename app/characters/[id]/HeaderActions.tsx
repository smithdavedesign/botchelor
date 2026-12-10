"use client";

import { useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import Icon from "@/app/Icon";
import { useT } from "@/app/I18nProvider";

type Note = { kind: "ok" | "error"; text: string };

/**
 * Follow / Following, the compact toggle beside Text in a character's header (lib/character-follows.ts). One tap:
 * they hear when something public happens to the character and, where they may text it, its texts are on for them.
 * What the tap did is said once, under the row, because it switched texts on: nobody is texted who wasn't told.
 * The state is kept here: the page is not read again for it.
 */
export function FollowToggle({ characterId, name, following: initial, texts }: { characterId: string; name: string; following: boolean; /** Following will switch this character's texts on for them. */ texts: boolean }) {
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const t = useT();
  async function toggle() {
    setBusy(true);
    setNote(null);
    const res = await requestJson(`/api/characters/${encodeURIComponent(characterId)}/follow`, {}, following ? "DELETE" : "POST").catch(() => null);
    setBusy(false);
    if (!res) return setNote({ kind: "error", text: t("Network error. Try again.") });
    if (!res.ok) return setNote({ kind: "error", text: res.message });
    const now = res.data.following === true;
    setFollowing(now);
    setNote({
      kind: "ok",
      text: now
        ? res.data.texts === true
          ? t("You'll hear when something happens to {name}, and {name} can text you first now. Unfollow stops both.", { name })
          : t("You'll hear when something happens to {name}.", { name })
        : res.data.texts_off === true
          ? t("Unfollowed: no more news, and {name} won't text you first. Your conversation stays in Chat.", { name })
          : t("Unfollowed: no more news about {name}.", { name }),
    });
  }
  return (
    <>
      <button
        type="button"
        className={following ? "button-ghost small" : "secondary small"}
        onClick={() => void toggle()}
        disabled={busy}
        aria-pressed={following}
        title={following ? t("Stop following {name}", { name }) : texts ? t("Hear when something happens to {name}, and let {name} text you", { name }) : t("Hear when something happens to {name}", { name })}
        data-track="character-follow"
        data-track-to={following ? "off" : "on"}
      >
        {following ? (
          <>
            <Icon name="check" /> {t("Following")}
          </>
        ) : (
          <>
            <Icon name="bell" /> {t("Follow")}
          </>
        )}
      </button>
      {note && (
        <p className={note.kind === "error" ? "error small" : "muted small"} role={note.kind === "error" ? "alert" : "status"}>
          {note.text}
        </p>
      )}
    </>
  );
}

/**
 * Share, the last of the header's row: one tap opens the phone's share sheet (or copies the link where there is none).
 * It was a ⋯ menu holding only Share and a follower count (Dave, 2026-12-10: "opens and only shows share. Makes no
 * sense"); the count is one of the header's number chips now.
 */
export function ShareButton({ path, title, name }: { path: string; title: string; name: string }) {
  const [done, setDone] = useState(false);
  const t = useT();
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => null);
      return;
    }
    setDone(await navigator.clipboard.writeText(url).then(() => true).catch(() => false));
  }
  const label = done ? t("Link copied") : canShare ? t("Share") : t("Copy link");
  return (
    <button type="button" className="button-ghost small" onClick={() => void share()} title={t("Share {name}", { name })} data-track="character-share" data-share="character-share">
      <Icon name={done ? "check" : "share"} /> {label}
    </button>
  );
}
