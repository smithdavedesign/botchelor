import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/after-dark/route";
import { setAdultModelForTests } from "@/lib/adult/mode";
import { FRAMINGS, profileLines, TURN_ONS, turnOnsFor } from "@/lib/adult/profile";
import { ROLEPLAYS, roleplayLine, roleplayObstacle, roleplayReminder, type Roleplay } from "@/lib/adult/roleplays";
import { SET_SCENE_MAX } from "@/lib/adult/scenes";
import { claimAdmin } from "@/lib/admins";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { sessionCookies } from "@/lib/http";
import type { ChatMessage } from "@/lib/model";
import { checkAdultText, checkFields, excludedTheme } from "@/lib/safety";
import { cardTexts } from "@/lib/scene-cards";
import { adultCardIssue } from "@/lib/scene-card-check";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { setSetsFetchForTests } from "@/lib/sets";
import { loadCharacter } from "@/lib/character";
import { getPublicCharacter } from "@/lib/game";
import { BASE_URL, newUserCookie, startTestDb, userIdOf } from "./helpers";

// Roleplays for a chapter (lib/adult/roleplays.ts; David, 2026-10-25): picked with the place in Scene & roleplay, held to
// the lines that never move, and gone when the chapter ends.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", "a-test-session-secret-that-is-long-enough-0123456789");
  vi.stubEnv("ADULT_MODE", "1");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  setSeasonCastForTests([HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id]);
  setSetsFetchForTests(async () => new Response("no", { status: 500 }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setAdultModelForTests(null);
  setSeasonCastForTests(null);
  setSetsFetchForTests(null);
});

// Stored lower id first: house-juniper (Juniper Vale) is "a", house-rafe (Rafe Calloway) is "b".
const [CAST_A, CAST_B] = [HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id].sort();
const signedIn = (userId: string) => sessionCookies({ userId, authenticated: true })[0].split(";")[0];
const post = (body: unknown, cookie: string) =>
  POST(new Request(`${BASE_URL}/api/admin/after-dark`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }));
const get = async (cookie: string, extra = "") => (await GET(new Request(`${BASE_URL}/api/admin/after-dark?a=${CAST_A}&b=${CAST_B}${extra}`, { headers: { cookie } }))).json();
async function admin() {
  const id = userIdOf(newUserCookie());
  await claimAdmin(t.db, id);
  return { id, cookie: signedIn(id) };
}
let k = 0;
const SYL = [["ka", "lo", "mi", "nu", "pe", "ra", "si", "tu", "vo", "ze"], ["ban", "dor", "fel", "gim", "hux", "jor", "kel", "lum", "mox", "nib"], ["a", "e", "i", "o", "u", "y", "ae", "oi", "ua", "ie"], ["p", "t", "k", "s", "m", "n", "l", "r", "v", "z"]];
const word = () => {
  const i = k++;
  return SYL.map((syl, d) => syl[Math.floor(i / 10 ** d) % 10]).join("");
};
const six = () => ({ lines: Array.from({ length: 6 }, (_, i) => ({ who: i % 2 ? "b" : "a", text: `${word()} ${word()} ${word()} ${word()}.` })) });
function scripted(reply: () => unknown = six) {
  const prompts: ChatMessage[][] = [];
  setAdultModelForTests({
    complete: async (messages: ChatMessage[]) => {
      if (/running recap|factual memory|what a private night left behind/.test(messages[0].content)) return "{}";
      prompts.push(messages);
      return JSON.stringify(reply());
    },
  } as never);
  return prompts;
}

