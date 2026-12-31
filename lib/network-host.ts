/**
 * The network's host (the Heartsease world PRD, phase 3, "the network's own faces": "a host character for reunions and
 * award nights"; the producer who leaks what's coming is lib/producer-leak.ts). Not a new person: one of the house cast,
 * the same chair as the Pod's gossip (lib/pod.ts POD_HOSTS), so the host is somebody you can text.
 *
 *  - Who: the chair's first choice who isn't up for anything that night. A host never hands herself a title.
 *  - What she says: one written opening, dealt from the year, so a night keeps its line. The show's own words, in
 *    English like its scenes and the speeches. Nothing about any date, so never how one ended.
 *  - Pure: no table, no model. It rides on the night that shows it (AWARDS_NIGHT=0 shows neither).
 */
import { seedFrom } from "./engine";
import { HOUSE_CHARACTERS } from "./house";
import { shortName } from "./names";
import { POD_HOSTS } from "./pod";

export type NetworkHost = { id: string; name: string; first: string; line: string };

/** What the host opens an Awards night with. Each fits any of the chair's three. */
export const AWARDS_OPENINGS: readonly string[] = [
  "Good evening, Heartsease. The votes are yours, the envelopes are mine, and the sea air has already ruined my cards.",
  "Welcome to the end of the pier. Every name I read tonight, you put there. Take it up with yourselves.",
  "They asked me to keep this short. I asked them who they thought they'd booked.",
];

const houseById = new Map(HOUSE_CHARACTERS.map((c) => [c.id, c]));

/** The network's host on a night, given who is up for something (pure); null when the whole chair is. */
export function networkHost(taken: ReadonlySet<string>): Omit<NetworkHost, "line"> | null {
  const id = POD_HOSTS.gossip.find((h) => !taken.has(h) && houseById.has(h));
  const c = id ? houseById.get(id) : undefined;
  return c ? { id: c.id, name: c.name, first: shortName(c.name) } : null;
}

/** A year's Awards night host and her opening (pure): the same for that year for good. */
export function awardsHost(year: number, taken: ReadonlySet<string>): NetworkHost | null {
  const host = networkHost(taken);
  return host ? { ...host, line: AWARDS_OPENINGS[seedFrom("awards-host", String(year)) % AWARDS_OPENINGS.length] } : null;
}
