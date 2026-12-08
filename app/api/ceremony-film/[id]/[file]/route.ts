import { AI_HEADERS } from "@/lib/ai-mark";
import { ceremonyFilmFile } from "@/lib/ceremony-film-read";
import { getDb } from "@/lib/db";
import { objectStore } from "@/lib/object-store";

type Ctx = { params: Promise<{ id: string; file: string }> };

/**
 * Five minutes, at the CDN too: the files never change once made, but someone in them can go private, and the film
 * goes with them within that. The redirect to the store's signed link is kept by the browser only, for no longer.
 */
const CACHE = "public, max-age=300";
const LINK_CACHE_S = 300;

/**
 * The rose ceremony on film (lib/ceremony-film.ts): /api/ceremony-film/<id>/scene.webp and /clip.mp4. Public while
 * everyone in it is; a redirect to the store's signed link, else the bytes with ranges (Safari needs them).
 */
export async function GET(req: Request, ctx: Ctx) {
  const { id, file } = await ctx.params;
  const which = file === "scene.webp" ? "scene" : file === "clip.mp4" ? "clip" : null;
  if (!which || !/^[\w-]{1,64}$/.test(id)) return new Response("Not found", { status: 404 });
  const found = await ceremonyFilmFile(await getDb(), id, which);
  if (!found) return new Response("Not found", { status: 404 });
  const store = found.key ? objectStore() : null;
  if (store && found.key) {
    const link = await store.presign(found.key);
    // Kept no longer than the link is handed out for (lib/object-store.ts LINK_WINDOW_MS) either, so a kept redirect never points at a dead one.
    return new Response(null, { status: 302, headers: { location: link.url, "cache-control": `private, max-age=${Math.min(LINK_CACHE_S, link.maxAge)}`, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
  }
  const bytes = found.bytes;
  if (!bytes) return new Response("Not found", { status: 404 });
  const base = { "content-type": found.mime, "cache-control": CACHE, "accept-ranges": "bytes", "x-robots-tag": "noindex", ...AI_HEADERS };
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
