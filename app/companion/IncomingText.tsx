"use client";

import type { ReactNode } from "react";
import Avatar from "@/app/Avatar";
import { useT } from "@/app/I18nProvider";
import { useTypedIn } from "./CompanionPhone";
import { shortName } from "@/lib/names";

/**
 * A text arriving from one of the cast (the 2026-11-28 showcase pass): their face, their name, the dots, then their
 * lines landing one by one, and the one way to answer under them (`children`: a TalkButton, or a sign-in link). It's
 * the Companion product shown as what it is, a character who texts you first, wherever the page meets someone who
 * could answer: home's first screen beside the clip, the end of a date, a character's own hello.
 *
 * Complete at rest (the server sends every line, so a crawler and someone who asked for less motion read them all);
 * otherwise each line types in once, as it comes on screen (app/companion/CompanionPhone.tsx useTypedIn). Each
 * row keeps its bubble's height while it waits, so nothing below moves.
 */
export default function IncomingText({
  id,
  name,
  hue,
  portrait,
  lines,
  meta,
  face = 44,
  className = "",
  children,
}: {
  id: string;
  name: string;
  hue: number | null;
  portrait: string | null;
  /** Their words, in order: each its own bubble. */
  lines: readonly string[];
  /** The small line under the name: "AI character · now" unless the page says otherwise. */
  meta?: string;
  /** The face's size in px. */
  face?: number;
  className?: string;
  /** The way to answer. */
  children?: ReactNode;
}) {
  const t = useT();
  const first = shortName(name);
  const { setRoot, states, done } = useTypedIn(lines);
  return (
    <div className={`incoming-text${className ? ` ${className}` : ""}`} ref={setRoot}>
      <div className="incoming-text-face" aria-hidden="true">
        <Avatar seed={id} name={name} hue={hue ?? 0} house portraitSrc={portrait} size={face} decorative />
        <span className="incoming-text-dot" />
      </div>
      <div className="incoming-text-body">
        <p className="incoming-text-who">
          <strong>{first}</strong>
          <span className="incoming-text-meta">{meta ?? t("AI character · now")}</span>
        </p>
        <ol className="incoming-text-thread" aria-label={t("{name}'s first message", { name: first })}>
          {lines.map((line, n) => (
            <li key={n} className={`phone-msg phone-msg-them incoming-text-msg is-${states[n]}${n === 0 ? " starts" : ""}${n === lines.length - 1 ? " ends" : ""}`}>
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
        {children && <div className={`incoming-text-reply${done ? "" : " is-waiting"}`}>{children}</div>}
      </div>
    </div>
  );
}
