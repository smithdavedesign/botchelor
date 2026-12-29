import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as photosGet, POST as photosPost } from "@/app/api/episodes/[id]/photos/route";
import { setModerationFetchForTests } from "@/lib/adult/moderation";
import { saveAdultSettings } from "@/lib/adult/settings";
import { recordAsset, reviewAsset } from "@/lib/assets";
import { characterDatePhotos, datePhotoPrompt, episodeDatePhotos, placeWordsOf } from "@/lib/studio/date-photos";
import { setPgStudioFetchForTests, setPgStudioPausesForTests } from "@/lib/studio/pg";
import { loadCharacter } from "@/lib/character";
import { getThread, openThread } from "@/lib/companion";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { pairKey } from "@/lib/relationships";
import { loadChain, PUBLIC_VIEWER, publicKeepsakes } from "@/lib/text-chain";
import { api, BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// Date photos (2026-10-30): a PG picture of the two of them from a finished date, kept with the date and sent in their texts.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  setPgStudioPausesForTests(false);
  await saveAdultSettings(t.db, { venice_key: "placeholder-venice", studio: { pg: { open_to: "everyone" } } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  setPgStudioFetchForTests(null);
  setModerationFetchForTests(null);
});

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
function venice(answers: string[]) {
  const drawn: { url: string; body: Record<string, unknown> }[] = [];
  setPgStudioFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    drawn.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(PNG, { headers: { "content-type": "image/png" } });
  });
  let i = 0;
  setModerationFetchForTests(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ clothing: answers[i++ % answers.length], age: "ADULTS" }) } }] }));
  return drawn;
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (id: string, body: unknown, cookie: string) =>
  photosPost(new Request(`${BASE_URL}/api/episodes/${id}/photos`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }), params(id));
const get = (id: string, cookie: string) => photosGet(new Request(`${BASE_URL}/api/episodes/${id}/photos`, { headers: { cookie } }), params(id));
const tokens = (uid: string, n: number) => t.db.query(`insert into token_grants (id, user_id, episodes, granted_by) values ($1, $2, $3, 'test')`, [crypto.randomUUID(), uid, n]);

