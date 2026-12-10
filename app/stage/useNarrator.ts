"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Remembered in this browser, a side at a time: the show's (its dates and companions) and After Dark's. New names on
 * 2026-12-10, when it became on by default everywhere: a choice made under the old default starts over once.
 */
const KEYS = { show: "bz_narrator_v2", adult: "bz_ad_narrator_v2" } as const;

/**
 * The Narrator switch beside 🔈 Listen (lib/narrator.ts): whether a voice of its own reads the prose, a story's
 * narration and a script line's actions along with the lines. The same everywhere (show dates, companions, After
 * Dark's nights, Step in): on by default (David, 2026-12-10: "the sub text isn't read out loud like it should be"), so
 * what's done is heard as well as what's said; once someone turns it on or off, this browser remembers that for the side.
 * `byDefault` is for a page that has to start it off; none does today.
 */
export function useNarrator(side: keyof typeof KEYS, byDefault = true): { on: boolean; toggle: () => void } {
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
  const on = chosen ?? byDefault;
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
