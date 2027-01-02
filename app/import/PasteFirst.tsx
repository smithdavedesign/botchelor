"use client";

import { useRef, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { useHandOver } from "./Handed";

/**
 * The first thing on /import (David, 2027-01-02: "Lead with it"): a box for whatever somebody has in hand, a character
 * card, a description or a whole chat. One press reads it on this page (lib/import-paste.ts) and fills the short form's
 * boxes under it; nothing is sent until that form's own button. Until then the only paste box was folded under the
 * form, two screens down, and led to the whole builder.
 */
export default function PasteFirst() {
  const t = useT();
  const hand = useHandOver();
  const box = useRef<HTMLTextAreaElement>(null);
  const [empty, setEmpty] = useState(false);

  async function fill() {
    const reader = await import("@/lib/import-paste");
    const read = reader.readPaste(box.current?.value ?? "");

    setEmpty(!read);

    if (!read) return box.current?.focus();

    hand(read.handoff);
  }

  return (
    <div className="guest-form paste-first">
      <label htmlFor="paste-first">{t("Paste a card, a description or a whole chat")}</label>
      <textarea id="paste-first" ref={box} rows={3} spellCheck={false} aria-describedby="paste-first-note" aria-invalid={empty || undefined} onChange={() => setEmpty(false)} />
      <p className="muted small" id="paste-first-note">
        {t("It's read on this page and fills in the boxes below. Nothing is sent until you press the button at the end.")}
      </p>
      <p className="cta-row">
        <button type="button" className="button-ghost" onClick={() => void fill()} data-track="import-paste-fill">
          {t("Fill in the boxes")}
        </button>
      </p>
    </div>
  );
}
