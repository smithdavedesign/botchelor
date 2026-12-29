"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import FaceLoop from "@/app/FaceLoop";
// Only the type: lib/companion-preview.ts reads it on the server and the page passes it down.
import type { CompanionPreview } from "@/lib/companion-preview";
import { shortName } from "@/lib/names";

/** The face at the top of the phone, as a contact's is: bigger than a list's. */
export const PHONE_FACE = 88;

/** How long the dots show before a bubble lands: longer for a longer line, within bounds. */
export function typingMs(line: string): number {
  return Math.min(2200, Math.max(900, line.length * 18));
}

/** The pause after a bubble lands before the next dots start. */
export const BEAT_MS = 500;

export type RowState = "said" | "typing" | "waiting";

/** What each bubble shows, with `shown` of them landed and the next one being typed or not (pure). */
export function rowStates(count: number, shown: number, typing: boolean): RowState[] {
  return Array.from({ length: count }, (_, n) => (n < shown ? "said" : n === shown && typing ? "typing" : "waiting"));
}

/**
 * The typing-in of a character's lines (the phone here, and app/companion/IncomingText.tsx): complete at
 * rest, and once its root is half on screen, the lines land one by one after their dots, once. Less motion, or no way
 * to tell when it's on screen: the lines stay as they are.
 */
/** How much of a thread is on screen before it starts typing. */
const START_AT = 0.15;

export function useTypedIn(lines: readonly string[]): { setRoot: (el: HTMLElement | null) => void; states: RowState[]; done: boolean } {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [shown, setShown] = useState(lines.length);
  const [typing, setTyping] = useState(false);
  // The words, not the array: the page's next answer (a pick in the list under the phone) brings the same lines in a new
  // one, and they've been typed already.
  const said = JSON.stringify(lines);
  useEffect(() => {
    if (!root || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timers: number[] = [];
    const typed: string[] = JSON.parse(said);
    // The first line is there from the start, and only the rest type in (2026-12-06 designer's-eye audit: a thread that
    // opened on dots alone sat as an empty box for seconds, on the Companion page and on home's first screen).
    const play = () => {
      setShown(Math.min(1, typed.length));
      let at = BEAT_MS;
      typed.forEach((line, n) => {
        if (n === 0) return;
        timers.push(window.setTimeout(() => setTyping(true), at));
        at += typingMs(line);
        timers.push(
          window.setTimeout(() => {
            setTyping(false);
            setShown(n + 1);
          }, at),
        );
        at += BEAT_MS;
      });
    };
    // Starts once a sliver is on screen (2026-12-06 audit, Dave "do all": at half, a tall card on a phone, its top under the
    // header, sat as an empty box of dots well after it was in view).
    const io = new IntersectionObserver(
      ([e]) => {
        if (e && e.intersectionRatio >= START_AT) {
          io.disconnect();
          play();
        } else {
          setShown(Math.min(1, typed.length));
          setTyping(typed.length > 1);
        }
      },
      { threshold: [0, START_AT] },
    );
    io.observe(root);
    return () => {
      io.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [root, said]);
  return { setRoot, states: rowStates(lines.length, shown, typing), done: shown >= lines.length };
}

/**
 * A phone with one of the house cast typing the first message a conversation opens with (lib/companion-preview.ts; the
 * visual pop audit's leftovers), with the thread's own pieces: the typing dots, the bubble's land (chat-in), the grouped
 * corners. Complete at rest: the server sends every bubble, and someone who asked for less motion, or whose browser
 * can't tell when it's on screen, keeps them. Otherwise it waits off screen with the dots and types each bubble in
 * once, as it comes into view. Every row keeps its bubble's height while it waits, so nothing under the
 * phone moves as the lines land. `children`: the way to answer, under the face, so it's in sight however long the
 * lines are.
 */
export default function CompanionPhone({ preview, children }: { preview: CompanionPreview; children?: ReactNode }) {
  const { id, name, hue, portrait, lines, watch } = preview;
  const t = useT();
  const first = shortName(name);
  const { setRoot, states, done } = useTypedIn(lines);
  return (
    <figure className="companion-phone" ref={setRoot}>
      <div className="companion-phone-screen">
        <div className="companion-phone-who">
          {/* Eager: the page's first face, a blank purple tile for ~2 s when lazy (2026-12-06 audit). */}
          <FaceLoop id={id} radius={PHONE_FACE * 0.28}>
            <Avatar seed={id} name={name} hue={hue ?? 0} house portraitSrc={portrait} size={PHONE_FACE} decorative eager />
          </FaceLoop>
          <strong>{first}</strong>
          <span className="muted small">{t("AI character · on the show")}</span>
        </div>
        {children && <div className="companion-phone-reply">{children}</div>}
        <ol className="companion-phone-thread" aria-label={t("{name}'s first message", { name: first })}>
          {lines.map((line, n) => (
            <li key={n} className={`phone-msg phone-msg-them companion-phone-msg is-${states[n]}${n === 0 ? " starts" : ""}${n === lines.length - 1 ? " ends" : ""}`}>
              <p className="phone-bubble">{line}</p>
              {states[n] === "typing" && (
                <span className="phone-bubble chat-typing" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              )}
            </li>
          ))}
        </ol>
        <p className={`companion-phone-watch small${done ? "" : " is-waiting"}`}>
          <Link href={watch} data-track="companion-phone-watch" data-track-character={id}>
            <span aria-hidden="true">▶</span> {t("Watch the date")}
          </Link>
        </p>
      </div>
      <figcaption className="muted small">
        {t("{name}'s real first message. The house cast open with their last aired date.", { name: first })}
      </figcaption>
    </figure>
  );
}
