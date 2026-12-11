import { z } from "zod";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson } from "@/lib/http";
import { podEpisode, podEstimateSeconds, podMaterial, podQueue, writePodScript } from "@/lib/pod";
import { recapWeek } from "@/lib/week-recap";

export const dynamic = "force-dynamic";

const NO_WEEK = { error: "invalid_week", message: "week: the week's Monday as YYYY-MM-DD (UTC), \"current\", or nothing for the week that just ended." };

/**
 * Owner-only (lib/admin-auth.ts): the Botchelor Pod's desk (lib/pod.ts). With no `week`, the latest episodes, drafts
 * included. With one ("current", a Monday, or `last` for the week that just ended): that week's script if it has one,
 * what the hosts would have to talk about, and about how long the script runs. scripts/pod/weekly-pod.mjs reads the
 * script here before it voices it.
 */
export const GET = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const db = await getDb();
  const asked = new URL(req.url).searchParams.get("week");
  if (asked === null) return json({ episodes: await podQueue(db) });
  const week = recapWeek(new Date(), asked === "last" ? null : asked);
  if (!week) return json(NO_WEEK, 400);
  const episode = await podEpisode(db, week.id, { drafts: true });
  return json({ week: week.id, episode, estimate_seconds: episode ? podEstimateSeconds(episode) : null, material: await podMaterial(db, week) });
});

const Write = z.object({ action: z.literal("script"), week: z.string().trim().max(10).optional(), again: z.boolean().optional() });

/**
 * Writes a week's script (one call on the show's free model) and keeps it as a draft: `week` as above, the week that
 * just ended when left out. A week whose audio is already up keeps its script unless `again` is true. The episode is
 * public only once its audio is sent (POST /api/admin/pod/audio).
 */
export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Write, await readJson(req), "invalid_request");
  const week = recapWeek(new Date(), input.week && input.week !== "last" ? input.week : null);
  if (!week) return json(NO_WEEK, 400);
  const db = await getDb();
  const result = await writePodScript(db, week, { again: input.again });
  // A model that didn't answer is a 409 with words to show, never a 5xx (the edge would swap its body, lib/http.ts).
  if (!result.ok) return json({ error: result.error, message: result.message }, result.status);
  track("pod_script_written", { week: week.id, turns: result.episode.turns.length });
  return json({ week: week.id, episode: result.episode, estimate_seconds: podEstimateSeconds(result.episode), episodes: await podQueue(db) });
});
