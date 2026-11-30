import { AI_HEADERS, aiBody } from "@/lib/ai-mark";
import { tapeFile, tapeKey, tapeVisibleTo } from "@/lib/audition-tape-read";
import { getDb } from "@/lib/db";
import { authFromRequest, handle, json } from "@/lib/http";
import { cdnLink } from "@/lib/object-store";

type Ctx = { params: Promise<{ id: string; file: string }> };

/** A public tape is kept an hour at most, so one taken down (or its character made private) is gone within the hour. */
const TAPE_CACHE = "public, max-age=3600";

export const dynamic = "force-dynamic";

/** A file name safe to hand a browser: letters, digits and dashes from the character's name. */
const saveAs = (name: string): string => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "audition"}-audition-tape.mp4`;

/**
 * An audition tape's clip (lib/audition-tape.ts): `tape.mp4`, a ready one only, marked AI-generated like every clip a
 * model made here. A public character's tape is anyone's to watch and is cached an hour, no longer, so a tape an admin
 * takes down (or a character made private) is gone from caches within the hour. A private character's tape answers 404
 * to everyone but its owner and the admins, and is never cached for anyone else.
 *
 * As the cast intros are served (app/api/cast-intro): a clip on Bunny's CDN is a redirect to a signed link there, which
 * answers byte ranges from the edge; one in the bucket or Postgres is sent from here, with ranges (Safari won't play a
 * video without them). `?download=1` always sends the bytes from here, named for the character, so the browser saves
 * the file instead of opening it: that is the copy its owner posts.
 */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id, file } = await ctx.params;
  if (file !== "tape.mp4") return json({ error: "not_found" }, 404);
  const db = await getDb();
  const kept = await tapeKey(db, id);
  if (!kept || !(await tapeVisibleTo(db, kept, authFromRequest(req)?.userId ?? null))) return json({ error: "not_found" }, 404);
  // Only a public character's tape may sit in a shared cache.
  const cache = kept.open ? TAPE_CACHE : "private, no-store";
  const download = new URL(req.url).searchParams.get("download") === "1";
  if (!download) {
    const link = kept.key ? await cdnLink(kept.key) : null;
    if (link) {
      // Kept no longer than the link is handed out for, so a kept redirect never points at a dead one.
      return new Response(null, { status: 302, headers: { location: link.url, "cache-control": kept.open ? `public, max-age=${Math.min(3600, link.maxAge)}` : cache, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
    }
  }
  const clip = await tapeFile(db, id);
  if (!clip) return json({ error: "not_found" }, 404);
  const body = aiBody(clip.bytes, clip.mime);
  const size = body.length;
  const headers: Record<string, string> = { "content-type": clip.mime, "cache-control": download ? "private, no-store" : cache, "accept-ranges": "bytes", "x-robots-tag": "noindex", ...AI_HEADERS };
  if (download) headers["content-disposition"] = `attachment; filename="${saveAs(kept.name)}"`;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    // "a-b", "a-" (to the end) or "-n" (the last n bytes).
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(body.subarray(start, end + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(body, { status: 200, headers: { ...headers, "content-length": String(size) } });
});
