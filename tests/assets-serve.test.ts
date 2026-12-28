import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as getAsset } from "@/app/api/assets/[id]/route";
import { recordAsset, reviewAsset } from "@/lib/assets";
import { setDbForTests } from "@/lib/db";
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

const serve = (id: string, query = "") => getAsset(new Request(`http://localhost:3000/api/assets/${id}${query}`), { params: Promise.resolve({ id }) });

async function approved(url: string, seed = 1): Promise<string> {
  const id = await recordAsset(t.db, { content_rating: "pg", character_id: "house-nell", kind: "portrait", source_type: "generated", source_model: "test-1", prompt: "p", prompt_version: "v3", seed, url });
  await reviewAsset(t.db, id, "approved");
  return id;
}

describe("serving an approved asset", () => {
  it("a house portrait recorded by its path in public/cast is a redirect to that file (it used to 404 on every house card)", async () => {
    const res = await serve(await approved("/cast/house-nell-v3.webp"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/cast/house-nell-v3.webp");
  });

  it("never redirects anywhere else", async () => {
    for (const url of ["https://evil.example/x.png", "//evil.example/x.png", "/cast/../secrets.png", "/api/me", "/cast/x.svg"]) {
      expect((await serve(await approved(url))).status, url).toBe(404);
    }
  });

  it("a generated portrait stored as a data URL is still served as bytes", async () => {
    const png = "data:image/png;base64," + Buffer.from("not really a png").toString("base64");
    const res = await serve(await approved(png));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
  });

  it("a generator's 64-bit seed doesn't break serving (it was read back as a 32-bit int: 'integer out of range' on prod)", async () => {
    const png = "data:image/png;base64," + Buffer.from("not really a png").toString("base64");
    const res = await serve(await approved(png, 4_294_967_296_123));
    expect(res.status).toBe(200);
  });

  it("?w= sends a small WebP copy for an avatar, and a picture sharp can't read still comes back whole", async () => {
    const { default: sharp } = await import("sharp");
    const big = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#c36" } }).png().toBuffer();
    const id = await approved("data:image/png;base64," + big.toString("base64"));
    const small = await serve(id, "?w=96");
    expect(small.headers.get("content-type")).toBe("image/webp");
    const meta = await sharp(Buffer.from(await small.arrayBuffer())).metadata();
    expect(meta.width).toBe(128); // the next allowed width up from 96
    expect(small.headers.get("cache-control")).toContain("immutable");
    // Made once and kept (the audit, 2026-10-31: 56 of these at once stalled the show's replica): the second ask is
    // answered from the cache, the same bytes, without touching the picture.
    expect((await t.db.query(`select width, length(data)::int as n from character_asset_thumbs where asset_id = $1`, [id])).rows).toEqual([{ width: 128, n: expect.any(Number) }]);
    await t.db.query(`update character_assets set url = 'data:image/png;base64,bm90IGEgcG5n' where id = $1`, [id]);
    const again = await serve(id, "?w=96");
    expect(again.headers.get("content-type")).toBe("image/webp");
    expect((await sharp(Buffer.from(await again.arrayBuffer())).metadata()).width).toBe(128);
    await t.db.query(`update character_assets set url = $2 where id = $1`, [id, "data:image/png;base64," + big.toString("base64")]);
    const odd = await serve(await approved("data:image/png;base64," + Buffer.from("not really a png").toString("base64"), 2), "?w=96");
    expect(odd.status).toBe(200);
    expect(odd.headers.get("content-type")).toBe("image/png");
    expect((await serve(id, "?w=nope")).headers.get("content-type")).toBe("image/png");
  });

  it("a copy kept from when squares were cut in the middle is made again, once (2026-12-28)", async () => {
    const { default: sharp } = await import("sharp");
    const colour = (background: string, width: number, height: number) => sharp({ create: { width, height, channels: 3, background } });
    const id = await approved("data:image/png;base64," + (await colour("#3366cc", 800, 1000).png().toBuffer()).toString("base64"));
    await t.db.query(`insert into character_asset_thumbs (asset_id, width, data) values ($1, 128, $2)`, [id, await colour("#cc3333", 128, 128).webp().toBuffer()]);
    const blue = async () => {
      const [r, , b] = (await sharp(Buffer.from(await (await serve(id, "?w=96&cut=head")).arrayBuffer())).stats()).channels;
      return b.mean > r.mean;
    };
    const kept = async () => (await t.db.query(`select width, cut from character_asset_thumbs where asset_id = $1 order by width`, [id])).rows;
    expect(await kept()).toEqual([{ width: 128, cut: "middle" }]);
    expect(await blue()).toBe(true);
    expect(await kept()).toEqual([{ width: 128, cut: "head" }]);
    // The new one is what's sent from then on, without the picture itself.
    await t.db.query(`update character_assets set url = 'data:image/png;base64,bm90IGEgcG5n' where id = $1`, [id]);
    expect(await blue()).toBe(true);
  });

  it("&cut=none sends the whole picture in its own shape, kept beside the squares", async () => {
    const { default: sharp } = await import("sharp");
    const tall = await sharp({ create: { width: 1200, height: 1600, channels: 3, background: "#884422" } }).png().toBuffer();
    const id = await approved("data:image/png;base64," + tall.toString("base64"));
    const sizeAt = async (query: string) => {
      const res = await serve(id, query);
      expect(res.headers.get("content-type"), query).toBe("image/webp");
      const { width, height } = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
      return [width, height];
    };
    expect(await sizeAt("?w=768&cut=none")).toEqual([768, 1024]);
    // However many widths are asked for, a picture has six copies.
    for (const w of [1, 64, 96, 128, 200, 300, 384, 500, 640, 700, 5000]) await sizeAt(`?w=${w}&cut=none`);
    for (const w of [1, 64, 96, 128, 200, 300, 384, 500, 640, 700, 5000]) expect(await sizeAt(`?w=${w}`)).toHaveLength(2);
    expect((await t.db.query(`select width, cut from character_asset_thumbs where asset_id = $1 order by width`, [id])).rows).toEqual([
      ...[64, 128, 256, 384, 640].map((width) => ({ width, cut: "head" })),
      { width: 768, cut: "none" },
    ]);
  });

  it("a small copy already kept is one read: the gate's columns and the copy come together (2026-11-22 audit)", async () => {
    const { default: sharp } = await import("sharp");
    const big = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#3c6" } }).png().toBuffer();
    const id = await approved("data:image/png;base64," + big.toString("base64"));
    expect((await serve(id, "?w=96")).status).toBe(200); // made and kept
    const reads: string[] = [];
    setDbForTests({ query: (sql, params) => (reads.push(sql), t.db.query(sql, params)), exec: (sql) => t.db.exec(sql) });
    try {
      const res = await serve(id, "?w=96");
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect((await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width).toBe(128);
    } finally {
      setDbForTests(t.db);
    }
    expect(reads).toHaveLength(1);
  });

  it("a burst of faces (a page opened with the CDN's cache empty) never takes more than four connections at once", async () => {
    const ids = await Promise.all(Array.from({ length: 6 }, (_, i) => approved("/cast/house-nell-v3.webp", 10 + i)));
    const seen = { now: 0, most: 0 };
    setDbForTests({
      query: async (sql, params) => {
        seen.most = Math.max(seen.most, ++seen.now);
        try {
          await new Promise((r) => setTimeout(r, 20));
          return await t.db.query(sql, params);
        } finally {
          seen.now--;
        }
      },
      exec: (sql) => t.db.exec(sql),
    });
    try {
      const all = await Promise.all(Array.from({ length: 24 }, (_, i) => serve(ids[i % ids.length], "?w=96")));
      expect(all.every((r) => r.status === 307)).toBe(true);
    } finally {
      setDbForTests(t.db);
    }
    expect(seen.most).toBe(4);
  });

  it("/api/assets/<id>.webp is the same small copy, public, so the CDN keeps it (2026-11-01 audit, R3)", async () => {
    const { default: sharp } = await import("sharp");
    const big = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#36c" } }).png().toBuffer();
    const id = await approved("data:image/png;base64," + big.toString("base64"));
    const res = await getAsset(new Request(`http://localhost:3000/api/assets/${id}.webp?w=96`), { params: Promise.resolve({ id: `${id}.webp` }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toContain("public");
  });
});
