/**
 * Who /companion lists (app/companion/(list)/page.tsx): everybody you could talk with, narrowed by what the address asks
 * for, a page at a time. The server works it out and the browser gets the people it shows. Until 2026-12-29 it got
 * everybody and narrowed them down itself: half a megabyte for 24 faces, and "everybody" stopped at 500 of 863.
 *
 * Pure: the page and the list's controls (app/companion/CompanionBrowser.tsx, in the browser) share it.
 */
import { ART_STYLE_LABEL, ART_STYLES } from "./art-style";
import type { CompanionListItem } from "./companion";
import { clientMsg } from "./i18n/translate";
import { clampPage, pageCount, parsePage } from "./paging";
import { characterPortrait } from "./portraits";
import { STATUSES, tagsIn } from "./tags";
import { plainWords } from "./word-lists";

/** The "who" pills: every one but Everyone narrows the list. */
export const WHO = [
  { id: "all", label: clientMsg("Everyone") },
  { id: "on_show", label: clientMsg("On the show now") },
  { id: "house", label: clientMsg("House cast") },
  { id: "agent", label: clientMsg("Made by agents") },
  { id: "community", label: clientMsg("Creators'") },
  { id: "yours", label: clientMsg("Yours") },
] as const;
type Who = (typeof WHO)[number]["id"];

export const PRONOUNS = [
  { id: "any", label: clientMsg("Any pronouns") },
  { id: "she/her", label: clientMsg("She/her") },
  { id: "he/him", label: clientMsg("He/him") },
  { id: "they/them", label: clientMsg("They/them") },
] as const;
type Pronouns = (typeof PRONOUNS)[number]["id"];

/** How they're drawn (lib/art-style.ts): offered once anyone listed is drawn rather than photographed (the show's anime cast, 2026-11-08; 2.5D, 2026-11-17). */
export const STYLES = [{ id: "any", label: clientMsg("Any style") }, ...ART_STYLES.map((id) => ({ id, label: ART_STYLE_LABEL[id] }))] as const;
type Style = (typeof STYLES)[number]["id"];

/** What kind of person (lib/character-tags.ts): the type tags. */
export const TYPES = [{ id: "any", label: clientMsg("Any type"), icon: "" }, ...tagsIn("type")] as const;

/** Their love life, from the relationship graph's public layer: a private date never counts. */
export const LOVE = [{ id: "any", label: clientMsg("Any love life"), icon: "" }, ...STATUSES] as const;
type Love = (typeof LOVE)[number]["id"];

export const SORTS = [
  { id: "suggested", label: clientMsg("Suggested") },
  { id: "az", label: clientMsg("A to Z") },
  { id: "newest", label: clientMsg("Newest") },
] as const;
// No sort by age (2026-12-09 site audit, item 9): on a dating product with an adult side, "Youngest" reads badly.
type Sort = (typeof SORTS)[number]["id"];

/** What the list is asked for. `page`: how many pages of it are shown, one under the other. */
export type CompanionFilters = { q: string; who: Who; pronouns: Pronouns; style: Style; type: string; love: Love; sort: Sort; page: number };

export const NO_COMPANION_FILTERS: CompanionFilters = { q: "", who: "all", pronouns: "any", style: "any", type: "any", love: "any", sort: "suggested", page: 1 };
const NARROWING = ["q", "who", "pronouns", "style", "type", "love"] as const;
const QUERY_MAX = 80;

/** A search as it's asked: what somebody typed, without the spaces that ask for nothing. */
export const searchWords = (typed: string): string => typed.replace(/\s+/g, " ").trim().slice(0, QUERY_MAX);

const oneOf = <Id extends string>(list: readonly { id: Id }[], value: string | undefined, fallback: Id): Id => list.find((x) => x.id === value)?.id ?? fallback;

/** What an address asks for. A value the list doesn't have is no filter at all, so an old link still opens it. */
export function companionFilters(address: Record<string, string | string[] | undefined>): CompanionFilters {
  const value = (key: string) => [address[key]].flat()[0];

  return {
    q: searchWords(value("q") ?? ""),
    who: oneOf(WHO, value("who"), "all"),
    pronouns: oneOf(PRONOUNS, value("pronouns"), "any"),
    style: oneOf(STYLES, value("style"), "any"),
    type: oneOf(TYPES, value("type"), "any"),
    love: oneOf(LOVE, value("love"), "any"),
    sort: oneOf(SORTS, value("sort"), "suggested"),
    page: parsePage(address.page),
  };
}

/** The list's address with these filters: only what was picked is in it. */
export function companionsHref(filters: CompanionFilters): string {
  const picked = ([...NARROWING, "sort", "page"] as const).filter((key) => filters[key] !== NO_COMPANION_FILTERS[key]);
  const query = new URLSearchParams(picked.map((key) => [key, String(filters[key])]));

  return picked.length ? `/companion?${query}` : "/companion";
}

