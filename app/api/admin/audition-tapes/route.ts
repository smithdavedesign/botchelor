import { z } from "zod";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { tapeStatus } from "@/lib/audition-tape";
import { removeTape } from "@/lib/audition-tape-read";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Audition tapes for an admin's eye (lib/audition-tape.ts tapeStatus): who can film, what the free and the paid pool
 * have cost today and this month against their ceilings, and the latest takes with why any failed.
 */
export const GET = handle(async (req: Request) => {
  const db = await getDb();
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 401);
  return json(await tapeStatus(db));
});

const Input = z.object({ id: z.string().min(1).max(80), action: z.literal("remove"), reason: z.string().max(500).optional() }).strict();

/** Takes a tape down (lib/audition-tape-read.ts removeTape): it stops playing anywhere, and its file is deleted. */
export const POST = handle(async (req: Request) => {
  const db = await getDb();
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 401);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  if (!(await removeTape(db, input.id, input.reason?.trim() || undefined))) return json({ error: "not_found", message: "No tape with that id, or it's already down." }, 404);
  return json({ id: input.id, status: "removed" });
});
