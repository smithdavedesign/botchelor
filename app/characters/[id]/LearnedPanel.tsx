"use client";

import When from "@/app/When";
import { shortName } from "@/lib/names";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { requestJson } from "../../request";
import type { ForgetKind, PersonMemory, Source } from "@/lib/memory";
import CharacterName from "@/app/CharacterName";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

export type LearnedItem = { kind: ForgetKind; item: string; label: ReactNode; from: Source[] };

/** "your date with Nell, Oct 12": the aired date behind a memory, linked. */
function From({ from, lead = " — from " }: { from: Source[]; lead?: string }) {
  const t = useT();
  if (!from.length) return null;
  return (
    <span className="learned-from">
      {lead}
      {from.map((s, i) => (
        <span key={s.episode_id}>
          {i > 0 && ", "}
          <Link href={`/episodes/${s.episode_id}`}>
            {fillNodes(t("your date with {shortName}, {when}"), { shortName: shortName(s.with), when: <When iso={s.at} style="date" /> })}
          </Link>
        </span>
      ))}
    </span>
  );
}

/**
 * The owner-only "what it has learned" panel (lib/memory.ts): each item says which aired date it came from, and the
 * owner can tell the character to forget it (or remember it again). Forgetting is the only change an owner can
 * make: memory is learned from dates, not written.
 */
export default function LearnedPanel({
  characterId,
  name,
  sections,
  drift,
  people,
  forgotten,
}: {
  characterId: string;
  name: string;
  /** `from` on a section: the dates the whole section came from (a week's lessons), said once under its list. */
  sections: { title: string; items: LearnedItem[]; quote?: boolean; from?: Source[] }[];
  drift: string[];
  people: (PersonMemory & { from: Source[]; portrait?: string | null })[];
  forgotten: { kind: ForgetKind; item: string; label: string }[];
}) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(kind: ForgetKind, item: string, method: "POST" | "DELETE") {
    setBusy(`${kind}:${item}`);
    setError(null);
    const { ok, message } = await requestJson(`/api/characters/${characterId}/memory/forget`, { kind, item }, method).catch(() => ({
      ok: false,
      message: t("Network error. Try again."),
    }));
    setBusy(null);
    if (ok) router.refresh();
    else setError(message ?? t("Couldn't change that."));
  }

  const forgetButton = (kind: ForgetKind, item: string, what: string) => (
    <button
      type="button"
      className="link-button learned-forget"
      disabled={busy !== null}
      aria-label={t("Forget {what}", { what })}
      onClick={() => void act(kind, item, "POST")}
    >
      {busy === `${kind}:${item}` ? t("Forgetting…") : t("Forget")}
    </button>
  );

  return (
    <div className="training-data muted">
      <p>
        <em>
          {fillNodes(t("What {name} has learned from its aired dates, and the date each thing came from. You can't write it — it's learned — but you can tell {shortName} to forget something, and it's gone from every future date. Only you can see this."), { name, shortName: shortName(name) })}
        </em>
      </p>
      {sections
        .filter((s) => s.items.length)
        .map((s) => (
          <div key={s.title}>
            <strong>{s.title}</strong>
            <ul className="list learned-list">
              {s.items.map((x) => (
                <li key={`${x.kind}:${x.item}`}>
                  {s.quote ? <q>{x.label}</q> : x.label}
                  <From from={x.from} /> {forgetButton(x.kind, x.item, typeof x.label === "string" ? x.label : s.title)}
                </li>
              ))}
            </ul>
            {s.from && s.from.length > 0 && (
              <p className="small">
                <From from={s.from} lead="Learned from " />
              </p>
            )}
          </div>
        ))}
      {drift.length > 0 && (
        <p>
          <strong>{t("How its dates have shaped it:")}</strong> {drift.join(", ")}.
        </p>
      )}
      {people.length > 0 && (
        <div>
          <strong>{t("Who it remembers:")}</strong>
          <ul className="list learned-list">
            {people.map((p) => (
              <li key={p.id}>
                <CharacterName character={p} />
                {p.wanted_more !== null && <> — {p.wanted_more ? t("still wants to see them again") : t("isn't hoping for a rematch")}</>}
                {p.they_said && (
                  <>
                    {fillNodes(t("; remembers them saying {q}"), { q: <q>{p.they_said}</q> })}
                  </>
                )}
                <From from={p.from} /> {forgetButton("moment", p.id, `how it left things with ${p.name}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {forgotten.length > 0 && (
        <details className="learned-forgotten">
          <summary>{fillNodes(t("Forgotten ({length})"), { length: forgotten.length })}</summary>
          <ul className="list learned-list">
            {forgotten.map((f) => (
              <li key={`${f.kind}:${f.item}`}>
                {f.label}{" "}
                <button type="button" className="link-button" disabled={busy !== null} onClick={() => void act(f.kind, f.item, "DELETE")}>
                  {busy === `${f.kind}:${f.item}` ? t("Remembering…") : t("Remember it again")}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
