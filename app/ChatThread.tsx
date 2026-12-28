"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import Avatar from "./Avatar";
import { useLineVotes, type LineFeedbackRef } from "./useLineVotes";
import { DATE_ACTS } from "@/lib/rules";
import type { Turn } from "@/lib/conversation";
import type { CharacterRef } from "@/lib/game";
import { shortName } from "@/lib/names";
import { venuePhrase } from "@/lib/venues";
import { faceForTurn } from "@/lib/show-shots-shared";
import { useT } from "@/app/I18nProvider";

export type { LineFeedbackRef } from "./useLineVotes";

type Props = {
  characters: [CharacterRef, CharacterRef];
  turns: Turn[];
  /** Show a "typing…" bubble for this side (the next speaker), or null. */
  typing?: "a" | "b" | null;
  /** The producer's act-2 situation, shown as a system note when the challenge starts. */
  challenge?: string | null;
  /** "dark" inside the theater, "light" on a page card. */
  tone?: "dark" | "light";
  /** Keep the newest line in view as lines arrive (a scrolling dock), unless the reader scrolled up. */
  follow?: boolean;
  /** Show each line's action · emotion caption. */
  meta?: boolean;
  /** Shown when nothing has been said yet. */
  empty?: string | null;
  /**
   * 👍/👎 on every line, saved for the viewer (lib/line-feedback.ts), only when the page says what the lines are: a date
   * ({ kind: "episode", refId: episode.id }) or an After Dark night. Line i is turns[i], so the turns must start at the
   * ref's first line (a replay's growing prefix is fine).
   */
  feedback?: LineFeedbackRef | null;
  /**
   * Centred notes before line `at` (one at turns.length closes the thread): After Dark's "Now: <place>" where a paid scene
   * change starts (#1030), with a hint under it while nothing has been said there yet. Only those playback has reached.
   * `icon` replaces the 📍 (a mixer's room beats around a table, lib/mixer-room.ts, are 👀).
   */
  dividers?: readonly { at: number; text: string; hint?: string | null; icon?: string }[];
  /**
   * Name the speaker whenever it changes, not only the first time each side talks in an act (#1171: After Dark's Story
   * pane is one long act, so after its first two lines nobody was named).
   */
  nameEvery?: boolean;
  /**
   * Living dates (lib/inner-life.ts): each line's private thought, aligned with `turns`, from its first line for its
   * creator (as it's filmed) and once it airs for the sides others may see. Folded under the bubble: a 💭 to tap, so
   * reading along doesn't spoil the next line.
   */
  thoughts?: readonly (string | null)[] | null;
  /**
   * Pictures under the line they're of (After Dark's moments, lib/adult/beats.ts, drawn ahead or not; David, 2026-12-01):
   * `at` is the line, `src` the picture. Only those playback has reached.
   */
  pictures?: readonly { at: number; src: string; alt?: string }[];
};

const NEAR_BOTTOM_PX = 80;

/**
 * One line's thumbs: quiet until hovered or focused. The button is the tap target (44px on a touch screen) and the face
 * inside it is what shows, the same small circle everywhere (globals.css .chat-vote). After a 👎, "Not them" says what
 * was wrong with it: the line didn't sound like the character (lib/line-feedback.ts, the out-of-character tag). It only
 * shows on a 👎 and only where the page can save it (`onTag`).
 */
