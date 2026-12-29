"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { AiTag } from "@/app/AiLabel";
import { PhotoGrid } from "@/app/PhotoViewer";
import type { DatePhoto, DatePhotoState } from "@/lib/studio/date-photos";

/**
 * 📸 Date photos (lib/studio/date-photos.ts): a PG picture of the two of them from this date, for the owner of one of
 * them. Kept with the date; the newest is the date's photo in their texts (lib/text-chain.ts), and the panel says where
 * that is and who sees it (David, 2026-11-16: "I took an image of the post date, I think it should show in the text
 * messages"). Each opens full screen (app/PhotoViewer.tsx, 2026-11-29).
 */
export default function DatePhotos({ episodeId, state, styles }: { episodeId: string; state: DatePhotoState; styles: readonly { id: string; label: string }[] }) {
  const t = useT();
  const [photos, setPhotos] = useState<DatePhoto[]>(state.photos);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean; made?: boolean } | null>(null);
  const first = (name: string) => name.split(/\s+/)[0];
  const thread = state.thread;
  // Where the photos show, in words: the date and both their pages when it aired publicly, their texts, and who sees them.
  const names = { a: first(state.mine), b: first(state.partner) };
  const where = !thread
    ? state.public
      ? t("It stays with the date and shows on both their pages, where anyone can see it")
      : t("It stays with the date, where only their owners see it")
    : thread.public
      ? t("It stays with the date and shows on both their pages, and the newest one is the photo of this date in {a} and {b}'s texts, where anyone watching the two of them sees it", names)
      : t("It stays with the date, and the newest one is the photo of this date in {a} and {b}'s texts, where only their owners see it", names);

  async function make(style: string) {
    setBusy(true);
    setNote({ text: t("Taking it… about half a minute.") });
    const res = await requestJson(`/api/episodes/${episodeId}/photos`, { style }, "POST", { timeoutMs: 200_000 }).catch(() => null);
    setBusy(false);
    if (!res) return setNote({ text: t("That didn't reach the server. Check your connection and try again."), error: true });
    if (!res.ok) return setNote({ text: res.message, error: true });
    const made = (res.data.photos as DatePhoto[]) ?? [];
    setPhotos((p) => [...p, ...made]);
    if (!made.length) return setNote({ text: String(res.data.message ?? t("Nothing came through.")), error: true });
    const texted = res.data.texted === true ? ` ${t("{name} texted it to you too.", { name: first(state.mine) })}` : "";
    const here = thread
      ? made.length === 1
        ? t("It's here, and it's now the photo of this date in their texts.")
        : t("They're here, and the newest is now the photo of this date in their texts.")
      : made.length === 1
        ? t("It's here.")
        : t("They're here.");
    setNote({ text: `📷 ${here}${texted}`, made: true });
  }

  return (
    <section id="photos" className="card date-photos" aria-label={t("Date photos")}>
      <h2>📸 {t("Date photos")}</h2>
      <p className="muted">
        {t("A photo of {a} and {b} from this date, {cost} each. {where}; it never goes in a Studio gallery or on the showcase.", { ...names, cost: state.tokens_note, where })}
      </p>
      <div className="date-photo-styles">
        {styles.map((s) => (
          <button key={s.id} type="button" className="button-ghost small" disabled={busy} onClick={() => make(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      {note && (
        <p className={note.error ? "error" : "notice"} role={note.error ? "alert" : "status"}>
          {note.text}
          {note.made && thread?.href && (
            <>
              {" "}
              <Link href={thread.href}>{t("See it in their texts")}</Link>
            </>
          )}
        </p>
      )}
      {!note?.made && photos.length > 0 && thread?.href && (
        <p className="small">
          <Link href={thread.href}>📷 {t("See the newest in their texts")}</Link>
        </p>
      )}
      {photos.length > 0 && <PhotoGrid photos={photos.map((p) => ({ src: p.url, alt: t("A photo of the two of them from the date") }))} />}
      {photos.length > 0 && <AiTag label={t("AI-generated")} />}
    </section>
  );
}
