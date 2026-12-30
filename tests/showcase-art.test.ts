import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Original art on the showcase (lib/showcase-art.ts; David, 2026-12-07): the GPU catalog's leftover pictures, posted by
// the show as pictures of nobody in the cast, a few a day, each past the show's PG question first.
const hive = vi.hoisted(() => ({ verdicts: [] as unknown[], asked: 0 }));
vi.mock("@/lib/adult/moderation", async (orig) => ({
  ...((await orig()) as object),
  checkMedia: async () => {
    hive.asked++;
    return hive.verdicts.shift() ?? { ok: true };
  },
}));
import { GET as artGet, POST as artPost } from "@/app/api/admin/showcase-art/route";
import { GET as mediaGet } from "@/app/api/showcase/[id]/media/route";
import { GET as listGet } from "@/app/api/showcase/route";
import { saveAdultSettings } from "@/lib/adult/settings";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { ART_PER_DAY, claimableArt, postArt } from "@/lib/showcase-art";
import { SHOW_CREATOR } from "@/lib/showcase-loops";
import { api, BASE_URL, newUserCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
const PW = ["art", "pw", "tests"].join("-");
beforeEach(async () => {
  await t.reset();
  hive.verdicts = [];
  hive.asked = 0;
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("FRONTIER_PASSWORD", PW);
  await saveAdultSettings(t.db, { enabled: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const picture = async (w = 30, h = 40) => (await sharp({ create: { width: w, height: h, channels: 3, background: { r: 90, g: 120, b: 200 } } }).webp().toBuffer()).toString("base64");
const admin = (body: unknown) =>
  artPost(new Request(`${BASE_URL}/api/admin/showcase-art`, { method: "POST", headers: { "content-type": "application/json", "x-frontier-key": PW }, body: JSON.stringify(body) }));
const add = async (source: string, title = "Fox ninja on a rooftop", extra: Record<string, unknown> = {}) =>
  admin({ action: "add", source, title, tags: [{ kind: "style", value: "anime" }], image: await picture(), ...extra });
type Listed = { posts: { id: string; art?: boolean; character: { id: string; name: string }; creator: { handle: string } }[] };
const list = async (q = "") => (await (await listGet(new Request(`${BASE_URL}/api/showcase${q}`))).json()) as Listed;

describe("original art on the showcase", () => {
  it("keeps a picture that passes the PG check, waiting, and puts it up under the show's handle with its title and no character", async () => {
    const r = await add("T001-001.webp");
    expect(r.status).toBe(200);
    expect(((await r.json()) as { status: string }).status).toBe("waiting");
    expect(hive.asked).toBe(1);
    // Nothing on the showcase until its day.
    expect((await list()).posts).toHaveLength(0);
    expect(await postArt(t.db)).toEqual({ posted: 1, left: 0 });
    const posts = (await list()).posts;
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ art: true, character: { id: "", name: "Fox ninja on a rooftop" }, creator: { handle: SHOW_CREATOR.handle } });
    // Its picture is served like any other post's.
    const media = await mediaGet(new Request(`${BASE_URL}/api/showcase/${posts[0].id}/media`), { params: Promise.resolve({ id: posts[0].id }) });
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toBe("image/jpeg");
    // Its own filter, and found by its title.
    expect((await list("?whose=art")).posts).toHaveLength(1);
    expect((await list("?whose=people")).posts).toHaveLength(0);
    expect((await list("?q=ninja")).posts).toHaveLength(1);
  });

  it("keeps a refused picture as refused (never asked about twice), and keeps nothing when the check couldn't run", async () => {
    hive.verdicts.push({ ok: false, reason: "could be under 18" });
    const r = await add("T002-001.webp");
    expect(((await r.json()) as { status: string }).status).toBe("refused");
    expect((await add("T002-001.webp")).status).toBe(409);
    expect(hive.asked).toBe(1);
    hive.verdicts.push({ ok: false, reason: "Hive is down", unavailable: "down" });
    expect((await add("T003-001.webp")).status).toBe(409);
    expect((await t.db.query(`select 1 from original_art where source = 'T003-001.webp'`)).rows).toHaveLength(0);
    expect(await postArt(t.db)).toEqual({ posted: 0, left: 0 });
  });

  it("refuses a franchise or crossing title before asking the check", async () => {
    expect((await add("T004-001.webp", "Pikachu in the rain")).status).toBe(422);
    expect(hive.asked).toBe(0);
  });

  it("puts up ART_PER_DAY a day, oldest first, each once", async () => {
    for (let i = 0; i < ART_PER_DAY + 2; i++) {
      await add(`T1${String(i).padStart(2, "0")}-001.webp`, `Picture ${i}`);
      await t.db.query(`update original_art set created_at = now() - make_interval(mins => $2) where source = $1`, [`T1${String(i).padStart(2, "0")}-001.webp`, 100 - i]);
    }
    expect(await postArt(t.db)).toEqual({ posted: ART_PER_DAY, left: 2 });
    expect(await postArt(t.db)).toEqual({ posted: 2, left: 0 });
    expect(await postArt(t.db)).toEqual({ posted: 0, left: 0 });
    expect((await t.db.query(`select count(*)::int as n from showcase_posts where source = 'art'`)).rows[0].n).toBe(ART_PER_DAY + 2);
  });

  it("a strike keeps a waiting one from going up, and takes a posted one off the showcase", async () => {
    await add("T005-001.webp", "First");
    await add("T005-002.webp", "Second");
    const listed = (await (await artGet(new Request(`${BASE_URL}/api/admin/showcase-art`, { headers: { "x-frontier-key": PW } }))).json()) as { rows: { id: string; title: string }[]; counts: Record<string, number> };
    expect(listed.counts.waiting).toBe(2);
    const first = listed.rows.find((r) => r.title === "First")!;
    const second = listed.rows.find((r) => r.title === "Second")!;
    expect((await admin({ action: "strike", id: first.id })).status).toBe(200);
    expect(await postArt(t.db)).toEqual({ posted: 1, left: 0 });
    expect((await list()).posts.map((p) => p.character.name)).toEqual(["Second"]);
    expect((await admin({ action: "strike", id: second.id })).status).toBe(200);
    expect((await list()).posts).toHaveLength(0);
  });

  it("is admin only", async () => {
    const r = await artPost(new Request(`${BASE_URL}/api/admin/showcase-art`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "post_now" }) }));
    expect(r.status).toBe(403);
  });

  it("Make them yours: the first character saved with it gets it as their approved PG portrait, and its post shows them", async () => {
    await add("T200-001.webp", "Royal queen");
    const artId = (await t.db.query<{ id: string }>(`select id from original_art where source = 'T200-001.webp'`)).rows[0].id;
    // Not before it's up.
    expect(await claimableArt(t.db, artId)).toBeNull();
    await postArt(t.db);
    expect(await claimableArt(t.db, artId)).toMatchObject({ id: artId, title: "Royal queen" });
    const made = (await (await api.createCharacter(validCharacter({ name: "Isolde Varr", art_id: artId }), newUserCookie())).json()) as { id: string; art?: string };
    expect(made.art).toBe("claimed");
    const portrait = (await t.db.query<{ review_status: string; content_rating: string; url: string }>(`select review_status, content_rating, url from character_assets where character_id = $1 and kind = 'portrait'`, [made.id])).rows;
    expect(portrait).toHaveLength(1);
    expect(portrait[0]).toMatchObject({ review_status: "approved", content_rating: "pg" });
    expect(portrait[0].url.startsWith("data:image/")).toBe(true);
    // Its post now shows them, and no longer offers itself.
    const posts = (await list()).posts;
    expect(posts).toHaveLength(1);
    expect(posts[0].art).toBeUndefined();
    expect(posts[0].character).toEqual({ id: made.id, name: "Isolde Varr" });
    expect(await claimableArt(t.db, artId)).toBeNull();
    // A second save asking for it gets a character all the same, with no portrait from it.
    const second = (await (await api.createCharacter(validCharacter({ name: "Orla Brent", art_id: artId }), newUserCookie())).json()) as { id: string; art?: string };
    expect(second.art).toBe("taken");
    expect((await t.db.query(`select 1 from character_assets where character_id = $1 and prompt like 'Original art%'`, [second.id])).rows).toHaveLength(0);
  });

  it("an agent's create_character takes art_id too, and holds the character out of After Dark until the age check", async () => {
    await add("T201-001.webp", "Royal knight");
    const artId = (await t.db.query<{ id: string }>(`select id from original_art where source = 'T201-001.webp'`)).rows[0].id;
    await postArt(t.db);
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "art" } } }, ctx);
    const args = { ...validCharacter({ name: "Corisande Pell" }), art_id: artId, attest: true, keep_look_alike: true, compact: false };
    const res = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_character", arguments: args } }, { sessionId: ctx.issuedSessionId })) as unknown as { result: { isError?: boolean; content: { text: string }[] } };
    expect(res.result.isError).toBeFalsy();
    const row = (await t.db.query<{ age_hold: boolean; created_via: string; art: string }>(`select c.age_hold, c.created_via, a.id as art from characters c join original_art a on a.claimed_character = c.id where c.name = 'Corisande Pell'`)).rows[0];
    expect(row).toEqual({ age_hold: true, created_via: "mcp", art: artId });
  });
});
