"use client";

import Icon, { type IconName } from "@/app/Icon";
import IntentLink from "@/app/IntentLink";
import { atLink, SHOW_PAGES, type NavLink } from "@/app/Nav";
import { useT } from "@/app/I18nProvider";
import { usePagePath } from "@/app/usePagePath";
import { msg } from "@/lib/i18n/translate";

type Tab = NavLink & { icon: IconName };

/**
 * The phone's tab bar (the 2026-11-14 design audit: "on mobile everything hides behind a hamburger; a four-item bottom
 * bar would cut taps on the phone-first surfaces"): Watch · Companions · Characters · Create · You, the header's own
 * doors (app/Nav.tsx; since 2026-12-08). Companions is current on every thread list (/companion, /chat, /matches). The
 * hamburger keeps everything else.
 *
 * `town` (the walkable town is on, lib/town-map.ts townOn; 2027-01-01): Town takes Characters' place, so the bar is
 * Watch · Companions · Town · Create · You. The town's door was only in the menu on a phone, and in the 30 days to
 * 2027-01-01 three outside browsers opened the town at all; the Characters tab wasn't pressed once on a phone in 60
 * days, and stays in the menu. Five tabs still: a sixth cuts "Companions" at 390px.
 *
 * `chat: false` (NAV_CHAT=0) is the bar before 2026-11-15: Watch · Characters · Companions · You, Companions a tab only
 * while companions are open, Characters current on /companion otherwise.
 */
export function tabBarTabs(companions: boolean, chat = true, hasCharacter = true, town = false): readonly Tab[] {
  // The show's own tabs (app/ShowTabs.tsx: Watch · House · Season · Shows) and a season's page are all the Watch door.
  const watch: Tab = { href: "/watch", label: msg("Watch"), icon: "tv", also: SHOW_PAGES };
  const you: Tab = { href: "/account", label: msg("You"), icon: "user" };
  if (chat) {
    return [
      { ...watch, also: [...SHOW_PAGES, "/dates"] },
      { href: "/companion", label: msg("Companions"), icon: "chat", also: ["/chat", "/matches", "/swipe", "/messages"] },
      // The town while it is on (a street hides the bar: the map is the whole window, so this is current on /town only).
      // Else Characters: the Constellation (/graph) and the Gallery (/showcase) are Characters as a map and as pictures.
      town ? { href: "/town", label: msg("Town"), icon: "pin" } : { href: "/characters", label: msg("Characters"), icon: "users", also: ["/graph", "/showcase", "/reels"] },
      // Create: an owner's own Studio, a newcomer's builder (app/Nav.tsx navLinks: the same rule).
      hasCharacter ? { href: "/studio", label: msg("Create"), icon: "sparkles", also: ["/create"] } : { href: "/create", label: msg("Create"), icon: "sparkles", also: ["/studio"] },
      you,
    ];
  }
  const characters: Tab = { href: "/characters", label: msg("Characters"), icon: "users", also: companions ? [] : ["/companion"] };
  const companion: Tab = { href: "/companion", label: msg("Companions"), icon: "chat" };
  return companions ? [watch, characters, companion, you] : [watch, characters, you];
}

/**
 * Where it never shows, by address: the full-screen surfaces and the pages that aren't the show's. The watch room
 * (/watch/<id>, its own dock at the foot), the step-in stage, a companion chat (/companion/<id>, its composer at the
 * foot), the swipe deck and a message thread (the whole screen on a phone), the character builder (its Next bar at the
 * foot) and the page that brings one in from another app (its form is a phone's whole screen), a street of the town (/town/<slug>: the map is the whole window, its pad and its action button in the bottom
 * corners; /town itself is a page of links and keeps the bar), the 18+ gate, After Dark, the admin pages and email
 * links. The theater (an episode's ?play=1 replay included) and the other full-screen views are classes, not addresses:
 * app/ux/chrome.css hides the bar there, from the same list the floating Feedback button uses (app/globals.css,
 * "people's feedback").
 */
const HIDDEN = [
  /^\/gate\/?$/,
  /^\/(admin|after-dark)(\/|$)/,
  /^\/email\//,
  /^\/watch\/[^/]+/,
  /^\/step-in\/[^/]+/,
  /^\/companion\/(?!plan(\/|$))[^/]+\/?$/,
  /^\/swipe(\/|$)/,
  /^\/messages\/[^/]+\/[^/]+/,
  /^\/create(\/|$)/,
  /^\/import\/?$/,
  /^\/town\/[^/]+/,
];

export function tabBarShowsOn(path: string): boolean {
  return !HIDDEN.some((re) => re.test(path));
}

/**
 * Phones only (app/ux/chrome.css shows it up to 720px). The outer element stays in the page's flow at the bar's height,
 * so the foot of every page scrolls clear of it, and wherever the bar is hidden that room goes with it. Its tabs are
 * prefetched on intent only (app/IntentLink.tsx), which on a phone means never: the bar is on screen on every page.
 */
export default function PhoneTabBar({ companions = false, chat = true, unread = 0, hasCharacter = true, town = false }: { companions?: boolean; chat?: boolean; /** The walkable town is on: its tab takes Characters' place. */ town?: boolean; /** Unread texts of both kinds: a dot on Companions. */ unread?: number; /** The viewer has a character: Create opens on their own Studio. */ hasCharacter?: boolean }) {
  const pathname = usePagePath();
  const tr = useT();
  if (!tabBarShowsOn(pathname)) return null;
  return (
    <div className="tabbar">
      <nav className="tabbar-nav" aria-label={tr("Sections")}>
        {tabBarTabs(companions, chat, hasCharacter, town).map((t) => {
          const here = atLink(t, pathname);
          return (
            <IntentLink key={t.href} href={t.href} className="tabbar-tab" aria-current={here ? "page" : undefined}>
              <span className="tabbar-icon-wrap">
                <Icon name={t.icon} className="tabbar-icon" />
                {t.href === "/companion" && unread > 0 && <span className="tabbar-dot" aria-label={tr("{n} unread", { n: unread })} />}
              </span>
              <span className="tabbar-label">{tr(t.label)}</span>
            </IntentLink>
          );
        })}
      </nav>
    </div>
  );
}
