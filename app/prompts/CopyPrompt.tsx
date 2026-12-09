"use client";

import { useState } from "react";
import { useT } from "@/app/I18nProvider";

/** Copies one library prompt (app/prompts) and says so for a moment. A quiet small button, as Save beside it. */
export default function CopyPrompt({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="button-ghost small prompt-copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      }}
    >
      <span aria-live="polite">{copied ? t("Copied") : t("Copy")}</span>
    </button>
  );
}
