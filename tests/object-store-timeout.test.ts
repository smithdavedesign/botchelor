import { afterEach, describe, expect, it } from "vitest";
import {
  bunnyConfig,
  bunnyStore,
  type ObjectStore,
  s3Store,
  setObjectStoreFetchForTests,
  setObjectStoreTimeoutsForTests,
  STORE_TIMEOUT_MS,
  storeConfig,
} from "@/lib/object-store";

const S3 = {
  MEDIA_S3_ENDPOINT: "https://br-test-123.storage.c-1.us-east-1.aws.neon.tech",
  MEDIA_S3_BUCKET: "botchelor-media",
  MEDIA_S3_ACCESS_KEY_ID: "test-access-key-id",
  MEDIA_S3_SECRET_ACCESS_KEY: "test-secret",
};
const BUNNY = {
  MEDIA_BUNNY_ZONE: "zone",
  MEDIA_BUNNY_KEY: "key",
  MEDIA_BUNNY_CDN_HOST: "media.example.com",
  MEDIA_BUNNY_TOKEN_KEY: "token-key",
};

/** A store that takes the request and never answers; it records whether it was told to give up. */
function silentFetch(aborted: string[]) {
  return (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>(() => {
      // Signing can outlast a short deadline on a busy machine, so the signal may arrive already aborted.
      if (init?.signal?.aborted) aborted.push(init.method ?? "GET");
      else init?.signal?.addEventListener("abort", () => aborted.push(init?.method ?? "GET"));
    });
}

/** Answers at once, but the body never finishes arriving. */
function stalledBodyFetch() {
  return async (_input: RequestInfo | URL, init?: RequestInit) =>
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array([1, 2, 3]));
          init?.signal?.addEventListener("abort", () => c.error(init.signal?.reason));
        },
      }),
    );
}

afterEach(() => {
  setObjectStoreFetchForTests(null);
  setObjectStoreTimeoutsForTests(null);
});

const stores: [string, () => ObjectStore][] = [
  ["S3", () => s3Store(storeConfig(S3)!)],
  ["Bunny", () => bunnyStore(bunnyConfig(BUNNY)!)],
];

describe("a store that stops answering", () => {
  it("has a deadline for every call, a write's the longest", () => {
    expect(STORE_TIMEOUT_MS.get).toBeGreaterThan(0);
    expect(STORE_TIMEOUT_MS.remove).toBeGreaterThan(0);
    expect(STORE_TIMEOUT_MS.put).toBeGreaterThan(STORE_TIMEOUT_MS.get);
  });

  for (const [name, make] of stores) {
    it(`${name}: get, put and remove throw at their deadline, and the request is dropped`, async () => {
      const aborted: string[] = [];
      setObjectStoreFetchForTests(silentFetch(aborted));
      setObjectStoreTimeoutsForTests({ get: 200, put: 200, remove: 200 });
      const store = make();
      await expect(store.get("looks/a.png")).rejects.toThrow(/timed out on get looks\/a\.png/);
      await expect(store.put("looks/a.png", Buffer.from("x"), "image/png")).rejects.toThrow(/timed out on put/);
      await expect(store.remove("looks/a.png")).rejects.toThrow(/timed out on remove/);
      expect(aborted).toEqual(["GET", "PUT", "DELETE"]);
    });

    it(`${name}: a body that stalls halfway counts too`, async () => {
      setObjectStoreFetchForTests(stalledBodyFetch());
      setObjectStoreTimeoutsForTests({ get: 200 });
      await expect(make().get("clips/a.mp4")).rejects.toThrow(/timed out on get/);
    });
  }

  it("throws even when the call ignores the signal", async () => {
    setObjectStoreFetchForTests(() => new Promise<Response>(() => {}));
    setObjectStoreTimeoutsForTests({ get: 200 });
    await expect(s3Store(storeConfig(S3)!).get("k")).rejects.toThrow(/timed out/);
  });

  it("a store that answers in time is unaffected", async () => {
    setObjectStoreFetchForTests(async (_i, init) => (init?.method === "GET" ? new Response(new Uint8Array([7])) : new Response(null)));
    setObjectStoreTimeoutsForTests({ get: 1000, put: 1000, remove: 1000 });
    const store = s3Store(storeConfig(S3)!);
    expect(await store.get("k")).toEqual(Buffer.from([7]));
    await store.put("k", Buffer.from("x"), "image/png");
    await store.remove("k");
  });
});
