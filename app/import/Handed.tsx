"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { ImportHandoff } from "@/lib/cai-export";
import { IMPORT_HANDOFF_KEY } from "@/lib/import-paths";

const Handed = createContext<ImportHandoff | null>(null);
const HandOver = createContext<(left: ImportHandoff) => void>(() => {});

/** What the export reader left for this page (app/tools/character-ai-export), taken out of the tab's storage as it's read. */
function takeHandoff(): ImportHandoff | null {
  try {
    const raw = sessionStorage.getItem(IMPORT_HANDOFF_KEY);
    sessionStorage.removeItem(IMPORT_HANDOFF_KEY);
    const left = raw ? (JSON.parse(raw) as Partial<ImportHandoff>) : null;
    return left && typeof left.text === "string" && typeof left.history === "string"
      ? { text: left.text, history: left.history, leftOut: Number(left.leftOut) || 0, leftOff: typeof left.leftOff === "string" ? left.leftOff : "" }
      : null;
  } catch {
    return null;
  }
}

/**
 * Reads what the export reader left once, as the page opens, for both of /import's forms (useHanded). The paste box at
 * the top of the page hands its own over the same way (useHandOver).
 */
export default function HandedOver({ children }: { children: ReactNode }) {
  const [left, setLeft] = useState<ImportHandoff | null>(null);

  useEffect(() => setLeft(takeHandoff()), []);

  return (
    <HandOver value={setLeft}>
      <Handed value={left}>{children}</Handed>
    </HandOver>
  );
}

/** Somebody from the export reader, or from the page's own paste box, for a form to start from; null when nobody came that way. */
export const useHanded = (): ImportHandoff | null => useContext(Handed);

/** Hands the forms what was pasted on the page itself (./PasteFirst.tsx). */
export const useHandOver = (): ((left: ImportHandoff) => void) => useContext(HandOver);
