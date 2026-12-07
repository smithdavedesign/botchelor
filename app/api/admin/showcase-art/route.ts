import { z } from "zod";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { PORTRAIT_MAX_BYTES } from "@/lib/catalog-import";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";
import { readBytes } from "@/lib/object-store";
import { addArt, ART_TAG_KINDS, ART_TITLE_MAX, artBytes, listArt, postArt, strikeArt } from "@/lib/showcase-art";

/** A picture as base64, up to the catalog's limit. */
const IMAGE_MAX_CHARS = Math.ceil((PORTRAIT_MAX_BYTES * 4) / 3) + 4;
const id = z.string().min(1).max(64);

const Input = z.discriminatedUnion("action", [
  // One picture from the Mac (image: base64 WebP, PNG or JPEG; source: the catalog file's name).
  z.object({
    action: z.literal("add"),
    source: z.string().trim().min(1).max(120),
    title: z.string().min(1).max(ART_TITLE_MAX * 2),
    tags: z.array(z.object({ kind: z.enum(ART_TAG_KINDS), value: z.string().min(1).max(60) })).max(8).optional(),
    image: z.string().min(16).max(IMAGE_MAX_CHARS),
  }),
  z.object({ action: z.literal("strike"), id }),
  // The next few up now, rather than on the daily job.
  z.object({ action: z.literal("post_now"), limit: z.number().int().min(1).max(100).optional() }),
]);

/**
 * Admin only (the admin password or a signed-in admin): the showcase's original art (lib/showcase-art.ts). GET lists what's
 * here and its counts, or with `?image=<id>` serves one picture for the admin page.
 */
export const GET = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const db = await getDb();
  const image = new URL(req.url).searchParams.get("image");
  if (image) {
    const row = await artBytes(db, image.slice(0, 64));
    const bytes = row ? await readBytes(row) : null;
    if (!row || !bytes) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(bytes), { headers: { "content-type": row.mime, "cache-control": "private, max-age=3600", "x-robots-tag": "noindex" } });
  }
  return json(await listArt(db));
});

export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Input, await readJson(req, IMAGE_MAX_CHARS + 8192), "invalid_request");
  const db = await getDb();
  switch (input.action) {
    case "add": {
      const r = await addArt(db, { source: input.source, title: input.title, tags: input.tags, image: Buffer.from(input.image, "base64") });
      return json(r, r.ok ? 200 : r.status);
    }
    case "strike":
      return (await strikeArt(db, input.id)) ? json({ ok: true }) : json({ error: "not_found", message: "Nothing to strike with that id." }, 404);
    case "post_now":
      return json(await postArt(db, { limit: input.limit }));
  }
}, { maxBodyBytes: IMAGE_MAX_CHARS + 8192 });
