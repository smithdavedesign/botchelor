import { getDb } from "@/lib/db";
import { collectFaceKits, faceKitOf } from "@/lib/face-kit";
import { isSignedInAdmin } from "@/lib/admins";
import { authFromRequest, handle, json } from "@/lib/http";
import { hiddenCharacter } from "@/lib/souls";
import { collectLiveFaces } from "@/lib/live-face";
import { requestBase } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * A character's face kit for a call (lib/face-kit.ts; app/companion/[id]/LiveFace.tsx): `GET ?character=<id>` gives the
 * parts that are ready (as /api/face-kit/<id> links), whether more is on its way, and why a part failed. A loop that's
 * done on Replicate is collected first (its frames checked here: this route carries ffmpeg, next.config.ts). Open to
 * anyone for a character that isn't private (a public, PG-checked face, and the links say nothing else); a private
 * character's kit is its owner's and the admins', and nobody else's request starts its collection either.
 */
export const GET = handle(async (req: Request) => {
  const character = new URL(req.url).searchParams.get("character")?.trim() ?? "";
  if (!character || character.length > 120) return json({ error: "invalid_request" }, 400);
  const db = await getDb();
  const auth = authFromRequest(req);
  if ((await hiddenCharacter(db, character, auth?.userId)) && !(await isSignedInAdmin(db, auth))) return json({ error: "not_found" }, 404);
  await collectFaceKits(db, character).catch(() => 0);
  // A live face building at the renderer (lib/live-face) is followed here too, as the call polls.
  await collectLiveFaces(db, process.env, character).catch(() => 0);
  return json({ kit: await faceKitOf(db, character, requestBase(req)) });
});
