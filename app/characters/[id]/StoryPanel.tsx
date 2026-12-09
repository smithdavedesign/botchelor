"use client";

import When from "@/app/When";
import { shortName } from "@/lib/names";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { requestJson } from "../../request";
import type { StoryForgetKind, StoryView } from "@/lib/story-state";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/** Where a thing came from, linked when it was a date (a house scene has no page of its own yet). */
function Source({ source, episodes }: { source: string | null; episodes: readonly string[] }) {
  const t = useT();
  if (!source || !episodes.includes(source)) return null;
  return (
    <span className="learned-from">
      {fillNodes(t("— from {link}"), { link: <Link href={`/episodes/${source}`}>{t("this date")}</Link> })}
    </span>
  );
}

/**
 * The owner-only story state (lib/story-state.ts): what the character thinks of people, what it has heard and from
 * whom, and what it wants this week. Like the learned panel, it can't be written, only forgotten (or remembered again).
 */
export default function StoryPanel({ characterId, name, story, episodes }: { characterId: string; name: string; story: StoryView; episodes: string[] }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = shortName(name);

  async function act(kind: StoryForgetKind, item: string, method: "POST" | "DELETE") {
    setBusy(`${kind}:${item}`);
    setError(null);
    const { ok, message } = await requestJson(`/api/characters/${characterId}/story`, { kind, item }, method).catch(() => ({ ok: false, message: t("Network error. Try again.") }));
    setBusy(null);
    if (ok) router.refresh();
    else setError(message ?? t("Couldn't change that."));
  }

  const forgetButton = (kind: StoryForgetKind, item: string, what: string) => (
    <button type="button" className="link-button learned-forget" disabled={busy !== null} aria-label={t("Forget {what}", { what })} onClick={() => void act(kind, item, "POST")}>
      {busy === `${kind}:${item}` ? t("Forgetting…") : t("Forget")}
    </button>
  );

  return (
    <div className="training-data muted">
      <p>
        <em>
          {fillNodes(t("What {first} makes of the people on the show, from its own aired dates and from what it has heard. It shapes how {first2} talks on dates and in texts, never how a date ends. You can't write it, but you can tell {first3} to forget something. Only you can see this."), { first, first2: first, first3: first })}
        </em>
      </p>
      {story.want && (
        <p>
          <strong>{fillNodes(t("This week {first} wants:"), { first })}</strong> {story.want.want}
        </p>
      )}
      {story.thinks.length > 0 && (
        <div>
          <strong>{fillNodes(t("What {first} thinks of people:"), { first })}</strong>
          <ul className="list learned-list">
            {story.thinks.map((o) => (
              <li key={o.about_id}>
                <Link href={`/characters/${o.about_id}`}>{shortName(o.about_name)}</Link> — {o.trust_label}
                {o.attraction_label ? `, ${o.attraction_label}` : ""}
                {o.basis === "heard" ? t(" (only from what it heard)") : ""}: <q>{o.take}</q>
                <Source source={o.source} episodes={episodes} /> {forgetButton("opinion", o.item, `what it thinks of ${o.about_name}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {story.heard.length > 0 && (
        <div>
          <strong>{fillNodes(t("What {first} has heard:"), { first })}</strong>
          <ul className="list learned-list">
            {story.heard.map((h) => (
              <li key={h.id}>
                <q>{h.claim}</q> — {h.told_by_name ? t("{shortName} told it", { shortName: shortName(h.told_by_name) }) : h.source.startsWith("house:") ? t("word from the house") : t("it watched this air")}, <When iso={h.heard_at} style="date" />
                {h.used_at ? t("; it has brought this up") : ""}
                <Source source={h.source} episodes={episodes} /> {forgetButton("heard", h.item, "this")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {story.forgotten.length > 0 && (
        <details className="learned-forgotten">
          <summary>{fillNodes(t("Forgotten ({length})"), { length: story.forgotten.length })}</summary>
          <ul className="list learned-list">
            {story.forgotten.map((f) => (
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
