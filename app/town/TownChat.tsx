"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useT } from "@/app/I18nProvider";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import { queueEvent } from "@/app/engagement";
import type { CrisisResources } from "@/lib/crisis";
import type { CompanionAllowance } from "@/lib/companion-plan";
import type { CompanionThreadView } from "@/lib/companion-shared";
import { okJsonEither } from "@/lib/ok-json";
import type { TownFigure } from "@/lib/town-now";

type Wall = { kind: "sign_up" | "plan" | "age" | "closed"; message: string | null };
type Reply = { view?: CompanionThreadView; allowance?: CompanionAllowance; error?: string; message?: string; thread_id?: string };

/**
 * One opening a person walked up to, shared by an effect that runs twice (React's strict mode in development): two
 * requests at once would each be given a new guest session, and the thread of one isn't readable with the other's.
 */
const opening = new Map<string, Promise<{ ok: boolean; status: number; data: Reply | null }>>();
function openOnce(key: string, body: unknown): Promise<{ ok: boolean; status: number; data: Reply | null }> {
  let run = opening.get(key);
  if (!run) {
    run = fetch("/api/companion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (res) => ({
      ok: res.ok,
      status: res.status,
      data: (await okJsonEither(res)) as Reply | null,
    }));
    opening.set(key, run);
    const forget = () => setTimeout(() => opening.delete(key), 1500);
    run.then(forget, forget);
  }
  return run;
}

/** How many of the thread's newest messages the panel shows: the rest are one tap away, on the thread's own page. */
const SHOWN = 14;

/**
 * Talking to someone you walked up to (docs/PRDs/walkable-heartsease.md): the Companion chat that already exists, in a
 * panel over the street. The same thread (app/api/companion), opened with where the two of you are standing, so what's
 * said here is there when you text them later and the reverse. Every limit, check and notice is the thread's own: the
 * free replies, the plan, the AI notice, the self-harm protocol's pause. Nothing is decided here.
 */
