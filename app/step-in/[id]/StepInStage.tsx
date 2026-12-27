"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ChatThread from "@/app/ChatThread";
import { crisisFrom } from "@/app/CrisisNotice";
import Scene from "@/app/Scene";
import CrisisPause from "@/app/stage/CrisisPause";
import { queueEvent } from "@/app/engagement";
import type { Turn } from "@/lib/conversation";
import type { CrisisResources } from "@/lib/crisis";
import { TURN_DIALOGUE_MAX } from "@/lib/rules";
import { stepInShareText, type StepInView } from "@/lib/step-in-shared";
import { useT } from "@/app/I18nProvider";
import { NotInStoreApp } from "@/app/StoreApp";
import { fillNodes } from "@/app/fillNodes";

type Reply = { view?: StepInView; refused?: string; message?: string };

const asTurns = (v: StepInView): Turn[] => v.lines.map((l) => ({ ...l, interest: 0.5 }));

/**
 * The live stage of a step-in date (lib/step-in.ts): the venue and the two faces, the conversation as a thread, and your
 * line to type. The cast member's AI disclosure is on the stage all the time, in the thread at the start and every few
 * lines, and again when you come back after a while. The show answers each line as it comes; the end is the reveal.
 */
export default function StepInStage({ initial, initialCrisis, guest = false }: { initial: StepInView; initialCrisis: CrisisResources | null; guest?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [draft, setDraft] = useState("");
  const [seeAgain, setSeeAgain] = useState<boolean | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [crisis, setCrisis] = useState<CrisisResources | null>(initialCrisis);
  const [welcomeBack, setWelcomeBack] = useState(initial.disclosure.again);
  const [shared, setShared] = useState<string | null>(null);
  const finishedHere = useRef(false);
  const first = view.them.name.split(/\s+/)[0];

  const post = useCallback(async (body: Record<string, unknown>): Promise<Reply | null> => {
    const res = await fetch(`/api/step-in/${view.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => null)) as (Reply & Record<string, unknown>) | null;
    const help = crisisFrom(data);
    if (help) setCrisis(help);
    if (data?.view) {
      if (data.view.state === "done" && view.state !== "done" && !finishedHere.current) {
        finishedHere.current = true;
        queueEvent("step_in_finished", { lines: data.view.lines.length });
      }
      setView(data.view);
    }
    if (!res.ok) setNote(data?.message ? t(data.message) : t("That didn't work. Try again in a moment."));
    return data;
  }, [view.id, view.state, t]);

  // The show's move when it's due (their opening line, or the recap): once on arrival, and after a pause is lifted. Only
  // when the state changes into one the show owes: `busy` is read, not watched (this sets it).
  const isBusy = useEffectEvent(() => busy);
  const advance = useEffectEvent(() => post({ action: "advance" }));
  useEffect(() => {
    if (view.paused || crisis || isBusy()) return;
    if (view.state !== "their_line" && view.state !== "finishing") return;
    let gone = false;
    setBusy(true);
    advance()
      // The show couldn't play its side (the date has had too many tries): said, not left as "thinking…".
      .then((data) => {
        if (!gone && data?.refused) setNote(data.refused);
      })
      .finally(() => {
        if (!gone) setBusy(false);
      });
    return () => {
      gone = true;
    };
  }, [view.state, view.paused, crisis]);

  const shown = useMemo(() => {
    const turns = asTurns(view);
    return pending ? [...turns, { side: "a" as const, act: turns.at(-1)?.act ?? 0, dialogue: pending, action: "", emotion: "", interest: 0.5 }] : turns;
  }, [view, pending]);

  // The disclosure in the thread: before the first line and every few lines after.
  const dividers = useMemo(() => {
    const out: { at: number; text: string; icon: string }[] = [{ at: 0, text: view.disclosure.text, icon: "🤖" }];
    for (let at = view.disclosure.every; at < shown.length; at += view.disclosure.every) out.push({ at, text: view.disclosure.text, icon: "🤖" });
    return out;
  }, [view.disclosure, shown.length]);

  async function say(e?: React.FormEvent) {
    e?.preventDefault();
    const line = draft.trim();
    if (!line || busy) return;
    setBusy(true);
    setNote(null);
    setPending(line);
    setDraft("");
    try {
      const data = await post({ action: "line", dialogue: line, ...(view.last_line && seeAgain !== null ? { see_again: seeAgain } : {}) });
      if (data?.refused || !data?.view) {
        setDraft(line);
        if (data?.refused) setNote(data.refused);
      } else if (data.view.state === "finishing" && !data.view.paused) {
        // The date's last line is on screen; the show writes it up (the verdict, the recap) on its own ask, still busy so
        // the ask on arrival below doesn't send a second one.
        setPending(null);
        const after = await post({ action: "advance" });
        if (after?.refused) setNote(after.refused);
      }
    } catch {
      setDraft(line);
      setNote(t("That didn't send. Try again in a moment."));
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  async function carryOn() {
    setCrisis(null);
    setBusy(true);
    try {
      await post({ action: "continue" });
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    if (!window.confirm(`Leave the date with ${first}? It won't air, and it can't be picked up again.`)) return;
    setBusy(true);
    await fetch(`/api/step-in/${view.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "leave" }) }).catch(() => null);
    router.push("/characters?tab=cast");
  }

  // The coach's notes (lib/step-in-coach.ts): asked for, never automatic. A refusal's sentence shows as the note.
  async function askCoach() {
    setBusy(true);
    setNote(null);
    try {
      await post({ action: "coach" });
    } catch {
      setNote(t("That didn't work. Try again in a moment."));
    } finally {
      setBusy(false);
    }
  }

  async function air() {
    setBusy(true);
    try {
      const data = await post({ action: "air" });
      if (data?.view?.visibility === "public") queueEvent("step_in_aired", {});
    } finally {
      setBusy(false);
    }
  }

  // The verdict, shared (lib/step-in-share.ts): one sentence and a signed link, through the phone's share sheet when
  // there is one, else onto the clipboard. It names the cast member and how it ended, never their own lines.
  async function share() {
    if (!view.ending?.share_path) return;
    const url = new URL(view.ending.share_path, window.location.origin).toString();
    const text = stepInShareText(first, view.ending.family, url);
    try {
      if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShared("Copied. Paste it anywhere.");
    } catch (err) {
      // A dismissed share sheet is not a failure; a blocked clipboard opens the link to copy from the address bar.
      if (err instanceof DOMException && err.name === "AbortError") return;
      setShared("Couldn't copy here: the link opened in a new tab.");
      window.open(url, "_blank", "noopener");
    }
  }

  const typing = busy && (pending !== null || view.state === "their_line") ? "b" : null;
  const done = view.state === "done";
  const paused = view.paused || crisis !== null;

  return (
    <article className="stepin" data-track-area="step-in-date">
      <header className="stepin-hud">
        <div className="stepin-id">
          <strong>
            {view.you.name} <span className="vs">×</span> {view.them.name}
          </strong>
          <span className="chip stepin-live">{done ? t("Wrapped") : t("Live")}</span>
          <span className="chip stepin-ai" title={view.disclosure.text}>
            {fillNodes(t("🤖 {first} is AI"), { first })}
          </span>
        </div>
        <div className="stepin-tools">
          {!done && (
            <span className="muted small">
              {fillNodes(t("Line {line} of {of}"), { line: view.line, of: view.of })}
            </span>
          )}
          {!done && (
            <button type="button" className="button-ghost small" onClick={leave} disabled={busy && !paused}>
              {t("Leave")}
            </button>
          )}
        </div>
      </header>

      <div className="stepin-stage">
        <Scene
          characters={[view.you, view.them]}
          venue={view.venue}
          // The lines are in the thread below; the stage keeps the faces, the place and the act.
          lineA={null}
          lineB={null}
          actLabel={view.act}
        />
      </div>

      {(welcomeBack || view.lines.length === 0) && !done && (
        <p className="stepin-disclosure" role="note">
          {fillNodes((welcomeBack ? t("🤖 Welcome back. {b} {first} answers on the show's AI model, as their character.{x2}") : t("🤖 {b} {first} answers on the show's AI model, as their character.{x2}")), { b: <strong>{view.disclosure.text}</strong>, first, x2: welcomeBack && (
            <>
              {" "}
              <button type="button" className="linklike" onClick={() => setWelcomeBack(false)}>
                {t("Got it")}
              </button>
            </>
          ) })}
        </p>
      )}

      <div className="stepin-convo">
        <ChatThread characters={[view.you, view.them]} turns={shown} typing={typing} tone="dark" follow dividers={dividers} empty={t("{first} speaks first, or you do: it's the show's call.", { first })} />
      </div>

      {crisis && (
        <CrisisPause
          className="stepin-pause"
          resources={crisis}
          paused="The date is paused. Nothing more is said in character until you choose."
          carryOn={{ label: t("Carry on with the date"), onClick: () => void carryOn() }}
          leave={
            <button type="button" className="button-ghost" onClick={leave} disabled={busy}>
              {t("Leave the date")}
            </button>
          }
          busy={busy}
        />
      )}

      {!done && !crisis && view.tip && (
        <p className="stepin-tip" role="note">
          {fillNodes(t("📋 The coach, after last time: {tip}"), { tip: <em>{view.tip}</em> })}
        </p>
      )}

      {!done && !crisis && (
        <form className="stepin-composer" onSubmit={say}>
          {view.last_line && (
            <fieldset className="stepin-wish">
              <legend>{fillNodes(t("Your last line. Would you see {first} again? (Private: it can tip how this ends, and {first2} only learns it if you both answer the same and that changes the ending.)"), { first, first2: first })}</legend>
              {[
                { v: true, l: "Yes" },
                { v: false, l: "No" },
              ].map((o) => (
                <label key={o.l} className={`stepin-as-option${seeAgain === o.v ? " on" : ""}`}>
                  <input type="radio" name="see-again" checked={seeAgain === o.v} onChange={() => setSeeAgain(o.v)} />
                  <span>{o.l}</span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="sr-only" htmlFor="stepin-line">
            {t("Your line")}
          </label>
          <textarea
            id="stepin-line"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void say();
              }
            }}
            maxLength={TURN_DIALOGUE_MAX}
            rows={2}
            placeholder={view.state === "your_line" ? t("Say something to {first}…", { first }) : view.state === "finishing" ? t("That's the date. The show is writing it up…") : t("{first} is thinking…", { first })}
            disabled={view.state !== "your_line" || busy || paused}
          />
          <div className="stepin-send">
            <span className="muted small">
              {draft.length}/{TURN_DIALOGUE_MAX}
            </span>
            <button type="submit" className="button" disabled={view.state !== "your_line" || busy || paused || !draft.trim()} data-track="step-in-line">
              {t("Say it")}
            </button>
          </div>
          {note && (
            <p className="stepin-note" role="status">
              {note}
            </p>
          )}
        </form>
      )}

      {done && view.ending && (
        <section className="stepin-verdict" aria-labelledby="stepin-ending">
          <p className="kicker">{t("That's how it ended")}</p>
          <h2 id="stepin-ending" className="ending">
            {view.ending.label}
          </h2>
          {view.ending.kind && <p className="chip">{view.ending.kind}</p>}
          {view.ending.why && <p className="stepin-why">{view.ending.why}</p>}
          {view.ending.best_line && <blockquote className="stepin-best">“{view.ending.best_line}”</blockquote>}
          {view.ending.card && (
            <div className="stepin-card" data-coach={view.ending.card.coach ? "ready" : view.ending.card.ask}>
              <h3 className="kicker">{t("Your scorecard")}</h3>
              {view.ending.card.see_again && view.ending.card.won_over && (
                <dl className="stepin-card-answers">
                  <div>
                    <dt>{fillNodes(t("Would {first} see you again?"), { first })}</dt>
                    <dd data-answer={view.ending.card.see_again}>{{ yes: t("Yes"), maybe: t("Maybe"), no: t("No") }[view.ending.card.see_again]}</dd>
                  </div>
                  <div>
                    <dt>{fillNodes(t("Did you win {first} over?"), { first })}</dt>
                    <dd data-answer={view.ending.card.won_over}>{{ yes: t("Yes"), partly: t("Partly"), no: t("No") }[view.ending.card.won_over]}</dd>
                  </div>
                </dl>
              )}
              {view.ending.card.coach ? (
                <dl className="stepin-card-notes">
                  <div>
                    <dt>{t("What landed")}</dt>
                    <dd>{view.ending.card.coach.landed}</dd>
                  </div>
                  <div>
                    <dt>{t("What fell flat")}</dt>
                    <dd>{view.ending.card.coach.flat}</dd>
                  </div>
                  <div>
                    <dt>{t("Try next time")}</dt>
                    <dd>{view.ending.card.coach.try_next}</dd>
                  </div>
                </dl>
              ) : view.ending.card.ask === "free" ? (
                <p className="cta-row">
                  <button type="button" className="button secondary" onClick={() => void askCoach()} disabled={busy} data-track="step-in-coach">
                    {busy ? t("The coach is reading it back…") : t("Ask the coach how you played")}
                  </button>
                  <span className="small">{t("Three notes: what landed, what fell flat, and one thing to try next time.")}</span>
                </p>
              ) : view.ending.card.ask === "plan" ? (
                <NotInStoreApp>
                  <p className="small">
                    {fillNodes(t("Your free coach's notes are used. {link}, after every date."), { link: <Link href="/pricing" data-track="step-in-coach-plan">
                      {t("They come with the Companion Plan")}
                    </Link> })}
                  </p>
                </NotInStoreApp>
              ) : null}
              {note && (
                <p className="small" role="status">
                  {note}
                </p>
              )}
              {!view.season && (
                <p className="small">
                  <Link href={`/step-in?with=${encodeURIComponent(view.them.id)}`} data-track="step-in-redo">
                    {fillNodes(t("Play it again with {first}"), { first })}
                  </Link>
                </p>
              )}
            </div>
          )}
          {view.season ? (
            <>
              <p className="small">{t("It's part of your season, so it stays private: only you can see it.")}</p>
              <p className="cta-row">
                <Link className="button" href="/your-season" data-track="your-season-back">
                  🌹 {t("Back to your season")}
                </Link>
                <Link href={view.episode_path}>{t("Read it")}</Link>
              </p>
            </>
          ) : view.visibility === "private" ? (
            <>
              <p className="small">{t("It's private: only you can see it. Air it and it becomes an episode anyone can watch (and predict, before it airs).")}</p>
              <p className="cta-row">
                <button type="button" className="button" onClick={air} disabled={busy} data-track="step-in-air">
                  {t("Air it")}
                </button>
                <Link href={view.episode_path}>{t("Keep it private and read it")}</Link>
              </p>
            </>
          ) : (
            <p className="cta-row">
              <span className="small">{t("It's on the air: it airs on its own in a few minutes.")}</span> <Link href={view.episode_path}>{t("See the episode")}</Link>
            </p>
          )}
          {view.ending.share_path && (
            <p className="cta-row stepin-share">
              <button type="button" className="button secondary" onClick={() => void share()} data-track="step-in-share" data-share="step-in-share" data-track-ending={view.ending.family}>
                {t("Share how it went")}
              </button>
              {shared && (
                <span className="small" role="status">
                  {shared}
                </span>
              )}
            </p>
          )}
          {/* The way on. Someone who came as themselves has no character yet to send back: the builder makes one whose
              first date is with this cast member (/create?meet=). A guest's dates are few, so an account is said too. */}
          <p className="small stepin-next">
            {view.you.persona ? (
              <>
                {fillNodes(t("Want {first} to remember someone? {link}."), { first, link: <Link href={`/create?meet=${encodeURIComponent(view.them.id)}`} data-track="step-in-make" data-track-from="verdict">
                  {fillNodes(t("Make a character and send them on a date with {first}"), { first })}
                </Link> })}
              </>
            ) : (
              <>
                {fillNodes(t("{link}: send {x} on a date the show films."), { link: <Link href={`/characters/${encodeURIComponent(view.them.id)}`} data-track="step-in-profile" data-track-from="verdict">
                  {fillNodes(t("Back to {first}'s page"), { first })}
                </Link>, x: view.you.name.split(/\s+/)[0] })}
              </>
            )}
            {guest && (
              <>
                {fillNodes(t("{link} gets you a step-in date every day."), { link: <Link href={`/account?next=${encodeURIComponent(`/step-in?with=${view.them.id}`)}`} data-track="step-in-signup" data-track-from="verdict">
                  {t("A free account")}
                </Link> })}
              </>
            )}
          </p>
        </section>
      )}
    </article>
  );
}