describe("roleplays for a chapter", () => {
  it("are reviewed against the lines: two adults, both willing, no family, step-family, babysitter, teacher, school or age-play", () => {
    // 20 since October, 13 more from the census of public character listings and 10 for its gaps (both 2026-11-17), and
    // two more bodyguards (PRD styles-and-storylines phase 4).
    expect(ROLEPLAYS).toHaveLength(45);
    expect(new Set(ROLEPLAYS.map((r) => r.id)).size).toBe(ROLEPLAYS.length);
    // The scenarios' list, less boss and employee: David asked for the boss setup (2026-10-25), and it's written mutual,
    // said out loud, with nobody's job depending on the answer.
    const NEVER = /\b(sister|brother|sibling|mother|father|mom|mum|dad|daughter|son|step\w*|aunt|uncle|cousin|babysit\w*|nanny|teacher|student|pupil|professor|tutor|lesson|classroom|school|campus|dorm|teen|teenage|young|younger|girl|boy|kid|child|drunk|tipsy|wasted|asleep|unconscious|sedated|forced|force|kidnap\w*|captive|tied|against (her|his|their) will|blackmail|paid|pays|payment|intern)\b/i;
    for (const r of ROLEPLAYS) {
      const text = [r.title, r.premise, ...(r.roles ?? []), ...(r.costumes ?? [])].join(" ");
      expect(checkAdultText({ title: r.title, premise: r.premise, roles: (r.roles ?? []).join(", "), costumes: (r.costumes ?? []).join(", ") }).ok, r.id).toBe(true);
      // A roleplay with parts dresses them for it (they start in character); one without, they come as themselves.
      expect(Boolean(r.costumes), r.id).toBe(Boolean(r.roles));
      expect(excludedTheme(text), r.id).toBeNull();
      expect(NEVER.exec(text)?.[0] ?? null, r.id).toBeNull();
      expect(r.premise).toContain("{a}");
      expect(r.premise.length).toBeLessThanOrEqual(300);
      // Its scene card (lib/scene-cards.ts) is held to the same, word by word, and to more: a card is a story card, so
      // it also passes the check that keeps anything explicit off the show's own sheets (tests/scene-cards.test.ts).
      for (const { field, text: words } of cardTexts(r.card)) {
        expect(checkAdultText({ [field]: words }).ok, `${r.id} ${field}`).toBe(true);
        expect(excludedTheme(words), `${r.id} ${field}`).toBeNull();
        expect(NEVER.exec(words)?.[0] ?? null, `${r.id} ${field}`).toBeNull();
        expect(checkFields({ [field]: words }).ok, `${r.id} ${field}`).toBe(true);
      }
      expect(adultCardIssue(r.card), r.id).toBeNull();
    }
    expect(roleplayLine(ROLEPLAYS.find((r) => r.id === "boss")!, { a: "Juniper", b: "Rafe" }, true)).toContain("Rafe runs the team and Juniper is on it.");
  });

  it("go with the place, feed every prompt of the night with who plays what, carry into its later chapters, and end with Start over", async () => {
    const { cookie } = await admin();
    const prompts = scripted();
    await post({ a: CAST_A, b: CAST_B }, cookie);
    const r = await (await post({ a: CAST_A, b: CAST_B, set_scene: "the empty office after hours", roleplay: { id: "boss", swap: true } }, cookie)).json();
    expect(r.scene).toMatchObject({ set_place: "the empty office after hours", roleplay: { id: "boss", swap: true } });
    await post({ a: CAST_A, b: CAST_B }, cookie);
    expect(prompts.at(-1)![0].content).toContain("Tonight's roleplay, chosen by the viewer: Boss and employee, after hours. Late at the office, everyone else gone home. Rafe runs the team and Juniper is on it.");
    // On its own: changed without moving them, or ended.
    expect((await (await post({ a: CAST_A, b: CAST_B, roleplay: { id: "neighbours" } }, cookie)).json()).scene.roleplay).toEqual({ id: "neighbours", swap: false });
    expect((await (await post({ a: CAST_A, b: CAST_B, roleplay: null }, cookie)).json()).scene.roleplay).toBeNull();
    expect((await post({ a: CAST_A, b: CAST_B, roleplay: { id: "stepmom" } }, cookie)).status).toBe(422);
    // The night's later chapters carry it (David, 2026-12-01: a three-chapter night kept it for the first alone), the
    // part each plays with it, and its opening isn't played again at the top of the new chapter.
    await post({ a: CAST_A, b: CAST_B, roleplay: { id: "rivals", opening: 2 } }, cookie);
    expect((await get(cookie)).scene.roleplay).toEqual({ id: "rivals", swap: false, opening: 2 });
    await t.db.query(`update adult_scenes set chapter = chapter + 1, lines = '[]'::jsonb`);
    expect((await get(cookie)).scene.roleplay).toEqual({ id: "rivals", swap: false, opening: 2 });
    await post({ a: CAST_A, b: CAST_B }, cookie);
    const carried = prompts.at(-1)![0].content;
    expect(carried).toContain("Tonight's roleplay, chosen by the viewer: Rivals.");
    expect(carried).toContain("Play the part the premise gives each of them, not just its name");
    expect(carried).not.toContain("How it opens");
    // Start over (a new night) clears it.
    expect((await (await post({ a: CAST_A, b: CAST_B, reset: true }, cookie)).json()).scene.roleplay).toBeNull();
    await post({ a: CAST_A, b: CAST_B }, cookie);
    expect(prompts.at(-1)![0].content).not.toContain("Tonight's roleplay");
  });

  it("bring their scene card to the writer, with the opening the viewer picked on the first lines after it and never again", async () => {
    const { cookie } = await admin();
    const prompts = scripted();
    const wrote = (from: number) => prompts.slice(from).map((p) => p[0].content).join("\n----\n");
    await post({ a: CAST_A, b: CAST_B }, cookie);
    // Picked mid-chapter, with the third opening: stored, and read back, without where in the chapter it was picked.
    const rivals = ROLEPLAYS.find((r) => r.id === "rivals")!;
    const picked = await (await post({ a: CAST_A, b: CAST_B, roleplay: { id: "rivals", opening: 2 } }, cookie)).json();
    expect(picked.scene.roleplay).toEqual({ id: "rivals", swap: false, opening: 2 });
    expect((await get(cookie)).scene.roleplay).toEqual({ id: "rivals", swap: false, opening: 2 });
    expect((await t.db.query<{ roleplay: unknown }>(`select roleplay from adult_scenes`)).rows[0].roleplay).toEqual({ id: "rivals", swap: false, opening: 2, at: picked.scene.lines.length, chapter: 1 });
    expect(picked.scene.lines.length).toBeGreaterThan(0);

    let from = prompts.length;
    await post({ a: CAST_A, b: CAST_B }, cookie);
    const first = wrote(from);
    expect(first).toContain("The story behind the roleplay (context for you, never a script):");
    expect(first).toContain("- How it starts: Another awards dinner, the same two names on the shortlist. Juniper and Rafe are seated side by side by someone with a sense of humour.");
    expect(first).toContain("- What Juniper wants: Juniper wants to win the argument, the award and Rafe's full attention");
    expect(first).toContain("- What Rafe wants: Rafe wants to find out what years of competing were really about");
    for (const beat of rivals.card.beats) expect(first).toContain(beat);
    expect(first).toContain(`- Its tone: ${rivals.card.tone}.`);
    expect(first).toContain("- How it opens: Juniper and Rafe applaud each other's nomination with identical thin smiles. These first lines play that.");
    // The roleplay is still the story and never a way into sex, and the card's turns are story turns.
    expect(first).toContain("The roleplay is the story, not a way into sex");
    expect(first).toContain("none of them is a cue to move a stage on or a place it has to end");

    // The next lines keep the card and drop the opening.
    from = prompts.length;
    await post({ a: CAST_A, b: CAST_B }, cookie);
    expect(wrote(from)).toContain("- What Juniper wants: Juniper wants to win the argument");
    expect(wrote(from)).not.toContain("How it opens");

    // The picker sends the running roleplay again with every move: it has opened, and doesn't open again at the new place.
    const moved = await (await post({ a: CAST_A, b: CAST_B, set_scene: "the hotel terrace", roleplay: { id: "rivals", opening: 2 } }, cookie)).json();
    expect(moved.scene).toMatchObject({ set_place: "the hotel terrace", roleplay: { id: "rivals", swap: false, opening: 2 } });
    from = prompts.length;
    await post({ a: CAST_A, b: CAST_B }, cookie);
    expect(wrote(from)).toContain("- What Juniper wants: Juniper wants to win the argument");
    expect(wrote(from)).not.toContain("How it opens");

    // No opening sent (or the first) is the first, stored as nothing; one out of range is refused; one of the viewer's
    // own roleplays has no card, so an opening sent with it is dropped.
    expect((await (await post({ a: CAST_A, b: CAST_B, roleplay: { id: "rivals", opening: 0 } }, cookie)).json()).scene.roleplay).toEqual({ id: "rivals", swap: false });
    from = prompts.length;
    await post({ a: CAST_A, b: CAST_B }, cookie);
    expect(wrote(from)).toContain("- How it opens: Juniper reads the place cards and laughs once, without humour. These first lines play that.");
    expect((await post({ a: CAST_A, b: CAST_B, roleplay: { id: "rivals", opening: 3 } }, cookie)).status).toBe(422);

    // A scene from before openings (no `opening`, no `at`) still works: its card is there, and its opening would only
    // have played on a chapter's very first lines.
    await t.db.query(`update adult_scenes set roleplay = jsonb_build_object('id', 'exes', 'swap', true, 'chapter', chapter)`);
    expect((await get(cookie)).scene.roleplay).toEqual({ id: "exes", swap: true });
    from = prompts.length;
    await post({ a: CAST_A, b: CAST_B }, cookie);
    expect(wrote(from)).toContain("Tonight's roleplay, chosen by the viewer: Exes, one more night. Rafe and Juniper broke up years ago.");
    expect(wrote(from)).toContain("- What Rafe wants: Rafe wants to know whether the pull is nostalgia or still real");
    expect(wrote(from)).not.toContain("How it opens");
  });
});

