"use client";

import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import { useAction } from "@/app/useAction";

/** An owner keeps their own character's side of a date back, or lets it show again (lib/both-sides.ts setSideHidden). */
export default function SideKeep({ episodeId, characterId, name, hidden }: { episodeId: string; characterId: string; name: string; hidden: boolean }) {
  const t = useT();
  const { busy, error, run } = useAction();

  return (
    <p className="muted small both-sides-keep">
      <button
        type="button"
        className="secondary small"
        disabled={busy}
        onClick={() => run(() => requestJson(`/api/episodes/${encodeURIComponent(episodeId)}/both-sides`, { hidden: !hidden, character_id: characterId }))}
      >
        {hidden ? t("Show {name}'s side", { name }) : t("Keep {name}'s side back", { name })}
      </button>{" "}
      {hidden ? t("You're keeping this side back: nobody can read it.") : t("Yours to keep back: it comes off this page at once, and off its picture within the hour.")}
      {error && <span className="error"> {error}</span>}
    </p>
  );
}
