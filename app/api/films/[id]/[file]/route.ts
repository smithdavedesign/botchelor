import { AI_HEADERS } from "@/lib/ai-mark";
import { filmFile } from "@/lib/bought-films";
import { getDb } from "@/lib/db";
import { authFromRequest } from "@/lib/http";
import { objectStore } from "@/lib/object-store";

type Ctx = { params: Promise<{ id: string; file: string }> };

const NOT_FOUND = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

/**
 * A bought film's files (lib/bought-films.ts): /api/films/<id>/film.mp4 and /poster.jpg, for whoever paid for it and for
 * anyone with its share link while the date is public. ?download=1, which saves it under its own name, is the buyer's.
 * In the store, a redirect to a signed link, which answers byte ranges; from the database, sent from here with them,
 * since Safari needs them before it plays a video at all. Private caching only: who may open it is asked every time.
 */
export async function GET(req: Request, ctx: Ctx) {
  const { id, file } = await ctx.params;
  const which = file === "film.mp4" ? "film" : file === "poster.jpg" ? "poster" : null;

  if (!which || !/^[\w-]{1,64}$/.test(id)) return NOT_FOUND();

  const found = await filmFile(await getDb(), id, which, authFromRequest(req)?.userId ?? null);
  const download = new URL(req.url).searchParams.get("download") === "1";

  if (!found || (download && !found.owned)) return NOT_FOUND();

  const store = found.key ? objectStore() : null;

  if (store && found.key) {
    const link = await store.presign(found.key, Date.now(), download ? { download: found.name } : {});

    return new Response(null, {
      status: 302,
      headers: { location: link.url, "cache-control": `private, max-age=${Math.min(300, link.maxAge)}`, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" },
    });
  }

  if (!found.bytes) return NOT_FOUND();

  const bytes = found.bytes;
  const size = bytes.length;
  const base = {
    "content-type": found.mime,
    "cache-control": "private, max-age=300",
    "accept-ranges": "bytes",
    "x-robots-tag": "noindex",
    ...(download ? { "content-disposition": `attachment; filename="${found.name}"` } : {}),
    ...AI_HEADERS,
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");

  if (range && (range[1] || range[2])) {
    // "a-b", "a-" (to the end) or "-n" (the last n bytes).
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;

    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });

    return new Response(new Uint8Array(bytes.subarray(start, end + 1)), { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }

  return new Response(new Uint8Array(bytes), { headers: { ...base, "content-length": String(size) } });
}
