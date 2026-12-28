"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { ImportHandoff } from "@/lib/cai-export";
import { IMPORT_HANDOFF_KEY } from "@/lib/import-paths";

const Handed = createContext<ImportHandoff | null>(null);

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

/** Reads what the export reader left once, as the page opens, for both of /import's forms (useHanded). */
export default function HandedOver({ children }: { children: ReactNode }) {
  const [left, setLeft] = useState<ImportHandoff | null>(null);

  useEffect(() => setLeft(takeHandoff()), []);

  return <Handed value={left}>{children}</Handed>;
}

/** Somebody from the export reader, for a form to start from; null when nobody came that way. */
export const useHanded = (): ImportHandoff | null => useContext(Handed);
