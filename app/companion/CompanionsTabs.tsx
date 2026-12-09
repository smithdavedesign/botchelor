import IntentLink from "@/app/IntentLink";
import { navChatOn } from "@/lib/nav-chat";
import { english, msg, type T } from "@/lib/i18n/translate";

export type CompanionsTab = "companions" | "chats" | "matches";

const TABS: readonly { id: CompanionsTab; href: string; label: string }[] = [
  { id: "companions", href: "/companion", label: msg("Companions") },
  { id: "chats", href: "/chat", label: msg("Chats") },
  { id: "matches", href: "/matches", label: msg("Matches") },
];

/**
 * The Companions door's own tabs (the 2026-12-08 site frame, David agreed): who you could talk with, every thread you
 * have, and your characters' matches, as one place instead of three pages that didn't point at each other. Plain links,
 * prefetched on intent. With NAV_CHAT=0 the old layout stands and there is no strip.
 */
export default function CompanionsTabs({ current, t = english }: { current: CompanionsTab; t?: T }) {
  if (!navChatOn()) return null;
  return (
    <nav className="segmented" aria-label={t("Companions")}>
      {TABS.map((tab) => (
        <IntentLink key={tab.id} href={tab.href} className="segmented-tab" aria-current={tab.id === current ? "page" : undefined}>
          {t(tab.label)}
        </IntentLink>
      ))}
    </nav>
  );
}
