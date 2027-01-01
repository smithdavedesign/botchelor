// An aired date bought as a film (lib/bought-films.ts; David, 2026-12-31: "start on buying an episode, $3 is good").
// Pinned here: which dates may be sold and to whom, that one payment makes one film and a second is owed back, who can
// open the files, the Mac's queue, and what the house is told when a paid film doesn't come.
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
import { GET as queueRoute, POST as filmsRoute } from "@/app/api/admin/films/route";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as checkoutRoute } from "@/app/api/checkout/route";
import { GET as fileRoute } from "@/app/api/films/[id]/[file]/route";
import KeepFilm from "@/app/episodes/[id]/KeepFilm";
import SharedFilmPage from "@/app/films/[id]/page";
import FilmsPage from "@/app/films/page";
import { claimNext, FILM_TRIES, fileName, filmFailed, filmOffer, filmsOf, saveFilm, sharedFilm, tellLateFilms } from "@/lib/bought-films";
import { EPISODE_FILM } from "@/lib/catalog";
import { boughtAsGuest } from "@/lib/guest-checkout";
import { english } from "@/lib/i18n/translate";
import { setObjectStoreForTests, type ObjectStore } from "@/lib/object-store";
import { refundForPayment } from "@/lib/payments";
import { filmPosterArgs, fitToSell, makeBoughtFilms } from "../scripts/clips/bought-films.mjs";
import { voicesBy } from "../scripts/clips/short-film.mjs";
import { api, BASE_URL, checkoutEvent, newSessionId, openPayments, startTestDb, stripeSignature } from "./helpers";
import { Browser, closeSite, member, noAccounts, openSite, PASSWORD, type Answer } from "./email-link-kit";

const KEY = ["owner", "pass", "film"].join("-");
const LINK = "https://buy.stripe.com/test_botchelorSampleFilm";
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(400, 7)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(24, 3)]);

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  await noAccounts(t.db);
  openSite();
  openPayments(vi.stubEnv);
  vi.stubEnv("STRIPE_LINK_EPISODE_FILM", LINK);
  vi.stubEnv("FRONTIER_PASSWORD", KEY);
  jar.cookies.clear();
  setObjectStoreForTests(null);
});

afterEach(() => {
  closeSite();
  vi.unstubAllEnvs();
  setObjectStoreForTests(undefined);
});

/** A character: the show's own unless it has an owner. */
async function character(name: string, owner: string | null = null): Promise<string> {
  const id = `film-${randomUUID()}`;

  await t.db.query(`insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility) values ($1, $2, $3, $4, 30, 'b', '["kind"]'::jsonb, 'w', 'd', 'public')`, [id, owner ?? "house", owner === null, name]);

  return id;
}

