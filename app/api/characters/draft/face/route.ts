import { z } from "zod";
import { getDb } from "@/lib/db";
import { draftFaceOn, drawDraftFace } from "@/lib/draft-face";
import { ExtrasInput, normaliseExtras } from "@/lib/extras";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { DRAFT_FACE_ALL_LIMITS, DRAFT_FACE_IP_LIMITS, DRAFT_FACE_LIMITS, overLimit, visitorKey } from "@/lib/limits";
import { declaredMinor, UNDER_18_MESSAGE } from "@/lib/minor-flags";

const Body = z.object({
  age: z.number().int().min(18).max(1000),
  // What the portrait is drawn from, in the save's own shape, so the save finds the same look (lib/draft-face.ts).
  extras: ExtrasInput.pick({ looks: true, kind: true, occupation: true }),
});

/**
 * A face for a drafted character before it's saved (lib/draft-face.ts): `{ age, extras: { looks, kind?, occupation? } }`
 * in, `{ face_id, portrait_path }` out; the save takes `face_id`. With none to be had (the day's free pictures are used
 * up, the check is paused, it's switched off) it's `{ face_id: null, why }`, a plain 200: nothing went wrong for the
 * person, and the portrait is drawn after the save, as it always was.
 */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  const none = (why: string) => json({ face_id: null, why }, 200, sess);

  if (!draftFaceOn()) return none("off");
  const input = parseBody(Body, await readJson(req), "invalid_face");
  const db = await getDb();

  if (await declaredMinor(db, sess.userId)) return json({ error: "adults_only", message: UNDER_18_MESSAGE }, 403, sess);
  const visitor = visitorKey(req.headers);

  const limited =
    (await overLimit(db, "draft_face_user", sess.userId, DRAFT_FACE_LIMITS)) ||
    (visitor !== null && (await overLimit(db, "draft_face", visitor, DRAFT_FACE_IP_LIMITS))) ||
    (await overLimit(db, "draft_face_all", "all", DRAFT_FACE_ALL_LIMITS));

  if (limited) return none("limited");
  const drawn = await drawDraftFace(db, { age: input.age, extras: normaliseExtras(input.extras) });

  if (!drawn.ok) return none(drawn.error);

  return json({ face_id: drawn.asset_id, portrait_path: `/api/assets/${drawn.asset_id}` }, 200, sess);
});
