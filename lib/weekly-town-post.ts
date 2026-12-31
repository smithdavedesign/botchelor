/**
 * "This week in Heartsease": a week of Pier Pressure as one post, ready to paste (the Heartsease world PRD, phase 6,
 * "Reddit drafts ...: a weekly 'this week in Heartsease' post, ready for you to paste").
 *
 * Nothing here posts, sends or schedules anything. /admin/town-post shows the text; David copies it where he wants it.
 *
 *  - Built from the week's issues as they were printed (tabloid_issues), so it can only say what the paper already said:
 *    never an ending. One headline a day, the day's lead, newest day last; a headline the week already has is skipped.
 *  - Plain Markdown, the kind Reddit and most places take: a title line of its own, a short opening, a list, one link
 *    to the paper. No hashtags, no emoji, no tracking on the link.
 *  - Pure but for the one read of the week's issues. No model, $0.
 */
import type { Db } from "./db";
import type { TabloidIssue, TabloidStory } from "./tabloid";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How many days a week's post looks back over, today included. */
export const TOWN_POST_DAYS = 7;

export type TownPost = { title: string; body: string; from: string; to: string; days: number };

const dayOf = (d: Date): string => d.toISOString().slice(0, 10);
const short = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });

/** The week's issues, oldest first: the TOWN_POST_DAYS days ending on `now`'s day (UTC). */
export async function townWeek(db: Db, now: Date = new Date()): Promise<TabloidIssue[]> {
  const to = dayOf(now);
  const from = dayOf(new Date(now.getTime() - (TOWN_POST_DAYS - 1) * DAY_MS));
  const { rows } = await db.query<{ day: string | Date; stories: TabloidStory[] }>(
    `select day, stories from tabloid_issues where day >= $1 and day <= $2 and jsonb_array_length(stories) > 0 order by day`,
    [from, to],
  );
  return rows.map((r) => ({ day: r.day instanceof Date ? dayOf(r.day) : String(r.day).slice(0, 10), stories: r.stories }));
}

/**
 * The post (pure): null for a week with nothing printed. `site` is the address the one link goes to ("https://…", no
 * trailing slash).
 */
export function townPost(issues: readonly TabloidIssue[], site: string): TownPost | null {
  const printed = [...issues].filter((i) => i.stories.length).sort((a, b) => a.day.localeCompare(b.day));
  if (!printed.length) return null;
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const issue of printed) {
    // The day's lead, or the first of its stories the week hasn't run already.
    const story = issue.stories.find((s) => !seen.has(s.headline.toLowerCase()));
    if (!story) continue;
    seen.add(story.headline.toLowerCase());
    lines.push(`- **${weekday(issue.day)} ${short(issue.day)}:** ${story.headline}`);
  }
  const [from, to] = [printed[0].day, printed[printed.length - 1].day];
  const span = from === to ? short(from) : `${short(from)} to ${short(to)}`;
  return {
    title: `This week in Heartsease-on-Sea (${span})`,
    body: [
      "Heartsease-on-Sea is the seaside town where an AI dating show films. Its tabloid, Pier Pressure, prints who was seen where and never how a date ended. This week's front pages:",
      "",
      ...lines,
      "",
      `The whole paper, and the dates themselves: ${site}/pier-pressure`,
    ].join("\n"),
    from,
    to,
    days: lines.length,
  };
}
