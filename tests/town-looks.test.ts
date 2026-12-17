// How somebody looks as a town figure (lib/town-looks.ts), and their look on its way to the page (lib/town-now.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { optionsFor, stepsFor, type Looks } from "@/lib/looks";
import { lookFor } from "@/lib/town-looks";
import { TOWN_LOCALS } from "@/lib/town-map";
import { townFacts, townWorld } from "@/lib/town-now";
import { BEARDS, BOTTOM_STYLES, BUILDS, CLOTH_COLOURS, EXTRAS, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, STANCES, TOP_STYLES, drawSheet, type Look } from "@/lib/town-sprite";
import { CAST_LOOKS, LOCAL_LOOKS } from "@/lib/town-cast-looks";
import { startTestDb } from "./helpers";

/** Every name in a look the art doesn't know. */
function unknown(l: Look): string[] {
  const out: string[] = [];
  const has = (list: readonly string[], name: string | undefined, what: string) => name !== undefined && !list.includes(name) && out.push(`${what}: ${name}`);
  has(BUILDS, l.build, "build");
  has(STANCES, l.stance, "stance");
  has(SKIN_TONES, l.skin, "skin");
  has(HAIR_STYLES, l.hair.style, "hair");
  for (const c of [l.hair.colour, l.hair.second, l.faceColour]) has(HAIR_COLOURS, c, "hair colour");
  has(BEARDS, l.face, "beard");
  has(TOP_STYLES, l.top.style, "top");
  has(BOTTOM_STYLES, l.bottom.style, "bottom");
  for (const c of [l.top.colour, l.top.under, l.top.trim, l.bottom.colour, l.shoes, ...(l.extras ?? []).map((e) => e.colour)]) has(CLOTH_COLOURS, c, "cloth");
  for (const e of l.extras ?? []) has(EXTRAS, e.kind, "extra");
  return out;
}

describe("how somebody looks in town (lib/town-looks.ts)", () => {
  it("knows every one of the cast and the locals, in words the art knows", () => {
    expect(HOUSE_CHARACTERS.filter((c) => !CAST_LOOKS[c.id]).map((c) => c.id)).toEqual([]);
    expect(TOWN_LOCALS.filter((l) => !LOCAL_LOOKS[l.id]).map((l) => l.id)).toEqual([]);
    for (const [id, look] of Object.entries({ ...CAST_LOOKS, ...LOCAL_LOOKS })) {
      expect(unknown(look), id).toEqual([]);
      expect(lookFor({ id, hue: 10 }), id).toBe(look);
    }
  });

  it("dresses anyone else from what they picked: every pick there is decides its part of the figure, whoever they are", () => {
    const part: Record<string, (l: Look) => unknown> = {
      ethnicity: (l) => l.skin,
      hair_style: (l) => l.hair.style,
      hair_color: (l) => l.hair.colour,
      body: (l) => l.build,
      facial_hair: (l) => l.face ?? "none",
      outfit: (l) => [l.top, l.bottom, l.shoes],
    };
    for (const gender of ["woman", "man"] as const) {
      for (const step of stepsFor(gender, false).filter((s) => part[s.id])) {
        const drawn = optionsFor(step, gender).map((o) => {
          const looks = { gender, [step.id]: o.id } as Looks;
          const all = ["ann", "bo", "cy", "dee", "eli"].map((id) => lookFor({ id, looks }));
          for (const l of all) expect(unknown(l), `${gender}, ${step.id}: ${o.id}`).toEqual([]);
          expect(new Set(all.map((l) => JSON.stringify(part[step.id](l)))).size, `${gender}, ${step.id}: ${o.id} is left to chance`).toBe(1);
          return JSON.stringify(part[step.id](all[0]));
        });
        // Two builds may share a figure (there are fewer small bodies than tiles); otherwise no two picks look the same.
        if (step.id !== "body") expect(new Set(drawn).size, `${gender}, ${step.id}`).toBe(drawn.length);
      }
    }
    expect(lookFor({ id: "someone", looks: { gender: "woman", glasses: "wire" } as Looks }).extras?.map((e) => e.kind)).toContain("glasses");
    expect(lookFor({ id: "someone", looks: { gender: "woman", ethnicity: "black", skin_tone: "lighter" } as Looks }).skin).not.toBe(lookFor({ id: "someone", looks: { gender: "woman", ethnicity: "black", skin_tone: "deeper" } as Looks }).skin);
  });

  it("reads the words of an appearance line when nothing was picked", () => {
    expect(lookFor({ id: "a", pronouns: "she/her", appearance: "Silver-haired, short curly hair, round glasses, a navy cardigan" })).toMatchObject({ hair: { colour: "silver" }, top: { style: "cardigan", colour: "navy" } });
    const b = lookFor({ id: "b", pronouns: "he/him", appearance: "Bald with a full ginger beard and dark brown skin, broad shoulders, an olive jacket" });
    expect(b).toMatchObject({ build: "broad", hair: { style: "bald" }, face: "fullbeard", top: { style: "jacket", colour: "olive" } });
    expect(b.skin).toBe("deep");
    // Half the words name no hair at all: what is said is kept and the rest is dealt.
    const c = lookFor({ id: "c", appearance: "Always cold, carries a thermos" });
    expect(unknown(c)).toEqual([]);
  });

  it("gives everybody somebody to be: the same one each time, and no beard on a she by chance", () => {
    for (let i = 0; i < 200; i++) {
      const id = `character-${i}`;
      const she = lookFor({ id, hue: (i * 37) % 360, pronouns: "she/her" });
      expect(lookFor({ id, hue: (i * 37) % 360, pronouns: "she/her" })).toEqual(she);
      expect(she.face).toBeUndefined();
      expect(["dress", "sundress", "tunic"]).not.toContain(lookFor({ id, hue: 1, pronouns: "he/him" }).top.style);
      expect(unknown(she)).toEqual([]);
      expect(unknown(lookFor({ id }))).toEqual([]);
    }
  });

  it("never reads what is private to After Dark", () => {
    const open: Looks = { gender: "man", hair_style: "long" };
    const own = { ...open, after_dark: { butt: "big", grooming: "natural" } } as unknown as Looks;
    expect(lookFor({ id: "x", looks: own })).toEqual(lookFor({ id: "x", looks: open }));
  });
});

