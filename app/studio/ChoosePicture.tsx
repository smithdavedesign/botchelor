"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { requestJson } from "@/app/request";
import type { PictureChoices } from "@/lib/studio/picture-choice";
import { okJson } from "@/lib/ok-json";
import { sized } from "@/lib/portraits";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

const src = (source: "studio" | "portrait", id: string) => (source === "studio" ? `/api/studio/pictures/${id}` : (sized(`/api/assets/${id}`, 128) ?? undefined));

/**
 * Choose their picture (lib/studio/picture-choice.ts): any picture already made for the character, from their Studio
 * shoots or the portraits drawn before, as their profile picture and, where After Dark is open to them, their After
 * Dark face. No uploads: every choice is one of theirs, already checked.
 */
export default function ChoosePicture({ id, name, onPortrait }: { id: string; name: string; onPortrait?: (path: string) => void }) {
  const t = useT();
  const [choices, setChoices] = useState<PictureChoices | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const first = name.split(/\s+/)[0];
  const load = useCallback(
    () =>
      fetch(`/api/characters/${id}/pictures`)
        .then(okJson)
        .then((d) => d && setChoices(d as PictureChoices))
        .catch(() => {}),
    [id],
  );
  // Once for each character.
  useEffect(() => {
    void load();
  }, [load]);

  async function use(source: "studio" | "portrait", pid: string, as: "portrait" | "face") {
    setBusy(`${as}:${pid}`);
    setNote(null);
    const res = await requestJson(`/api/characters/${id}/pictures`, { source, id: pid, as }).catch(() => null);
    setBusy(null);
    if (!res || !res.ok) return setNote({ text: res ? res.message : t("That didn't reach the server."), error: true });
    if (as === "portrait" && typeof res.data.portrait_path === "string") onPortrait?.(res.data.portrait_path);
    setNote({ text: as === "portrait" ? t("That's {first}'s profile picture now.", { first }) : t("That's {first}'s After Dark face now: every After Dark picture and video of them starts from it.", { first }) });
    void load();
  }

  if (!choices) return null;
  const tiles = [...choices.studio.map((p) => ({ source: "studio" as const, id: p.id, rating: p.rating, current: false })), ...choices.portraits.map((p) => ({ source: "portrait" as const, id: p.id, rating: "pg" as const, current: p.current }))];
  return (
    <div className="choose-picture">
      <p>
        {fillNodes(t("{b} — any picture made for {first}: their profile picture{x}."), { b: <strong>{t("🖼 Choose their picture")}</strong>, first, x: choices.after_dark ? t(", and the face After Dark keeps") : "" })}
      </p>
      {tiles.length === 0 ? (
        <p className="muted small">
          {fillNodes(t("No pictures of {first} yet. {link} or draw a portrait above, then choose one here."), { first, link: <Link href={`/studio?character=${encodeURIComponent(id)}`}>{t("Shoot some in their Studio")}</Link> })}
        </p>
      ) : (
        <ul className="choose-picture-grid">
          {tiles.map((tile) => (
            <li key={`${tile.source}:${tile.id}`} className={tile.current ? "is-current" : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the owner's own picture, from its route */}
              <img src={src(tile.source, tile.id)} alt={t("A picture of {first}", { first })} loading="lazy" />
              <span className="choose-picture-tools">
                {tile.current ? (
                  <span className="badge">{t("✓ Profile picture")}</span>
                ) : (
                  <button type="button" className="button-ghost small" disabled={Boolean(busy) || tile.rating !== "pg"} title={tile.rating !== "pg" ? t("Marked suggestive: a profile picture has to be safe for everyone") : undefined} onClick={() => void use(tile.source, tile.id, "portrait")}>
                    {busy === `portrait:${tile.id}` ? "…" : t("Profile picture")}
                  </button>
                )}
                {choices.after_dark &&
                  (choices.face_from === tile.id ? (
                    <span className="badge">{t("✓ After Dark face")}</span>
                  ) : (
                    <button type="button" className="button-ghost small" disabled={Boolean(busy)} onClick={() => void use(tile.source, tile.id, "face")}>
                      {busy === `face:${tile.id}` ? "…" : t("🌙 After Dark face")}
                    </button>
                  ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {note && (
        <p className={note.error ? "error small" : "notice small"} role="status">
          {note.text}
        </p>
      )}
    </div>
  );
}
