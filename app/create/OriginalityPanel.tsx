"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fillNodes } from "@/app/fillNodes";
import { useLocale, useT } from "@/app/I18nProvider";
import { requestJson } from "../request";
import CharacterName from "../CharacterName";
import { LOCALE_HEADER } from "@/lib/i18n/paths";
import type { OriginalityReport, SheetDraft } from "@/lib/originality";

/**
 * The originality check (lib/originality.ts) as tips: characters this one reads like, and what to change. A nudge only:
 * nothing here blocks creating or saving. No score (David, 2026-11-20: a grade put people off making a character; the
 * score is our metadata, characters.originality_score). Shown on review for a second character on, on an edit, and on
 * a character's page once it has been on a date; never while someone makes their first. `quiet`: nothing at all when
 * there's nothing to change (the character page), rather than "nobody is quite like them".
 */
export default function OriginalityPanel({ draft, characterId, quiet = false, title }: { draft: SheetDraft; characterId?: string; quiet?: boolean; title?: string }) {
  const t = useT();
  const locale = useLocale();
  const [report, setReport] = useState<OriginalityReport | null>(null);
  const key = JSON.stringify(draft);

  // Read again when the sheet's words change (`key`), not each time a new copy of the same sheet comes in.
  useEffect(() => {
    let live = true;
    requestJson("/api/characters/originality", { ...(JSON.parse(key) as SheetDraft), ...(characterId ? { character_id: characterId } : {}) }, "POST", { headers: { [LOCALE_HEADER]: locale } })
      .then(({ ok, data }) => {
        if (live && ok) setReport(data as unknown as OriginalityReport);
      })
      .catch(() => {});

    return () => {
      live = false;
    };
  }, [key, characterId, locale]);

  if (!report) return null;

  if (quiet && report.tips.length === 0 && report.similar.length === 0) return null;
  const alike = report.similar.filter((s, i, all) => all.findIndex((o) => o.name === s.name) === i);

  return (
    <section className="originality" aria-live="polite" data-originality>
      <p className="originality-head">
        <strong>{title ?? t("Make them stand out")}</strong>
      </p>
      {alike.length > 0 && (
        <p className="small">
          {fillNodes(t("Reads a lot like {names}."), {
            names: alike.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ", "}
                {/* A new tab, so the wizard (and an unsaved edit) stays where it was. */}
                <Link href={`/characters/${s.id}`} target="_blank">
                  <CharacterName character={s} link={false} size={20} />
                </Link>
              </span>
            )),
          })}
        </p>
      )}
      {report.tips.length > 0 ? (
        <ul className="list small">
          {report.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      ) : (
        <p className="small muted">{t("Nobody else on the show is quite like them.")}</p>
      )}
      <p className="muted small">{t("Just a nudge: it never changes how a date ends, and nobody else sees it.")}</p>
    </section>
  );
}
