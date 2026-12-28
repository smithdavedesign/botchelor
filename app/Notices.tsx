import { helpLinks } from "@/app/helpLinks";
import { english, type T } from "@/lib/i18n/translate";
import { CRISIS_LINKS } from "@/lib/rules";

/**
 * Crisis resources, linked from every episode and from the site footer, and never logged when pressed (data-private).
 * `t`: the page's translator on a server page (lib/i18n/server.ts getT); English without one.
 */
export function CrisisResources({ t = english }: { t?: T } = {}) {
  const [us, elsewhere] = CRISIS_LINKS;

  return (
    <p className="crisis" data-private>
      {t("If something here touches on something heavy, free help is a call or message away:")} {helpLinks(t(us.label))}
      {" · "}
      <a href={elsewhere.href} target="_blank" rel="noopener noreferrer">
        {t(elsewhere.label)}
      </a>
      .
    </p>
  );
}

/**
 * Shown on every episode, for every viewer: the AI disclosure and the crisis link. `crisis={false}` where the site
 * footer's crisis link sits right below (the episode page's own footer, 2026-10-21), so it isn't there twice.
 */
export default function EpisodeNotices({ crisis = true }: { crisis?: boolean } = {}) {
  return (
    <aside className="notices" aria-label="About this episode">
      <p>
        <strong>AI-generated.</strong> This episode was written by an AI model from two character sheets, not by a
        person, and nobody steered it. Every character is one of the show&apos;s fictional adults.
      </p>
      {crisis && <CrisisResources />}
    </aside>
  );
}