/** An aired public date between two of the show's own, unless told otherwise. */
async function date({ owner = null, aired = true, lines = 12 }: { owner?: string | null; aired?: boolean; lines?: number } = {}): Promise<string> {
  const id = `date-${randomUUID()}`;
  const transcript = Array.from({ length: lines }, (_, i) => ({ side: i % 2 ? "b" : "a", dialogue: `Line ${i}` }));

  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, visibility, status, revealed_at, transcript)
     values ($1, 'someone', $2, $3, 'a pier', '[]'::jsonb, '[]'::jsonb, 't', 'f', 'friends', 'public', 'ready', $4, $5::jsonb)`,
    [id, await character("Teo Marsh", owner), await character("Mara Quill"), aired ? new Date() : null, JSON.stringify(transcript)],
  );

  return id;
}

/** A visitor with a signed session and no account, on a browser of their own. */
const visitor = () => {
  const id = randomUUID();

  return { id, browser: new Browser().as({ uid: id, authenticated: false }).confirm18() };
};

const pressBuy = (browser: Browser, episode?: string): Promise<Answer> =>
  browser.read(checkoutRoute(browser.request("/api/checkout", { sku: EPISODE_FILM.sku, attest: true, ...(episode ? { episode_id: episode } : {}) })));
const orderIn = (answer: Answer) => new URL(String(answer.body.url)).searchParams.get("client_reference_id");

async function pay(orderId: string | null, { amount = EPISODE_FILM.price_cents, intent = `pi_${randomUUID()}` } = {}): Promise<string> {
  const payload = checkoutEvent({ id: newSessionId(), client_reference_id: orderId, amount_total: amount, payment_link: "plink_film", payment_intent: intent });
  const res = await api.stripeWebhook(payload, await stripeSignature(payload));

  expect(res.status).toBe(200);

  return intent;
}

async function buyer(episode: string) {
  const who = visitor();
  const asked = await pressBuy(who.browser, episode);

  expect(asked.status).toBe(200);
  const order = orderIn(asked);

  return { ...who, order, intent: await pay(order) };
}

const admin = (body: unknown, key: string | null = KEY) =>
  filmsRoute(new Request(`${BASE_URL}/api/admin/films`, { method: "POST", headers: { "content-type": "application/json", ...(key ? { "x-frontier-key": key } : {}) }, body: JSON.stringify(body) }));

/** The film of a date, made as the Mac does. */
async function made(episode: string): Promise<string> {
  const next = await claimNext(t.db);

  expect(next?.episode_id).toBe(episode);
  expect(await saveFilm(t.db, { id: next!.id, film: MP4, poster: JPEG, seconds: 67.2 })).toBe("saved");

  return next!.id;
}

const file = (id: string, name: string, browser?: Browser, headers: Record<string, string> = {}) => {
  const req = browser ? browser.request(`/api/films/${id}/${name}`, undefined) : new Request(`${BASE_URL}/api/films/${id}/${name}`);
  const all = new Headers(req.headers);

  for (const [k, v] of Object.entries(headers)) all.set(k, v);

  return fileRoute(new Request(req.url, { headers: all }), { params: Promise.resolve({ id, file: name.split("?")[0] }) });
};
const told = async () => (await t.db.query<{ message: string }>(`select message from server_errors where kind = 'payment_alert'`)).rows.map((r) => r.message);

describe("which dates can be bought", () => {
  it("sells an aired public date between the show's own characters, to anyone", async () => {
    expect(await filmOffer(t.db, await date(), null)).toEqual({ owned: false, ready: false, for_sale: true });
  });

  it("sells a date with somebody's own character to them alone", async () => {
    const d = await date({ owner: "u-maker" });

    expect((await filmOffer(t.db, d, "u-maker")).for_sale).toBe(true);
    expect((await filmOffer(t.db, d, "u-else")).for_sale).toBe(false);
    expect((await filmOffer(t.db, d, null)).for_sale).toBe(false);
  });

  it("counts a character the show's own accounts made as the show's", async () => {
    await t.db.query(`insert into admins (user_id) values ('u-admin')`);
    expect((await filmOffer(t.db, await date({ owner: "u-admin" }), null)).for_sale).toBe(true);
    await t.db.query(`delete from admins where user_id = 'u-admin'`);
  });

  it("doesn't sell one that hasn't aired, isn't public, is too short, or isn't there", async () => {
    expect((await filmOffer(t.db, await date({ aired: false }), null)).for_sale).toBe(false);
    expect((await filmOffer(t.db, await date({ lines: 7 }), null)).for_sale).toBe(false);
    expect((await filmOffer(t.db, "no-such-date", null)).for_sale).toBe(false);

    const shut = await date();

    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [shut]);
    expect((await filmOffer(t.db, shut, null)).for_sale).toBe(false);
  });

  it("sells nothing while the link isn't set, or on After Dark's host", async () => {
    const d = await date();

    expect((await filmOffer(t.db, d, null, {})).for_sale).toBe(false);
    expect((await filmOffer(t.db, d, null, { STRIPE_LINK_EPISODE_FILM: LINK, AFTER_DARK_ONLY: "1", AFTER_DARK_ORIGIN: "https://ad.botchelor.com" })).for_sale).toBe(false);
  });
});

describe("POST /api/checkout, a film", () => {
  it("goes to the film's own link with an order for that date", async () => {
    const d = await date();
    const who = visitor();
    const asked = await pressBuy(who.browser, d);

    expect(asked.status).toBe(200);
    expect(String(asked.body.url)).toMatch(new RegExp(`^${LINK}\\?client_reference_id=`));
    expect((await t.db.query(`select user_id, kind, amount_cents, status, episode_id from orders`)).rows).toEqual([{ user_id: who.id, kind: "episode_film", amount_cents: 300, status: "pending", episode_id: d }]);
    // Pressed again before paying: the same order, so two payments on it can't both count.
    expect(orderIn(await pressBuy(who.browser, d))).toBe(orderIn(asked));
  });

  it("refuses without a date, for one that isn't for sale, and while the link isn't set", async () => {
    const who = visitor();

    expect((await pressBuy(who.browser)).status).toBe(422);
    expect((await pressBuy(who.browser, await date({ owner: "u-maker" }))).body.error).toBe("not_for_sale");
    vi.stubEnv("STRIPE_LINK_EPISODE_FILM", "");
    expect((await pressBuy(who.browser, await date())).body.error).toBe("payments_unavailable");
    expect((await t.db.query(`select 1 from orders`)).rows).toEqual([]);
  });

  it("refuses somebody who has it already", async () => {
    const d = await date();
    const { browser } = await buyer(d);
    const again = await pressBuy(browser, d);

    expect(again.status).toBe(409);
    expect(again.body.error).toBe("already_yours");
  });
});

describe("paying for one", () => {
  it("makes it theirs, being made, and keeps it apart from their dates", async () => {
    const d = await date();
    const who = await buyer(d);

    expect(await filmsOf(t.db, who.id)).toEqual([{ episode_id: d, names: ["Teo Marsh", "Mara Quill"], title: null, state: "making", film: null }]);
    expect(await filmOffer(t.db, d, who.id)).toEqual({ owned: true, ready: false, for_sale: false });
    expect(await boughtAsGuest(t.db, who.id)).toEqual({ dates: 0, films: 1, plan: false });
  });

  it("doesn't grant less than the price", async () => {
    const who = visitor();

    await pay(orderIn(await pressBuy(who.browser, await date())), { amount: 200 });
    expect(await filmsOf(t.db, who.id)).toEqual([]);
  });

  it("paid again on the same link: nothing more is granted, and the house is told to refund it", async () => {
    const who = await buyer(await date());
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});

    await pay(who.order);
    expect((await t.db.query(`select status from orders`)).rows).toEqual([{ status: "paid" }]);
    expect(await told()).toEqual([expect.stringContaining("Paid twice: $3.00 to refund")]);
    quiet.mockRestore();
  });

  it("follows a visitor into the account they sign in to", async () => {
    const d = await date();
    const who = await buyer(d);
    const account = await member(t.db, "film_keeper");

    expect((await who.browser.read(loginRoute(who.browser.request("/api/auth/login", { handle: "film_keeper", password: PASSWORD })))).status).toBe(200);
    expect((await filmsOf(t.db, account.id)).map((f) => f.episode_id)).toEqual([d]);
  });

  it("refunded: it leaves their films and every link to it stops", async () => {
    const d = await date();
    const who = await buyer(d);
    const id = await made(d);

    expect((await file(id, "film.mp4")).status).toBe(200);
    expect(await refundForPayment(t.db, { paymentIntent: who.intent, refunded: true })).toBe("refunded");
    expect(await filmsOf(t.db, who.id)).toEqual([]);
    expect((await file(id, "film.mp4")).status).toBe(404);
    expect((await file(id, "film.mp4", who.browser)).status).toBe(404);
  });
});

describe("the queue", () => {
  it("hands out the longest-waiting film once, and nothing when nobody has paid", async () => {
    const first = await date();
    const second = await date();

    expect(await claimNext(t.db)).toBeNull();
    await buyer(first);
    await t.db.query(`update orders set paid_at = now() - interval '1 hour'`);
    await buyer(second);

    expect((await claimNext(t.db))?.episode_id).toBe(first);
    expect((await claimNext(t.db))?.episode_id).toBe(second);
    expect(await claimNext(t.db)).toBeNull();
  });

  it("makes one film for everyone who bought the date, and tells each of them", async () => {
    const d = await date();
    const [one, two] = [await buyer(d), await buyer(d)];

    await made(d);
    expect(await claimNext(t.db)).toBeNull();
    for (const who of [one, two]) {
      expect((await filmsOf(t.db, who.id))[0]).toMatchObject({ state: "ready", film: { seconds: 67.2 } });
      expect((await t.db.query(`select kind, title, link from notifications where user_id = $1`, [who.id])).rows).toEqual([{ kind: "film_ready", title: "Your film of Teo Marsh and Mara Quill is ready", link: "/films" }]);
    }
    // A third buyer has it at once.
    const third = await buyer(d);

    expect((await filmsOf(t.db, third.id))[0].state).toBe("ready");
  });

  it("waits after a failed try, and stops asking after enough of them", async () => {
    await buyer(await date());
    const next = (await claimNext(t.db))!;

    expect(await filmFailed(t.db, next.id, "no voices")).toBe(true);
    expect(await claimNext(t.db)).toBeNull();
    await t.db.query(`update episode_films set lease_until = now() - interval '1 minute'`);
    expect((await claimNext(t.db))?.attempt).toBe(2);
    await t.db.query(`update episode_films set lease_until = null, attempts = $1`, [FILM_TRIES]);
    expect(await claimNext(t.db)).toBeNull();
  });

  it("doesn't make a date that went private since, and says so to whoever bought it", async () => {
    const d = await date();
    const who = await buyer(d);

    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [d]);
    expect(await claimNext(t.db)).toBeNull();
    expect((await filmsOf(t.db, who.id))[0].state).toBe("gone");
  });

  it("still shows the purchase once the date is deleted", async () => {
    const d = await date();
    const who = await buyer(d);

    await t.db.query(`delete from episodes where id = $1`, [d]);
    expect(await filmsOf(t.db, who.id)).toEqual([{ episode_id: d, names: null, title: null, state: "gone", film: null }]);
  });

  it("tells the house once about a paid film that isn't made in time", async () => {
    await buyer(await date());
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await tellLateFilms(t.db)).toBe(0);
    await t.db.query(`update orders set paid_at = now() - interval '13 hours'`);
    expect(await tellLateFilms(t.db)).toBe(1);
    expect(await tellLateFilms(t.db)).toBe(0);
    expect(await told()).toEqual([expect.stringContaining("A film somebody paid for isn't made after 12 hours")]);
    quiet.mockRestore();
  });
});

describe("the film's files", () => {
  it("play from the share link, with byte ranges; the download is the buyer's", async () => {
    const d = await date();
    const who = await buyer(d);
    const id = await made(d);
    const part = await file(id, "film.mp4", undefined, { range: "bytes=0-9" });

    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toMatch(/^bytes 0-9\//);
    expect((await file(id, "poster.jpg")).headers.get("content-type")).toBe("image/jpeg");
    expect((await file(id, "film.mp4?download=1")).status).toBe(404);

    const saved = await file(id, "film.mp4?download=1", who.browser);

    expect(saved.status).toBe(200);
    expect(saved.headers.get("content-disposition")).toBe(`attachment; filename="botchelor-teo-marsh-and-mara-quill.mp4"`);
  });

  it("stay the buyer's when the date goes private, and nobody's once reports hide it", async () => {
    const d = await date();
    const who = await buyer(d);
    const id = await made(d);

    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [d]);
    expect((await file(id, "film.mp4")).status).toBe(404);
    expect(await sharedFilm(t.db, id)).toBeNull();
    expect((await file(id, "film.mp4", who.browser)).status).toBe(200);

    for (const n of [1, 2, 3]) await t.db.query(`insert into reports (episode_id, reporter_id) values ($1, $2)`, [d, `r-${n}`]);
    expect((await file(id, "film.mp4", who.browser)).status).toBe(404);
  });

  it("go through a signed link when there's a store, under the film's own name for a download", async () => {
    const kept = new Map<string, Buffer>();
    const asked: unknown[] = [];
    const store: ObjectStore = {
      put: async (key, bytes) => void kept.set(key, bytes),
      get: async (key) => kept.get(key) ?? null,
      remove: async (key) => void kept.delete(key),
      presign: async (key, _now, opts) => (asked.push(opts), { url: `https://store.test/${key}`, maxAge: 600 }),
    };

    setObjectStoreForTests(store);
    const d = await date();
    const who = await buyer(d);
    const id = await made(d);
    const res = await file(id, "film.mp4?download=1", who.browser);

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(new RegExp(`^https://store\\.test/clips/${id}-film-`));
    expect(asked).toEqual([{ download: "botchelor-teo-marsh-and-mara-quill.mp4" }]);
    expect((await t.db.query(`select film_data from episode_films`)).rows).toEqual([{ film_data: null }]);
  });

  it("have a name any file system takes", () => {
    expect(fileName("Zoë Élan", "李")).toBe("botchelor-zoe-elan.mp4");
    expect(fileName("李", "李")).toBe("botchelor.mp4");
  });
});