export default function TownChat({
  figure,
  place,
  phase,
  slug,
  walkingAs,
  fromStory,
  onFirstReply,
}: {
  figure: TownFigure;
  place: string;
  phase: string;
  slug: string;
  /** The visitor's own character they're walking as, when they chose one. */
  walkingAs: string | null;
  /** Opened from the day's story thread: the first suggestion asks for their side of it. */
  fromStory: boolean;
  onFirstReply: () => void;
}) {
  const t = useT();
  const [view, setView] = useState<CompanionThreadView | null>(null);
  const [allowance, setAllowance] = useState<CompanionAllowance | null>(null);
  const [wall, setWall] = useState<Wall | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const here = `/town/${slug}?find=${encodeURIComponent(figure.id)}`;

  /** A refusal as the wall it is: an account, the plan, the 18+ answer. Null for anything else. */
  function wallOf(status: number, data: Reply | null): Wall | null {
    const message = typeof data?.message === "string" ? data.message : null;
    if (data?.error === "age_gate") return { kind: "age", message };
    if (status === 401 || data?.error === "guest_used_up" || data?.error === "sign_in") return { kind: "sign_up", message };
    if (status === 402) return { kind: "plan", message };
    if (status === 403 && data?.error === "adults_only") return { kind: "closed", message };
    return null;
  }

  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const open = await openOnce(`${figure.id}@${place}`, { character_id: figure.id, met: { place, phase, ...(walkingAs ? { as: walkingAs } : {}) } });
        const opened = open.data;
        if (gone) return;
        if (!open.ok || typeof opened?.thread_id !== "string") {
          const w = wallOf(open.status, opened);
          if (w) setWall(w);
          else setNote(opened?.message ?? t("That didn't work. Try again in a moment."));
          return;
        }
        const res = await fetch(`/api/companion/${opened.thread_id}`, { cache: "no-store" });
        const data = (await okJsonEither(res)) as Reply | null;
        if (gone) return;
        if (data?.view) setView(data.view);
        if (data?.allowance) setAllowance(data.allowance);
        if (!data?.view) setNote(data?.message ?? t("That didn't work. Try again in a moment."));
      } catch {
        if (!gone) setNote(t("Network error. Try again."));
      } finally {
        if (!gone) setBusy(false);
      }
    })();
    return () => {
      gone = true;
    };
    // Opened once for the person walked up to: the panel is mounted afresh for each one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [figure.id]);

  const count = view?.messages.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [count, wall, crisis]);

  async function send(words: string) {
    const said = words.trim();
    if (!said || !view || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/companion/${view.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send", text: said, town: true }) });
      const data = (await okJsonEither(res)) as Reply | null;
      const help = crisisFrom(data);
      if (help) {
        setCrisis(help);
        return;
      }
      if (data?.allowance) setAllowance(data.allowance);
      if (data?.view) setView(data.view);
      if (res.ok) {
        setText("");
        if (!sent) {
          setSent(true);
          queueEvent("town_first_reply", { street: slug, character_id: figure.id });
          onFirstReply();
        }
        return;
      }
      const w = wallOf(res.status, data);
      if (w) {
        setWall(w);
        if (w.kind === "plan") queueEvent("town_plan_offer", { street: slug, character_id: figure.id, why: "replies" });
      } else setNote(data?.message ?? t("That didn't work. Try again in a moment."));
    } catch {
      setNote(t("Network error. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const suggestions = [
    fromStory ? t("So what really happened? The paper left something out.") : t("What's going on with you today?"),
    t("Who else around here should I talk to?"),
    t("What's this place like?"),
  ];
  const shown = view ? view.messages.slice(-SHOWN) : [];
  const paused = Boolean(view?.paused) || crisis !== null;

  return (
    <div className="town-chat" data-private>
      <p className="town-chat-who muted small">
        {figure.short} {figure.doing}
      </p>
      <div className="town-chat-log" role="log" aria-live="polite" aria-label={t("Your conversation with {name}", { name: figure.short })}>
        {busy && !view && <p className="muted small">{t("{name} looks up…", { name: figure.short })}</p>}
        {shown.map((m) =>
          m.role === "system" ? (
            <p key={m.id} className="town-chat-system muted small">
              {m.text}
            </p>
          ) : (
            <p key={m.id} className={m.role === "user" ? "town-chat-line is-you" : "town-chat-line"}>
              {m.text}
            </p>
          ),
        )}
        {busy && view && <p className="muted small">{t("{name} is thinking…", { name: figure.short })}</p>}
        <div ref={end} />
      </div>
      {crisis && <CrisisNotice resources={crisis} />}
      {wall?.kind === "sign_up" && (
        <p className="notice small town-chat-wall">
          {wall.message ?? t("Add your email to keep talking to {name}.", { name: figure.short })}{" "}
          <Link href={`/account?next=${encodeURIComponent(here)}`} data-track="town-guest-signup">
            {t("Make a free account →")}
          </Link>
        </p>
      )}
      {wall?.kind === "plan" && (
        <p className="notice small town-chat-wall">
          {wall.message ?? t("That's today's free replies.")}{" "}
          <Link href="/companion/plan" data-track="town-plan-open">
            {t("Keep talking with the Companion Plan →")}
          </Link>
        </p>
      )}
      {wall?.kind === "age" && (
        <p className="notice small town-chat-wall">
          {t("Botchelor is 18+. Confirm your age to talk to {name}.", { name: figure.short })}{" "}
          <Link href={`/gate?from=${encodeURIComponent(here)}`} data-track="town-age-gate">
            {t("Confirm your age →")}
          </Link>
        </p>
      )}
      {wall?.kind === "closed" && <p className="notice small town-chat-wall">{wall.message}</p>}
      {note && <p className="error small">{note}</p>}
      {view && !wall && !paused && (
        <>
          {!sent && (
            <div className="town-chat-ideas">
              {suggestions.map((s) => (
                <button key={s} type="button" className="chip" disabled={busy} onClick={() => void send(s)} data-track="town-suggested-reply">
                  {s}
                </button>
              ))}
            </div>
          )}
          <form
            className="town-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={600}
              placeholder={t("Say something to {name}", { name: figure.short })}
              aria-label={t("Say something to {name}", { name: figure.short })}
              autoComplete="off"
            />
            <button type="submit" className="button" disabled={busy || !text.trim()}>
              {t("Send")}
            </button>
          </form>
          {allowance && allowance.left !== null && (
            <p className="muted small">{t("{n} free replies left today", { n: allowance.left })}</p>
          )}
        </>
      )}
      <p className="town-chat-more small">
        {view && (
          <>
            <Link href={`/companion/${view.id}`} data-track="town-thread-open">
              {t("Open the whole conversation")}
            </Link>
            {" · "}
          </>
        )}
        <Link href={`/step-in?with=${encodeURIComponent(figure.id)}`} data-track="town-ask-out">
          {t("Ask {name} out", { name: figure.short })}
        </Link>
        {" · "}
        <Link href={`${figure.href}#ratings`} data-track="world-title-vote">
          {t("Give {name} a title", { name: figure.short })}
        </Link>
      </p>
    </div>
  );
}
