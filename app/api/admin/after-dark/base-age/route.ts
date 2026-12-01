import { z } from "zod";
import { adminAuthorized, adminOwnerOf, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { openAccepted } from "@/lib/adult/agent-cast";
import { baseAgeOf, baseAgeWaiting, basePortraitBlurred, recordBaseAge } from "@/lib/adult/base-age";
import { getDb } from "@/lib/db";
import { retireBlurredPortraits } from "@/lib/default-portraits";
import { handle, json, parseBody, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const Input = z.union([
  z.object({ character_id: z.string().min(1).max(64), accept: z.boolean() }),
  // Their face is a blur (lib/picture-blur.ts): take it down and draw a real one, before anyone can judge it.
  z.object({ character_id: z.string().min(1).max(64), redraw: z.literal(true) }),
]);

/**
 * Admin only: the over-18 flag on characters' base images (lib/adult/base-age.ts). GET lists who's waiting (no pass, and
 * held, refused or asked to switch in); POST accepts (true) or refuses (false) one, recorded with who and when. Accepting
 * also lifts the GPU catalog's hold, and opens one of the show's agent cast whose sheet already passed straight into
 * After Dark (lib/adult/agent-cast.ts openAccepted; else After Dark's daily job opens them once their sheet is read).
 * `redraw: true` takes down a portrait that's a blur, not a picture, and draws them a new one after the response
 * (lib/default-portraits.ts retireBlurredPortraits): an admin can't judge a blur, so it never takes an Accept.
 */
export const GET = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  return json({ waiting: await baseAgeWaiting(await getDb()) });
});

export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const db = await getDb();
  if (!(await baseAgeOf(db, input.character_id))) return json({ error: "character_not_found", message: "No such character." }, 404);
  if ("redraw" in input) {
    const retired = await retireBlurredPortraits(db, input.character_id);
    return json({ character_id: input.character_id, retired, drawing: retired > 0 });
  }
  if (input.accept && (await basePortraitBlurred(db, input.character_id))) {
    return json({ error: "portrait_blurred", message: "Their portrait is a blur, not a picture: redraw it, then decide on the new one." }, 409);
  }
  const who = (await adminOwnerOf(db, req, undefined)) ?? "password";
  await recordBaseAge(db, input.character_id, input.accept, `admin:${who}`);
  const opened = input.accept && (await openAccepted(db, input.character_id)) > 0;
  return json({ character_id: input.character_id, base_age: await baseAgeOf(db, input.character_id), opened });
});
