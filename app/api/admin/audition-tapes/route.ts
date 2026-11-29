import { isSignedInAdmin } from "@/lib/admins";
import { tapeStatus } from "@/lib/audition-tape";
import { getDb } from "@/lib/db";
import { authFromRequest, handle, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Audition tapes for an admin's eye (lib/audition-tape.ts tapeStatus): who can film, what the free and the paid pool
 * have cost today and this month against their ceilings, and the latest takes with why any failed.
 */
export const GET = handle(async (req: Request) => {
  const db = await getDb();
  if (!(await isSignedInAdmin(db, authFromRequest(req)))) return json({ error: "not_found" }, 404);
  return json(await tapeStatus(db));
});
