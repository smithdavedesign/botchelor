"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import IntentLink from "@/app/IntentLink";

/**
 * Where the season's arc runs under the header (the design system's all-screens board, 2026-11-11): the show's
 * spectator pages, the ones about the season itself. Not on the theater (it takes the whole screen), nor on the pages
 * about you (create, matches, account, pricing), where the season isn't the subject. The characters directory counts:
 * it opens on this season's cast (2026-11-13 live review: it and /seasons, now /shows/botchelor, were the two show pages without the strip).
 */
const SPECTATOR = [/^\/$/, /^\/watch\/?$/, /^\/showcase\/?$/, /^\/reunion\/?$/, /^\/house\/?$/, /^\/shows\/botchelor(\/|$)/, /^\/characters\/?$/, /^\/cast\/?$/, /^\/reviews\/?$/, /^\/graph\/?$/, /^\/episodes\/[^/]+\/?$/, /^\/couples\//, /^\/mixers\//, /^\/casting\/?$/, /^\/doubles\//];

export function onSpectatorPage(path: string): boolean {
  return SPECTATOR.some((re) => re.test(path));
}

/**
 * `tabs`: the show's rooms (app/ShowTabs.tsx), already in the reader's language. On a room's own page (Watch, House,
 * Season, Shows) they ride on the strip's row on a wide screen, and the page's own row of tabs steps aside (app/ux/
 * eye-pass.css): four bands stood above Watch's content (2026-12-06 designer's-eye audit, item 14).
 */
export default function SeasonStrip({ children, tabs = [] }: { children: ReactNode; tabs?: readonly { href: string; label: string }[] }) {
  const path = usePathname() ?? "/";
  if (!onSpectatorPage(path)) return null;
  const here = tabs.find((t) => path === t.href || path === `${t.href}/`);
  return (
    <div className={here ? "season-strip has-tabs" : "season-strip"}>
      {children}
      {here && (
        <nav className="tabs show-tabs season-strip-tabs" aria-label={tabsLabel(tabs)}>
          {tabs.map((t) => (
            <IntentLink key={t.href} href={t.href} aria-current={t === here ? "page" : undefined}>
              {t.label}
            </IntentLink>
          ))}
        </nav>
      )}
    </div>
  );
}

/** The nav's name: the rooms' own words stand in, so the strip needs no string of its own. */
const tabsLabel = (tabs: readonly { label: string }[]) => tabs.map((t) => t.label).join(" · ");
