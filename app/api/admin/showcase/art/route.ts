import { z } from "zod";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";
import { GENDERS } from "@/lib/showcase";
import { addArt, ART_MAX_BYTES, ART_STYLE_IDS, releaseArt } from "@/lib/showcase-art";

export const dynamic = "force-dynamic";

/** The picture as base64. */
const IMAGE_MAX_CHARS = Math.ceil((ART_MAX_BYTES * 4) / 3) + 4;
const Input = z.discriminatedUnion("action", [
  // One picture, kept to go up later if the PG check passes it. `file`: the catalog's own name for it ("T035-005").
  z.object({
    action: z.literal("add"),
    file: z.string().regex(/^T\d{1,5}-\d{1,5}$/),
    title: z.string().trim().min(2).max(60),
    style: z.enum(ART_STYLE_IDS as [string, ...string[]]),
    gender: z.enum(GENDERS),
    model: z.string().trim().max(80).optional(),
    image: z.string().min(16).max(IMAGE_MAX_CHARS),
  }),
  // The day's, now rather than at the daily job.
  z.object({ action: z.literal("release") }),
]);

/** Admin only: original art for the showcase (lib/showcase-art.ts). */
export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Input, await readJson(req, IMAGE_MAX_CHARS + 4096), "invalid_request");
  const db = await getDb();
  if (input.action === "release") return json(await releaseArt(db));
  const { image, style, ...rest } = input;
  const r = await addArt(db, { ...rest, style: style as (typeof ART_STYLE_IDS)[number], bytes: Buffer.from(image, "base64") });
  return json(r, r.ok ? 200 : r.status);
});
