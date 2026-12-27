"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { queueEvent } from "@/app/engagement";
import { useLocale, useT } from "@/app/I18nProvider";
import { saveFile } from "@/app/saveFile";
import { asTyped, characterText, chatText, firstAt, lastAt, plainText, searchChats, type CaiExport, type ExportChat } from "@/lib/cai-export";
import ExportChatView from "./ExportChatView";
import { useBring } from "./useBring";

const CHATS_SHOWN = 40;

/** How much of the line that has the words is shown, and how much before them. */
const SNIPPET = 140;
const SNIPPET_LEAD = 40;

/**
 * The line with the asked words, cut so the words are in it. With nothing asked, the chat's last line, as chat apps show
 * it; a chat with no name shows how it opened, the only clue to who it was with.
 */
function snippet(chat: ExportChat, line: number | null, asked: string): string {
  const text = plainText(chat.lines[line ?? (chat.name ? chat.lines.length - 1 : 0)]?.text ?? "");
  const at = line === null ? 0 : Math.max(0, asTyped(text).indexOf(asTyped(asked)) - SNIPPET_LEAD);

  return `${at > 0 ? "…" : ""}${text.slice(at, at + SNIPPET)}${text.length > at + SNIPPET ? "…" : ""}`;
}

/**
 * An opened export: every chat, newest first, searchable; one opens to be read, saved or brought along. What the person
 * puts right (a name the file doesn't have, two sides the wrong way round) goes back through `onChange`.
 */
export default function ExportChats({ read, onChange, onClose }: { read: CaiExport; onChange: (read: CaiExport) => void; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { chats, characters } = read;
  const { bring, busy, error } = useBring();
  const [asked, setAsked] = useState("");
  const [shown, setShown] = useState(CHATS_SHOWN);
  const [open, setOpen] = useState<{ id: string; line: number | null } | null>(null);
  const slow = useDeferredValue(asked);
  const found = useMemo(() => searchChats(chats, slow), [chats, slow]);
  const month = useMemo(() => new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" }), [locale]);
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // Back from a chat, the list is where it was: on the chat just read.
  const last = useRef<string | null>(null);
  const chat = open && chats.find((c) => c.id === open.id);

  useEffect(() => {
    if (open) last.current = open.id;
    else (document.getElementById(`export-chat-${last.current}`) ?? title.current)?.focus();
  }, [open]);

  // An open chat is a step of its own in the browser's history, so a phone's Back closes the chat and not the file.
  useEffect(() => {
    const back = () => setOpen(null);

    window.addEventListener("popstate", back);

    return () => window.removeEventListener("popstate", back);
  }, []);

  function openChat(id: string, line: number | null) {
    window.history.pushState(null, "", window.location.href);
    setOpen({ id, line });
  }

  if (open && chat) {
    return (
      <ExportChatView
        key={chat.id}
        chat={chat}
        characters={characters}
        line={open.line}
        onChange={(next) => onChange({ ...read, chats: chats.map((c) => (c.id === next.id ? next : c)) })}
        onBack={() => window.history.back()}
      />
    );
  }

  const n = (v: number) => v.toLocaleString(locale);
  const messages = chats.reduce((sum, c) => sum + c.lines.length, 0);
  const made = characters.length === 1 ? t("The character you made") : t("The {n} characters you made", { n: n(characters.length) });

  /** The next chats, on the first of them: the button goes when there are no more, and the keyboard's place would go with it. */
  function more() {
    flushSync(() => setShown(shown + CHATS_SHOWN));
    list.current?.children[shown]?.querySelector("button")?.focus();
  }

  /** When a chat was, as months: "Mar 2026", or "Sep 2024 – Mar 2026". */
  function when(c: ExportChat): string {
    const [from, to] = [month.format(firstAt(c)), month.format(lastAt(c))];

    return from === to ? to : `${from} – ${to}`;
  }

  function saveAll() {
    const parts = [
      ...chats.map((c) => [c.name || t("No name in the file"), chatText(c, { them: c.name || t("Them"), you: t("You") })]),
      ...characters.map((c) => [c.name, characterText(c)]),
    ];

    saveFile("character-ai-chats.txt", new Blob([parts.map(([name, text]) => `=== ${name} ===\n\n${text}`).join("\n\n\n")], { type: "text/plain;charset=utf-8" }));
    queueEvent("export_saved", { what: "all" });
  }

  return (
    <div className="export-open" data-private>
      <h2 ref={title} tabIndex={-1}>
        {chats.length === 0
          ? made
          : chats.length === 1
            ? t("One chat, {messages} messages", { messages: n(messages) })
            : t("{chats} chats, {messages} messages", { chats: n(chats.length), messages: n(messages) })}
      </h2>
      {chats.length === 0 ? (
        <p className="muted small">{t("Your chats are in message.json, or pick the whole ZIP.")}</p>
      ) : (
        <>
          <label className="sr-only" htmlFor="export-search">
            {t("Search your chats")}
          </label>
          <input
            id="export-search"
            type="search"
            value={asked}
            onChange={(e) => {
              setAsked(e.target.value);
              setShown(CHATS_SHOWN);
            }}
            placeholder={t("Search your chats")}
            autoComplete="off"
          />
          {/* Always here, so a screen reader hears the count change. */}
          <p className="muted small export-found" role="status">
            {!asTyped(slow) ? "" : found.length === 0 ? t("No chat has those words.") : found.length === 1 ? t("One chat has those words.") : t("{n} chats have those words.", { n: n(found.length) })}
          </p>
          <ul className="export-list" ref={list}>
            {found.slice(0, shown).map(({ chat: c, line }) => (
              <li key={c.id}>
                <button type="button" id={`export-chat-${c.id}`} className="export-item" onClick={() => openChat(c.id, line)}>
                  <strong dir="auto">{c.name || t("No name in the file")}</strong>
                  <span className="muted small">
                    {c.lines.length === 1 ? t("1 message") : t("{n} messages", { n: n(c.lines.length) })}
                    {lastAt(c) > 0 && ` · ${when(c)}`}
                  </span>
                  <span className="export-snippet" dir="auto">
                    {snippet(c, line, slow)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {found.length > shown && (
        <p>
          <button type="button" className="secondary" onClick={more}>
            {t("Show more chats")}
          </button>
        </p>
      )}
      {characters.length > 0 && (
        <details open={chats.length === 0}>
          <summary>{made}</summary>
          <ul className="export-made">
            {characters.map((c, i) => (
              <li key={i}>
                <details>
                  <summary dir="auto">
                    <strong>{c.name}</strong> <span className="muted">{c.title || c.description}</span>
                  </summary>
                  <p className="export-record" dir="auto">
                    {characterText(c)}
                  </p>
                </details>
                <button type="button" className="link-button" aria-disabled={busy} onClick={() => bring(null, c)}>
                  {t("Bring {name} here", { name: c.name })}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && (
        <p className="import-error" role="alert">
          {error}
        </p>
      )}
      <p className="cta-row">
        <button type="button" className="secondary" onClick={saveAll}>
          {t("Save it all as text")}
        </button>
        <button type="button" className="link-button" onClick={onClose}>
          {t("Close this file")}
        </button>
      </p>
    </div>
  );
}