describe("/api/admin/films", () => {
  it("is the owner's alone", async () => {
    expect((await admin({ action: "claim" }, null)).status).toBe(403);
    expect((await admin({ action: "claim" }, "wrong")).status).toBe(403);
    expect((await queueRoute(new Request(`${BASE_URL}/api/admin/films`))).status).toBe(403);
  });

  it("refuses an action it doesn't know, the wrong files and a film of nothing", async () => {
    expect((await admin({ action: "sell" })).status).toBe(400);

    const send = (fields: Record<string, string | Blob>) => {
      const form = new FormData();

      for (const [k, v] of Object.entries(fields)) form.set(k, v);

      return filmsRoute(new Request(`${BASE_URL}/api/admin/films`, { method: "POST", headers: { "x-frontier-key": KEY }, body: form }));
    };
    const film = new Blob([new Uint8Array(MP4)]);
    const poster = new Blob([new Uint8Array(JPEG)]);

    expect((await send({ id: "x", film, seconds: "60" })).status).toBe(400);
    expect((await send({ id: "x", film: poster, poster, seconds: "60" })).status).toBe(400);
    expect((await send({ id: "x", film, poster, seconds: "900" })).status).toBe(400);
    expect((await send({ id: "x", film, poster, seconds: "60" })).status).toBe(404);
  });
});

