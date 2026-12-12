import { describe, expect, it, vi } from "vitest";

// The Pod's audio route answers HEAD itself (2026-12-11): Next would answer it with GET's redirect to a presigned store
// link, which is signed for GET only, so a podcast directory's HEAD check on the feed's enclosure got a 403.
const { found } = vi.hoisted(() => ({ found: { current: null as null | { key: string | null; bytes: Buffer | null; size: number | null } } }));
vi.mock("@/lib/db", async (original) => ({ ...(await original<typeof import("@/lib/db")>()), getDb: async () => ({}) }));
vi.mock("@/lib/pod", async (original) => ({ ...(await original<typeof import("@/lib/pod")>()), podAudio: async () => found.current }));
vi.mock("@/lib/object-store", async (original) => ({
  ...(await original<typeof import("@/lib/object-store")>()),
  objectStore: () => ({ presign: async () => ({ url: "https://store.test/signed", maxAge: 300 }) }),
}));

import { GET, HEAD } from "@/app/api/pod/[week]/[file]/route";

const ctx = (file = "episode.mp3") => ({ params: Promise.resolve({ week: "2026-11-30", file }) });
const req = () => new Request("https://show.test/api/pod/2026-11-30/episode.mp3", { method: "HEAD" });

describe("the Pod's audio, HEAD", () => {
  it("answers 200 with the type and the feed's size, never the store's redirect", async () => {
    found.current = { key: "clips/pod.mp3", bytes: null, size: 2653688 };
    const res = await HEAD(req(), ctx());
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("content-length")).toBe("2653688");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
  });

  it("GET sends players to the store, which answers their byte ranges", async () => {
    found.current = { key: "clips/pod.mp3", bytes: null, size: 5 };
    const res = await GET(new Request("https://show.test/x"), ctx());
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://store.test/signed");
  });

  it("uses the row's bytes when the audio is kept in the database, and 404s what isn't public", async () => {
    found.current = { key: null, bytes: Buffer.alloc(10), size: null };
    expect((await HEAD(req(), ctx())).headers.get("content-length")).toBe("10");
    expect((await HEAD(req(), ctx("other.mp3"))).status).toBe(404);
    found.current = null;
    expect((await HEAD(req(), ctx())).status).toBe(404);
  });
});
