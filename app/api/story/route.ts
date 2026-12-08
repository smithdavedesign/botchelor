import { clipLead, clipShow } from "@/lib/clip-text";
import { getDb } from "@/lib/db";
import { handle, json } from "@/lib/http";
import { clipStory } from "@/lib/producer";
import { soft } from "@/lib/soft";

export const dynamic = "force-dynamic";

/**
 * The day's story from the producer (lib/producer.ts clipStory), for the clip pipeline (scripts/clips): today's
 * "Previously" and "Tonight" lines and logline, and the aired public dates the last few days' beats are about, so the
 * daily clip can be the episode the story is about and its caption can carry the logline. Public: every line passed
 * the PG checks when it was stored, and only aired public dates are listed. Empty when there is no beat.
 * `lead` (2026-12-08): the season's lead, whether a stranger can text them, and their short address (lib/clip-text.ts),
 * so the clip prefers the lead's dates and ends on "Text <lead>". Null on a month without a lead.
 * `show` (2026-12-08, any format): who to feature and an open audience vote (lib/clip-text.ts clipShow).
 */
export const GET = handle(async () => {
  const db = await getDb();
  const [story, lead, show] = await Promise.all([clipStory(db), clipLead(db).catch(soft("story: clip lead", null)), clipShow(db).catch(soft("story: clip show", null))]);
  return json({ ...story, lead, show });
});
