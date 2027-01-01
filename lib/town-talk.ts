/**
 * What a character knows about the town today, for its own texts (the Heartsease world PRD, phase 1, "world in texts"):
 * at most three public lines, so it can react when someone brings up the gossip. Where it spends its time between shows
 * (lib/town.ts), what Pier Pressure printed about it today (lib/tabloid.ts) and its latest unfollow on Swoon
 * (lib/swoon.ts), its rival this week (lib/season-storyline.ts) and the last line on its record (lib/character-canon.ts).
 * After those three, always, the town's own day (lib/town-day.ts, phase 2): its weather and what's on, so it can say
 * it's raining when it is; and, while Bot Island is on air, that the villa is on (lib/villa-talk.ts). Never a date's
 * ending: none of those sources carry one. Read only, no model.
 */
import type { Db } from "./db";
import { soft } from "./soft";
import { isOnSeasonCast } from "./season-cast";
import { unfollowWatch } from "./swoon";
import { canonOf } from "./character-canon";
import { shortName } from "./names";
import { seasonStorylines } from "./season-storyline";
import { latestTabloidIssue } from "./tabloid";
import { inTownNow, townSelfLine, townSpotOf } from "./town";
import { townDay, townDayLine, townDayOn } from "./town-day";
import { villaLineForTown } from "./villa-talk";
import { throwbackLine, throwbackOf } from "./on-this-day";
import { anniversaryLine, anniversaryOf } from "./anniversaries";

export const TOWN_TALK_MAX = 3;

/**
 * `insider`: the person holds the Companion plan (lib/companion.ts hasDepth). "The version they didn't print" is theirs:
 * the character tells them its own side of today's story. Everyone else gets a tease. Either way a date's ending stays
 * under the show's own rule (only for someone who watched it), which the prompt already carries.
 */
export async function townTalkLines(db: Db, characterId: string, now: Date = new Date(), opts: { insider?: boolean | Promise<boolean> } = {}): Promise<string[]> {
  const lines: string[] = [];
  const [issue, follows, season, canon, then, anniversary] = await Promise.all([
    latestTabloidIssue(db, now).catch(soft("town talk: tabloid", null)),
    unfollowWatch(db, now, characterId).catch(soft("town talk: swoon", [] as Awaited<ReturnType<typeof unfollowWatch>>)),
    seasonStorylines(db, now).catch(soft("town talk: storylines", null)),
    canonOf(db, characterId, 1).catch(soft("town talk: canon", [] as Awaited<ReturnType<typeof canonOf>>)),
    // Its own date on this day of an earlier month (lib/on-this-day.ts): public, never how it went.
    throwbackOf(db, characterId, now).catch(soft("town talk: on this day", null)),
    // Its first date with someone it is together with, a month to a year ago today (lib/anniversaries.ts).
    anniversaryOf(db, characterId, now).catch(soft("town talk: anniversary", null)),
  ]);
  const story = issue?.stories.find((s) => s.character_ids.includes(characterId));
  if (story) {
    lines.push(
      `Pier Pressure, the town tabloid, printed about you: "${story.headline}". ` +
        ((await opts.insider)
          ? "With this person you give the version they didn't print: your own side, what the paper got wrong and what it left out, the way you'd tell a close friend."
          : "You've seen it and you have opinions. If they ask for your side, hint that the paper left the best part out, and keep that part for the people you're closest to."),
    );
  }
  // The race this week, from the storyline Watch shows (lib/season-storyline.ts): who she's up against.
  const mine = season?.cast.find((c) => c.character_id === characterId && c.state === "in");
  const rival = mine?.rival_id ? season?.cast.find((c) => c.character_id === mine.rival_id) : null;
  if (mine && rival) lines.push(`This week everyone in town says it's you against ${shortName(rival.name)} for ${shortName(season!.lead.name)}. You know it too.`);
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
  // Where it lives between shows, then the last thing the season put on its record (lib/character-canon.ts): public.
  const spot = townSpotOf(characterId);
  if (spot && inTownNow(characterId, isOnSeasonCast(characterId, now), now)) lines.push(townSelfLine(spot));
  if (canon[0]) lines.push(`On the show's record: ${canon[0].line}`);
  // After the three: the town's day, its anniversary, its own date on this day of an earlier month (unless that is the
  // anniversary's date), then the villa while Bot Island is on air (lib/villa-talk.ts), unless they're in it.
  const villa = isOnSeasonCast(characterId, now) ? null : villaLineForTown(characterId, now);
  return [
    ...lines.slice(0, TOWN_TALK_MAX),
    ...(townDayOn() ? [`${townDayLine(townDay(now))} You're in it like everyone else: mention it only when it fits.`] : []),
    ...(anniversary ? [anniversaryLine(anniversary, characterId)] : []),
    ...(then && then.episode_id !== anniversary?.episode_id ? [throwbackLine(then, characterId)] : []),
    ...(villa ? [villa] : []),
  ];
}
