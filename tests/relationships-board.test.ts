import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The board reads the viewer from next/headers: hand it this cookie store.
const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));
import { renderToStaticMarkup } from "react-dom/server";
import { pairKey } from "@/lib/relationships";
import { isText, loadChain } from "@/lib/text-chain";
import { api, HOUSE_PARTNER_ID, newUserCookie, setupEpisode, startTestDb, userIdOf, validCharacter } from "./helpers";

// 2026-11-29: the board loaded each pair's chain on its own, a round trip per relationship and per swipe match. Now one
// read of all its chains (lib/text-chain.ts loadChainsFor) gives the same rows.
describe("the relationship board with several matches", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });

  async function text(x: string, y: string, from: string, body: string, minutesAgo: number) {
    const [lo, hi] = pairKey(x, y);
    const seq = (await t.db.query<{ n: number }>(`select count(*)::int as n from couple_texts where character_lo = $1 and character_hi = $2`, [lo, hi])).rows[0].n + 1;
    await t.db.query(
      `insert into couple_texts (character_lo, character_hi, day, seq, who, text, via, created_at)
       values ($1, $2, current_date, $3, $4, $5, 'agent', now() - make_interval(mins => $6))`,
      [lo, hi, seq, from === lo ? "lo" : "hi", body, minutesAgo],
    );
  }

  it("lists the date and each match with its newest text, newest first, in one read of the texts", async () => {
    const { creator, character: me } = await setupEpisode();
    await text(me.id, HOUSE_PARTNER_ID, HOUSE_PARTNER_ID, "Same time next week?", 50);
    const others: { id: string; name: string }[] = [];
    for (const name of ["Bo Quill", "Cy Marr", "Dee Holt"]) {
      const c = (await (await api.createCharacter(validCharacter({ name }), newUserCookie())).json()) as { id: string };
      const [lo, hi] = pairKey(me.id, c.id);
      await t.db.query(`insert into matches (character_lo, character_hi, matched_at, yes_lo, yes_hi) values ($1, $2, now() - interval '2 hours', true, $3)`, [lo, hi, name !== "Cy Marr"]);
      others.push({ id: c.id, name });
    }
    await text(me.id, others[0].id, me.id, "Older one from me.", 40);
    await text(me.id, others[0].id, others[0].id, "Bo's newest.", 30);
    await text(me.id, others[2].id, me.id, "Newest of all.", 5);
    // Cy has no texts yet.

    jar.cookies.clear();
    jar.cookies.set(creator.split("=")[0], creator.split("=")[1]);
    const query = vi.spyOn(t.db, "query");
    const { default: RelationshipBoard } = await import("@/app/characters/[id]/relationships/page");
    const html = renderToStaticMarkup(await RelationshipBoard({ params: Promise.resolve({ id: me.id }) }));
    const textReads = query.mock.calls.filter(([sql]) => /from couple_texts/.test(String(sql))).length;
    query.mockRestore();
    expect(textReads).toBe(1);

    const previews = [...html.matchAll(/class="phone-row-name">([^<]*)<.*?class="phone-row-preview">([^<]*)</g)].map((m) => [m[1], m[2]]);
    // The date just aired, so the house partner's row is the newest; then the matches by their newest text.
    expect(previews).toEqual([
      [expect.any(String), "Same time next week?"],
      ["Dee Holt", "You: Newest of all."],
      ["Bo Quill", "Bo&#x27;s newest."],
      ["Cy Marr", "No texts yet"],
    ]);
    expect(html).toContain("📅 Date agreed");
    expect(html).toContain("💘 Matched");
    // Each newest text is the one the pair's own chain ends on.
    const layer = { userId: userIdOf(creator), owner: true };
    for (const o of [...others, { id: HOUSE_PARTNER_ID }]) {
      const last = (await loadChain(t.db, me.id, o.id, layer)).filter(isText).at(-1);
      if (last) expect(html.replace(/&#x27;/g, "'")).toContain(last.text);
    }
  });
});
