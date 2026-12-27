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
 * Has a drafted character's face drawn while the person reads about them, once for each look. `face` is the one that
 * goes with the look as it is now. When none comes (over the day's free pictures, refused) nothing is said: the
 * character gets theirs after the save, like any other.
 */
export function useDraftFace(on: boolean, look: string | null) {
  const [face, setFace] = useState<DraftFace | null>(null);
  const [drawing, setDrawing] = useState<string | null>(null);
  const asked = useRef(new Set<string>());
  const mine = face?.for === look ? face : null;

  useEffect(() => {
    if (!on || !look || mine || asked.current.has(look)) return;
    asked.current.add(look);
    setDrawing(look);
    void requestJson("/api/characters/draft/face", JSON.parse(look), "POST", { timeoutMs: DRAW_MS })
      .then(({ ok, data }) => {
        if (ok) setFace({ for: look, id: String(data.face_id), src: String(data.portrait_path) });
      }, () => {})
      .finally(() => setDrawing((now) => (now === look ? null : now)));
  }, [on, look, mine]);

  return { face: mine, setFace, drawing: drawing !== null && drawing === look };
}
