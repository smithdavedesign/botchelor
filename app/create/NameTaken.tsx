"use client";

import { useT } from "@/app/I18nProvider";

/** A name somebody on the show has already (lib/name-check.ts), with free ones like it to tap. */
export default function NameTaken({ taken, onPick }: { taken: { name: string; free: string[] }; onPick: (name: string) => void }) {
  const t = useT();
  const { name, free } = taken;

  return (
    <div id="name-taken" className="name-taken" role="status">
      <p className="error">
        {free.length ? t("{name} is already on the show. Pick another name, or one of these free ones:", { name }) : t("{name} is already on the show. Pick another name.", { name })}
      </p>
      {free.length > 0 && (
        <div className="voice-picks" role="group" aria-label={t("Free names")}>
          {free.map((n) => (
            <button key={n} type="button" className="look-chip" onClick={() => onPick(n)}>
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
