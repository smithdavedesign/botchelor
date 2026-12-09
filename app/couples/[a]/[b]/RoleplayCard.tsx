"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import When from "@/app/When";
import { requestJson } from "@/app/request";
import type { Stage } from "@/lib/relationship-stages";
import RoleplayPicker, { choiceReady, roleplayFields, type RoleplayChoice } from "@/app/RoleplayPicker";
import type { RoleplayView } from "@/lib/date-roleplays";
import { shortName } from "@/lib/names";
import { ROLEPLAY_NOTE_MAX } from "@/lib/roleplays";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";


/**
 * A roleplay for the couple's next date (lib/date-roleplays.ts), as one of its owners sees it: choose one, or answer the
 * other creator's (agree, suggest another, or not this time), and call off an agreed one. With a house character, a
 * house-run bot's or two of your own (`auto`), a choice is agreed as it's made.
 */
export default function RoleplayCard({
  pair,
  me,
  them,
  auto,
  initial,
  signedIn,
  stage = null,
}: {
  pair: [string, string];
  me: { id: string; name: string };
  them: { id: string; name: string };
  auto: boolean;
  initial: RoleplayView | null;
  signedIn: boolean;
  /** Where the two stand, as this viewer may see it: the picker's "For these two" shelf (lib/tags.ts SETUPS_FOR_STAGE). */
  stage?: Stage | null;
}) {
  const t = useT();
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [mode, setMode] = useState<"idle" | "pick" | "counter">("idle");
  const [choice, setChoice] = useState<RoleplayChoice | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const mine = shortName(me.name);
  const theirs = shortName(them.name);
  const route = `/api/couples/${pair[0]}/${pair[1]}/roleplay`;

  async function send(method: "POST" | "PATCH", body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    const res = await requestJson(route, { character_id: me.id, ...body }, method).catch(() => null);
    setBusy(false);
    if (!res) return setMessage({ text: t("Network error. Try again."), error: true });
    if (!res.ok) return setMessage({ text: res.message, error: true });
    setView((res.data.roleplay as RoleplayView | null) ?? null);
    setMode("idle");
    setChoice(null);
    setNote("");
    setMessage({ text: done });
    router.refresh();
  }
  const extra = () => ({ ...roleplayFields(choice, "terms"), ...(note.trim() && !auto ? { note: note.trim() } : {}) });
  const propose = () => send("POST", extra(), auto ? "Agreed: it plays on their next date." : `Sent to ${theirs}'s creator.`);
  const answer = (a: "agree" | "decline" | "withdraw" | "counter", done: string) => send("PATCH", { answer: a, ...(view ? { proposal_id: view.id } : {}), ...(a === "counter" ? extra() : {}) }, done);

  /** Their terms as a starting point for a counter, from this side: the roles swapped is a counter too. */
  function startCounter() {
    if (!view) return;
    const myRole = view.terms.roles && view.terms.first !== me.id ? 1 : 0;
    setChoice(
      view.terms.id === "custom"
        ? { custom: { title: view.terms.title, premise: view.terms.premise, ...(view.terms.roles ? { roles: [...view.terms.roles] as [string, string] } : {}) }, my_role: myRole }
        : { roleplay_id: view.terms.id, my_role: myRole },
    );
    setMode("counter");
  }

  const picking = mode === "pick" || mode === "counter";
  // Folded (2026-10-31 UX audit, C2): it's optional, so the page shows a line saying where it stands, and opens it only
  // when the other creator is waiting on this one (or the page was opened at #roleplay).
  const [startOpen] = useState(() => Boolean(initial?.status === "pending" && initial.your_move));
  const fold = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // A notification links here (lib/date-roleplays.ts): open the fold it points at.
    const reveal = () => {
      if (window.location.hash === "#roleplay" && fold.current) fold.current.open = true;
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  const status = !view
    ? "None yet"
    : view.status === "agreed"
      ? `${view.terms.icon} ${view.terms.title}`
      : view.your_move
        ? `💌 Your move: ${view.terms.title}`
        : `Waiting on ${theirs}'s creator`;
  return (
    <details ref={fold} className="card ux-fold roleplay-card" id="roleplay" open={startOpen || undefined}>
      <summary>
        <h2 id="roleplay-title">{t("🎭 A roleplay")}</h2>
        <span className="muted small fold-status">{status}</span>
      </summary>

      {!view && !picking && (
        <>
          <p className="muted">
            {fillNodes((auto ? t("Pick one and {mine} and {theirs} play it on their next date. It's a game the two of them share for the evening; the show still decides how it ends.") : t("Suggest one to {theirs}'s creator: if they agree, {mine} and {theirs2} play it on their next date. It's a game the two of them share for the evening; the show still decides how it ends.")), { mine, theirs, theirs2: theirs })}
          </p>
          <p>
            <button type="button" className="secondary" onClick={() => setMode("pick")}>
              {t("Choose a roleplay")}
            </button>
          </p>
        </>
      )}

      {view && !picking && (
        <div className="roleplay-current">
          {view.status === "agreed" && (
            <p className="notice">
              {fillNodes((view.auto ? t("{icon} {b} plays on their next date.") : t("{icon} {b} plays on their next date: both creators agreed.")), { icon: view.terms.icon, b: <strong>{view.terms.title}</strong> })}
            </p>
          )}
          {view.status === "pending" && view.your_move && (
            <p>
              💌{" "}
              <strong>
                {fillNodes((view.round > 1 ? t("{shortName}'s creator suggests another roleplay: {icon} {title}") : t("{shortName}'s creator suggests a roleplay: {icon} {title}")), { shortName: shortName(view.proposed_by.name), icon: view.terms.icon, title: view.terms.title })}
              </strong>
            </p>
          )}
          {view.status === "pending" && view.from_you && (
            <p>
              {fillNodes(t("You suggested {icon} {b}. Waiting for {theirs}'s creator to agree, suggest another or pass (until {when})."), { icon: view.terms.icon, b: <strong>{view.terms.title}</strong>, theirs, when: <When iso={view.lapses_at} style="date" /> })}
            </p>
          )}
          <p className="roleplay-premise">{view.premise}</p>
          {view.roles_line && <p className="muted small">{view.roles_line}.</p>}
          {view.note && (
            <p className="small">
              {view.from_you ? t("Your note") : t("Their note")}: “{view.note}”
            </p>
          )}
          {view.earlier.length > 0 && (
            <details className="small">
              <summary>{fillNodes((view.earlier.length === 1 ? t("How they got here (one round before)") : t("How they got here ({length} rounds before)")), { length: view.earlier.length })}</summary>
              <ol className="list">
                {view.earlier.map((e, i) => (
                  <li key={i}>
                    {fillNodes(t("{by}'s side suggested “{title}”{x}"), { by: e.by, title: e.title, x: e.note ? `: “${e.note}”` : "" })}
                  </li>
                ))}
              </ol>
            </details>
          )}

          {view.status === "agreed" && (
            <p className="muted small">
              {view.playing_now ? (
                <>
                  {fillNodes(t("They're playing it now. {link}"), { link: <Link href={`/episodes/${view.playing_now}`}>{t("Watch their date")}</Link> })}
                </>
              ) : (
                <>{fillNodes(t("Book their next date and they'll play it. Unused, it lapses {when}."), { when: <When iso={view.lapses_at} style="date" /> })}</>
              )}
            </p>
          )}

          <p className="action-hint">
            {view.status === "pending" && view.your_move && (
              <>
                <button type="button" className="primary" disabled={busy} onClick={() => void answer("agree", "Agreed: it plays on their next date.")}>
                  {t("Agree")}
                </button>{" "}
                {view.rounds_left > 0 && (
                  <>
                    <button type="button" className="secondary" disabled={busy} onClick={startCounter}>
                      {t("Suggest another")}
                    </button>{" "}
                  </>
                )}
                <button type="button" className="button-ghost" disabled={busy} onClick={() => void answer("decline", "Passed: their next date plays without one.")}>
                  {t("Not this time")}
                </button>
              </>
            )}
            {view.status === "pending" && view.from_you && (
              <button type="button" className="link-button" disabled={busy} onClick={() => void answer("withdraw", "Taken back.")}>
                {t("Take it back")}
              </button>
            )}
            {view.status === "agreed" && !view.playing_now && (
              <>
                {auto && (
                  <>
                    <button type="button" className="link-button" disabled={busy} onClick={() => setMode("pick")}>
                      {t("Choose another")}
                    </button>
                    {" · "}
                  </>
                )}
                <button type="button" className="link-button" disabled={busy} onClick={() => void answer("withdraw", "Called off: their next date plays without one.")}>
                  {t("Call it off")}
                </button>
              </>
            )}
          </p>
          {view.status === "pending" && view.your_move && <p className="muted small">{fillNodes(t("Round {round} of {x}."), { round: view.round, x: view.round + view.rounds_left })}</p>}
        </div>
      )}

      {picking && (
        <>
          <RoleplayPicker me={me.name} them={them.name} value={choice} onChange={setChoice} signedIn={signedIn} stage={stage} />
          {!auto && (
            <label className="roleplay-note">
              {t("A line to {theirs}'s creator", { theirs })}{" "}<span className="muted small">{t("(optional)")}</span>
              <input type="text" maxLength={ROLEPLAY_NOTE_MAX} value={note} placeholder={t("I think they'd love this one")} onChange={(e) => setNote(e.target.value)} />
            </label>
          )}
          <p className="action-hint">
            <button
              type="button"
              className="primary"
              disabled={busy || !choiceReady(choice)}
              onClick={() => void (mode === "counter" ? answer("counter", `Sent to ${theirs}'s creator instead.`) : propose())}
            >
              {busy ? t("Sending…") : auto ? t("Play this on their next date") : mode === "counter" ? t("Suggest this instead") : t("Suggest it to {theirs}'s creator", { theirs })}
            </button>{" "}
            <button type="button" className="button-ghost" disabled={busy} onClick={() => (setMode("idle"), setChoice(null))}>
              {t("Cancel")}
            </button>
          </p>
        </>
      )}

      {message && (
        <p className={message.error ? "error" : "muted"} role="status">
          {message.text}
        </p>
      )}
    </details>
  );
}
