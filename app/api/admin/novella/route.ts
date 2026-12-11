import { z } from "zod";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";
import { NOVELLA_BODY_BYTES, NOVELLA_CHAPTERS_MAX, NOVELLA_MODEL_MAX, novellaOf, novellaPlanFor, publishNovella, saveNovella } from "@/lib/novella";
import { lastClosedSeason } from "@/lib/season-ref";

export const dynamic = "force-dynamic";

const NO_SEASON = { error: "no_season", message: "season: a closed season's id (the first day of its month, YYYY-MM-DD), or nothing for the season that just closed." };
const seasonOf = (asked: string | null | undefined): string | null => (asked && asked !== "last" ? asked : (lastClosedSeason()?.id ?? null));

/**
 * Owner-only (lib/admin-auth.ts): the plan for a closed season's novella (lib/novella.ts): its title, cast, and every
 * chapter with the prompt that writes it, plus the draft or book already stored. scripts/novella/write-novella.mjs
 * reads this on the owner's Mac and runs the prompts on a local model; the site calls no model for it.
 */
export const GET = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const season = seasonOf(new URL(req.url).searchParams.get("season"));
  if (!season) return json(NO_SEASON, 400);
  const db = await getDb();
  const planned = await novellaPlanFor(db, season);
  if (!planned.ok) return json({ error: planned.error, message: planned.message }, planned.status);
  return json({ season, plan: planned.plan, novella: await novellaOf(db, season, { drafts: true }) });
});

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), season: z.string().trim().max(10).optional(), chapters: z.array(z.string().max(60_000)).min(1).max(NOVELLA_CHAPTERS_MAX), written_by: z.string().trim().max(NOVELLA_MODEL_MAX).optional() }),
  z.object({ action: z.enum(["publish", "unpublish"]), season: z.string().trim().max(10).optional() }),
]);

/**
 * `save` keeps the written chapters as a draft (each one checked; a refused chapter is named so it can be written
 * again). `publish` puts a draft on the site, `unpublish` takes it down. Nothing is public until `publish`.
 */
export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Body, await readJson(req, NOVELLA_BODY_BYTES), "invalid_request");
  const season = seasonOf(input.season);
  if (!season) return json(NO_SEASON, 400);
  const db = await getDb();
  if (input.action === "save") {
    const saved = await saveNovella(db, season, { chapters: input.chapters, written_by: input.written_by });
    if (!saved.ok) return json({ error: saved.error, message: saved.message, chapters: saved.chapters ?? [] }, saved.status);
    track("novella_saved", { season, chapters: saved.novella.chapters.length, words: saved.novella.words });
    return json({ season, novella: saved.novella });
  }
  const novella = await publishNovella(db, season, input.action === "publish");
  if (!novella) return json({ error: "no_draft", message: "That season has no written book yet. Save one first." }, 404);
  track(input.action === "publish" ? "novella_published" : "novella_unpublished", { season });
  return json({ season, novella });
});
