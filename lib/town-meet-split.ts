/**
 * The /meet front-door test's two arms (app/meet/route.ts; docs/PRDs/walkable-heartsease.md): pure, for tests.
 */
import { TOWN_FIRST_SLUG } from "./town-map";

export const MEET_COOKIE = "bz_meet";
export type MeetArm = "town" | "text";

/** Half and half, from a number in [0, 1). */
export const meetArm = (roll: number): MeetArm => (roll < 0.5 ? "town" : "text");

/** The arm stays with the browser for the length of the test (60 days): a returning visitor sees the same door. */
export const meetCookie = (arm: MeetArm): string => `${MEET_COOKIE}=${arm}; Path=/; Max-Age=${60 * 24 * 3600}; SameSite=Lax`;

/** The town arm's address: the first street, tagged like a clip's link so both arms read the same in the log. */
export function meetLanding(source: string, season: string): string {
  const q = new URLSearchParams({ utm_source: source, utm_medium: "video", utm_campaign: `season-${season}`, utm_content: "meet-town" });
  return `/town/${TOWN_FIRST_SLUG}?${q.toString()}`;
}
