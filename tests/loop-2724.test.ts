import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { afterDateLines } from "@/lib/after-date-text";
import { lifeLines } from "@/lib/character-life";
import type { SideOutcome } from "@/lib/engine";
import { getEpisodeView } from "@/lib/game";
import { tellingCue } from "@/lib/quality";
import { setupEpisode, startTestDb, userIdOf } from "./helpers";

// #2724 (the 2026-12-07-0610 run): debrief.liked came back as the engine's bare matched word, "sit", on two dates.

const side = (o: Partial<SideOutcome> = {}): SideOutcome => ({ wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null, ...o });

describe("#2724: a cue too slight to say isn't said", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => t.close());
  beforeEach(async () => t.reset());

  it("a bare everyday word says nothing; a telling one does", () => {
    for (const cue of ["sit", "ask", "check", "thing"]) expect(tellingCue(cue), cue).toBe(false);
    for (const cue of ["lighthouses", "patience", "night market"]) expect(tellingCue(cue), cue).toBe(true);
  });

  it("the debrief's liked is null for one, and the stored outcome keeps it", async () => {
    const { creator, episode } = await setupEpisode("friends");
    const liked = async (want_met: string) => {
      await t.db.query(`update episodes set sides = $2::jsonb where id = $1`, [episode.id, JSON.stringify([side({ want_met }), side()])]);
      return (await getEpisodeView(t.db, episode.id, userIdOf(creator)))?.debrief?.liked;
    };
    expect(await liked("sit")).toBeNull();
    expect((await t.db.query<{ w: string }>(`select sides->0->>'want_met' as w from episodes where id = $1`, [episode.id])).rows[0].w).toBe("sit");
    expect(await liked("lighthouses")).toBe("lighthouses");
  });

  it("a text home doesn't quote one", () => {
    const after = (o: Partial<SideOutcome>, ending: "second_date" | "friends" = "second_date") =>
      afterDateLines({ ending, date_number: null, names: ["Lexi Marlowe", "Teo Varga"], venue: null, reflections: null, sides: [side(o), side()] }, "a").join(" ");
    expect(after({ want_met: "sit" })).toContain("There was a moment in there I keep replaying.");
    expect(after({ want_met: "lighthouses" })).toContain('"lighthouses"');
    expect(after({ dealbreaker_hit: "sit" }, "friends")).not.toContain("sit");
    const life = (o: Partial<SideOutcome>) => lifeLines({ ending: "second_date", partner: "Teo Varga", venue: null, reflection: null, mine: side(o) })[1];
    expect(life({ want_met: "sit" })).toBe("It went well. Teo wants to see me again, and I think I do too.");
    expect(life({ want_met: "lighthouses" })).toContain('"lighthouses"');
  });
});
