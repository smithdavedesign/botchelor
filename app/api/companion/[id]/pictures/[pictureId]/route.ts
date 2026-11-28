import { AI_HEADERS } from "@/lib/ai-mark";
import { companionPictureBytes, companionPictureFile } from "@/lib/companion-picture";
import { getDb } from "@/lib/db";
import { session } from "@/lib/http";
import { objectStore } from "@/lib/object-store";
import { companionRefusal } from "../../../access";

type Ctx = { params: Promise<{ id: string; pictureId: string }> };

/** A kept picture never changes (a new one is a new id), so its owner's browser may keep it. */
const KEEP = "private, max-age=31536000, immutable";

/**
 * A picture of the moment from a companion thread (lib/companion-picture.ts): to the thread's owner, signed in, and
 * nobody else. Never cached anywhere shared. A file in the bucket is a redirect to a short-lived presigned link.
 */
export async function GET(req: Request, ctx: Ctx) {
  const { id, pictureId } = await ctx.params;
  const sess = session(req);
  if (!sess.authenticated) return new Response("Not found", { status: 404 });
  const db = await getDb();
  if (await companionRefusal(db, req, sess)) return new Response("Not found", { status: 404 });
  const file = await companionPictureFile(db, id, pictureId, sess.userId);
  if (!file) return new Response("Not found", { status: 404 });
  const store = file.object_key ? objectStore() : null;
  if (store && file.object_key) {
    const link = await store.presign(file.object_key).catch(() => null);
    if (link) {
      return new Response(null, {
        status: 302,
        headers: { location: link.url, "cache-control": `private, max-age=${link.maxAge}`, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" },
      });
    }
  }
  const bytes = await companionPictureBytes(file);
  if (!bytes) return new Response("Not found", { status: 404 });
  // Made by a model: marked AI-generated in its headers (lib/ai-mark.ts), as every picture is.
  return new Response(new Uint8Array(bytes), { headers: { "content-type": file.mime, "cache-control": KEEP, "x-robots-tag": "noindex", ...AI_HEADERS } });
}
