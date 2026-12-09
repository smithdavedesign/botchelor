import IntentLink from "@/app/IntentLink";
import { english, msg, type T } from "@/lib/i18n/translate";

/**
 * The audience's games in one strip (the 2026-12-08 site frame, David agreed): calling endings, tonight's vote, friend
 * leagues and the all-time records had been four pages that didn't point at each other. Calls (/calls) is the hub; the
 * vote lives on Watch beside tonight's dates, the leagues on this page, the records on their own page.
 */
const TABS: readonly { id: PlayTab; href: string; label: string }[] = [
  { id: "calls", href: "/calls", label: msg("Calls") },
  { id: "vote", href: "/watch#situation", label: msg("Tonight's vote") },
  { id: "leagues", href: "/calls#leagues", label: msg("Leagues") },
  { id: "records", href: "/hall-of-fame", label: msg("Records") },
];
export type PlayTab = "calls" | "vote" | "leagues" | "records";

export default function PlayTabs({ current, t = english }: { current: PlayTab; t?: T }) {
  return (
    <nav className="segmented" aria-label={t("Play")}>
      {TABS.map((tab) => (
        <IntentLink key={tab.id} href={tab.href} className="segmented-tab" aria-current={tab.id === current ? "page" : undefined}>
          {t(tab.label)}
        </IntentLink>
      ))}
    </nav>
  );
}
