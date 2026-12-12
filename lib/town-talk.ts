/**
 * What a character knows about the town today, for its own texts (the Heartsease world PRD, phase 1, "world in texts"):
 * at most three public lines, so it can react when someone brings up the gossip. Where it spends its time between shows
 * (lib/town.ts), what Pier Pressure printed about it today (lib/tabloid.ts) and its latest unfollow on Swoon
 * (lib/swoon.ts). Never a date's ending: none of those sources carry one. Read only, no model.
 */
import type { Db } from "./db";
import { soft } from "./soft";
import { isOnSeasonCast } from "./season-cast";
import { unfollowWatch } from "./swoon";
import { latestTabloidIssue } from "./tabloid";
import { inTownNow, townSelfLine, townSpotOf } from "./town";

export const TOWN_TALK_MAX = 3;

export async function townTalkLines(db: Db, characterId: string, now: Date = new Date()): Promise<string[]> {
  const lines: string[] = [];
  const spot = townSpotOf(characterId);
  if (spot && inTownNow(characterId, isOnSeasonCast(characterId, now), now)) lines.push(townSelfLine(spot));
  const [issue, follows] = await Promise.all([
    latestTabloidIssue(db, now).catch(soft("town talk: tabloid", null)),
    unfollowWatch(db, now, characterId).catch(soft("town talk: swoon", [] as Awaited<ReturnType<typeof unfollowWatch>>)),
  ]);
  const story = issue?.stories.find((s) => s.character_ids.includes(characterId));
  if (story) lines.push(`Pier Pressure, the town tabloid, printed about you: "${story.headline}". You've seen it; you have opinions.`);
  const f = follows[0];
  if (f) {
    const mine = f.from === characterId;
    lines.push(
      f.state === "unfollowed"
        ? mine
          ? `On Swoon (the town's photo app) you unfollowed ${f.to_name} after your row in the house. Everyone noticed.`
          : `${f.from_name} unfollowed you on Swoon after your row in the house. Everyone noticed.`
        : mine
          ? `You followed ${f.to_name} back on Swoon after you cleared the air.`
          : `${f.from_name} followed you back on Swoon after you cleared the air.`,
    );
  }
  return lines.slice(0, TOWN_TALK_MAX);
}