// 2026-12-01: each step's own ask says the roleplay again, and a premise's obstacle holds until a turn resolves it.
describe("the roleplay said again each step", () => {
  const OWN: Roleplay = {
    id: "u:test",
    title: "Hard to impress",
    icon: "✨",
    category: "romance",
    premise: "{a} plays hard to get all evening at the gallery, and {b} keeps trying.",
    roles: ["the critic", "the painter"],
  };
  it("finds what's in the way in a premise, and in none of the show's own", () => {
    expect(roleplayObstacle(OWN)).toBe("plays hard to get");
    expect(roleplayObstacle({ premise: "{a} ignores {b} until the last train leaves.", card: undefined })).toBe("ignores {b} until the last train leaves");
    expect(roleplayObstacle({ premise: "{a} and {b} share a cab home.", card: undefined })).toBeNull();
    for (const rp of ROLEPLAYS) expect(roleplayObstacle(rp), rp.id).toBeNull();
  });
  it("names who plays whom, and the obstacle with their names in; with no card, no wants or turns", () => {
    const line = roleplayReminder(OWN, { a: "Ada Byrne", b: "Ben Cole" }, false, 0);
    expect(line).toBe(
      'Still the roleplay: Hard to impress (Ada plays the critic, Ben the painter). What\'s in the way (the premise: "plays hard to get") holds in every line until a turn of the story resolves it, in character; it doesn\'t melt because the other one asks nicely or the moment warms up.',
    );
    expect(roleplayReminder(OWN, { a: "Ada Byrne", b: "Ben Cole" }, true, 0)).toContain("(Ben plays the critic, Ada the painter)");
  });
  it("with a card, each one's want and the next turn that hasn't played; none left, it says so", () => {
    const rp = ROLEPLAYS.find((r) => r.card && r.card.beats.length >= 3)!;
    const names = { a: "Ada Byrne", b: "Ben Cole" };
    expect(roleplayReminder(rp, names, false, 0)).toContain(`(turn 1 of ${rp.card!.beats.length})`);
    expect(roleplayReminder(rp, names, false, 1)).toContain(`(turn 2 of ${rp.card!.beats.length})`);
    expect(roleplayReminder(rp, names, false, 99)).toContain("Every turn of its story has played");
    expect(roleplayReminder(rp, names, false, 0)).not.toMatch(/\{[ab]\}/);
  });
});