describe("looks on their way to the page (lib/town-now.ts)", () => {
  const NOW = new Date("2026-12-10T20:00:00Z");
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
    await t.reset();
  });
  afterAll(() => t.close());

  async function character(id: string, over: { pronouns?: string; appearance?: string; extras?: unknown }) {
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility, pronouns, appearance, extras)
       values ($1, 'owner-1', false, 'Ozzie', 29, 'Restores old radios.', '["dry","warm"]'::jsonb, 'Someone who listens', 'Rudeness', 'web', 'public', $2, $3, $4::jsonb)`,
      [id, over.pronouns ?? null, over.appearance ?? null, JSON.stringify(over.extras ?? {})],
    );
    await t.db.query(`insert into social_places (id, key, kind, name, venue_id, source) values ('pl-dive', 'venue:dive_bar', 'hangout', 'Dive bar', 'dive_bar', 'house') on conflict (id) do nothing`);
    await t.db.query(`insert into social_place_members (place_id, character_id, role, source, updated_at) values ('pl-dive', $1, 'works', 'owner', $2)`, [id, new Date(NOW.getTime() - 3_600_000).toISOString()]);
  }

  it("draws everyone on the map, a person's own character from what they picked, and shares the look but never the picks", async () => {
    await character("oc-picked", { pronouns: "he/him", extras: { looks: { gender: "man", hair_style: "long", hair_color: "red", outfit: "western", after_dark: { grooming: "PRIVATE-PICK" } } } });
    const facts = await townFacts(t.db, NOW);
    expect(facts.residents.map((r) => r.id)).toEqual(["oc-picked"]);
    expect(JSON.stringify(facts)).not.toMatch(/PRIVATE-PICK|after_dark|appearance|pronouns/);
    const view = townWorld(facts, "neon-mile", "evening")!;
    expect(view.figures.find((f) => f.id === "oc-picked")!.look).toMatchObject({ hair: { colour: "copper" }, top: { style: "shirt", colour: "denim" } });
    for (const f of view.figures) {
      expect(unknown(f.look), f.id).toEqual([]);
      expect(drawSheet(f.look).data.some((v) => v > 0), f.id).toBe(true);
    }
  });

  it("doesn't trip over a sheet whose looks aren't a set of picks", async () => {
    await character("oc-odd", { extras: { looks: "tall" }, appearance: "Curly black hair, olive skin, a green jumper" });
    const facts = await townFacts(t.db, NOW);
    const odd = facts.residents.find((r) => r.id === "oc-odd")!;
    expect(odd.look).toMatchObject({ skin: "olive", hair: { colour: "black" }, top: { colour: "green" } });
  });
});
