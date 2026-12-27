"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { queueEvent } from "@/app/engagement";
import { useLocale, useT } from "@/app/I18nProvider";
import { saveFile } from "@/app/saveFile";
import { chatText, firstAt, lastAt, searchChats, swapSides, type CaiExport, type ExportChat } from "@/lib/cai-export";
import ExportChatView from "./ExportChatView";

const CHATS_SHOWN = 40;
/** How much of the line that has the words is shown, and how much before them. */
const SNIPPET = 140;
const SNIPPET_LEAD = 40;

const plain = (text: string) => text.replace(/[*_]/g, "").replace(/\s+/g, " ").trim();

/** The line with the asked words, cut so the words are in it; the chat's first line when nothing was asked. */
function snippet(chat: ExportChat, line: number | null, asked: string): string {
  const text = plain(chat.lines[line ?? 0]?.text ?? "");
  const at = line === null ? 0 : Math.max(0, text.toLowerCase().indexOf(asked.trim().toLowerCase()) - SNIPPET_LEAD);
  return `${at > 0 ? "…" : ""}${text.slice(at, at + SNIPPET)}${text.length > at + SNIPPET ? "…" : ""}`;
}

/** An opened export: every chat, newest first, searchable; one opens to be read, saved or carried on. */
export default function ExportChats({ read, onClose }: { read: CaiExport; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  // What the person put right (a name the file doesn't have, two sides the wrong way round) is kept while the page is open.
  const [chats, setChats] = useState(read.chats);
  const [asked, setAsked] = useState("");
  const [shown, setShown] = useState(CHATS_SHOWN);
  const [open, setOpen] = useState<{ id: string; line: number | null } | null>(null);
  const slow = useDeferredValue(asked);
  const found = useMemo(() => searchChats(chats, slow), [chats, slow]);
  const title = useRef<HTMLHeadingElement>(null);
  // Back from a chat, the list is where it was: on the chat just read.
  const last = useRef<string | null>(null);
  const chat = open && chats.find((c) => c.id === open.id);
  useEffect(() => {
    if (chat) last.current = chat.id;
    else (document.getElementById(`export-chat-${last.current}`) ?? title.current)?.focus();
  }, [chat]);

  const n = (v: number) => v.toLocaleString(locale);
  const month = (at: number) => new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" }).format(at);
  const change = (next: ExportChat) => setChats((all) => all.map((c) => (c.id === next.id ? next : c)));

  if (chat) {
    return (
      <ExportChatView
        key={chat.id}
        chat={chat}
        character={chat.character === null ? null : read.characters[chat.character]}
        line={open.line}
        onName={(name) => change({ ...chat, name })}
        onSwap={() => change(swapSides(chat))}
        onBack={() => setOpen(null)}
      />
    );
  }

  const messages = chats.reduce((sum, c) => sum + c.lines.length, 0);

  function saveAll() {
    const text = chats.map((c) => `=== ${c.name || t("No name in the file")} ===\n\n${chatText(c, c.name)}`).join("\n\n\n");
    saveFile("character-ai-chats.txt", new Blob([text], { type: "text/plain;charset=utf-8" }));
    queueEvent("export_saved", { what: "all" });
  }

  return (
    <div className="export-open" data-private>
      <h2 ref={title} tabIndex={-1}>
        {chats.length === 1 ? t("One chat, {messages} messages", { messages: n(messages) }) : t("{chats} chats, {messages} messages", { chats: n(chats.length), messages: n(messages) })}
      </h2>
      {chats.length > 0 && (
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
        </>
      )}
      {found.length === 0 && asked && <p className="muted">{t("No chat has those words.")}</p>}
      <ul className="export-list">
        {found.slice(0, shown).map(({ chat: c, line }) => (
          <li key={c.id}>
            <button type="button" id={`export-chat-${c.id}`} className="export-item" onClick={() => setOpen({ id: c.id, line })}>
              <strong>{c.name || t("No name in the file")}</strong>
              <span className="muted small">
                {c.lines.length === 1 ? t("1 message") : t("{n} messages", { n: n(c.lines.length) })}
                {lastAt(c) > 0 && ` · ${month(firstAt(c)) === month(lastAt(c)) ? month(lastAt(c)) : `${month(firstAt(c))} – ${month(lastAt(c))}`}`}
              </span>
              <span className="export-snippet">{snippet(c, line, slow)}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length > shown && (
        <p>
          <button type="button" className="secondary" onClick={() => setShown(shown + CHATS_SHOWN)}>
            {t("Show more chats")}
          </button>
        </p>
      )}
      {read.characters.length > 0 && (
        <details>
          <summary>{read.characters.length === 1 ? t("The character you made") : t("The {n} characters you made", { n: n(read.characters.length) })}</summary>
          <ul className="export-made">
            {read.characters.map((c, i) => (
              <li key={i}>
                <strong>{c.name}</strong>
                {(c.title || c.description) && <span className="muted"> {c.title || c.description}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="cta-row">
        {chats.length > 0 && (
          <button type="button" className="secondary" onClick={saveAll}>
            {t("Save every chat as text")}
          </button>
        )}
        <button type="button" className="link-button" onClick={onClose}>
          {t("Close this file")}
        </button>
      </p>
    </div>
  );
}
