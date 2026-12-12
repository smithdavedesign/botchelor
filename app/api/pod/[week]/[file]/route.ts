import { AI_HEADERS } from "@/lib/ai-mark";
import { getDb } from "@/lib/db";
import { objectStore } from "@/lib/object-store";
import { podAudio } from "@/lib/pod";

type Ctx = { params: Promise<{ week: string; file: string }> };

/** An episode's audio never changes under one address (a new upload changes ?v=), so a day at the browser and the CDN. */
const CACHE = "public, max-age=86400";
const LINK_CACHE_S = 300;

/**
 * An episode of the Botchelor Pod (lib/pod.ts): /api/pod/<week>/episode.mp3, the address the feed's enclosure and the
 * page's player both use. Public once the episode is. In the store, a redirect to a signed link (the store answers the
 * byte ranges podcast apps ask for); from the database, sent from here with byte ranges.
 */
/**
 * HEAD: podcast directories check the enclosure with one before they list a show. Without this Next answers HEAD with
 * GET's redirect, and the store's presigned link is signed for GET only, so the check got a 403 (found 2026-12-11).
 * Answered here, with the size the feed states, and no redirect.
 */
export async function HEAD(_req: Request, ctx: Ctx) {
  const { week, file } = await ctx.params;
  if (file !== "episode.mp3") return new Response(null, { status: 404 });
  const found = await podAudio(await getDb(), week);
  if (!found) return new Response(null, { status: 404 });
  const size = found.bytes ? found.bytes.length : found.size;
  const headers: Record<string, string> = { "content-type": "audio/mpeg", "cache-control": CACHE, "accept-ranges": "bytes", "x-robots-tag": "noindex", ...AI_HEADERS };
  if (size) headers["content-length"] = String(size);
  return new Response(null, { status: 200, headers });
}

export async function GET(req: Request, ctx: Ctx) {
  const { week, file } = await ctx.params;
  if (file !== "episode.mp3") return new Response("Not found", { status: 404 });
  const found = await podAudio(await getDb(), week);
  if (!found) return new Response("Not found", { status: 404 });
  const store = found.key ? objectStore() : null;
  if (store && found.key) {
    const link = await store.presign(found.key);
    // A redirect, so the store answers players' byte ranges. Tried 2026-12-12 and undone (PRs 2956, 2957): sending the
    // file from here. Next drops content-length from a route's response and the hosting in front drops the Range header
    // on an .mp3, so a player got a whole chunked file it couldn't seek in. The cost of the redirect: the hosting turns a
    // HEAD into a GET before it reaches HEAD above, so a HEAD follows the redirect to a GET-signed link and gets a 403.
    // Players and directories that check with a ranged GET are fine.
    return new Response(null, { status: 302, headers: { location: link.url, "cache-control": `private, max-age=${Math.min(LINK_CACHE_S, link.maxAge)}`, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
  }
  const bytes = found.bytes;
  if (!bytes) return new Response("Not found", { status: 404 });
  const base = { "content-type": "audio/mpeg", "cache-control": CACHE, "accept-ranges": "bytes", "x-robots-tag": "noindex", ...AI_HEADERS };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = bytes.length;
    // "a-b", "a-" (to the end) or "-n" (the last n bytes).
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(new Uint8Array(bytes.subarray(start, end + 1)), { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(new Uint8Array(bytes), { headers: { ...base, "content-length": String(bytes.length) } });
}
