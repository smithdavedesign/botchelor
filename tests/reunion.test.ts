import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { api, HOUSE_PARTNER_ID, newUserCookie, setupEpisode, startTestDb, validCharacter } from "./helpers";
import { getReunion } from "@/lib/reunion";
import { DELETED_OWNER } from "@/lib/rules";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setSeasonCastForTests } from "@/lib/season-cast";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

describe("the reunion special", () => {
  it("is empty and graceful before there is any history", async () => {
    const r = await getReunion(t.db);
    expect(r.stats).toEqual({ couples: 0, second_dates: 0, aired: 0 });
    expect(r.couples).toEqual([]);
    expect(r.confessionals).toEqual([]);
    expect(r.awards).toEqual([]);
  });

  it("names no golden couple while a Botchelor season runs: it would read as calling the final rose", async () => {
    const a = await setupEpisode("second_date");
    await api.reveal(a.episode.id, a.creator);
    setSeasonCastForTests([HOUSE_CHARACTERS[0].id], [], HOUSE_CHARACTERS[0].id);
    try {
      expect((await getReunion(t.db)).awards.map((x) => x.title).some((x) => x.includes("golden couple"))).toBe(false);
    } finally {
      // Back to the whole roster (tests/helpers.ts), not the real rotation: the tests below date HOUSE_CHARACTERS[0],
      // who isn't on every month's cast (#2720: they failed with the clock 45 days ahead).
      setSeasonCastForTests(HOUSE_CHARACTERS.map((c) => c.id));
    }
    expect((await getReunion(t.db)).awards.map((x) => x.title).some((x) => x.includes("golden couple"))).toBe(true);
  });

  it("assembles couples, shared confessionals and awards from aired data", async () => {
    // A golden couple: a second date, aired, with its confessionals shared.
    const a = await setupEpisode("second_date");
    await api.reveal(a.episode.id, a.creator);
    await api.shareConfessionals(a.episode.id, true, a.creator);

    // A disaster, aired (but confessionals NOT shared).
    const b = await setupEpisode("disaster");
    await api.reveal(b.episode.id, b.creator);

    // A viewer makes a's character the fan favourite.
    await api.rateCharacter(a.character.id, "likable", newUserCookie());

    const r = await getReunion(t.db);

    expect(r.stats.aired).toBe(2);
    expect(r.stats.second_dates).toBe(1);
    expect(r.stats.couples).toBe(2);
    expect(r.couples.length).toBe(2);

    const titles = r.awards.map((x) => x.title);
    expect(titles.some((x) => x.includes("golden couple"))).toBe(true);
    // b's disaster is with the house cast: while the season runs, the special never names it (lib/show-spoilers.ts).
    expect(titles.some((x) => x.includes("Biggest disaster"))).toBe(false);
    expect(titles.some((x) => x.includes("Fan favourite"))).toBe(true);

    // Only the shared+aired confessionals make the reel (a's two lines, never b's).
    expect(r.confessionals.length).toBe(2);
    expect(r.confessionals.every((c) => c.episode_id === a.episode.id)).toBe(true);

    // The fan favourite's vote count travels beside countless words (the empty-room rule, lib/crowd-threshold.ts: the
    // page shows "1 viewer called them" only to an insider or for a crowd), and every character says who made it.
    const fav = r.awards.find((x) => x.title.includes("Fan favourite"))!;
    expect(fav.detail).toBe("Called the most likable of the season.");
    expect(fav.count).toBe(1);
    expect(fav.count_line).toBe("1 viewer called them the most likable.");
    expect(fav.chars[0].origin).toBe("person");
    expect(r.couples.every((c) => c.a.origin && c.b.origin)).toBe(true);
    expect(r.confessionals.every((c) => c.character.origin === "person" || c.character.origin === "cast")).toBe(true);

    // In the character's own pronouns (2026-11-22 audit: "10 viewers called them the most likable" about a he/him).
    await t.db.query(`update characters set pronouns = 'he/him' where id = $1`, [a.character.id]);
    const his = (await getReunion(t.db)).awards.find((x) => x.title.includes("Fan favourite"))!;
    expect(his.count_line).toBe("1 viewer called him the most likable.");
  });

  it("on a running Botchelor month counts only the lead's dates, and names no outsider the biggest disaster", async () => {
    // A disaster between two people's characters: on a classic month it is the one the special names (above). On a
    // lead month it isn't on the show (2026-12-12: the Season tab crowned "Vexille × Constance Whitaker").
    const off = await setupEpisode("disaster");
    await api.reveal(off.episode.id, off.creator);
    const other = await (await api.createCharacter(validCharacter({ name: "Wren Halloway" }), newUserCookie())).json();
    await t.db.query(
      `update episodes set character_a = case when character_a = $2 then $3 else character_a end,
                           character_b = case when character_b = $2 then $3 else character_b end where id = $1`,
      [off.episode.id, HOUSE_PARTNER_ID, other.id],
    );
    expect((await getReunion(t.db)).awards.some((x) => x.title.includes("Biggest disaster"))).toBe(true);
    await api.rateCharacter(off.character.id, "likable", newUserCookie());
    // The lead's date, with a suitor.
    const on = await setupEpisode("second_date");
    await api.reveal(on.episode.id, on.creator);
    const lead = HOUSE_PARTNER_ID;
    setSeasonCastForTests([lead], [on.character.id], lead);
    try {
      const r = await getReunion(t.db);
      expect(r.awards.some((x) => x.title.includes("Biggest disaster"))).toBe(false);
      // The fan favourite is off the show too.
      expect(r.awards.some((x) => x.title.includes("Fan favourite"))).toBe(false);
      expect(r.stats.aired).toBe(1);
      expect(r.couples.map((c) => [c.a.id, c.b.id].sort().join("|"))).toEqual([[on.character.id, lead].sort().join("|")]);
      // A suitor's fan votes count.
      await api.rateCharacter(on.character.id, "likable", newUserCookie());
      expect((await getReunion(t.db)).awards.find((x) => x.title.includes("Fan favourite"))?.name).toBe(on.character.name);
    } finally {
      setSeasonCastForTests(HOUSE_CHARACTERS.map((c) => c.id));
    }
  });

  it("a deleted account's character never wins: its disaster is not the Biggest disaster, its dates don't count", async () => {
    // The worst date of the season, by a character whose account has since been deleted (lib/account.ts leaves the
    // character, renamed, under DELETED_OWNER).
    const gone = await setupEpisode("disaster");
    await api.reveal(gone.episode.id, gone.creator);
    await t.db.query(`update characters set owner_id = $2, name = 'A former viewer' where id = $1`, [gone.character.id, DELETED_OWNER]);
    await api.rateCharacter(gone.character.id, "likable", newUserCookie());

    const none = await getReunion(t.db);
    expect(none.awards.map((x) => x.title)).toEqual([]);
    expect(none.stats.aired).toBe(0);
    expect(none.couples).toEqual([]);

    // A live account's disaster, aired later, is the one the special names (with someone's character, not the house's:
    // a show date is never named while the season runs).
    const live = await setupEpisode("disaster");
    await api.reveal(live.episode.id, live.creator);
    await t.db.query(
      `update characters set is_house = false, owner_id = 'someone-else' where id in (select character_a from episodes where id = $1 union select character_b from episodes where id = $1) and is_house`,
      [live.episode.id],
    );
    const r = await getReunion(t.db);
    const worst = r.awards.find((x) => x.title.includes("Biggest disaster"))!;
    expect(worst.name).toContain(live.character.name);
    expect(worst.name).not.toContain("A former viewer");
    expect(r.awards.some((x) => x.title.includes("Fan favourite"))).toBe(false);
    expect(r.stats.aired).toBe(1);
  });

});
