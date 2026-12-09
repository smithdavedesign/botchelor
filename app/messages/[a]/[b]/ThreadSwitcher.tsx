"use client";

import { useRouter } from "next/navigation";
import { useT } from "@/app/I18nProvider";

/**
 * Switch to another of this character's chats, like a dating app's (David, 2026-10-18): a ▾ beside the name, the
 * native drop-down over it. Switching characters is
 * one screen back, on Matches. Shown only when there's another chat to switch to.
 */
export default function ThreadSwitcher({ chats, current }: { chats: { href: string; name: string }[]; current: string }) {
  const t = useT();
  const router = useRouter();
  if (chats.length < 2) return null;
  return (
    <label className="thread-switcher" title={t("Switch chat")}>
      <span className="sr-only">{t("Switch chat")}</span>
      <span className="thread-switcher-arrow" aria-hidden="true">
        ▾
      </span>
      <select value={current} onChange={(e) => router.push(e.target.value)}>
        {chats.map((c) => (
          <option key={c.href} value={c.href}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
