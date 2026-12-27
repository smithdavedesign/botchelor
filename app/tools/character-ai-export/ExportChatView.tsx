"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { queueEvent } from "@/app/engagement";
import { fillNodes } from "@/app/fillNodes";
import { useLocale, useT } from "@/app/I18nProvider";
import { saveFile } from "@/app/saveFile";
import { withActions } from "@/app/withActions";
import { chatText, renamed, swapSides, type ExportCharacter, type ExportChat } from "@/lib/cai-export";
import { useBring } from "./useBring";

/** How many lines are on the page at once to begin with, and how many more each press adds. */
const LINES = 200;

/** A search hit opens with a little of what led up to it. */
const LEAD = 10;

/**
 * One chat of an export, read like a chat: whose line is whose, the days between, the *actions* as actions. The file
 * says neither who it was with nor who wrote a line, so what the page made of both can be put right here (`onChange`).
 */
export default function ExportChatView({ chat, characters, line, onChange, onBack }: { chat: ExportChat; characters: readonly ExportCharacter[]; line: number | null; onChange: (chat: ExportChat) => void; onBack: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { bring, busy, error, setError } = useBring();
  const total = chat.lines.length;
  const [from, setFrom] = useState(line === null ? 0 : Math.max(0, line - LEAD));
  const [to, setTo] = useState(Math.min(total, from + LINES));
  const title = useRef<HTMLHeadingElement>(null);
  const found = useRef<HTMLParagraphElement>(null);
  const thread = useRef<HTMLOListElement>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const date = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "long" }), [locale]);
  const day = (at: number) => (at ? date.format(at) : "");
  const named = chat.name.trim();
  const character = chat.character === null ? null : characters[chat.character];

  // A search opens on the line it found, anything else on whose chat it is.
  useEffect(() => (found.current ?? title.current)?.focus(), []);

  function save() {
    const slug = named.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "chat";

    saveFile(`${slug}.txt`, new Blob([chatText(chat, { them: named || t("Them"), you: t("You") })], { type: "text/plain;charset=utf-8" }));
    queueEvent("export_saved", { what: "chat" });
  }

  function bringThem() {
    if (named) return bring({ ...chat, name: named }, character);

    setError(t("Type their name first."));
    nameBox.current?.focus();
  }

  /** The line at this place in the chat, once it's on the page: a button that has nothing left to show goes, and focus with it. */
  const focusLine = (at: number, shownFrom: number) => thread.current?.querySelectorAll("li")[at - shownFrom]?.focus({ preventScroll: true });

  /** More lines above the one being read, which stays where it is on the screen. */
  function earlier() {
    // The line itself: the day above it goes once the line before it is there.
    const first = thread.current?.querySelector("li .chat-row");
    const was = first?.getBoundingClientRect().top ?? 0;
    const start = Math.max(0, from - LINES);

    flushSync(() => setFrom(start));

    if (first) window.scrollBy(0, first.getBoundingClientRect().top - was);

    focusLine(from - 1, start);
  }

  /** More lines below, on the first of them. */
  function later() {
    flushSync(() => setTo(Math.min(total, to + LINES)));
    focusLine(to, from);
  }

  /** The chat's first line or its last, with the page on it. */
  function jump(end: "first" | "last") {
    flushSync(() => {
      setFrom(end === "last" ? Math.max(0, total - LINES) : 0);
      setTo(end === "last" ? total : Math.min(total, LINES));
    });

    const there = thread.current?.querySelector<HTMLElement>(end === "last" ? "li:last-child" : "li");

    there?.focus({ preventScroll: true });
    there?.scrollIntoView({ block: "center" });
  }

  const toLast = (
    <button type="button" className="link-button" onClick={() => jump("last")}>
      {t("Go to the last one")}
    </button>
  );

  return (
    <div className="export-open" data-private>
      <p>
        <button type="button" className="link-button" onClick={onBack}>
          ← {t("All your chats")}
        </button>
      </p>
      <h2 ref={title} tabIndex={-1} dir="auto">
        {named || t("No name in the file")}
      </h2>
      <label htmlFor="export-name">{t("Who was this with?")}</label>
      <input id="export-name" ref={nameBox} value={chat.name} maxLength={60} autoComplete="off" onChange={(e) => (onChange(renamed(chat, e.target.value, characters)), setError(null))} />
      <p className="cta-row">
        <button type="button" aria-disabled={busy} onClick={bringThem}>
          {named ? t("Bring {name} here", { name: named }) : t("Bring them here")}
        </button>
        <button type="button" className="secondary" onClick={save}>
          {t("Save as text")}
        </button>
      </p>
      {error ? (
        <p className="import-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="muted small">{t("Bringing someone here: you check what comes along and fill in a few details, then you can talk.")}</p>
      )}
      {!chat.told && total > 1 && (
        <p className="muted small">
          {fillNodes(t("The file doesn't say who wrote each line, so this page worked it out. Wrong way round? {swap}"), {
            swap: (
              <button type="button" className="link-button" onClick={() => onChange(swapSides(chat))}>
                {t("Swap the two of you")}
              </button>
            ),
          })}
        </p>
      )}
      {(from > 0 || to < total) && (
        <p className="cta-row">
          {from > 0 && (
            <>
              <button type="button" className="secondary" onClick={earlier}>
                {t("Earlier messages")}
              </button>
              <button type="button" className="link-button" onClick={() => jump("first")}>
                {t("Go to the first one")}
              </button>
            </>
          )}
          {to < total && toLast}
        </p>
      )}
      <ol className="export-thread" ref={thread}>
        {chat.lines.slice(from, to).map((l, i) => {
          const at = from + i;
          const today = day(l.at);

          return (
            <li key={at} tabIndex={-1}>
              {today && (i === 0 || today !== day(chat.lines[at - 1].at)) && <p className="export-day">{today}</p>}
              <div className={l.who === "them" ? "chat-row chat-row-a" : "chat-row chat-row-b"}>
                <div className="chat-col">
                  <span className="sr-only">{l.who === "them" ? named || t("Them") : t("You")}:</span>
                  <p className={at === line ? "chat-bubble is-found" : "chat-bubble"} dir="auto" {...(at === line ? { ref: found, tabIndex: -1 } : {})}>
                    {withActions(l.text)}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {to < total && (
        <p className="cta-row">
          <button type="button" className="secondary" onClick={later}>
            {t("Later messages")}
          </button>
          {toLast}
        </p>
      )}
    </div>
  );
}
