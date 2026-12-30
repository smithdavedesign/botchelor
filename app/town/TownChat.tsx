"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import { NotInStoreApp } from "@/app/StoreApp";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import { queueEvent } from "@/app/engagement";
import type { CrisisResources } from "@/lib/crisis";
import type { CompanionAllowance } from "@/lib/companion-plan";
import type { CompanionThreadView } from "@/lib/companion-shared";
import { okJsonEither } from "@/lib/ok-json";
import type { TownFigure } from "@/lib/town-now";

type Wall = { kind: "sign_up" | "plan" | "age" | "closed"; message: string | null };

type Reply = { view?: CompanionThreadView; allowance?: CompanionAllowance; error?: string; message?: string; thread_id?: string };

/** Where the two of you met (and who you walked as), kept on the conversation; and what opening it in town sends. */
type Met = { place: string; phase: string; as?: string };

type Opening = { character_id: string; met: Met };

/**
 * One opening a person walked up to, shared by an effect that runs twice (React's strict mode in development): two
 * requests at once would each be given a new guest session, and the thread of one isn't readable with the other's.
 */
const opening = new Map<string, Promise<{ ok: boolean; status: number; data: Reply | null }>>();

function openOnce(key: string, body: Opening): Promise<{ ok: boolean; status: number; data: Reply | null }> {
  let run = opening.get(key);

  if (!run) {
    run = fetch("/api/companion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (res) => ({
      ok: res.ok,
      status: res.status,
      // SAFETY: okJsonEither gives the parsed body or null, and /api/companion answers in Reply's shape (every field optional).
      data: (await okJsonEither(res)) as Reply | null,
    }));
    opening.set(key, run);
    const forget = () => setTimeout(() => opening.delete(key), 1500);
    run.then(forget, forget);
  }

  return run;
}

/**
 * What was being typed to each person and not sent yet, for as long as the page is open: the chat also closes for things
 * that aren't goodbye (your figure, from the bar), and the words are in the box when it opens again.
 */