/** Whether they leave anybody out. */
export const isNarrowed = (filters: CompanionFilters): boolean => NARROWING.some((key) => filters[key] !== NO_COMPANION_FILTERS[key]);

export const matchesWho = (c: CompanionListItem, who: Who): boolean => who === "all" || (who === "on_show" ? c.on_show : c.source === who);
export const matchesStyle = (c: CompanionListItem, style: Style): boolean => style === "any" || c.style === style;
export const matchesType = (c: CompanionListItem, type: string): boolean => type === "any" || c.tags.some((tag) => tag === type);
export const matchesLove = (c: CompanionListItem, love: Love): boolean => love === "any" || c.status === love;

/**
 * Every word of a search is somewhere in the name, the bio or the traits, however it's written: "renee" finds Renée. One
 * without a letter in it (an emoji) is looked for as it was typed.
 */
export function matchesQuery(c: CompanionListItem, q: string): boolean {
  if (!q) return true;
  const told = `${c.name} ${c.bio} ${c.traits.join(" ")}`;
  const asked = q.split(" ").map(plainWords).filter(Boolean);
  if (!asked.length) return told.includes(q);
  const plain = plainWords(told);

  return asked.every((word) => plain.includes(word));
}

export function sorted(list: CompanionListItem[], sort: Sort): CompanionListItem[] {
  if (sort === "suggested") return list;
  const out = [...list];

  if (sort === "az") out.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "newest") out.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));

  return out;
}

/** Only people with a face are offered: an initials tile reads as broken in a storefront (yours always stay). */
export const pictured = (list: readonly CompanionListItem[]): CompanionListItem[] => list.filter((c) => Boolean(c.portrait || characterPortrait(c.id)) || c.source === "yours");

/** How many faces lead the page, big, before the search and the grid (2026-12-06 designer's-eye audit, item 1). */
export const FEATURED_FACES = 6;

/** Those faces: the first of the cast. None when there's hardly anybody else to choose from. */
export function castToStartWith(everyone: readonly CompanionListItem[]): CompanionListItem[] {
  const offered = pictured(everyone);

  return offered.length > FEATURED_FACES ? offered.filter((c) => c.house || c.on_show).slice(0, FEATURED_FACES) : [];
}

/**
 * How many tiles a page of the list holds: "Show more" puts the next page under it (2026-11-08 UI audit, item 4: all 173
 * at once ran 58 phone screens and ~11,700 words).
 */
export const COMPANIONS_PAGE = 24;

/** What the page hands its list. */
export type CompanionsList = {
  people: CompanionListItem[];
  /** How many the filters find, and how many there are without any. */
  found: number;
  total: number;
  /** The pills worth showing, with how many each holds: one that leaves the list as it is narrows nothing. */
  who: { id: Who; label: string; n: number }[];
  /** What the menus offer: only what somebody here is, and what's picked. A menu entry with nobody behind it is a dead end. */
  drawn: boolean;
  types: string[];
  loves: Love[];
  /** What a tile says of each person: only what tells them apart. */
  badges: { show: boolean; source: boolean };
};

/**
 * The list for these filters, out of everybody somebody could talk with (lib/companion.ts listCompanions). `read` gives a
 * person as the page shows them (lib/cast-words.ts, which only the server has); a search finds them by either wording.
 */
export function companionsList(
  everyone: readonly CompanionListItem[],
  filters: CompanionFilters,
  read: (c: CompanionListItem) => CompanionListItem = (c) => c,
): CompanionsList {
  const all = pictured(everyone);
  const found = sorted(
    all.filter(
      (c) =>
        matchesWho(c, filters.who) &&
        (filters.pronouns === "any" || c.pronouns === filters.pronouns) &&
        matchesStyle(c, filters.style) &&
        matchesType(c, filters.type) &&
        matchesLove(c, filters.love) &&
        (matchesQuery(c, filters.q) || matchesQuery(read(c), filters.q)),
    ),
    filters.sort,
  );
  const pages = clampPage(filters.page, pageCount(found.length, COMPANIONS_PAGE));

  return {
    people: found.slice(0, pages * COMPANIONS_PAGE).map(read),
    found: found.length,
    total: all.length,
    who: WHO.flatMap(({ id, label }) => {
      const n = all.filter((c) => matchesWho(c, id)).length;

      return id === "all" || id === filters.who || (n > 0 && n < all.length) ? [{ id, label, n }] : [];
    }),
    drawn: filters.style !== "any" || all.some((c) => c.style !== "realistic"),
    types: TYPES.map(({ id }) => id).filter((id) => id === "any" || id === filters.type || all.some((c) => matchesType(c, id))),
    loves: LOVE.map(({ id }) => id).filter((id) => id === "any" || id === filters.love || all.some((c) => matchesLove(c, id))),
    badges: { show: all.some((c) => !c.on_show), source: new Set(all.map((c) => c.source)).size > 1 },
  };
}
