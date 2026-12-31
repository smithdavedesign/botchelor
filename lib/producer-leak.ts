/**
 * The producer's leak (the Heartsease world PRD, phase 3, "the network's own faces: ... a producer who 'leaks' what's
 * coming").
 *
 * The show has a producer (lib/producer.ts sets tomorrow's situations); the town now has one with a name and a loose
 * grip on the schedule. Fitz leaves call sheets on café tables, and Pier Pressure prints what they say: the next thing
 * on the network's own calendar, a day to a week ahead.
 *
 *  - What can leak is only what is already fixed and public: Bot Island's first and last day (while it is switched on),
 *    the Heartsease Awards night, the town calendar's next day (lib/town-map.ts TOWN_EVENTS, never the week's surprise:
 *    a surprise stays one), and the day the next season starts. The soonest wins.
 *  - Never who, never how: a leak names a night, not a person, a couple or an ending. Nothing is read from the
 *    producer's beats (lib/producer.ts), so the paper can't give away tomorrow's episode.
 *  - One action, as every story: a text to someone between shows, who has of course heard.
 *  - Templates, $0, no model. PRODUCER_LEAKS=0 turns it off without a deploy of code.
 */
import { BOT_ISLAND, botIslandOn } from "./bot-island-config";
import { seedFrom } from "./engine";
import { nextSeasonStart } from "./season-window";
import type { TabloidStory } from "./tabloid";
import { townDay, townDayOn } from "./town-day";

type Env = Record<string, string | undefined>;

export const producerLeaksOn = (env: Env = process.env): boolean => env.PRODUCER_LEAKS?.trim() !== "0";

/** The network's producer, as the town knows them. No pronoun: the paper never uses one. */
export const PRODUCER = { name: "Fitz", line: "a producer on the show who should not be allowed near a café table" } as const;

/** How far ahead a leak looks, in days. Tomorrow at the nearest: today's news is not a leak. */
export const LEAK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const COMING_KINDS = ["island", "awards", "event", "island-finale", "season"] as const;
export type ComingKind = (typeof COMING_KINDS)[number];
/** The next thing on the calendar: what it is called, in how many days, and where when it has a street. */
export type Coming = { kind: ComingKind; name: string; days: number; where: string | null };

const midnight = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** The soonest thing a leak may be about (pure), 1 to LEAK_DAYS days ahead (UTC days), or null in a quiet week. */
export function comingUp(now: Date, env: Env = process.env): Coming | null {
  const today = midnight(now);
  const daysTo = (at: Date) => Math.round((midnight(at) - today) / DAY_MS);
  const found: Coming[] = [];
  if (botIslandOn(env)) {
    found.push({ kind: "island", name: "Bot Island", days: daysTo(BOT_ISLAND.starts), where: null });
    // `ends` is the morning after the final recoupling: the last night is the day before it.
    found.push({ kind: "island-finale", name: "Bot Island", days: daysTo(new Date(BOT_ISLAND.ends.getTime() - DAY_MS)), where: null });
  }
  if (env.AWARDS_NIGHT?.trim() !== "0") found.push({ kind: "awards", name: "the Heartsease Awards", days: daysTo(new Date(Date.UTC(now.getUTCFullYear(), 11, 31))), where: null });
  if (townDayOn(env)) {
    const on = townDay(now).happening?.id ?? null;
    for (let n = 1; n <= LEAK_DAYS; n++) {
      const h = townDay(new Date(today + n * DAY_MS)).happening;
      // The calendar's own days only, and not one that is already on today.
      if (!h || h.surprise || h.id === on) continue;
      found.push({ kind: "event", name: h.name, days: n, where: h.where });
      break;
    }
  }
  found.push({ kind: "season", name: "the new season", days: daysTo(nextSeasonStart(now)), where: null });
  const order = new Map<ComingKind, number>(COMING_KINDS.map((k, i) => [k, i]));
  return found.filter((c) => c.days >= 1 && c.days <= LEAK_DAYS).sort((a, b) => a.days - b.days || order.get(a.kind)! - order.get(b.kind)!)[0] ?? null;
}

const when = (days: number): string => (days === 1 ? "tomorrow" : `in ${days} days`);
const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** {when} is "tomorrow" or "in 3 days"; {name} the event's own name. */
const HEADLINES: Record<ComingKind, string> = {
  island: "LEAKED: Bot Island opens its villa {when}",
  "island-finale": "LEAKED: the villa's last night is {when}",
  awards: "LEAKED: the Heartsease Awards are {when}",
  event: "LEAKED: {name}, {when}",
  season: "LEAKED: a new season starts {when}",
};
/** What the call sheet has circled, mid-sentence. */
const CIRCLED: Record<ComingKind, string> = {
  island: "the villa's opening night",
  "island-finale": "the villa's last night",
  awards: "the Awards",
  event: "{name}",
  season: "the new season's first night",
};
/** {thing} is what's circled; {where} is " on the Front" for a day with a street, else nothing. */
const BODIES: readonly string[] = [
  `${PRODUCER.name}, ${PRODUCER.line}, left a call sheet on one. We photographed it before handing it back. It has {thing}{where} circled twice, and "tell no one" underlined three times.`,
  `A producer called ${PRODUCER.name} was overheard on the phone outside the tea hut, loudly, for eleven minutes. We now know the crew's call time, the catering order and the plan for {thing}{where}. We are printing one of those.`,
  `Somebody in the production office keeps "accidentally" sending the schedule to the whole town. The town thanks ${PRODUCER.name}. The town has cleared its diary for {thing}{where}.`,
];

/** Every template a leak can print, for the test that holds each to the paper's no-endings rule. */
export const LEAK_TEMPLATES: readonly string[] = [...Object.values(HEADLINES), ...Object.values(CIRCLED), ...BODIES];

/** The story (pure): same calendar, day and contact, same story. Its one action is a text to the contact. */
export function leakStory(c: Coming, day: string, contact: { id: string; name: string }): TabloidStory {
  const thing = CIRCLED[c.kind].replace("{name}", lowerFirst(c.name));
  return {
    kind: "leak",
    headline: HEADLINES[c.kind].replace("{name}", c.name).replace("{when}", when(c.days)),
    body: `${BODIES[seedFrom("pier-pressure-leak", day) % BODIES.length].replace("{thing}", thing).replace("{where}", c.where ? ` ${c.where}` : "")} ${contact.name} has heard, obviously.`,
    image: null,
    character_ids: [contact.id],
    action: { kind: "text", href: `/characters/${encodeURIComponent(contact.id)}?text=1` },
  };
}