const drafts = new Map<string, string>();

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
  focusBox = false,
  help,
  helpAgain,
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
  /**
   * Beside the map on a wide screen (TownPanel): the message box takes focus once it is there, and again as each message
   * goes, so you can type at once. Not on a phone or a tablet, where focus in a box brings the keyboard up over the
   * conversation.
   */
  focusBox?: boolean;
  /** Who to call or text (lib/crisis.ts), for a thread that was already paused when it opened here. */
  help: CrisisResources;
  /** And for one paused a second time within a day, which says more (lib/crisis.ts CRISIS_RESOURCES_AGAIN). */
  helpAgain: CrisisResources;
  onFirstReply: () => void;
}) {
  const t = useT();
  const [view, setView] = useState<CompanionThreadView | null>(null);
  const [allowance, setAllowance] = useState<CompanionAllowance | null>(null);
  const [wall, setWall] = useState<Wall | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(null);
  // A message that told the character somebody was hurt, and couldn't go in as written: what the refusal says, with who
  // can help (lib/hurt.ts). The thread isn't paused by it: they can say it another way, or close this and go on.
  const [hurt, setHurt] = useState<{ said: string; resources: CrisisResources } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [text, setText] = useState(() => drafts.get(figure.id) ?? "");
  const [sent, setSent] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  // The way back here, from signing up or the 18+ answer, at the time of day it is now: without one the page draws the
  // evening first and walks you up to where they stand then. Opened from the day's story, it comes back to the story.
  const here = `/town/${slug}?find=${encodeURIComponent(figure.id)}&t=${phase}${fromStory ? "&story=1" : ""}`;

  /** What is in the box, kept as a draft until it is sent. */
  function write(words: string) {
    setText(words);

    if (words) drafts.set(figure.id, words);
    else drafts.delete(figure.id);
  }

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
        const met: Met = { place, phase };

        if (walkingAs) met.as = walkingAs;
        const open = await openOnce(`${figure.id}@${place}`, { character_id: figure.id, met });
        const opened = open.data;

        if (gone) return;

        if (!open.ok || typeof opened?.thread_id !== "string") {
          const w = wallOf(open.status, opened);

          if (w) setWall(w);
          else setNote(opened?.message ?? t("That didn't work. Try again in a moment."));

          return;
        }

        const res = await fetch(`/api/companion/${opened.thread_id}`, { cache: "no-store" });
        // SAFETY: okJsonEither gives the parsed body or null, and the thread route answers in Reply's shape (every field optional).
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
  }, [count, wall, crisis, hurt]);

  async function send(words: string) {
    const said = words.trim();

    if (!said || !view || busy) return;
    setBusy(true);
    setNote(null);
    setHurt(null);

    // The button just pressed is about to be switched off (Send) or taken away (a suggestion), and focus would go with
    // it: the next thing typed belongs in the box.
    if (focusBox) box.current?.focus({ preventScroll: true });

    try {
      const res = await fetch(`/api/companion/${view.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send", text: said, town: true }) });
      // SAFETY: okJsonEither gives the parsed body or null, and the thread route answers in Reply's shape (every field optional).
      const data = (await okJsonEither(res)) as Reply | null;
      const resources = crisisFrom(data);

      if (resources) {
        setCrisis(resources);
        // Nobody who comes back and carries on should find these words waiting in the box.
        write("");

        return;
      }

      if (data?.allowance) setAllowance(data.allowance);

      if (data?.view) setView(data.view);

      if (res.ok) {
        // What was sent leaves the box. What was typed after it, while they were thinking, stays.
        const now = drafts.get(figure.id) ?? "";

        if (now.startsWith(words)) write(now.slice(words.length).trimStart());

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
      } else {
        const refused = data?.message ?? t("That didn't work. Try again in a moment.");
        // The same card the chat's own page shows (app/companion/[id]/CompanionChat.tsx): the lines to call or text.
        const helps = crisisFrom(data, "hurt_resources");

        if (helps) setHurt({ said: refused, resources: helps });
        else setNote(refused);
      }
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
  // Who to call or text: from the reply that paused the thread, and again each time a paused one is opened, as on the
  // thread's own page. There is no box then, and this is why.
  const shownHelp = crisis ?? (view?.paused && !view.adults_only ? (view.paused_again ? helpAgain : help) : null);
  const paused = Boolean(view?.paused) || crisis !== null;
  const canSay = Boolean(view) && !wall && !paused;
  // The box arrives with the thread, a moment after the panel. Focus moves to it only from inside the panel (or from
  // nowhere): someone who has gone back to the map to keep walking keeps the keys.
  useEffect(() => {
    const input = box.current;

    if (!focusBox || !canSay || !input) return;
    const at = document.activeElement;

    if (!at || at === document.body || input.closest("dialog")?.contains(at)) input.focus({ preventScroll: true });
  }, [focusBox, canSay]);

  return (
    <div className="town-chat" data-private>
      {/* Who you are talking to: their face, and what they are doing where you found them. */}
      <div className="town-chat-who">
        <Avatar seed={figure.id} name={figure.name} hue={figure.hue} portraitSrc={figure.portrait} size={56} decorative eager />
        <p className="muted small">
          {figure.short} {figure.doing}
        </p>
      </div>
      {/* The site's chat rows (app/globals.css .chat-row, as the Companion page draws them): their bubbles with their face
          beside the last of each run, yours on the other side in the site's colour. */}
      <div className="town-chat-log" role="log" aria-live="polite" aria-label={t("Your conversation with {name}", { name: figure.short })}>
        {busy && !view && <p className="muted small">{t("{name} looks up…", { name: figure.short })}</p>}
        {shown.map((m, i) =>
          m.role === "system" ? (
            <p key={m.id} className="town-chat-system">
              {m.text}
            </p>
          ) : (
            <div key={m.id} className={m.role === "user" ? "chat-row chat-row-b" : "chat-row chat-row-a"}>
              {m.role === "character" &&
                (shown[i + 1]?.role === "character" ? (
                  <span className="town-chat-gap" aria-hidden />
                ) : (
                  <Avatar seed={figure.id} name={figure.name} hue={figure.hue} portraitSrc={figure.portrait} size={32} decorative />
                ))}
              <div className="chat-col">
                <p className={m.role === "user" ? "chat-bubble town-chat-line is-you" : "chat-bubble town-chat-line"}>{m.text}</p>
              </div>
            </div>
          ),
        )}
        {busy && view && (
          <div className="chat-row chat-row-a">
            <Avatar seed={figure.id} name={figure.name} hue={figure.hue} portraitSrc={figure.portrait} size={32} decorative />
            <p className="chat-bubble chat-typing" aria-hidden>
              <span />
              <span />
              <span />
            </p>
            <span className="sr-only">{t("{name} is thinking…", { name: figure.short })}</span>
          </div>
        )}
        <div ref={end} />
      </div>
      {shownHelp && <CrisisNotice resources={shownHelp} />}
      {hurt && <CrisisNotice said={hurt.said} resources={hurt.resources} onClose={() => setHurt(null)} />}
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
          <NotInStoreApp instead={t("That's today's free replies. They come back tomorrow.")}>
            {wall.message ?? t("That's today's free replies.")}{" "}
            <Link href="/companion/plan" data-track="town-plan-open">
              {t("Keep talking with the Companion Plan →")}
            </Link>
          </NotInStoreApp>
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
      {canSay && (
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
              ref={box}
              type="text"
              value={text}
              onChange={(e) => write(e.target.value)}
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
      <p className="town-chat-more">
        {view && (
          <Link className="chip" href={`/companion/${view.id}`} data-track="town-thread-open">
            {t("Open the whole conversation")}
          </Link>
        )}
        <Link className="chip" href={`/step-in?with=${encodeURIComponent(figure.id)}`} data-track="town-ask-out">
          {t("Ask {name} out", { name: figure.short })}
        </Link>
        <Link className="chip" href={`${figure.href}#ratings`} data-track="world-title-vote">
          {t("Give {name} a title", { name: figure.short })}
        </Link>
      </p>
    </div>
  );
}
