"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import type { CaiExport } from "@/lib/cai-export";
import { openExport, type ExportProblem } from "@/lib/cai-export-open";
import { loadZipReader } from "@/lib/zip-open";
import ExportChats from "./ExportChats";

type Stage = { at: "pick" } | { at: "locked"; file: File } | { at: "reading" } | { at: "open"; read: CaiExport };

type Problem = Exclude<ExportProblem, "locked">;

/** The export that's open, as the person has put it right, for as long as the tab is: coming back from /import finds it. */
let kept: CaiExport | null = null;

/**
 * Opens a Character.AI data export on the device it's on (lib/cai-export-open.ts): pick the file, give its password if
 * it's locked, and the chats are there. Neither the file, the password nor a word of a chat is ever sent; what's counted
 * is that one opened (how many chats, messages and characters it had) or why it didn't, and each save and bring.
 */
export default function ExportReader() {
  const t = useT();
  const [stage, setStage] = useState<Stage>(() => (kept ? { at: "open", read: kept } : { at: "pick" }));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [password, setPassword] = useState("");
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);

  // Asked for early, so somebody who goes offline before picking the file can still open it; a pick asks again.
  useEffect(() => {
    void Promise.allSettled([loadZipReader()]);
  }, []);

  function show(read: CaiExport | null) {
    kept = read;
    setStage(read ? { at: "open", read } : { at: "pick" });
  }

  /** Back to the first step, on its button. */
  function pickAgain() {
    flushSync(() => {
      setProblem(null);
      show(null);
    });
    choose.current?.focus();
  }

  async function open(file: File | undefined, key = "") {
    if (!file) return;

    setProblem(null);
    setStage({ at: "reading" });

    const got = await openExport(file, key);

    if ("read" in got) {
      const { chats, characters } = got.read;

      queueEvent("export_opened", { chats: chats.length, messages: chats.reduce((n, c) => n + c.lines.length, 0), characters: characters.length, matched: chats.filter((c) => c.character !== null).length, locked: key !== "" });
      setPassword("");
      show(got.read);

      return;
    }

    // The first look at a locked file is only how the page learns it's locked.
    if (got.problem !== "locked") {
      queueEvent("export_failed", { reason: got.problem });
      setProblem(got.problem);
    }

    setStage(got.problem === "locked" || got.problem === "wrong_password" ? { at: "locked", file } : { at: "pick" });
  }

  // Anywhere on the page will do: a file let go beside the box would otherwise open in the browser, over the page.
  const dropped = useEffectEvent((file: File | undefined) => void open(file));
  const picking = stage.at === "pick";

  useEffect(() => {
    if (!picking) return;

    const drag = (e: DragEvent) => {
      e.preventDefault();
      setOver(true);
    };

    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false);
    };

    const drop = (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      dropped(e.dataTransfer?.files[0]);
    };

    window.addEventListener("dragover", drag);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);

    return () => {
      window.removeEventListener("dragover", drag);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [picking]);

  const why: Record<Problem, string> = {
    wrong_password: t("That didn't open it. Try the email your Character.AI account uses. Signed in with Apple and hid yours? Try the address Apple made for you, ending in privaterelay.appleid.com."),
    unreadable: t("This page can't read that file. Pick the ZIP you downloaded from the link in Character.AI's email. If that's the one, download it again: it may not have finished."),
    too_big: t("That file is too big for a browser to open."),
    empty: t("It opened, but there's no chat or character in it that this page can read."),
    not_loaded: t("The part of this page that opens the ZIP didn't load. Check your connection, then pick the file again."),
  };

  if (stage.at === "open") return <ExportChats read={stage.read} onChange={show} onClose={pickAgain} />;

  if (stage.at === "reading") {
    return (
      <p className="export-drop" role="status">
        {t("Reading…")}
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
          autoComplete="email"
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
          <button type="button" className="link-button" onClick={pickAgain}>
            {t("Pick another file")}
          </button>
        </p>
      </form>
    );
  }

  return (
    <div className={over ? "export-drop is-over" : "export-drop"}>
      <button ref={choose} type="button" onClick={() => picker.current?.click()}>
        {t("Choose your export")}
      </button>
      <input ref={picker} type="file" accept=".zip,.json,application/zip,application/json" onChange={(e) => void open(e.target.files?.[0])} />
      <p className="muted small">{t("The ZIP you downloaded from Character.AI, just as it came, or a .json from inside it.")}</p>
      {problem && (
        <p className="import-error" role="alert">
          {why[problem]}
        </p>
      )}
    </div>
  );
}
