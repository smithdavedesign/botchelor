"use client";

import Link from "next/link";
import { useState } from "react";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { useAction } from "@/app/useAction";

/**
 * Report a character, or block whoever made them (POST /api/blocks, #2935), from the character's own page. An episode has
 * both already (app/episodes/[id]/SafetyActions.tsx); a character with no date yet had neither. The report is the form
 * at /report with this page filled in. Blocking never says who was blocked, and they aren't told; a block made on an
 * earlier visit is undone on /account, which lists them all.
 */
export default function CharacterSafety({ characterId, canBlock }: { characterId: string; canBlock: boolean }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [blocked, setBlocked] = useState(false);
  return (
    <p className="muted small" data-character-safety>
      <Link href={`/report?what=${encodeURIComponent(`/characters/${characterId}`)}`} prefetch={false}>
        {t("Report this character")}
      </Link>
      {canBlock && (
        <>
          {" · "}
          <button
            type="button"
            className="linklike small"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const result = await requestJson("/api/blocks", { character_id: characterId }, blocked ? "DELETE" : "POST");
                if (result.ok) setBlocked(!blocked);
                return result;
              })
            }
          >
            {blocked ? t("Unblock their creator") : t("Block their creator")}
          </button>
        </>
      )}
      {error && <span className="error"> {error}</span>}
    </p>
  );
}