describe("scripts/clips/bought-films.mjs", () => {
  /** The show's own routes behind the worker's fetch. */
  const show: typeof fetch = async (input, init) => filmsRoute(new Request(String(input), init as RequestInit));

  it("makes what waits and sends it back through the route", async () => {
    const d = await date();
    const who = await buyer(d);
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "film-test-"));
    const [film, poster] = [join(dir, "f.mp4"), join(dir, "p.jpg")];

    writeFileSync(film, MP4);
    writeFileSync(poster, JPEG);
    expect(await makeBoughtFilms({ base: BASE_URL, key: KEY, send: show, make: async () => ({ film, poster, seconds: 66.6 }) })).toEqual({ made: [d], failed: [] });
    expect((await filmsOf(t.db, who.id))[0]).toMatchObject({ state: "ready", film: { seconds: 66.6 } });
  });

  it("gives a failed try back with its reason, and goes on to the next film", async () => {
    const [bad, good] = [await date(), await date()];

    await buyer(bad);
    await t.db.query(`update orders set paid_at = now() - interval '1 hour'`);
    await buyer(good);
    const seen: string[] = [];
    const run = await makeBoughtFilms({
      base: BASE_URL,
      key: KEY,
      send: show,
      log: () => {},
      make: async (episode) => {
        seen.push(episode);
        throw new Error("no voices");
      },
    });

    expect(seen).toEqual([bad, good]);
    expect(run.failed.map((f) => f.why)).toEqual(["no voices", "no voices"]);
    expect((await t.db.query(`select distinct last_error from episode_films`)).rows).toEqual([{ last_error: "no voices" }]);
  });

  it("takes the poster from past the title card", () => {
    expect(filmPosterArgs({ src: "a.mp4", out: "b.jpg" }).slice(3, 7)).toEqual(["-ss", "3.5", "-i", "a.mp4"]);
  });
});

