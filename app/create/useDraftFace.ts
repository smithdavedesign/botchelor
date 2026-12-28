"use client";

import { useEffect, useRef, useState } from "react";
import { requestJson } from "../request";
import { normaliseExtras, type CharacterExtras } from "@/lib/extras";

/** A face drawn for a draft (lib/draft-face.ts). `for`: the look it was drawn from, as faceFor puts it. */
export type DraftFace = { for: string; id: string; src: string };

/** The part of a draft its portrait is drawn from, as one line; null when nobody's picked to draw. */
export function faceFor(age: number, extras: CharacterExtras): string | null {
  const { looks, kind, occupation } = normaliseExtras(extras);

  return looks?.gender && age >= 18 ? JSON.stringify({ age, extras: { looks, kind, occupation } }) : null;
}

/** Longer than any draw that's going to work: past it they're met without one, and the save draws it. */
const DRAW_MS = 45_000;

/**
 * Has a drafted character's face drawn while the person reads about them, once for each look, and gives the one that
 * goes with the look as it is now: another take, and going back to the last, each find their own. When none comes (over
 * the day's free pictures, refused) nothing is said: the character gets theirs after the save, like any other.
 */
export function useDraftFace(on: boolean, look: string | null) {
  const [faces, setFaces] = useState<Record<string, DraftFace | "drawing" | undefined>>({});
  const asked = useRef(new Set<string>());
  const mine = look ? faces[look] : undefined;

  useEffect(() => {
    if (!on || !look || mine || asked.current.has(look)) return;
    asked.current.add(look);
    const now = (face?: DraftFace | "drawing") => setFaces((all) => ({ ...all, [look]: face }));
    now("drawing");
    void requestJson("/api/characters/draft/face", JSON.parse(look), "POST", { timeoutMs: DRAW_MS }).then(
      ({ ok, data }) => now(ok && data.face_id ? { for: look, id: String(data.face_id), src: String(data.portrait_path) } : undefined),
      () => now(),
    );
  }, [on, look, mine]);

  return {
    face: typeof mine === "object" ? mine : null,
    drawing: mine === "drawing",
    /** One kept from before a reload. */
    keep: (face: DraftFace) => setFaces((all) => ({ ...all, [face.for]: face })),
    /** The picture isn't there any more: one kept from before a reload is drawn again. */
    gone: () => look && setFaces((all) => ({ ...all, [look]: undefined })),
  };
}
