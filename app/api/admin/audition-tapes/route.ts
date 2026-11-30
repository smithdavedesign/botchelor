import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { tapeStatus } from "@/lib/audition-tape";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";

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
