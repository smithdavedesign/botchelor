"use client";

import { useState } from "react";
import { useMyPrompts } from "./MyPromptsContext";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/**
 * Keeps one library prompt in the viewer's own prompts (lib/studio/library.ts), where both Studios' "Your prompts" row
 * offers it. One they keep already says "Saved ✓", after a reload too (the page's own list, MyPromptsContext.tsx).
 * Signed out: says how to keep it, without asking the server. A prompt the Studio's safe words don't allow says so instead.
 */
export default function SavePrompt({ text }: { text: string }) {
  const t = useT();
  const my = useMyPrompts();
  const [state, setState] = useState<"idle" | "saving" | { error: string; signIn?: boolean }>("idle");
  const saved = my?.has(text) ?? false;
  return (
    <>
      <button
        type="button"
        className="button-ghost small prompt-save"
        disabled={state === "saving" || saved}
        onClick={async () => {
          if (!my?.signedIn) return setState({ error: t("Sign in to keep prompts."), signIn: true });
          setState("saving");
          const res = await my.save(text);
          setState(res.ok ? "idle" : { error: res.message, signIn: res.signIn });
        }}
      >
        <span aria-live="polite">{saved ? t("Saved ✓") : state === "saving" ? t("Saving…") : t("Save")}</span>
      </button>
      {typeof state === "object" && (
        <span className="small error prompt-save-note" role="status">
          {state.signIn ? (
            <>
              {fillNodes(t("{link} to keep prompts."), { link: <a href="/account">{t("Sign in")}</a> })}
            </>
          ) : (
            state.error
          )}
        </span>
      )}
    </>
  );
}
