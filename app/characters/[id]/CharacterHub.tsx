import Link from "next/link";
import type { T } from "@/lib/i18n/translate";

/** One of the hub's doors: where it goes, and whether it stays on this page (an in-page tab or section). */
export type HubLink = { key: HubKey; href: string };
export type HubKey = "shows" | "text" | "looks" | "dates" | "gallery" | "map";

/**
 * Everything a character is part of, from their page (the 2026-12-08 site frame, David agreed): the character is the
 * hub, so each product that is about a character gets a door here instead of a door in the header. Shows (their dates
 * on the show), Text (Companions), Looks (the Photo Studio), Dates (matching), Gallery (their Showcase posts), Map (the
 * graph, once they know someone). A door shows only where it leads somewhere for this viewer, and a new product about
 * a character adds one here.
 */
export function hubLinks(o: {
  id: string;
  /** Their show record, an in-page tab. */
  shows: boolean;
  /** Where Text goes for this viewer, or null where texting isn't open to them. */
  text: string | null;
  /** The owner's (or an admin's) Photo Studio. */
  studio: boolean;
  /** Their own matching deck: the owner's, for a character dating. */
  swipe: boolean;
  /** "Date {name}": the page's own date card. */
  date: boolean;
  /** Public, so their Showcase posts can be listed. */
  gallery: boolean;
  /** They know someone on the graph. */
  map: boolean;
}): HubLink[] {
  const id = encodeURIComponent(o.id);
  const links: (HubLink | null)[] = [
    o.shows ? { key: "shows", href: "#dates" } : null,
    o.text ? { key: "text", href: o.text } : null,
    o.studio ? { key: "looks", href: `/studio?character=${id}` } : null,
    o.swipe ? { key: "dates", href: `/swipe?character=${id}` } : o.date ? { key: "dates", href: "#date" } : null,
    o.gallery ? { key: "gallery", href: `/showcase?character=${id}` } : null,
    o.map ? { key: "map", href: `/graph?focus=${id}` } : null,
  ];
  return links.filter((l): l is HubLink => l !== null);
}

const LABELS: Record<HubKey, (t: T) => string> = {
  shows: (t) => t("Shows"),
  text: (t) => t("Text"),
  looks: (t) => t("Looks"),
  dates: (t) => t("Dates"),
  gallery: (t) => t("Gallery"),
  map: (t) => t("Map"),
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
