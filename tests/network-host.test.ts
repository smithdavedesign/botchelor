// The network's host (lib/network-host.ts; docs/PRDs/heartsease-world.md, phase 3): one of the house cast opens the
// Awards night. Pure: who, and what she says.
import { describe, expect, it } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { AWARDS_OPENINGS, awardsHost, networkHost } from "@/lib/network-host";
import { POD_HOSTS } from "@/lib/pod";
import { checkSheetText, checkShowText } from "@/lib/safety";
import { ENDING_WORDS } from "@/lib/tabloid";

const none = new Set<string>();

describe("who hosts", () => {
  it("is the gossip chair's first choice, somebody in the house cast", () => {
    const host = networkHost(none)!;
    expect(host.id).toBe(POD_HOSTS.gossip[0]);
    expect(HOUSE_CHARACTERS.some((c) => c.id === host.id && c.name === host.name)).toBe(true);
    expect(host.name.startsWith(host.first)).toBe(true);
  });

  it("is never somebody who is up for a title that night: the next in the chair steps in", () => {
    expect(networkHost(new Set([POD_HOSTS.gossip[0]]))!.id).toBe(POD_HOSTS.gossip[1]);
    expect(networkHost(new Set(POD_HOSTS.gossip.slice(0, 2)))!.id).toBe(POD_HOSTS.gossip[2]);
    expect(networkHost(new Set(POD_HOSTS.gossip))).toBeNull();
    expect(awardsHost(2026, new Set(POD_HOSTS.gossip))).toBeNull();
  });
});

describe("what she opens the night with", () => {
  it("is one written line a year, the same every time that year is read", () => {
    const line = awardsHost(2026, none)!.line;
    expect(AWARDS_OPENINGS).toContain(line);
    expect(awardsHost(2026, none)!.line).toBe(line);
    // Whoever is in the chair that year says that year's line.
    expect(awardsHost(2026, new Set([POD_HOSTS.gossip[0]]))!.line).toBe(line);
    // Over the years every line gets said.
    expect(new Set(Array.from({ length: 40 }, (_, i) => awardsHost(2026 + i, none)!.line)).size).toBe(AWARDS_OPENINGS.length);
  });

  it("every opening passes the show's checks and says nothing of how a date ended", () => {
    for (const line of AWARDS_OPENINGS) {
      expect(checkSheetText({ line }).ok, line).toBe(true);
      expect(checkShowText({ line }).ok, line).toBe(true);
      expect(line, line).not.toMatch(ENDING_WORDS);
      expect(line.length, line).toBeLessThanOrEqual(160);
    }
  });
});
