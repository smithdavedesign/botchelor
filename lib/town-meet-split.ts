/**
 * The /meet front-door test's two doors (lib/meet-door.ts, which app/meet/route.ts and app/meet/[who]/route.ts answer
 * with; docs/PRDs/walkable-heartsease.md, "How we'll know"): pure, for tests.
 */
import { textSlug } from "./clip-text-path";
import { TOWN_SPOTS } from "./town";
import { TOWN_FIRST_SLUG, type TownPhase } from "./town-map";
import { townOverview, type TownFacts } from "./town-now";

export const MEET_COOKIE = "bz_meet";
export type MeetArm = "town" | "text";

/** Half and half, from a number in [0, 1). */
export const meetArm = (roll: number): MeetArm => (roll < 0.5 ? "town" : "text");

/** The door a browser was dealt before, from its Cookie header; null when it has none (or one that names no door). */
export function meetArmOf(cookie: string | null | undefined): MeetArm | null {
  return (/(?:^|;\s*)bz_meet=(town|text)\s*(?:;|$)/.exec(cookie ?? "")?.[1] as MeetArm | undefined) ?? null;
}

/** How long a browser keeps its door: the length of the test. */
export const MEET_DAYS = 60;

/**
 * The door stays with the browser for the length of the test: a returning visitor, by either address (/meet or
 * /meet/<who>), sees the same one. Only /meet's own addresses are sent it (Path=/meet), so it never rides along to the
 * pages, where any bz_ cookie keeps a first visit off the copy Cloudflare keeps (lib/edge-cache.ts); no script reads
 * it (HttpOnly); and like the session cookies it is Secure in production (lib/http.ts).
 */
export const meetCookie = (arm: MeetArm, secure = process.env.NODE_ENV === "production"): string =>
  `${MEET_COOKIE}=${arm}; Path=/meet; Max-Age=${MEET_DAYS * 24 * 3600}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

/**
 * The times of day a /meet/<who> town door may pin, in the order tried: the evening first, as the street page draws the
 * evening when it isn't told a time (app/town/[slug]/page.tsx), then the day, then late.
 */
export const MEET_PHASES = ["evening", "afternoon", "morning", "late"] as const satisfies readonly TownPhase[];

/** Where a /meet/<who> town door lands: the street, and the time of day to pin (null: the visitor's own clock). */
export type MeetStop = { slug: string; phase: TownPhase | null };

/**
 * The street someone can be walked up to and talked to on, for a /meet/<who> town door. Pure. When they are on the same
 * street at every time of day (the season's lead, up at the house), the page keeps the visitor's own clock; otherwise
 * the first time of day they are out somewhere is pinned (?t=), so the find walks up to them whatever the visitor's
 * clock says (TownStreet: at another hour they are somewhere else). Null for someone nobody can talk to in town at any
 * hour (a premium character, someone with no place in it): those addresses are kept out of the test.
 */
export function meetStop(f: TownFacts, id: string): MeetStop | null {
  const streets = MEET_PHASES.map((phase) => townOverview(f, phase).find((s) => s.people.some((p) => p.id === id && p.talk))?.slug ?? null);
  const i = streets.findIndex((s) => s !== null);
  if (i < 0) return null;
  return streets.every((s) => s === streets[i]) ? { slug: streets[i]!, phase: null } : { slug: streets[i]!, phase: MEET_PHASES[i] };
}

/**
 * Who a /meet/<who> arrival is counted under (lib/landing-counts.ts): a house character's short name, anyone else as
 * "other", so the counts can't grow with every character on the site.
 */
export const meetWho = (id: string): string => (TOWN_SPOTS[id] ? textSlug(id) : "other");

/**
 * The town door's address: tagged like a clip's link so both doors read the same in the log. From /meet/<who>, the
 * street they are on with ?find= (TownStreet walks straight up to them) and the time of day it pins; bare /meet with no
 * one to find, the first street.
 */
export function meetLanding(source: string, season: string, at: { id: string; stop: MeetStop } | null = null): string {
  const q = new URLSearchParams({ utm_source: source, utm_medium: "video", utm_campaign: `season-${season}`, utm_content: "meet-town" });
  if (at) {
    q.set("find", at.id);
    if (at.stop.phase) q.set("t", at.stop.phase);
  }
  return `/town/${at?.stop.slug ?? TOWN_FIRST_SLUG}?${q.toString()}`;
}