describe("the pages", () => {
  const as = (browser: Browser) => {
    for (const part of (browser.request("/").headers.get("cookie") ?? "").split("; ")) {
      const at = part.indexOf("=");

      if (at > 0) jar.cookies.set(part.slice(0, at), part.slice(at + 1));
    }
  };
  const films = async (query: Record<string, string> = {}) => renderToStaticMarkup(await FilmsPage({ searchParams: Promise.resolve(query) }));

  it("offer a date for its price, and send somebody who has it to their films", () => {
    const offer = renderToStaticMarkup(KeepFilm({ episodeId: "d", offer: { owned: false, ready: false, for_sale: true }, t: english }));

    expect(offer).toContain("Buy the film for $3");
    expect(offer).toContain("ready within a day");

    const owned = renderToStaticMarkup(KeepFilm({ episodeId: "d", offer: { owned: true, ready: true, for_sale: false }, t: english }));

    expect(owned).toContain('href="/films"');
    expect(owned).not.toContain("Buy the film");
  });

  it("list what somebody bought, with its download and share link, and ask a visitor to keep it", async () => {
    const d = await date();
    const who = await buyer(d);

    as(who.browser);
    expect(await films()).toContain("It&#x27;s being made.");

    const id = await made(d);
    const html = await films();

    expect(html).toContain(`/api/films/${id}/film.mp4?download=1`);
    expect(html).toContain("Your films are in this browser only");
  });

  it("say what films are to somebody with none, and thank somebody just back from Stripe", async () => {
    expect(await films()).toContain("No films yet.");
    expect(await films({ checkout: "success" })).toContain("Thank you!");
  });

  it("show a shared film with the way to the whole date", async () => {
    const d = await date();

    await buyer(d);
    const id = await made(d);
    const html = renderToStaticMarkup(await SharedFilmPage({ params: Promise.resolve({ id }) }));

    expect(html).toContain(`/episodes/${d}?play=1`);
    expect(html).not.toContain("download=1");
  });
});

it("sells no film with a line in the Mac's own voice, as when Venice stops halfway", () => {
  expect(fitToSell(voicesBy(["/t/v0.mp3", null, "/t/v1.mp3"]))).toBe(true);
  expect(voicesBy(["/t/v0.mp3", "/t/v1.m4a", "/t/v2.m4a"])).toBe("Kokoro (Venice), 2 of 3 lines on macOS say");
  expect(fitToSell(voicesBy(["/t/v0.mp3", "/t/v1.m4a"]))).toBe(false);
  expect(fitToSell(voicesBy(["/t/v0.m4a"]))).toBe(false);
  expect(fitToSell(null)).toBe(false);
});
