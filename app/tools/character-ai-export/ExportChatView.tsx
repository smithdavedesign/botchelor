"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { queueEvent } from "@/app/engagement";
import { fillNodes } from "@/app/fillNodes";
import { useLocale, useT } from "@/app/I18nProvider";
import { saveFile } from "@/app/saveFile";
import { withActions } from "@/app/withActions";
import { chatHandoff, chatText, type ExportCharacter, type ExportChat } from "@/lib/cai-export";
import { IMPORT_CAI_PATH, IMPORT_HANDOFF_KEY } from "@/lib/import-paths";

/** How many lines are on the page at once to begin with, and how many more each press adds. */
const LINES = 200;
/** A search hit opens with a little of what led up to it. */
const LEAD = 10;

/**
 * One chat of an export, read like a chat: whose line is whose, the days between, the *actions* as actions. The file
 * says neither who it was with (unless the person made them) nor who wrote a line, so both can be put right here.
 */
export default function ExportChatView({ chat, character, line, onName, onSwap, onBack }: { chat: ExportChat; character: ExportCharacter | null; line: number | null; onName: (name: string) => void; onSwap: () => void; onBack: () => void }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const total = chat.lines.length;
  const [from, setFrom] = useState(line === null ? 0 : Math.max(0, line - LEAD));
  const [to, setTo] = useState(Math.min(total, from + LINES));
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  useEffect(() => title.current?.focus(), []);

  const day = (at: number) => (at ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(at) : "");
  const named = chat.name.trim();

  function save() {
    const slug = named.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "chat";
    saveFile(`${slug}.txt`, new Blob([chatText(chat, named)], { type: "text/plain;charset=utf-8" }));
    queueEvent("export_saved", { what: "chat" });
  }

  /** On to /import with who they are and the end of the chat, left in this tab only and read once there. */
  function bring() {
    if (!named) {
      setError(t("Type their name first."));
      nameBox.current?.focus();
      return;
    }
    try {
      sessionStorage.setItem(IMPORT_HANDOFF_KEY, JSON.stringify(chatHandoff({ ...chat, name: named }, character)));
    } catch {
      setError(t("This browser won't let one page hand them to the next (a private window?). Save the chat as text, then paste it in."));
      return;
    }
    queueEvent("export_brought", { made: character !== null, messages: total });
    router.push(IMPORT_CAI_PATH);
  }

  return (
    <div className="export-open" data-private>
      <p>
        <button type="button" className="link-button" onClick={onBack}>
          ← {t("All your chats")}
        </button>
      </p>
      <h2 ref={title} tabIndex={-1}>
        {named || t("No name in the file")}
      </h2>
      {!character && (
        <>
          <label htmlFor="export-name">{t("Who was this with?")}</label>
          <input id="export-name" ref={nameBox} value={chat.name} maxLength={60} autoComplete="off" onChange={(e) => (onName(e.target.value), setError(null))} />
        </>
      )}
      <p className="cta-row">
        <button type="button" onClick={bring}>
          {named ? t("Keep talking to {name} here", { name: named }) : t("Keep talking to them here")}
        </button>
        <button type="button" className="secondary" onClick={save}>
          {t("Save as text")}
        </button>
      </p>
      {error && (
        <p className="import-error" role="alert">
          {error}
        </p>
      )}
      {!chat.told && total > 1 && (
        <p className="muted small">
          {fillNodes(t("The file doesn't say who wrote each line, so this page worked it out. Wrong way round? {swap}"), {
            swap: (
              <button type="button" className="link-button" onClick={onSwap}>
                {t("Swap the two of you")}
              </button>
            ),
          })}
        </p>
      )}
      {from > 0 && (
        <p className="cta-row">
          <button type="button" className="secondary" onClick={() => setFrom(Math.max(0, from - LINES))}>
            {t("Earlier messages")}
          </button>
          <button type="button" className="link-button" onClick={() => (setFrom(0), setTo(Math.min(total, LINES)))}>
            {t("Go to the first one")}
          </button>
        </p>
      )}
      <ol className="export-thread">
        {chat.lines.slice(from, to).map((l, i) => {
          const at = from + i;
          const today = day(l.at);
          return (
            <li key={at}>
              {today && today !== day(chat.lines[at - 1]?.at ?? 0) && <p className="export-day">{today}</p>}
              <div className={l.who === "them" ? "chat-row chat-row-a" : "chat-row chat-row-b"}>
                <div className="chat-col">
                  <span className="sr-only">{l.who === "them" ? named || t("Them") : t("You")}:</span>
                  <p className={at === line ? "chat-bubble is-found" : "chat-bubble"}>{withActions(l.text)}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {to < total && (
        <p className="cta-row">
          <button type="button" className="secondary" onClick={() => setTo(Math.min(total, to + LINES))}>
            {t("Later messages")}
          </button>
          <button type="button" className="link-button" onClick={() => (setFrom(Math.max(0, total - LINES)), setTo(total))}>
            {t("Go to the last one")}
          </button>
        </p>
      )}
    </div>
  );
}
