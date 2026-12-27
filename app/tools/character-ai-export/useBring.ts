"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import { chatHandoff, characterText, type ExportCharacter, type ExportChat } from "@/lib/cai-export";
import { IMPORT_CAI_PATH, IMPORT_HANDOFF_KEY } from "@/lib/import-paths";

/**
 * On to /import with somebody from the export: a chat, a character of theirs, or both. It's left in this tab only and read
 * once there. `error` says why it couldn't be; `busy` while the whole chat is checked, since /import may see only its
 * beginning and its end. A button is `aria-disabled` meanwhile, not disabled: that would drop the keyboard's place on it.
 */
export function useBring() {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function bring(chat: ExportChat | null, character: ExportCharacter | null) {
    if (busy) return;

    // Before the wait, which would hold it back: pressed again after a refusal, the old reason goes at once.
    setError(null);
    start(async () => {
      if (chat) {
        // Loaded only now: somebody who only reads their chats never needs the show's word lists.
        const check = await import("@/lib/import-age").catch(() => null);

        if (!check) return setError(t("The next page didn't load. Check your connection, then try again."));

        if (check.underageChat(chat.lines.map((l) => l.text).join("\n"), chat.name)) return setError(t(check.CHAT_UNDER_18));
      }

      try {
        sessionStorage.setItem(IMPORT_HANDOFF_KEY, JSON.stringify(chat ? chatHandoff(chat, character) : { text: character ? characterText(character) : "", history: "" }));
      } catch {
        return setError(t("This browser won't let one page hand them to the next (a private window?). Save the chat as text, then paste it in."));
      }

      queueEvent("export_brought", { made: character !== null, messages: chat?.lines.length ?? 0 });
      router.push(IMPORT_CAI_PATH);
    });
  }

  return { bring, busy, error, setError };
}