/** Their character, with a portrait or not, and a finished date with a house character. */
async function dated(face = true) {
  const uid = crypto.randomUUID();
  const cookie = signedInCookie(uid);
  const id = (await (await api.createCharacter(validCharacter({ name: `Pia ${uid.slice(0, 6)}` }), cookie)).json()).id as string;
  if (face) {
    const a = await recordAsset(t.db, { character_id: id, kind: "portrait", source_type: "generated", source_model: "test", url: `data:image/png;base64,${PNG.toString("base64")}`, content_rating: "pg" });
    await reviewAsset(t.db, a, "approved");
  }
  const ep = crypto.randomUUID();
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, transcript, status, visibility)
     values ($1, $2, $3, $4, 'a rooftop bar at sunset', '{}'::jsonb, '[]'::jsonb, '', '', 'second_date', now(), '[]'::jsonb, 'ready', 'public')`,
    [ep, uid, id, HOUSE_CHARACTERS[0].id],
  );
  return { uid, cookie, id, ep };
}

describe("a date photo", () => {
  it("is for the owner of one of the two only", async () => {
    const me = await dated();
    expect((await get(me.ep, me.cookie)).status).toBe(200);
    expect((await get(me.ep, signedInCookie(crypto.randomUUID()))).status).toBe(404);
    expect((await post(me.ep, { style: "selfie" }, signedInCookie(crypto.randomUUID()))).status).toBe(404);
  });

  it("needs both faces, and tokens, before anything's drawn", async () => {
    const drawn = venice(["CLOTHED"]);
    const noFace = await dated(false);
    expect((await post(noFace.ep, { style: "selfie" }, noFace.cookie)).status).toBe(409);
    const me = await dated();
    expect((await post(me.ep, { style: "selfie" }, me.cookie)).status).toBe(402);
    expect(drawn).toHaveLength(0);
  });

  it("draws both faces in safe mode, keeps only pg, becomes the date's photo in their texts, and lists it with the date", async () => {
    const me = await dated();
    await tokens(me.uid, 1);
    const drawn = venice(["CLOTHED", "REVEALING"]);
    const r = await (await post(me.ep, { style: "booth" }, me.cookie)).json();
    expect(r.photos).toHaveLength(1);
    expect(drawn[0].url).toMatch(/\/image\/multi-edit$/);
    expect(drawn[0].body).toMatchObject({ safe_mode: true });
    expect((drawn[0].body.images as string[]).length).toBe(2);
    expect(String(drawn[0].body.prompt)).toMatch(/photo-booth strip.*At a rooftop bar at sunset\./);
    // In their texts it is the date's own photo (lib/text-chain.ts reads date_photos), where the snapshot was: no 📷
    // text is written any more, which would show the same picture twice.
    expect((await t.db.query(`select 1 from couple_texts`)).rows).toEqual([]);
    const chain = await loadChain(t.db, me.id, HOUSE_CHARACTERS[0].id, { userId: me.uid, owner: true }, { keepsakes: true });
    expect(chain.filter((i) => i.kind === "photo")).toMatchObject([{ episode_id: me.ep, src: `/api/assets/${r.photos[0].asset_id}`, real: true }]);
    // The maker has no thread with their character whose texts are on: nothing is texted to them.
    expect(r.texted).toBe(false);
    expect((await t.db.query(`select 1 from companion_messages`)).rows).toEqual([]);
    // Never in their Studio gallery (so never on a profile or the showcase with the other face in it).
    expect((await t.db.query(`select 1 from studio_pg_pictures`)).rows).toHaveLength(0);
    const listed = await (await get(me.ep, me.cookie)).json();
    expect(listed.photos.map((p: { asset_id: string }) => p.asset_id)).toEqual([r.photos[0].asset_id]);
    // The panel is told where it went: the owner's thread, and that anyone sees it there (an aired public date).
    const [lo, hi] = pairKey(me.id, HOUSE_CHARACTERS[0].id);
    expect(listed.thread).toEqual({ href: `/messages/${lo}/${hi}`, public: true });
  });

  it("shows on the date and on both their pages to whoever sees the date in their texts (2026-11-29)", async () => {
    const me = await dated();
    await tokens(me.uid, 1);
    venice(["CLOTHED"]);
    const r = await (await post(me.ep, { style: "booth" }, me.cookie)).json();
    const made = r.photos.map((p: { asset_id: string }) => p.asset_id);
    const stranger = crypto.randomUUID();
    // An aired public date between two public characters: anyone, signed in or not.
    for (const viewer of [null, stranger, me.uid]) {
      expect((await episodeDatePhotos(t.db, me.ep, viewer)).map((p) => p.asset_id)).toEqual(made);
      expect((await characterDatePhotos(t.db, me.id, viewer)).map((p) => [p.asset_id, p.episode_id, p.with_id])).toEqual(made.map((a: string) => [a, me.ep, HOUSE_CHARACTERS[0].id]).reverse());
      expect((await characterDatePhotos(t.db, HOUSE_CHARACTERS[0].id, viewer)).map((p) => p.with_id)).toEqual(made.map(() => me.id));
    }
    // Their character goes private: only its owner still sees them, on the date and on its page.
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [me.id]);
    expect(await episodeDatePhotos(t.db, me.ep, stranger)).toEqual([]);
    expect(await episodeDatePhotos(t.db, me.ep, null)).toEqual([]);
    expect(await characterDatePhotos(t.db, HOUSE_CHARACTERS[0].id, stranger)).toEqual([]);
    expect((await episodeDatePhotos(t.db, me.ep, me.uid)).map((p) => p.asset_id)).toEqual(made);
    // A photo the check turned down is never shown.
    await t.db.query(`update character_assets set review_status = 'rejected' where id = $1`, [made[0]]);
    expect((await episodeDatePhotos(t.db, me.ep, me.uid)).map((p) => p.asset_id)).toEqual(made.slice(1));
  });

  it("DATE_PHOTO_IN_CHAIN=0: the first goes into their texts as a 📷 text, as it did, and the panel names no thread", async () => {
    vi.stubEnv("DATE_PHOTO_IN_CHAIN", "0");
    const me = await dated();
    await tokens(me.uid, 1);
    venice(["CLOTHED"]);
    const r = await (await post(me.ep, { style: "selfie" }, me.cookie)).json();
    expect((await t.db.query<{ text: string; photo: string }>(`select text, photo from couple_texts`)).rows).toEqual([{ text: "📷", photo: r.photos[0].asset_id }]);
    expect((await (await get(me.ep, me.cookie)).json()).thread).toBeNull();
  });

  it("an admin's photo of a house couple's date shows on the couple's page, the only thread a house couple has", async () => {
    const admin = crypto.randomUUID();
    await t.db.query(`insert into admins (user_id) values ($1)`, [admin]);
    const [a, b] = [HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id];
    const ep = crypto.randomUUID();
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, transcript, status, visibility)
       values ($1, 'system', $2, $3, 'a safari jeep at dawn', '{}'::jsonb, '[]'::jsonb, '', '', 'second_date', now(), '[]'::jsonb, 'ready', 'public')`,
      [ep, a, b],
    );
    venice(["CLOTHED"]);
    const r = await (await post(ep, { style: "there" }, signedInCookie(admin))).json();
    expect(r.photos.length).toBeGreaterThan(0);
    // Neither is the admin's own character: nobody is texted.
    expect(r.texted).toBe(false);
    const [lo, hi] = pairKey(a, b);
    expect((await (await get(ep, signedInCookie(admin))).json()).thread).toEqual({ href: `/couples/${lo}/${hi}#texts`, public: true });
    // Anyone's view of the pair (the public layer): the date, then its photo, the real one and the newest.
    const seen = publicKeepsakes(await loadChain(t.db, a, b, PUBLIC_VIEWER, { keepsakes: true }));
    expect(seen.map((i) => i.kind)).toEqual(["date", "photo"]);
    expect(seen[1]).toMatchObject({ kind: "photo", real: true });
    expect(r.photos.map((p: { asset_id: string }) => `/api/assets/${p.asset_id}`)).toContain((seen[1] as { src: string }).src);
  });

  it("the maker's own character texts them the real photo once, only where they turned its texts on", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const texts = async (uid: string) =>
      (await t.db.query<{ text: string; via: string; media_url: string | null; action: string }>(
        `select m.text, m.via, m.media_url, m.action from companion_messages m join companion_threads th on th.id = m.thread_id where th.user_id = $1 and m.role = 'character' order by m.created_at, m.id`,
        [uid],
      )).rows;
    const thread = async (p: { uid: string; id: string }, on: boolean) => {
      const opened = await openThread(t.db, p.uid, p.id, new Date(), { opener: false });
      if (!opened.ok) throw new Error("no thread");
      await t.db.query(`update companion_threads set muted_proactive = $2 where id = $1`, [opened.thread_id, !on]);
      return opened.thread_id;
    };

    // Texts on: the character sends it, the picture as its own message under the same tag.
    const me = await dated();
    const threadId = await thread(me, true);
    await tokens(me.uid, 3);
    venice(["CLOTHED", "REVEALING"]);
    const first = await (await post(me.ep, { style: "selfie" }, me.cookie)).json();
    expect(first.texted).toBe(true);
    const sent = await texts(me.uid);
    expect(sent.map((m) => m.action)).toEqual(Array(3).fill(`date_photo:${me.ep}`));
    expect(sent.filter((m) => m.via !== "photo").map((m) => m.text)[0]).toBe("Look at us.");
    expect(sent.filter((m) => m.via === "photo")).toMatchObject([{ media_url: `/api/og/date-photo/${me.ep}`, text: expect.stringMatching(/^A photo from the date: Pia and /) }]);
    // The thread shows the real photo there (lib/companion.ts getThread), and the owner is told.
    const view = await getThread(t.db, me.uid, threadId);
    expect(view.ok && view.view.messages.find((m) => m.photo)?.photo).toEqual({ src: `/api/assets/${first.photos[0].asset_id}`, href: `/episodes/${me.ep}`, partner: "Rafe Calloway" });
    // Never again for that date, however many more they make: the newest simply shows in its place.
    const second = await (await post(me.ep, { style: "dance" }, me.cookie)).json();
    expect(second.texted).toBe(false);
    expect(await texts(me.uid)).toHaveLength(3);
    const again = await getThread(t.db, me.uid, threadId);
    expect(again.ok && again.view.messages.find((m) => m.photo)?.photo?.src).toBe(`/api/assets/${second.photos[0].asset_id}`);

    // Texts off, or no thread at all: making a photo is not an opt-in to texts.
    const muted = await dated();
    await thread(muted, false);
    const none = await dated();
    for (const p of [muted, none]) {
      await tokens(p.uid, 1);
      expect((await (await post(p.ep, { style: "selfie" }, p.cookie)).json()).texted).toBe(false);
      expect(await texts(p.uid)).toEqual([]);
    }
    // Our own accounts are not skipped (their own act, like the "Hear from" tap), but an admin's photo of a date their
    // character wasn't on texts nobody: a house character has no person.
    const admin = await dated();
    await t.db.query(`insert into admins (user_id) values ($1)`, [admin.uid]);
    await thread(admin, true);
    expect((await (await post(admin.ep, { style: "selfie" }, admin.cookie)).json()).texted).toBe(true);
    // DATE_PHOTO_TEXTS=0 stops it.
    vi.stubEnv("DATE_PHOTO_TEXTS", "0");
    const off = await dated();
    await thread(off, true);
    await tokens(off.uid, 1);
    expect((await (await post(off.ep, { style: "selfie" }, off.cookie)).json()).texted).toBe(false);
    expect(await texts(off.uid)).toEqual([]);
  });

  it("gives the token back when nothing passes", async () => {
    const me = await dated();
    await tokens(me.uid, 1);
    venice(["NUDITY"]);
    const r = await (await post(me.ep, { style: "dance" }, me.cookie)).json();
    expect(r).toMatchObject({ photos: [], refunded: true });
    // The refunded token pays for the next one.
    venice(["CLOTHED"]);
    expect((await post(me.ep, { style: "dance" }, me.cookie)).status).toBe(200);
  });

  it("words: a place that isn't PG words becomes a plain evening out", async () => {
    expect(placeWordsOf("the lighthouse.")).toBe("the lighthouse");
    expect(placeWordsOf("a strip club")).toBe("a cosy bar in the evening");
    const a = (await loadCharacter(t.db, HOUSE_CHARACTERS[0].id))!;
    const b = (await loadCharacter(t.db, HOUSE_CHARACTERS[1].id))!;
    expect(datePhotoPrompt("selfie", a, b, "a park")).toMatch(/^A photograph of two people: the \w+ in Picture 1 .* and the \w+ in Picture 2 .*keeping both faces exactly\. An arm's-length selfie/);
  });
});
