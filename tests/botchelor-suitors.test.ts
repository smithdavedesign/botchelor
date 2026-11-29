import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditionBlocks } from "@/lib/auditions";
import { leadSuitorPronouns, setLeadOverride, setSuitorPicks, suitorPicks, suitorQueue } from "@/lib/season-cast";
import { suitorPronouns } from "@/lib/season-format";
import { setSeasonFormat } from "@/lib/season-format-store";
import { startTestDb } from "./helpers";

// David 2026-11-29: "one smoking hot guy and a bunch of women swooning and fighting for him". A lead's suitors are the
// lead's opposite, and the producers can pick them (house characters included) on /admin/season.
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

const SEASON = "2026-12-01";

async function char(id: string, pronouns: string | null, extra: { house?: boolean; visibility?: string; owner?: string; via?: string } = {}) {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via, pronouns)
     values ($1, $2, $3, $1, 30, 'A story.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', $4, true, $5, $6)
     on conflict (id) do update set pronouns = excluded.pronouns, is_house = excluded.is_house, visibility = excluded.visibility`,
    [id, extra.owner ?? `owner-${id}`, extra.house ?? false, extra.visibility ?? "public", extra.via ?? "web", pronouns],
  );
}

describe("a lead's suitors are the lead's opposite", () => {
  it("maps the lead's pronouns", () => {
    expect(suitorPronouns("he/him")).toBe("she/her");
    expect(suitorPronouns("she/her")).toBe("he/him");
    expect(suitorPronouns("they/them")).toBeNull();
    expect(suitorPronouns(null)).toBeNull();
  });

  it("the producers' picks come in order, only the lead's opposite and public, and fill the queue before the house's fill", async () => {
    await char("lead-teo", "he/him", { house: true });
    await char("nell", "she/her", { house: true });
    await char("marisol", "she/her", { house: true });
    await char("boaz", "he/him", { house: true });
    await char("hidden", "she/her", { visibility: "private" });
    expect(await leadSuitorPronouns(t.db, "lead-teo")).toBe("she/her");
    await setSuitorPicks(t.db, SEASON, ["marisol", "boaz", "hidden", "nell"]);
    expect(await suitorPicks(t.db, SEASON, "she/her")).toEqual(["marisol", "nell"]);
    expect(await suitorQueue(t.db, SEASON, "lead-teo", 7)).toEqual(["marisol", "nell"]);
    expect(await suitorQueue(t.db, SEASON, "lead-teo", 1)).toEqual(["marisol"]);
    // Clearing them leaves nobody (no auditions, no agent-made fill here).
    await setSuitorPicks(t.db, SEASON, []);
    expect(await suitorQueue(t.db, SEASON, "lead-teo", 7)).toEqual([]);
  });

  it("an approved audition goes first, but only when it's the lead's opposite", async () => {
    await char("lead-teo", "he/him", { house: true });
    await char("fan-she", "she/her");
    await char("fan-he", "he/him");
    await char("nell", "she/her", { house: true });
    for (const id of ["fan-he", "fan-she"]) {
      await t.db.query(`insert into cast_auditions (season_id, character_id, owner_id, status, decided_at) values ($1, $2, $3, 'approved', now())`, [SEASON, id, `owner-${id}`]);
    }
    await setSuitorPicks(t.db, SEASON, ["nell"]);
    expect(await suitorQueue(t.db, SEASON, "lead-teo", 7)).toEqual(["fan-she", "nell"]);
  });

  it("the casting page tells a he/him character it can't apply to a he/him lead's season", async () => {
    await setSeasonFormat(t.db, SEASON, "botchelor");
    await char("house-teo", "he/him", { house: true });
    await setLeadOverride(t.db, SEASON, "house-teo");
    await char("mine-he", "he/him", { owner: "me" });
    await char("mine-she", "she/her", { owner: "me" });
    const now = new Date(Date.UTC(2026, 10, 29, 12));
    expect(await auditionBlocks(t.db, { userId: "me", authenticated: false }, "mine-he", now)).toContain("suitors_women");
    expect(await auditionBlocks(t.db, { userId: "me", authenticated: false }, "mine-she", now)).not.toContain("suitors_women");
  });
});

describe("the producers' agendas (lib/cast-secrets.ts PRODUCER_SECRETS)", () => {
  it("are short, pass the show's checks, and take a cast member's last secret", async () => {
    const { PRODUCER_SECRETS, SECRET_MAX, SECRETS_PER_CAST, withAgenda, dealtSecrets } = await import("@/lib/cast-secrets");
    const { checkShowText } = await import("@/lib/safety");
    const { suggestiveIn } = await import("@/lib/roleplays");
    for (const [season, bySeason] of Object.entries(PRODUCER_SECRETS)) {
      for (const [id, agenda] of Object.entries(bySeason)) {
        expect(agenda.length, id).toBeLessThanOrEqual(SECRET_MAX);
        expect(checkShowText({ secret: agenda }).ok, `${id}: ${agenda}`).toBe(true);
        expect(suggestiveIn(agenda), id).toBeFalsy();
        const list = withAgenda(dealtSecrets(id, season), id, season);
        expect(list).toHaveLength(SECRETS_PER_CAST);
        expect(list[SECRETS_PER_CAST - 1]).toBe(agenda);
      }
    }
    expect(withAgenda(["a", "b", "c"], "house-nobody", SEASON)).toEqual(["a", "b", "c"]);
  });

  it("a suitor who isn't house cast keeps secrets only when the producers wrote them an agenda", async () => {
    const { secretCastIds, PRODUCER_SECRETS } = await import("@/lib/cast-secrets");
    const { setSeasonCastForTests } = await import("@/lib/season-cast");
    const withAgenda = Object.keys(PRODUCER_SECRETS[SEASON]).find((id) => !id.startsWith("house-"))!;
    expect(withAgenda).toBeTruthy();
    try {
      setSeasonCastForTests(["house-teo"], [withAgenda, "someones-own-character", "house-nell"], "house-teo");
      const ids = secretCastIds(new Date(Date.UTC(2026, 11, 3, 12)));
      expect(ids).toContain(withAgenda);
      expect(ids).toContain("house-nell");
      expect(ids).not.toContain("someones-own-character");
    } finally {
      setSeasonCastForTests(null);
    }
  });

  it("a house character with no owner on file can be picked (house rows carry a null owner_id)", async () => {
    await char("lead-teo", "he/him", { house: true });
    await char("house-no-owner", "she/her", { house: true });
    await t.db.query(`update characters set owner_id = null where id = 'house-no-owner'`).catch(() => {});
    await setSuitorPicks(t.db, SEASON, ["house-no-owner"]);
    expect(await suitorPicks(t.db, SEASON, "she/her")).toEqual(["house-no-owner"]);
  });
});

describe("the poster before the 1st (lib/season-page.ts loadSeasonPoster)", () => {
  it("shows the producers' picks as the suitors once there are any", async () => {
    const { loadSeasonPoster } = await import("@/lib/season-page");
    const { seasonFormat } = await import("@/lib/season-format");
    await setSeasonFormat(t.db, SEASON, "botchelor");
    await char("house-teo", "he/him", { house: true });
    await setLeadOverride(t.db, SEASON, "house-teo");
    await char("nell", "she/her", { house: true });
    await char("marisol", "she/her", { house: true });
    const now = new Date(Date.UTC(2026, 10, 29, 12));
    expect((await loadSeasonPoster(t.db, SEASON, "preseason", seasonFormat("botchelor"), now)).facesAre).toBe("auditions");
    await setSuitorPicks(t.db, SEASON, ["marisol", "nell"]);
    const d = await loadSeasonPoster(t.db, SEASON, "preseason", seasonFormat("botchelor"), now);
    expect(d.facesAre).toBe("suitors");
    expect(d.faces.map((f) => f.id)).toEqual(["marisol", "nell"]);
  });
});
