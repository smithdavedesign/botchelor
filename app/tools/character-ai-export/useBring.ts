"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import { chatHandoff, characterText, lastExchange, type ExportCharacter, type ExportChat, type ImportHandoff } from "@/lib/cai-export";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { addressIn, splitLocalePath } from "@/lib/i18n/paths";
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
        const check = await import("@/lib/age-said").catch(() => null);

        if (!check) return setError(t("The next page didn't load. Check your connection, then try again."));

        if (check.underageChat(chat.lines.map((l) => l.text).join("\n"), chat.name)) return setError(t(check.CHAT_UNDER_18));
      }

      const left: ImportHandoff = chat
        ? {
            ...chatHandoff(chat, character),
            // "I said": on /import these are the person's own words to the character about the two of them.
            leftOff: lastExchange(chat, (who, words) => (who === "them" ? t("{name} said: “{words}”", { name: chat.name, words }) : t("I said: “{words}”", { words }))),
          }
        : { text: character ? characterText(character) : "", history: "" };

      try {
        sessionStorage.setItem(IMPORT_HANDOFF_KEY, JSON.stringify(left));
      } catch {
        return setError(t("This browser won't let one page hand them to the next (a private window?). Save the chat as text, then paste it in."));
      }

      queueEvent("export_brought", { made: character !== null, messages: chat?.lines.length ?? 0 });
      // To the page in this address's language (/es/import): the words just left for it are in that one.
      router.push(addressIn(splitLocalePath(location.pathname)?.locale ?? DEFAULT_LOCALE, IMPORT_CAI_PATH));
    });
  }

  return { bring, busy, error, setError };
}
