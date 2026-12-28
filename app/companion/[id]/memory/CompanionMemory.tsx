"use client";

import { useState } from "react";
import Link from "next/link";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import { requestJson } from "@/app/request";
import type { CompanionCharacterRef, CompanionFactView } from "@/lib/companion-shared";
import type { CrisisResources } from "@/lib/crisis";
import { shortName } from "@/lib/names";
import { useT } from "@/app/I18nProvider";
import { msg } from "@/lib/i18n/translate";
import { fillNodes } from "@/app/fillNodes";

const KIND_LABELS: Record<string, string> = {
  // Of a character brought here from another app (lib/brought.ts), in the person's own words.
  left_off: msg("Where you left off"),
  name: msg("Your name"),
  likes: msg("Likes"),
  dislikes: msg("Dislikes"),
  people: msg("People"),
  events: msg("Happened"),
  plans: msg("Plans"),
  work: msg("Work"),
  boundaries: msg("Not to bring up"),
  jokes: msg("Your inside jokes"),
  other: msg("Other"),
};

/**
 * What a companion knows about you (lib/companion-memory.ts): every fact it drew from what you said, and the ones you
 * added. Edit one and it's yours (never written over); pin one and it's always in mind; delete one, or forget everything.
 */
export default function CompanionMemory({ threadId, character, initial }: { threadId: string; character: CompanionCharacterRef; initial: CompanionFactView[] }) {
  const t = useT();
  const [facts, setFacts] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);
  const first = shortName(character.name);

  async function edit(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const { ok, data, message } = await requestJson(`/api/companion/${threadId}/memory`, body);
      // Words of a crisis are never kept: the resources, and the conversation paused (lib/companion.ts screenFact).
      const help = crisisFrom(data);
      if (help) {
        setCrisis(help);
        return false;
      }
      if (ok && Array.isArray(data.facts)) {
        setFacts(data.facts as CompanionFactView[]);
        return true;
      }
      setError(message);
    } catch {
      setError(t("Network error. Try again."));
    } finally {
      setBusy(false);
    }
    return false;
  }

  return (
    <article className="companion-memory">
      <p>
        <Link href={`/companion/${threadId}`}>{fillNodes(t("← Back to {first}"), { first })}</Link>
      </p>
      <h1>{fillNodes(t("What {first} knows about you"), { first })}</h1>
      <p className="muted">
        {fillNodes(t("{first} picks these up from what you say, a few messages at a time. Only you and {first2} see them, and they never go anywhere else on the show. Edit one and {first3} keeps your words; pin one and {first4} always has it in mind."), { first, first2: first, first3: first, first4: first })}
      </p>

      <form
        className="companion-memory-add"
        onSubmit={async (e) => {
          e.preventDefault();
          if (adding.trim() && (await edit({ op: "add", text: adding }))) setAdding("");
        }}
      >
        <label htmlFor="memory-add">{fillNodes(t("Tell {first} something to remember"), { first })}</label>
        <div className="row">
          <input id="memory-add" value={adding} onChange={(e) => setAdding(e.target.value)} maxLength={160} placeholder={t("My sister Maya is getting married in June.")} />
          <button type="submit" className="button secondary" disabled={busy || !adding.trim()}>
            {t("Add")}
          </button>
        </div>
      </form>

      {crisis && (
        <div className="crisis-pause" data-private>
          <CrisisNotice resources={crisis} />
          <p className="small">
            {fillNodes(t("Nothing you wrote was kept, and your conversation with {first} is paused until you choose to carry on. {link}"), { first, link: <Link href={`/companion/${threadId}`}>{fillNodes(t("Back to {first}"), { first })}</Link> })}
          </p>
        </div>
      )}
      {error && <p className="error">{error}</p>}

      {facts.length === 0 ? (
        <p className="muted">{fillNodes(t("Nothing yet. Talk a little and {first} will start remembering."), { first })}</p>
      ) : (
        <ul className="companion-facts">
          {facts.map((f) => (
            <li key={f.id} className={f.pinned ? "pinned" : undefined}>
              <span className="chip">{t(KIND_LABELS[f.kind] ?? f.kind)}</span>
              {editing === f.id ? (
                <form
                  className="row"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await edit({ op: "edit", id: f.id, text })) setEditing(null);
                  }}
                >
                  <input value={text} onChange={(e) => setText(e.target.value)} maxLength={160} aria-label={t("The fact")} autoFocus />
                  <button type="submit" className="button secondary small" disabled={busy}>
                    {t("Save")}
                  </button>
                  <button type="button" className="button-ghost small" onClick={() => setEditing(null)}>
                    {t("Cancel")}
                  </button>
                </form>
              ) : (
                <>
                  <span className="companion-fact-text">{f.text}</span>
                  <span className="companion-fact-tools">
                    <button type="button" className="button-ghost small" onClick={() => void edit({ op: "pin", id: f.id, pinned: !f.pinned })} disabled={busy} aria-pressed={f.pinned}>
                      {f.pinned ? t("📌 Pinned") : t("Pin")}
                    </button>
                    <button
                      type="button"
                      className="button-ghost small"
                      onClick={() => {
                        setEditing(f.id);
                        setText(f.text);
                      }}
                      disabled={busy}
                    >
                      {t("Edit")}
                    </button>
                    <button type="button" className="button-ghost small" onClick={() => void edit({ op: "delete", id: f.id })} disabled={busy} aria-label={t("Forget: {text}", { text: f.text })}>
                      {t("Forget")}
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {facts.length > 0 && (
        <p>
          <button
            type="button"
            className="button-ghost"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`${first} forgets everything about you, and the notes on your conversation too. Your messages stay. Go ahead?`))
                void edit({ op: "forget_all" }).then((ok) => ok && window.location.reload());
            }}
          >
            {t("Forget everything")}
          </button>
        </p>
      )}
    </article>
  );
}