export function LineVoteButtons({
  index,
  vote,
  name,
  onVote,
  tagged = false,
  onTag,
}: {
  index: number;
  vote: 1 | -1 | 0;
  name: string;
  onVote: (index: number, vote: 1 | -1) => void;
  tagged?: boolean;
  onTag?: (index: number, on: boolean) => void;
}) {
  const t = useT();
  const first = name.split(/\s+/)[0] || name;
  return (
    <span className={`chat-votes${vote ? " voted" : ""}`} role="group" aria-label={t("Rate {first}'s line", { first })}>
      <button type="button" className="chat-vote" aria-pressed={vote === 1} aria-label={t("Good line")} title={t("Good line")} onClick={() => onVote(index, 1)}>
        <span className="chat-vote-face" aria-hidden>
          👍
        </span>
      </button>
      <button type="button" className="chat-vote" aria-pressed={vote === -1} aria-label={t("Not a good line")} title={t("Not a good line")} onClick={() => onVote(index, -1)}>
        <span className="chat-vote-face" aria-hidden>
          👎
        </span>
      </button>
      {vote === -1 && onTag && (
        <button
          type="button"
          className="chat-vote-tag"
          aria-pressed={tagged}
          aria-label={t("Not them: this didn't sound like {first}", { first })}
          title={t("This didn't sound like {first}", { first })}
          onClick={() => onTag(index, !tagged)}
        >
          <span className="chat-vote-tag-face">{t("Not them")}</span>
        </button>
      )}
    </span>
  );
}

/**
 * The date as a messaging thread (David: "a chat window with bubbles so you can see when someone says what,
 * like a normal mobile chat"). One character on the left, the other on the right, each line a bubble with the
 * speaker's avatar; a name tag when a side first speaks in an act; act dividers and the producer's challenge
 * as centred system notes; a typing bubble for whoever speaks next. Shared by the live room, the finished-room
 * replay, the episode replay and the episode page's record of the date. With `feedback`, each line gets a quiet 👍/👎
 * (David, 2026-10-21: real-user signals) beside its caption.
 */
