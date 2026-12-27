"use client";

import { useEffect, useState } from "react";

/** How often, and how many times, a page asks whether a new character's face is drawn: two minutes in all. */
const ASK_EVERY_MS = 4000;
const ASK_TIMES = 30;

/**
 * The face of a character of theirs that's being drawn (lib/default-portraits.ts draws it after the response): `had`
 * until one lands, asked for while `coming` (GET /api/characters/[id]/portrait), then no more. Half arrive within 13 s,
 * most of the rest much later (2026-11-21).
 */
export function useNewFace(characterId: string, had: string | null, coming = true): string | null {
  const [landed, setLanded] = useState<{ of: string; src: string } | null>(null);
  const face = had ?? (landed?.of === characterId ? landed.src : null);
  const asking = coming && !face;

  useEffect(() => {
    if (!asking) return;
    let tries = 0;
    let done = false;
    const timer = setInterval(async () => {
      if (++tries > ASK_TIMES) return clearInterval(timer);
      try {
        const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}/portrait`, { cache: "no-store" });
        if (!res.ok) return clearInterval(timer);
        const data = (await res.json()) as { portrait?: unknown };
        if (!done && typeof data.portrait === "string" && data.portrait) setLanded({ of: characterId, src: data.portrait });
      } catch {
        // A dropped request: the next try asks again.
      }
    }, ASK_EVERY_MS);

    return () => {
      done = true;
      clearInterval(timer);
    };
  }, [asking, characterId]);

  return face;
}
