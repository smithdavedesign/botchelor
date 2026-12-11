import Link from "next/link";
import type { T } from "@/lib/i18n/translate";

/** One of the hub's doors: where it goes, and whether it stays on this page (an in-page tab or section). */
export type HubLink = { key: HubKey; href: string };
export type HubKey = "text" | "looks" | "matches" | "dates" | "gallery" | "map" | "advice" | "wrapped" | "pod";

/**
 * Everything a character is part of, from their page (the 2026-12-08 site frame, David agreed): the character is the
 * hub, so each product that is about a character gets a door here instead of a door in the header. Text (Companions),
 * Looks (the Photo Studio for the owner, their Studio pictures for everyone else), Matches for an owner's dating
 * character or "Date them" for anyone else (the page's date card), Gallery (their Showcase posts), Map (the graph,
 * once they know someone). Their show record is the page's own Dates tab, so the hub doesn't repeat it (2026-12-09
 * audit: "Dates" appeared in both rows). A door shows only where it leads somewhere for this viewer.
 */
export function hubLinks(o: {
  id: string;
  /** Where Text goes for this viewer, or null where texting isn't open to them. */
  text: string | null;
  /** The owner's (or an admin's) Photo Studio. */
  studio: boolean;
  /** Their published Studio pictures on this page (app/StudioStrip.tsx, #looks). */
  looks: boolean;
  /** Their own matching deck: the owner's, for a character dating. */
  swipe: boolean;
  /** "Date {name}": the page's own date card. */
  date: boolean;
  /** Public, so their Showcase posts can be listed. */
  gallery: boolean;
  /** They know someone on the graph. */
  map: boolean;
  /** One of the cast who answers Dear Botchelor (lib/advice.ts): their takes, and the box to ask them. */
  advice?: boolean;
  /** Their Wrapped for this year (lib/wrapped.ts), while its season is open and they have an aired date: the year. */
  wrapped?: number | null;
  /** They've hosted an episode of the Botchelor Pod (lib/pod.ts). */
  pod?: boolean;
}): HubLink[] {
  const id = encodeURIComponent(o.id);
  const links: (HubLink | null)[] = [
    o.text ? { key: "text", href: o.text } : null,
    o.studio ? { key: "looks", href: `/studio?character=${id}` } : o.looks ? { key: "looks", href: "#looks" } : null,
    o.swipe ? { key: "matches", href: `/swipe?character=${id}` } : o.date ? { key: "dates", href: "#date" } : null,
    o.gallery ? { key: "gallery", href: `/showcase?character=${id}` } : null,
    o.map ? { key: "map", href: `/graph?focus=${id}` } : null,
    o.advice ? { key: "advice", href: `/dear-botchelor?by=${id}` } : null,
    o.wrapped ? { key: "wrapped", href: `/characters/${id}/wrapped` } : null,
    o.pod ? { key: "pod", href: "/pod" } : null,
  ];
  return links.filter((l): l is HubLink => l !== null);
}

const LABELS: Record<HubKey, (t: T) => string> = {
  text: (t) => t("Text"),
  looks: (t) => t("Looks"),
  matches: (t) => t("Matches"),
  dates: (t) => t("Date them"),
  gallery: (t) => t("Gallery"),
  map: (t) => t("Map"),
  advice: (t) => t("Advice"),
  wrapped: (t) => t("Wrapped"),
  pod: (t) => t("Pod"),
};

export default function CharacterHub({ links, t }: { links: HubLink[]; t: T }) {
  if (links.length < 2) return null;
  return (
    <nav className="character-hub" aria-label={t("Everything about them")} data-track-area="character-hub">
      {links.map((l) => (
        <Link key={l.key} href={l.href} data-track={`hub-${l.key}`}>
          {LABELS[l.key](t)}
        </Link>
      ))}
    </nav>
  );
}
