// The links our emails carry (lib/email-links.ts): the secret is only ever in the email, a link works once, for a while,
// and only the newest does; it's used up together with what it does or not at all; and nobody can have us mail a stranger.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { linkIsGone, linkNotSent, makeLink, pruneEmailLinks, readLink, useUpSql, type LinkKind } from "@/lib/email-links";
import { startTestDb } from "./helpers";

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

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const START = new Date("2026-12-28T18:00:00.000Z");
const later = (ms: number) => new Date(START.getTime() + ms);

const ask = (over: Partial<{ kind: LinkKind; userId: string; email: string; threadId: string | null }> = {}, now = START) =>
  makeLink(t.db, { kind: "way_back", userId: randomUUID(), email: "ana@example.com", threadId: "thread-1", ...over }, now);

describe("a link", () => {
  it("is found by its secret, which the table never holds", async () => {
    const userId = randomUUID();
    const made = (await ask({ userId, email: "  Ana@Example.com " }))!;
    expect(made.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);

    expect(await readLink(t.db, made.secret, later(HOUR))).toEqual({ id: made.id, user_id: userId, kind: "way_back", email: "ana@example.com", thread_id: "thread-1", live: true });
    const { rows } = await t.db.query("select * from email_links");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(made.secret);
    expect(JSON.stringify(rows)).toContain(createHash("sha256").update(made.secret).digest("hex"));
  });

  it("holds an address with a quote, a backslash or a letter past ASCII as it was typed", async () => {
    const odd = "o'neil\\ñ$$@example.com";
    const made = (await ask({ email: odd, threadId: "t'); drop table email_links; --" }))!;
    expect(await readLink(t.db, made.secret, START)).toMatchObject({ email: odd, thread_id: "t'); drop table email_links; --" });
  });

  it("is refused for an id that isn't one", async () => {
    await expect(ask({ userId: "you'; --" })).rejects.toThrow("not an id");
  });

  it("works for three days to a chat and for an hour to an account", async () => {
    const chat = (await ask())!;
    expect((await readLink(t.db, chat.secret, later(3 * DAY - MINUTE)))?.live).toBe(true);
    expect((await readLink(t.db, chat.secret, later(3 * DAY)))?.live).toBe(false);
    const signIn = (await ask({ kind: "sign_in", email: "bo@example.com" }))!;
    expect((await readLink(t.db, signIn.secret, later(HOUR - MINUTE)))?.live).toBe(true);
    expect((await readLink(t.db, signIn.secret, later(HOUR)))?.live).toBe(false);
  });

  it("dies when a newer one goes to the same person, and not when one of the other kind does", async () => {
    const userId = randomUUID();
    const first = (await ask({ userId }))!;
    const second = (await ask({ userId, email: "ana.new@example.com" }, later(2 * MINUTE)))!;
    const signIn = (await ask({ userId, kind: "sign_in" }, later(4 * MINUTE)))!;
    expect((await readLink(t.db, first.secret, later(5 * MINUTE)))?.live).toBe(false);
    expect((await readLink(t.db, second.secret, later(5 * MINUTE)))?.live).toBe(true);
    expect((await readLink(t.db, signIn.secret, later(5 * MINUTE)))?.live).toBe(true);
  });

  it("is nothing when nobody sent it", async () => {
    await ask();
    expect(await readLink(t.db, "A".repeat(43), START)).toBeNull();
    expect(await readLink(t.db, "", START)).toBeNull();
  });
});

