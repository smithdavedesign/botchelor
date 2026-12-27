"use client";

import { useRef, useState, type DragEvent } from "react";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import type { CaiExport } from "@/lib/cai-export";
import { openExport, type ExportProblem } from "@/lib/cai-export-open";
import ExportChats from "./ExportChats";

type Stage = { at: "pick" } | { at: "locked"; file: File } | { at: "reading"; share: number } | { at: "open"; read: CaiExport };

/**
 * Opens a Character.AI data export on the device it's on (lib/cai-export-open.ts): pick the file, give its password if
 * it's locked, and the chats are there. Neither the file, the password nor a word of a chat is ever sent; what's counted
 * is that one opened, how many chats it had, or why it didn't open.
 */
export default function ExportReader() {
  const t = useT();
  const [stage, setStage] = useState<Stage>({ at: "pick" });
  const [problem, setProblem] = useState<ExportProblem | null>(null);
  const [password, setPassword] = useState("");
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  async function open(file: File | undefined, key = "") {
    if (!file) return;
    setProblem(null);
    setStage({ at: "reading", share: 0 });
    const got = await openExport(file, key, (share) => setStage({ at: "reading", share }));
    if ("read" in got) {
      const { chats, characters } = got.read;
      queueEvent("export_opened", { chats: chats.length, messages: chats.reduce((n, c) => n + c.lines.length, 0), characters: characters.length, matched: chats.filter((c) => c.character !== null).length, locked: key !== "" });
      setPassword("");
      setStage({ at: "open", read: got.read });
      return;
    }
    // The first look at a locked file is only how the page learns it's locked.
    if (got.problem !== "locked") {
      queueEvent("export_failed", { problem: got.problem });
      setProblem(got.problem);
    }
    setStage(got.problem === "locked" || got.problem === "wrong_password" ? { at: "locked", file } : { at: "pick" });
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    void open(e.dataTransfer.files[0]);
  }

  const why: Record<ExportProblem, string> = {
    locked: "",
    wrong_password: t("That didn't open it. Try the email your Character.AI account uses. Signed in with Apple and hid yours? Then it's the address ending in privaterelay.appleid.com."),
    unreadable: t("This page can't read that file. Pick the ZIP from Character.AI's email, just as it came."),
    too_big: t("That file is too big for a browser. Unzip it on a computer and pick message.json by itself."),
    empty: t("It opened, but there's no chat or character in it that this page can read."),
  };

  if (stage.at === "open") return <ExportChats read={stage.read} onClose={() => setStage({ at: "pick" })} />;

  if (stage.at === "reading") {
    return (
      <p className="export-drop" role="status">
        {t("Reading… {n}%", { n: Math.round(stage.share * 100) })}
      </p>
    );
  }

  if (stage.at === "locked") {
    return (
      <form
        className="export-password"
        data-private
        onSubmit={(e) => {
          e.preventDefault();
          void open(stage.file, password);
        }}
      >
        <label htmlFor="export-password">{t("It's locked. What's the password?")}</label>
        <input
          id="export-password"
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-describedby="export-password-help"
        />
        {problem ? (
          <p className="import-error" id="export-password-help" role="alert">
            {why[problem]}
          </p>
        ) : (
          <p className="muted small" id="export-password-help">
            {t("Usually the email address of your Character.AI account, in small letters.")}
          </p>
        )}
        <p className="cta-row">
          <button type="submit" disabled={!password.trim()}>
            {t("Open it")}
          </button>
          <button type="button" className="link-button" onClick={() => (setProblem(null), setStage({ at: "pick" }))}>
            {t("Pick another file")}
          </button>
        </p>
      </form>
    );
  }

  return (
    <div className={over ? "export-drop is-over" : "export-drop"} onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={drop}>
      <button type="button" onClick={() => picker.current?.click()}>
        {t("Choose your export")}
      </button>
      <input ref={picker} type="file" accept=".zip,.json,application/zip,application/json" onChange={(e) => void open(e.target.files?.[0])} />
      <p className="muted small">{t("The ZIP from Character.AI's email, just as it came, or a .json from inside it.")}</p>
      {problem && (
        <p className="import-error" role="alert">
          {why[problem]}
        </p>
      )}
    </div>
  );
}
