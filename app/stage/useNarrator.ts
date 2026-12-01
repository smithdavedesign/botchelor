"use client";

import { useCallback, useEffect, useState } from "react";

/** Remembered in this browser, a side at a time: the show's (its dates and companions) and After Dark's. */
const KEYS = { show: "bz_narrator", adult: "bz_ad_narrator" } as const;

/**
 * The Narrator switch beside 🔈 Listen (lib/narrator.ts): whether a voice of its own reads the prose, a story's
 * narration and a script line's actions along with the lines. On by default whenever the scene has narration
 * (`narrated`); once someone turns it on or off, this browser remembers that for the side.
 */
export function useNarrator(side: keyof typeof KEYS, narrated: boolean): { on: boolean; toggle: () => void } {
  const key = KEYS[side];
  const [chosen, setChosen] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(key);
      setChosen(v === "on" ? true : v === "off" ? false : null);
    } catch {
      // Storage blocked (a private window): the default, this visit.
    }
  }, [key]);
  const on = chosen ?? narrated;
  const toggle = useCallback(() => {
    const next = !on;
    setChosen(next);
    try {
      window.localStorage.setItem(key, next ? "on" : "off");
    } catch {
      // Not remembered: it still works for this visit.
    }
  }, [on, key]);
  return { on, toggle };
}
