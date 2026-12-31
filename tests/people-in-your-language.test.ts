// "Their people" on a character's page in the reader's language (lib/social/declare.ts theirPeople, relations.ts): what
// two people are to each other in the form for whoever it's said of, places as a sentence, and the words people wrote as
// they wrote them. An agent and an English page read what they always did. "Might know" says why in it too.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { LOCALES } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import type { Gender, Words } from "@/lib/i18n/words";
import { addPersonFor, declareTie, setPlaceFor, theirPeople } from "@/lib/social/declare";
import { TIE_KIND_IDS, TIE_KINDS } from "@/lib/social/kinds";
import { personChoices, RELATIONS, relationIn, tieChoices, tieLine } from "@/lib/social/relations";
import { suggestTies } from "@/lib/social/suggest";
import { newUserCookie, startTestDb, userIdOf } from "./helpers";

type Reader = Exclude<(typeof LOCALES)[number], "en">;

const OTHERS = LOCALES.filter((l): l is Reader => l !== "en");
const reading = (locale: Reader): Words => ({ t: tFor(locale), locale });

describe("what they are to each other", () => {
  it.each(OTHERS)("%s: every word is translated and never shows its three forms", (locale) => {
    const catalog = { ...CATALOGS[locale].client, ...CATALOGS[locale].server };

    expect([...RELATIONS].filter((word) => !catalog[word])).toEqual([]);

    for (const gender of ["feminine", "masculine", "neutral"] as const satisfies readonly Gender[]) {
      for (const word of RELATIONS) expect(relationIn(reading(locale), word, gender), word).not.toContain("|");
    }

    for (const kind of TIE_KIND_IDS.filter((k) => TIE_KINDS[k].layer !== "communication")) {
      for (const fromSide of [true, false]) expect(tieLine(kind, fromSide, reading(locale)), kind).not.toMatch(/their|\bthem\b/);
    }
  });

  it("goes by who it's said of, and is neither where nobody said", () => {
    expect(tieLine("sibling", true, reading("es"), "feminine")).toBe("hermana");
    expect(tieLine("sibling", true, reading("es"), "masculine")).toBe("hermano");
    expect(tieLine("sibling", true, reading("es"))).toBe("hermana o hermano");
    // A directed one from its other end.
    expect(tieLine("mentor", false, reading("de"))).toBe("Schützling");
  });

  it("is listed by the forms in the same order with the same ids, whatever the language", () => {
    const ids = (choices: { id: string }[]) => choices.map((c) => c.id);

    expect(ids(tieChoices("owner", { own: true }, reading("ja")))).toEqual(ids(tieChoices("owner", { own: true })));
    expect(personChoices("owner", reading("de")).find((c) => c.id === "parent")?.label).toBe("Elternteil");
  });
});

describe("the page and its suggestions", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  const ana = { userId: userIdOf(newUserCookie()), source: "owner" as const };

  beforeAll(async () => {
    t = await startTestDb();

    const people = [
      ["pw-ada", "Ada Quill", "she/her"],
      ["pw-ivy", "Ivy Moss", "she/her"],
      ["pw-tom", "Tom Quill", "he/him"],
      ["pw-sky", "Sky Reed", "they/them"],
      ["pw-lee", "Lee Hart", "he/him"],
    ];

    for (const [id, name, pronouns] of people) {
      await t.db.query(
        `insert into characters (id, owner_id, is_house, name, pronouns, age, bio, traits, want, dealbreaker, visibility)
         values ($1, $2, false, $3, $4, 31, 'Keeps a tide table.', '["wry"]'::jsonb, 'someone kind', 'liars', 'public')`,
        [id, ana.userId, name, pronouns],
      );
    }

    const done = [
      await addPersonFor(t.db, ana, "pw-ada", { name: "Rosa Quill", relation: "mum", pronouns: "she/her", note: "Runs the bakery." }),
      await declareTie(t.db, ana, "pw-ada", { with: "pw-ivy", relation: "best_friend", story: "They split a newspaper." }),
      await declareTie(t.db, ana, "pw-ada", { with: "pw-tom", relation: "sibling" }),
      await declareTie(t.db, ana, "pw-ada", { with: "pw-sky", relation: "neighbour" }),
      await declareTie(t.db, ana, "pw-ivy", { with: "pw-lee", relation: "coworker" }),
      await setPlaceFor(t.db, ana, "pw-ada", { role: "regular", place: "venue:dive_bar" }),
      await setPlaceFor(t.db, ana, "pw-ada", { role: "works", name: "The Salt Lantern" }),
    ];

    expect(done.filter((r) => !r.ok)).toEqual([]);
  });

  afterAll(async () => {
    await t.close();
  });

  it("says it in the reader's language, and leaves names and what people wrote alone", async () => {
    const view = await theirPeople(t.db, "pw-ada", null, process.env, reading("es"));
    const lines = Object.fromEntries(view!.ties.map((tie) => [tie.other.id, tie.line]));

    expect(view!.people).toEqual([expect.objectContaining({ name: "Rosa Quill", line: "madre", note: "Runs the bakery." })]);
    expect(lines).toEqual({ "pw-ivy": "mejor amiga", "pw-tom": "hermano", "pw-sky": "vecina o vecino" });
    expect(view!.ties.find((tie) => tie.other.id === "pw-ivy")?.story).toBe("They split a newspaper.");
    expect(view!.places.map((p) => p.words).sort()).toEqual(["Lugar habitual: un bar pegajoso en noche de trivia", "Trabaja en The Salt Lantern"]);
  });

  it("reads as it always did in English", async () => {
    const view = await theirPeople(t.db, "pw-ada", null);

    expect(view!.people[0]).toMatchObject({ label: "parent", line: "their parent" });
    expect(view!.ties.map((tie) => tie.line).sort()).toEqual(["their best friend", "their neighbour", "their sibling"]);
    expect(view!.places.map((p) => p.words).sort()).toEqual(["A regular at a sticky dive bar on trivia night", "Works at The Salt Lantern"]);
  });

  it("says why somebody might know them in it too", async () => {
    const why = async (words?: Words) => (await suggestTies(t.db, "pw-ada", { viewer: ana.userId, words })).find((s) => s.id === "pw-lee")?.words;

    expect(await why()).toBe("Ivy's coworker");
    expect(await why(reading("es"))).toBe("colega de trabajo de Ivy");
    expect(await why(reading("ja"))).toBe("Ivyの同僚");
  });

  it("marks a relation no sentence can say after a name", async () => {
    await declareTie(t.db, ana, "pw-lee", { with: "pw-sky", relation: "crush" });
    const lee = await theirPeople(t.db, "pw-lee", null);
    const sky = await theirPeople(t.db, "pw-sky", null);

    expect(lee!.ties.map((tie) => [tie.kind, tie.whole])).toEqual(expect.arrayContaining([["crush", true], ["coworker", false]]));
    expect(sky!.ties.find((tie) => tie.kind === "crush")).toMatchObject({ line: "has a crush on them", whole: true });
  });
});
