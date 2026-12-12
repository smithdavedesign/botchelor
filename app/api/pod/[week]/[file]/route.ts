import { AI_HEADERS } from "@/lib/ai-mark";
import { getDb } from "@/lib/db";
import { objectStore } from "@/lib/object-store";
import { podAudio } from "@/lib/pod";
import { soft } from "@/lib/soft";

type Ctx = { params: Promise<{ week: string; file: string }> };

/** An episode's audio never changes under one address (a new upload changes ?v=), so a day at the browser and the CDN. */
const CACHE = "public, max-age=86400";
const LINK_CACHE_S = 300;

/**
 * An episode of the Botchelor Pod (lib/pod.ts): /api/pod/<week>/episode.mp3, the address the feed's enclosure and the
 * page's player both use. Public once the episode is. Sent from here with its length and byte ranges, read from the store or
 * the database (see the store branch for why not a redirect).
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
    const redirect = () => new Response(null, { status: 302, headers: { location: link.url, "cache-control": `private, max-age=${Math.min(LINK_CACHE_S, link.maxAge)}`, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
    // 2026-12-12: the hosting in front turns a HEAD on an .mp3 into a GET and drops a player's Range header (the file is
    // cacheable), so the origin can't tell them apart and a redirect broke both (a HEAD got the GET-signed link's 403).
    // The file is fetched from the store and sent from here like a database copy: with its length and byte ranges when
    // they arrive, public for a day so the CDN keeps it and answers the ranges and checks itself. The store down: the
    // redirect, as before.
    const upstream = await fetch(link.url).catch(soft("pod: the audio from the store", null));
    if (!upstream?.ok) return redirect();
    found.bytes = Buffer.from(await upstream.arrayBuffer());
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