describe("using one up", () => {
  it("goes together with the rest of its batch, once", async () => {
    const made = (await ask())!;
    const act = [useUpSql(made, later(HOUR)), `insert into account_aliases (alias_id, user_id) values ('${randomUUID()}', '${randomUUID()}')`].join(";\n");
    await t.db.exec(act);
    expect((await readLink(t.db, made.secret, later(HOUR)))?.live).toBe(false);
    const again = await t.db.exec(act.replace(/values \('[^']+'/, `values ('${randomUUID()}'`)).then(() => null, (e: Error) => e);
    expect(linkIsGone(again!)).toBe(true);
    expect((await t.db.query("select 1 from account_aliases")).rows).toHaveLength(1);
  });

  it("doesn't happen when the rest fails: the link still works", async () => {
    const made = (await ask())!;
    const failed = await t.db.exec([useUpSql(made, later(HOUR)), "select 1/0"].join(";\n")).then(() => null, (e: Error) => e);
    expect(failed).toBeInstanceOf(Error);
    expect(linkIsGone(failed!)).toBe(false);
    expect((await readLink(t.db, made.secret, later(HOUR)))?.live).toBe(true);
  });

  it("is refused for one that's replaced or past its time", async () => {
    const userId = randomUUID();
    const first = (await ask({ userId }))!;
    const second = (await ask({ userId, email: "b@example.com" }, later(2 * MINUTE)))!;

    for (const [link, at] of [[first, later(3 * MINUTE)], [second, later(4 * DAY)]] as const) {
      const refused = await t.db.exec(useUpSql(link, at)).then(() => null, (e: Error) => e);
      expect(linkIsGone(refused!)).toBe(true);
    }
  });
});

describe("enough emails", () => {
  it("is two a minute and five a day from one visitor, whatever addresses they type", async () => {
    const userId = randomUUID();
    let at = 0;
    let n = 0;
    const next = (gap: number) => ask({ userId, email: `a${n++}@example.com` }, later((at += gap)));
    expect(await next(0)).not.toBeNull();
    // An address typed wrong is put right at once.
    expect(await next(20_000)).not.toBeNull();
    expect(await next(20_000)).toBeNull();

    for (let i = 0; i < 3; i++) expect(await next(2 * MINUTE)).not.toBeNull();
    expect(await next(2 * HOUR)).toBeNull();
    expect(await next(DAY)).not.toBeNull();
  });

  it("is one an hour and three a day to one address, whoever asks", async () => {
    expect(await ask()).not.toBeNull();
    expect(await ask({}, later(59 * MINUTE))).toBeNull();
    expect(await ask({ email: "ANA@example.com" }, later(61 * MINUTE))).not.toBeNull();
    expect(await ask({}, later(3 * HOUR))).not.toBeNull();
    expect(await ask({}, later(5 * HOUR))).toBeNull();
    // Another address, at the same moment.
    expect(await ask({ email: "bo@example.com" }, later(5 * HOUR))).not.toBeNull();
    expect(await ask({}, later(DAY + MINUTE))).not.toBeNull();
  });

  it("is six in all to an address that never opens one, and starts again once it does", async () => {
    let last: { id: string; secret: string } | null = null;

    for (let i = 0; i < 6; i++) expect((last = await ask({}, later(i * DAY * 0.6)))).not.toBeNull();
    expect(await ask({}, later(6 * DAY))).toBeNull();
    expect(await ask({}, later(9 * DAY))).toBeNull();
    await t.db.exec(useUpSql(last!, later(4 * DAY)));
    expect(await ask({}, later(9 * DAY))).not.toBeNull();
  });

  it("never keeps an account's owner from their own way in: a stranger's links to that address don't count against it", async () => {
    const account = randomUUID();

    for (let i = 0; i < 6; i++) await ask({}, later(i * DAY * 0.6));
    const at = 6 * DAY;
    expect(await ask({}, later(at))).toBeNull();

    for (let i = 0; i < 5; i++) expect(await ask({ kind: "sign_in", userId: account }, later(at + i * 2 * MINUTE))).not.toBeNull();
    expect(await ask({ kind: "sign_in", userId: account }, later(at + HOUR))).toBeNull();
  });

  it("doesn't count an email that never went, and the one before it works again", async () => {
    const userId = randomUUID();
    const first = (await ask({ userId }))!;
    const second = (await ask({ userId }, later(2 * HOUR)))!;
    await linkNotSent(t.db, second.id, later(2 * HOUR));
    expect((await readLink(t.db, second.secret, later(2 * HOUR)))?.live).toBe(false);
    expect((await readLink(t.db, first.secret, later(2 * HOUR)))?.live).toBe(true);
    expect(await ask({ userId }, later(2 * HOUR + 1000))).not.toBeNull();
    expect((await readLink(t.db, first.secret, later(3 * HOUR)))?.live).toBe(false);
  });

  it("leaves a link to another address dead when the newer one never went", async () => {
    const userId = randomUUID();
    const wrong = (await ask({ userId, email: "anna@example.com" }))!;
    const right = (await ask({ userId }, later(2 * MINUTE)))!;
    await linkNotSent(t.db, right.id, later(2 * MINUTE));
    expect((await readLink(t.db, wrong.secret, later(3 * MINUTE)))?.live).toBe(false);
  });
});

it("keeps a row 30 days after its link was made, or after it was used", async () => {
  const used = (await ask())!;
  const never = (await ask({ email: "bo@example.com" }))!;
  await t.db.exec(useUpSql(used, later(2 * DAY)));
  expect(await pruneEmailLinks(t.db, later(30 * DAY - MINUTE))).toBe(0);
  expect(await pruneEmailLinks(t.db, later(30 * DAY + MINUTE))).toBe(1);
  expect(await readLink(t.db, never.secret)).toBeNull();
  expect(await readLink(t.db, used.secret)).not.toBeNull();
  expect(await pruneEmailLinks(t.db, later(32 * DAY + MINUTE))).toBe(1);
});
