/**
 * The rebound arc (2026-12-11, the expansion ideas doc, idea 12): the week after a suitor is sent home. Elimination is
 * the most feeling moment of a season, and it used to end at a limo link ("Text Juniper on the way home"). For seven
 * days after the ceremony, whoever texts them finds them in it: raw for two days, turning it over for two, then
 * lighter and opening up. A context layer on the companion prompt and a written first message; no model call of its
 * own, no table, nothing to switch on, and it ends by itself.
 *
 *  - Only what has aired: that they went home, who the lead was, and what they said in the limo (all on the ceremony's
 *    public page). Never who wins, and never how a date ended that the person hasn't watched (lib/character-guards.ts
 *    still holds every other ending).
 *  - A bruise, not a crisis: the prompt says so, and the crisis check on the person's own words is untouched.
 *
 * Keep if (the ideas doc): 5 people text a suitor in the week after they go home.
 */
import type { Db } from "./db";
import { shortName } from "./names";

/** How long the arc runs after the ceremony. */
export const REBOUND_DAYS = 7;
const DAY_MS = 86_400_000;

export type ReboundStage = "raw" | "processing" | "opening";
export type Rebound = {
  /** 1 on the night itself and the day after it starts, up to REBOUND_DAYS. */
  day: number;
  stage: ReboundStage;
  /** The lead's first name. */
  lead: string;
  week: number;
  /** They were there at the end and the final rose went to someone else. */
  finale: boolean;
  /** The ceremony's Sunday (YYYY-MM-DD). */
  heldOn: string;
  heldAt: string;
  /** What they said in the limo, if the ceremony kept it. */
  said: string[];
};

/** Which part of the week a day falls in (pure). */
export const reboundStage = (day: number): ReboundStage => (day <= 2 ? "raw" : day <= 4 ? "processing" : "opening");

type Row = { held_on: string | Date; held_at: string | Date; week: number; finale: boolean; lead_name: string | null; exits: { id: string; lines?: string[] }[] | null };

/**
 * The arc a character is in right now, or null: the latest held ceremony in the last REBOUND_DAYS that sent it home
 * (the vote's or the lead's exit, or a finale it didn't win). Never the lead, never the one who got the final rose.
 */
export async function reboundOf(db: Db, characterId: string, now: Date = new Date()): Promise<Rebound | null> {
  const { rows } = await db.query<Row>(
    `select c.held_on, c.held_at, c.week, c.finale, l.name as lead_name, c.exits
       from ceremonies c left join characters l on l.id = c.lead_id
      where c.held_at is not null and c.held_at <= $2 and c.held_at > $3 and c.lines is not null
        and c.lead_id <> $1 and c.final_rose is distinct from $1
        and (c.eliminated_by_vote = $1 or c.eliminated_by_lead = $1 or c.exits @> $4::jsonb)
      order by c.held_at desc limit 1`,
    [characterId, now.toISOString(), new Date(now.getTime() - REBOUND_DAYS * DAY_MS).toISOString(), JSON.stringify([{ id: characterId }])],
  );
  const r = rows[0];
  if (!r) return null;
  const heldAt = new Date(r.held_at);
  const day = Math.min(REBOUND_DAYS, Math.floor((now.getTime() - heldAt.getTime()) / DAY_MS) + 1);
  const heldOn = typeof r.held_on === "string" ? r.held_on.slice(0, 10) : r.held_on.toISOString().slice(0, 10);
  const said = (r.exits ?? []).find((e) => e.id === characterId)?.lines ?? [];
  return { day, stage: reboundStage(day), lead: shortName(r.lead_name ?? "") || "the lead", week: r.week, finale: r.finale, heldOn, heldAt: heldAt.toISOString(), said: said.filter((l) => typeof l === "string" && l.trim()).slice(0, 3) };
}

const STAGE_LINES: Record<ReboundStage, (lead: string) => string> = {
  raw: (lead) => `It's fresh and it stings. You're quieter and shorter than usual, honest that it hurt, and not ready to be a good sport about it yet. You don't trash ${lead} or anyone still there.`,
  processing: () => "You're turning it over: what you'd do differently, what you actually wanted, whether you were yourself in there. You're curious what it looked like from outside, and you can ask them.",
  opening: () => "You're lighter. The sting is turning into a story you can tell, you're curious about them again, and you can admit it has helped that they kept texting.",
};

/** The arc as prompt lines (pure): what happened, where they are in the week, and what it must never turn into. */
export function reboundPromptLines(r: Rebound): string[] {
  const when = new Date(`${r.heldOn}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const what = r.finale ? `at the finale on ${when}, ${r.lead} gave the final rose to someone else and you went home` : `${r.lead} sent you home at the rose ceremony on ${when} (week ${r.week})`;
  return [
    `It's day ${r.day} of ${REBOUND_DAYS} since ${what}. It aired, so it's no secret and you can say so.`,
    ...(r.said.length ? [`In the limo you said: ${r.said.map((l) => `"${l}"`).join(" ")}`] : []),
    STAGE_LINES[r.stage](r.lead),
    "It colours how you sound this week; it isn't the only thing you talk about. If they ask, answer as yourself, briefly, and let them change the subject.",
    "You don't know what happens next on the show: never guess who wins, and never give away how a date ended that they haven't watched.",
    "This is a bruise, not a crisis: no spiralling, no talk of hurting yourself, and you don't ask them to fix it.",
  ];
}

/** The tag on the arc's first message (lib/companion-shared.ts TEXT_TAG): the ceremony it follows. */
export const reboundOpenerTag = (heldOn: string): string => `rebound:${heldOn}`;

/**
 * The first message of a thread opened during the arc (pure, no model): where they are in the week, in plain words
 * any of the cast could say, ending on at most one question. The model takes it from there in the character's voice.
 */
export function reboundOpenerLines(character: string, r: Rebound): string[] {
  const me = shortName(character) || character;
  const news = r.finale ? `${r.lead} gave the final rose to someone else` : `${r.lead} sent me home`;
  switch (r.stage) {
    case "raw":
      return [`Hey. I'm ${me}. You've caught me in the car home, more or less: ${news} on Sunday.`, "I'm not great company tonight. I'd still rather talk than not.", "Did you watch it?"];
    case "processing":
      return [`Hey, I'm ${me}. ${news} on Sunday, and I've spent the days since going over it.`, "I keep finding things I'd do differently. Not all of them, though.", "What did it look like from where you were sitting?"];
    case "opening":
      return [`Hey, I'm ${me}. ${news} on Sunday. I'm mostly all right about it now, which surprised me.`, "It turns out there's a week after the show, and it's not a bad one.", "So tell me something about you. I've talked about myself enough lately."];
  }
}