export default function ChatThread({ characters, turns, typing = null, challenge, tone = "light", follow = false, meta = true, empty, feedback = null, dividers = [], nameEvery = false, thoughts = null, pictures }: Props) {
  const t = useT();
  // The turns below are `t` too (a line of the date), so the translator is `tr` inside them.
  const tr = t;
  const box = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const lineVotes = useLineVotes(feedback);

  // Track whether the reader is at the bottom, so new lines don't yank them away from something they're reading.
  useEffect(() => {
    const el = box.current;
    if (!el || !follow) return;
    const onScroll = () => {
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [follow]);

  useLayoutEffect(() => {
    const el = box.current;
    if (el && follow && pinned.current) el.scrollTop = el.scrollHeight;
  }, [follow, turns.length, typing, dividers.length, pictures?.length]);

  const [a, b] = characters;
  const who = (side: "a" | "b") => (side === "a" ? a : b);
  const dividerAt = (i: number) =>
    dividers
      .filter((d) => d.at === i)
      .map((d) => (
        <div key={`d${i}:${d.text}`} className="chat-divider" role="note">
          <p className="chat-note chat-move">{d.icon ?? "📍"} {d.text}</p>
          {d.hint && <p className="chat-divider-hint">{d.hint}</p>}
        </div>
      ));

  return (
    <div ref={box} className={`chat-thread chat-${tone}${follow ? " chat-follow" : ""}`} role="log" aria-live="polite" aria-label={t("The date, line by line")}>
      {turns.length === 0 && !typing && empty && !dividers.some((d) => d.at === 0) && <p className="chat-empty">{empty}</p>}
      {turns.map((t, i) => {
        const prev = turns[i - 1];
        const newAct = !prev || prev.act !== t.act;
        // Name the speaker the first time each side talks in an act; after that the side + avatar say who it is.
        const named = newAct || (nameEvery ? prev.side !== t.side : !turns.slice(0, i).some((x) => x.act === t.act && x.side === t.side));
        const c = who(t.side);
        // #1040: a line that's only a stage direction shows as one, in italics under the speaker, not as "…".
        const direction = meta && t.dialogue === "…" && Boolean(t.action);
        // The narrated style (lib/narration.ts): prose before and after the words, the action folded into it.
        const beat = t.beat && (t.beat.before || t.beat.after) ? t.beat : null;
        const silent = t.dialogue === "…" || !t.dialogue.trim();
        const caption = meta ? [direction || beat ? "" : t.action, t.emotion].filter(Boolean).join(" · ") : "";
        return (
          <div key={i} className={t.crossed ? "chat-item chat-crossed" : "chat-item"}>
            {dividerAt(i)}
            {newAct && <p className="chat-act">{DATE_ACTS[t.act] ? tr(DATE_ACTS[t.act]) : tr("Act {n}", { n: t.act + 1 })}</p>}
            {newAct && t.act === 1 && challenge && <p className="chat-note">🎬 {challenge}</p>}
            <div className={`chat-row chat-row-top chat-row-${t.side}`}>
              {/* The face for the line (lib/show-shots-shared.ts): their expression once it's drawn, else their portrait. */}
              <Avatar seed={c.id} name={c.name} hue={c.hue} house={c.house} portraitSrc={c.portrait} photoSrc={faceForTurn(c.shots, t) ?? c.photo} size={30} />
              <div className="chat-col">
                {named && <span className="chat-name">{c.name}</span>}
                {beat?.before && <p className="chat-beat">{beat.before}</p>}
                {beat && silent ? null : direction ? (
                  <p className="chat-bubble chat-direction">
                    <em>{t.action}</em>
                  </p>
                ) : (
                  <p className="chat-bubble">{t.dialogue}</p>
                )}
                {beat?.after && <p className="chat-beat">{beat.after}</p>}
                {lineVotes.enabled ? (
                  // The caption and the thumbs share one row under the bubble, so rating adds little height.
                  <div className="chat-foot">
                    {caption && <span className="chat-meta">{caption}</span>}
                    <LineVoteButtons index={i} vote={lineVotes.votes[i] ?? 0} name={c.name} onVote={lineVotes.cast} tagged={lineVotes.tags[i] === true} onTag={lineVotes.tag} />
                  </div>
                ) : (
                  caption && <span className="chat-meta">{caption}</span>
                )}
                {thoughts?.[i] && (
                  <details className="chat-thought">
                    <summary aria-label={tr("What {name} was thinking", { name: shortName(c.name) })} title={tr("What they were thinking")}>
                      💭
                    </summary>
                    <p>{thoughts[i]}</p>
                  </details>
                )}
              </div>
            </div>
            {/* Both said yes to going somewhere else (lib/moves.ts): the date moves there after this line. */}
            {t.moved_to && <p className="chat-note chat-move">{tr("📍 They head to {place}", { place: venuePhrase(t.moved_to) })}</p>}
            {/* Engine v8 (lib/date-turn.ts): the speaker just did the one thing the other can't stand. */}
            {t.crossed && <p className="chat-note chat-move">{tr("🚩 {name} just did the one thing {other} can't stand", { name: shortName(c.name), other: shortName(who(t.side === "a" ? "b" : "a").name) })}</p>}
            {/* More endings (lib/ending-detail.ts): the speaker walked out, and the date ended on this line. */}
            {t.walked_out && <p className="chat-note chat-move chat-walkout">{tr("🚪 {name} walks out", { name: shortName(c.name) })}</p>}
            {pictures
              ?.filter((p) => p.at === i)
              .map((p) => (
                <figure key={`p${i}:${p.src}`} className="chat-picture">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, presigned media */}
                  <img src={p.src} alt={p.alt ?? tr("A picture of this moment")} loading="lazy" decoding="async" />
                </figure>
              ))}
          </div>
        );
      })}
      {dividerAt(turns.length)}
      {typing && (
        <div className={`chat-row chat-row-top chat-row-${typing} chat-typing-row`} aria-label={t("{name} is typing", { name: who(typing).name })}>
          <Avatar seed={who(typing).id} name={who(typing).name} hue={who(typing).hue} house={who(typing).house} portraitSrc={who(typing).portrait} photoSrc={who(typing).photo} size={30} />
          <div className="chat-col">
            <p className="chat-bubble chat-typing" aria-hidden>
              <span />
              <span />
              <span />
            </p>
          </div>
        </div>
      )}
      {lineVotes.enabled && lineVotes.error && (
        <p className="chat-vote-error" role="status">
          {lineVotes.error}
        </p>
      )}
    </div>
  );
}
