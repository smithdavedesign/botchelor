import { z } from "zod";
import { adminAuthorized, adminOwnerOf, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { baseAgeOf, baseAgeWaiting, recordBaseAge } from "@/lib/adult/base-age";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

const Input = z.object({ character_id: z.string().min(1).max(64), accept: z.boolean() });

/**
 * Admin only: the over-18 flag on characters' base images (lib/adult/base-age.ts). GET lists who's waiting (no pass, and
 * held, refused or asked to switch in); POST accepts (true) or refuses (false) one, recorded with who and when. Accepting
 * also lifts the GPU catalog's hold.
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
  const who = (await adminOwnerOf(db, req, undefined)) ?? "password";
  await recordBaseAge(db, input.character_id, input.accept, `admin:${who}`);
  return json({ character_id: input.character_id, base_age: await baseAgeOf(db, input.character_id) });
});
