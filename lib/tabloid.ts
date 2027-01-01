/**
 * Pier Pressure, Heartsease-on-Sea's daily tabloid (the Heartsease world PRD, phase 1, 2026-12-12). Once a day the
 * hourly lobby job writes the day's issue from what's public: dates that aired yesterday (Spotted, with the date's own
 * snapshot), the house's unfollows on Swoon (lib/swoon.ts), a blind item about the season's chosen villain or schemer,
 * an old favourite seen around town (lib/town.ts), someone from a cast member's family (lib/character-bible.ts) and who
 * leads a title in the Heartsease Awards (lib/ratings.ts), and the town's own day (lib/town-day.ts): what the calendar
 * or the week's surprise has on, or a fog, with a local quoted and someone between shows who saw it. While Bot Island
 * is on air, the villa too (lib/villa-talk.ts): who was out on a date from it, or who in town is watching. And a date
 * from the back pages that aired on this day of an earlier month (lib/on-this-day.ts). While the shared reunion's vote
 * is open, a pair who will face each other on it, with the ballot (lib/reunion-story.ts).
 * And a couple's first-date anniversary, with who remembered it (lib/anniversaries.ts).
 *
 *  - Never an ending: a Spotted story says who and where, never how it went, and points at the episode. A date's ending
 *    is the engine's and the episode's (lib/engine.ts never reads any of this).
 *  - Every story ends on ONE action: watch the date it teases, text the person it's about, or vote (a title for them, or
 *    what a pair is asked at the reunion).
 *  - Written ahead, read from a row: a page view never builds an issue. Template words, $0, no model call (a model voice
 *    is a later phase, behind the PRD's keep-if number). A day's row is claimed first, so two passes can't both write.
 *  - Eight stories at most, and the back pages take turns (layOut; David, 2026-12-31, "Take turns"): the front page
 *    (dates, the town's day, the villa, the reunion, a resident, an anniversary, the race) keeps its order, and when there is more than fits, the
 *    back pages (unfollows, the blind item, the producer's leak, the crossover, seen around town, family, on this day,
 *    a title's leader) print a different run each day, never fewer than TABLOID_BACK_SLOTS of them.
 *  - PIER_PRESSURE=0 stops new issues; pages then show the last one while it's recent.
 *
 * Headlines are in-world words in English, like the leaked cast chat (lib/cast-chat.ts); the page around them is translated.
 */
import { anniversaryStory, townAnniversary, type Anniversary } from "./anniversaries";
import { bombshellCanJoin } from "./bot-island";
import { BOT_ISLAND } from "./bot-island-config";
import { bibleFor } from "./character-bible";
import { datePhotoPath } from "./companion-shared";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { shortName } from "./names";
import { topRatedCharacters } from "./ratings";
import { CORE_RATING_IDS, RATING_CATEGORIES, REPORT_HIDE_THRESHOLD, type RatingCategory } from "./rules";
import { isOnSeasonCast, leadAndSuitors, seasonCastIds, seasonIdAt } from "./season-cast";
import { SEASON_ROLES } from "./season-rivalry";
import { seasonStorylines } from "./season-storyline";
import { soft } from "./soft";
import { unfollowWatch } from "./swoon";
import { inTownNow, townSpotOf, TOWN_SPOTS } from "./town";
import { townDay, townDayOn, townSourceFor, type TownHappening } from "./town-day";
import { neighbourhoodOfSlug } from "./town-map";
import { agoWords, throwbackPlace, townThrowback, type Throwback } from "./on-this-day";
import { residentFact, residentStory, tellResidentOwner, type ResidentFact } from "./paper-residents";
import { reunionFact, reunionStory, type ReunionFact } from "./reunion-story";
import { comingUp, leakStory, producerLeaksOn, type Coming } from "./producer-leak";
import { venueName } from "./venues";
import { villaDate, villaOnAir, type VillaDate } from "./villa-talk";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Issues older than this stay readable but out of search (the page's robots), and out of the home row. */
export const TABLOID_FRESH_DAYS = 14;
/** How long the last issue is shown when the days after it wrote none. */
export const TABLOID_SHOWN_DAYS = 3;
export const TABLOID_MAX_STORIES = 8;
/**
 * The fewest of a full issue's slots the back pages get (David, 2026-12-31, "Take turns": keep 8 stories, with a
 * different mix in the last slots each day). The front pages come first in their order; when the front alone would fill
 * the paper, its last stories give way so the back pages still print this many.
 */
export const TABLOID_BACK_SLOTS = 2;

export const pierPressureOn = (env: Record<string, string | undefined> = process.env): boolean => env.PIER_PRESSURE?.trim() !== "0";

export type StoryKind = "spotted" | "town-day" | "villa" | "reunion" | "anniversary" | "danger" | "rivals" | "quote" | "resident" | "unfollow" | "blind" | "leak" | "town" | "family" | "on-this-day" | "title" | "crossover";
export type StoryAction = { kind: "watch" | "text" | "vote"; href: string };
export type TabloidStory = {
  kind: StoryKind;
  headline: string;
  body: string;
  /** A picture that never shows an ending: a date's snapshot, or null. */
  image: string | null;
  /** Who it names (for their own texts, lib/town-talk.ts). */
  character_ids: string[];
  action: StoryAction;
};
export type TabloidIssue = { day: string; stories: TabloidStory[] };

const textHref = (id: string) => `/characters/${encodeURIComponent(id)}?text=1`;
const pick = <T>(xs: readonly T[], ...salt: (string | number)[]): T => xs[seedFrom("pier-pressure", ...salt) % xs.length];
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const place = (v: string | null) => (v ? venueName(v).replace(/\s*\(.*?\)/g, "").split(",")[0].trim() : null);

type Aired = { episode_id: string; a: string; b: string; a_name: string; b_name: string; venue: string | null };

/** The facts an issue is built from: public, aired, never an ending. */
export type TabloidFacts = {
  day: string;
  lead: { id: string; name: string } | null;
  aired: Aired[];
  unfollows: { from: string; from_name: string; to: string; to_name: string; state: "unfollowed" | "refollowed" }[];
  blind: { role: string; season: string } | null;
  town: { id: string; name: string; line: string; neighbourhood: string } | null;
  /**
   * The town's own day (lib/town-day.ts): what's on, or a fog, with the local the paper quotes and a house character
   * between shows who was there (the story's one action is a text to them). Null on a plain day, or with nobody in town.
   */
  today: { sky: string; happening: TownHappening | null; source: { name: string; role: string; quote: string }; witness: { id: string; name: string } } | null;
  family: { id: string; name: string; person: string; who: string } | null;
  title: { id: string; name: string; label: string; count: number } | null;
  crossover: { id: string; name: string } | null;
  /**
   * Bot Island while it's on air (lib/villa-talk.ts): the villa's date that aired in the last day, when there was one,
   * and someone between shows who is watching it from town. Null off air. Never who is coupled or who left.
   */
  villa: { date: VillaDate | null; watcher: { id: string; name: string } | null } | null;
  /** The shared reunion while its vote is open (lib/reunion-story.ts): the day's pair and how many nights away it is. */
  reunion: ReunionFact | null;
  /** On this day of an earlier month (lib/on-this-day.ts): a date from the back pages, the furthest back there is. */
  throwback: Throwback | null;
  /** Somebody's own character with a public place in town (lib/paper-residents.ts): the newest the paper hasn't had lately. */
  resident: ResidentFact | null;
  /** A couple's first date, a month to a year ago today (lib/anniversaries.ts): the longest-standing there is. */
  anniversary: Anniversary | null;
  /** The producer's leak (lib/producer-leak.ts): the next thing on the calendar, and someone between shows who has heard. */
  leak: { coming: Coming; contact: { id: string; name: string } } | null;
  /**
   * The lead season's week, from the one storyline every show surface shares (lib/season-storyline.ts), so the tabloid
   * never disagrees with Watch: who is in danger before Sunday, the hottest rivalry, and a line to camera. Null on a
   * classic month. Never an ending: the storyline carries none.
   */
  race: {
    danger: { id: string; name: string; dates: number } | null;
    rivals: { a: string; a_name: string; b: string; b_name: string } | null;
    quote: { id: string; name: string; line: string; episode_id: string } | null;
  } | null;
};

/** Everything an issue may say, read from the database as of `now` (the day it's for). */
export async function tabloidFacts(db: Db, now: Date = new Date()): Promise<TabloidFacts> {
  const day = now.toISOString().slice(0, 10);
  const from = new Date(new Date(`${day}T00:00:00Z`).getTime() - DAY_MS);
  const lead = leadAndSuitors(now)?.lead ?? null;
  const cast = seasonCastIds(now);
  // On a lead month the lead's dates come first, then the cast's; any house character's after.
  const aired = await db.query<Aired>(
    `select e.id as episode_id, e.character_a as a, e.character_b as b, ca.name as a_name, cb.name as b_name, e.setup->>'venue' as venue
       from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.revealed_at >= $1 and e.revealed_at <= $2 and e.status = 'ready' and e.visibility = 'public'
        and ca.visibility = 'public' and cb.visibility = 'public' and (ca.is_house or cb.is_house)
        and (select count(*) from reports r where r.episode_id = e.id) < $3
      order by (e.character_a = $4 or e.character_b = $4) desc, (e.character_a = any($5) or e.character_b = any($5)) desc, e.revealed_at desc
      limit 2`,
    [from.toISOString(), now.toISOString(), REPORT_HIDE_THRESHOLD, lead, cast],
  );
  const unfollows = (await unfollowWatch(db, now)).filter((u) => u.day >= from.toISOString().slice(0, 10)).slice(0, 2);
  const season = seasonIdAt(now);
  // The season's storylines (lib/season-storyline.ts): the same read Watch's lineup uses. A blind item is only ever
  // about someone still in the race.
  const lines = await seasonStorylines(db, now).catch(soft("tabloid: storylines", null));
  const inRace = lines?.cast.filter((c) => c.state === "in") ?? [];
  const roles = lines ? Object.fromEntries(inRace.filter((c) => c.role).map((c) => [c.character_id, c.role as string])) : (SEASON_ROLES[season] ?? {});
  const roleIds = Object.keys(roles);
  const blind = roleIds.length ? { role: roles[pick(roleIds, day, "blind")], season } : null;
  const danger = inRace.find((c) => c.in_danger) ?? null;
  const feud = inRace.find((c) => c.rival_id && inRace.some((r) => r.character_id === c.rival_id)) ?? null;
  const feudWith = feud ? inRace.find((r) => r.character_id === feud.rival_id)! : null;
  const quotable = inRace.filter((c) => c.messiest_line && c.episode_id);
  const quoted = quotable.length ? pick(quotable, day, "quote") : null;
  const race: TabloidFacts["race"] = lines
    ? {
        danger: danger ? { id: danger.character_id, name: shortName(danger.name), dates: danger.dates_this_week } : null,
        rivals: feud && feudWith ? { a: feud.character_id, a_name: shortName(feud.name), b: feudWith.character_id, b_name: shortName(feudWith.name) } : null,
        quote: quoted ? { id: quoted.character_id, name: shortName(quoted.name), line: quoted.messiest_line!, episode_id: quoted.episode_id! } : null,
      }
    : null;
  // The house characters between shows, for Spotted around town and the family story.
  const houseRows = await db.query<{ id: string; name: string }>(`select id, name from characters where is_house and visibility = 'public' order by id`);
  const house = houseRows.rows;
  const between = house.filter((c) => inTownNow(c.id, isOnSeasonCast(c.id, now), now) && TOWN_SPOTS[c.id]);
  const townPick = between.length ? pick(between, day, "town") : null;
  const townSpot = townPick ? townSpotOf(townPick.id) : null;
  // The town's day: a calendar day, the week's surprise or a fog, seen by someone between shows who lives on that street
  // if anyone does (never the one "Seen in" already has).
  const sky = townDay(now);
  const street = sky.happening?.slug ?? "the-front";
  const others = between.filter((c) => c.id !== townPick?.id);
  const locals = others.filter((c) => townSpotOf(c.id)?.neighbourhood === neighbourhoodOfSlug(street)?.name);
  const witness = townDayOn() && (sky.happening || sky.weather === "fog") ? (locals.length ? pick(locals, day, "witness") : others.length ? pick(others, day, "witness") : null) : null;
  const source = townSourceFor(street, day);
  const withFamily = house.filter((c) => (bibleFor(c.id)?.off_camera.length ?? 0) > 0 && c.id !== townPick?.id);
  const famPick = withFamily.length ? pick(withFamily, day, "family") : null;
  const person = famPick ? pick(bibleFor(famPick.id)!.off_camera, day, "family-person") : null;
  // A title other than the two core boards, dealt by the day, and who leads it.
  const titles = RATING_CATEGORIES.filter((c) => !CORE_RATING_IDS.includes(c.id));
  const titleCat = pick(titles, day, "title");
  const leader = (await topRatedCharacters(db, titleCat.id as RatingCategory, 1))[0] ?? null;
  const leadName = lead ? (house.find((c) => c.id === lead)?.name ?? (await db.query<{ name: string }>(`select name from characters where id = $1`, [lead])).rows[0]?.name ?? null) : null;
  // The villa, while Bot Island is on air: its newest date, and one of the town who is watching (not the one "Seen in"
  // has, nor the day's witness).
  const island = villaOnAir(now);
  const islandDate = island ? await villaDate(db, now).catch(soft("tabloid: villa", null)) : null;
  const watchers = others.filter((c) => c.id !== witness?.id);
  const watcher = island && watchers.length ? pick(watchers, day, "villa") : null;
  // The producer's leak: what's next on the calendar, heard by one of the town the day's other stories don't have.
  const coming = producerLeaksOn() ? comingUp(now) : null;
  const insiders = watchers.filter((c) => c.id !== watcher?.id);
  const insider = coming && insiders.length ? pick(insiders, day, "leak") : null;
  const b = BOT_ISLAND.bombshell;
  // The week before she walks in, and only if she still can (the switch on, open, on no other show then).
  const crossoverWeek = b && now.getTime() >= b.joins.getTime() - 7 * DAY_MS && now < b.joins && (await bombshellCanJoin(db).catch(soft("tabloid: crossover", false)));
  return {
    day,
    lead: lead && leadName ? { id: lead, name: shortName(leadName) } : null,
    aired: aired.rows,
    unfollows,
    blind,
    town: townPick && townSpot ? { id: townPick.id, name: shortName(townPick.name), line: townSpot.line, neighbourhood: townSpot.neighbourhood } : null,
    today: witness ? { sky: sky.sky, happening: sky.happening, source: { name: source.name, role: source.role, quote: source.lines[0].text }, witness: { id: witness.id, name: shortName(witness.name) } } : null,
    family: famPick && person ? { id: famPick.id, name: shortName(famPick.name), person: person.name, who: person.who } : null,
    title: leader ? { id: leader.id, name: shortName(leader.name), label: titleCat.board, count: leader.count } : null,
    crossover: crossoverWeek && b ? { id: b.id, name: shortName(b.name) } : null,
    villa: island && (islandDate || watcher) ? { date: islandDate, watcher: watcher ? { id: watcher.id, name: shortName(watcher.name) } : null } : null,
    reunion: await reunionFact(db, now).catch(soft("tabloid: reunion", null)),
    throwback: await townThrowback(db, now).catch(soft("tabloid: on this day", null)),
    resident: await residentFact(db, now).catch(soft("tabloid: resident", null)),
    anniversary: await townAnniversary(db, now).catch(soft("tabloid: anniversary", null)),
    leak: coming && insider ? { coming, contact: { id: insider.id, name: shortName(insider.name) } } : null,
    race,
  };
}

// {place} is the venue's own name, article and all ("a corner café that closes in an hour", "the long walk home"):
// the template adds none (2026-12-12: the first issue printed "at the a corner café").
const SPOTTED_HEADLINES = ["SPOTTED: {a} and {b} at {place}", "{a} and {b}: we have the photo", "Who was that with {a} at {place}?"];
const SPOTTED_BODIES = [
  "Our photographer caught them mid-conversation. How it ended? We're not saying. Neither are they.",
  "A source at the next table says it was 'a lot'. We'll let you decide what that means.",
  "Gull, our photographer, got the shot from across the road and says he didn't need the long lens.",
  "One of them laughed at the other's joke. Only one. Draw your own conclusions.",
];
// The villa stands on the Front (lib/town-map.ts VILLA_SPOT): the town sees a date leave it, never how the date went.
const VILLA_HEADLINES = ["VILLA WATCH: {a} and {b} were let out on a date", "Seen from the pier: {a} and {b}, leaving the villa together", "{a} and {b}: the villa's gate opened for two"];
const VILLA_BODIES = [
  "The islanders don't come into town, so the town goes to the end of the pier and squints. Captain Marge has started selling tickets to the view. How it went is in the episode.",
  "Gull, our photographer, got the gate, two backs and a taxi. What happened after the taxi is on the show, where we can't print it.",
  "Our source on the pier counted them out and counted them back in. In between is the episode's business.",
];
// A date from the back pages (lib/on-this-day.ts): who and where, as the paper printed it then.
const THROWBACK_BODIES = [
  "From Pier Pressure's back pages. We printed the photo then and we're printing it again. How it went was never ours to say: it's in the episode.",
  "The archive has a long memory and no manners. Same day, same town, same two. The episode is still up.",
  "Our photographer kept the negative. What happened after the flash is on the show, where it has been all along.",
];
const BLIND = {
  villain: [
    "Which suitor smiles at the lead over breakfast and rolls her eyes the second the door shuts? The house knows. Now you do.",
    "One suitor has started keeping score of everyone else's dates. Out loud. In the kitchen.",
  ],
  schemer: [
    "Which suitor has been very sweet to everyone's face and very busy behind their backs? Watch the confessionals closely.",
    "Someone in the house keeps 'accidentally' mentioning other people's dates to the lead. Accidentally.",
  ],
  jealous: [
    "Which suitor went very quiet when someone else's date ran long last night? The house noticed. So did we.",
    "One suitor has asked three different people how someone else's date went. Not jealous. Just curious. Three times.",
  ],
} as Record<string, readonly string[]>;

/** The issue, built from its facts. Pure, for tests: same facts, same issue. */
export function buildIssue(f: TabloidFacts): TabloidIssue {
  const stories: TabloidStory[] = [];
  for (const [i, d] of f.aired.entries()) {
    const at = place(d.venue);
    const headlines = at ? SPOTTED_HEADLINES : SPOTTED_HEADLINES.filter((h) => !h.includes("{place}"));
    stories.push({
      kind: "spotted",
      headline: pick(headlines, f.day, d.episode_id).replace("{a}", shortName(d.a_name)).replace("{b}", shortName(d.b_name)).replace("{place}", at ? lowerFirst(at) : ""),
      body: pick(SPOTTED_BODIES, f.day, d.episode_id, i),
      image: datePhotoPath(d.episode_id),
      character_ids: [d.a, d.b],
      action: { kind: "watch", href: `/episodes/${encodeURIComponent(d.episode_id)}` },
    });
  }
  // The town's own day, early so a busy day's cut (TABLOID_MAX_STORIES) can't lose it.
  if (f.today) {
    const { happening: h, source, witness: w, sky } = f.today;
    const quoted = `${source.name}, ${source.role}, was asked for a comment: "${source.quote}"`;
    stories.push({
      kind: "town-day",
      headline: h ? `${h.name}: ${w.name} saw it all` : `Sea fog over Heartsease. ${w.name} was out in it.`,
      body: h
        ? `${h.line} ${quoted} ${w.name} was ${h.where} for the whole thing.`
        : `${sky.charAt(0).toUpperCase()}${sky.slice(1)}. Gull, our photographer, came back with forty pictures of grey and one of his own thumb. ${w.name} was seen walking home through it, with or without company. We couldn't tell.`,
      image: null,
      character_ids: [w.id],
      action: { kind: "text", href: textHref(w.id) },
    });
  }
  // The villa, while Bot Island is on air: the date that came out of it, else whoever in town is watching. Early too.
  if (f.villa?.date) {
    const d = f.villa.date;
    const [a, b] = [shortName(d.a_name), shortName(d.b_name)];
    stories.push({
      kind: "villa",
      headline: pick(VILLA_HEADLINES, f.day, d.episode_id).replace("{a}", a).replace("{b}", b),
      body: pick(VILLA_BODIES, f.day, d.episode_id, "body"),
      image: null,
      character_ids: [d.a, d.b],
      action: { kind: "watch", href: `/episodes/${encodeURIComponent(d.episode_id)}` },
    });
  } else if (f.villa?.watcher) {
    const w = f.villa.watcher;
    stories.push({
      kind: "villa",
      headline: `${w.name} has a favourite in the villa`,
      body: `${BOT_ISLAND.title} is on down on the Front, and half of Heartsease is at the end of the pier with binoculars. ${w.name} was seen there twice yesterday and won't say who it's for.`,
      image: null,
      character_ids: [w.id],
      action: { kind: "text", href: textHref(w.id) },
    });
  }
  // The shared reunion while its vote is open (lib/reunion-story.ts): a few days a season, so it keeps a front-page place.
  if (f.reunion) stories.push(reunionStory(f.reunion, f.day));
  const lead = f.lead?.name ?? "the lead";
  // A resident (lib/paper-residents.ts): somebody's own character is rarer news than the race, so it goes ahead of it
  // and a full paper's cut (layOut) reaches the race's last story first.
  if (f.resident) stories.push(residentStory(f.resident, f.day));
  // A couple's first-date anniversary (lib/anniversaries.ts): one day a month for them, so it goes ahead of the race too.
  if (f.anniversary) stories.push(anniversaryStory(f.anniversary, f.day));
  if (f.race?.danger) {
    const d = f.race.danger;
    stories.push({
      kind: "danger",
      headline: `Is ${d.name} running out of time?`,
      body: `${d.name} has had ${d.dates === 0 ? "no dates" : d.dates === 1 ? "one date" : `${d.dates} dates`} with ${lead} this week, fewer than anyone. Sunday's ceremony is coming, and the house has noticed.`,
      image: null,
      character_ids: [d.id],
      action: { kind: "text", href: textHref(d.id) },
    });
  }
  if (f.race?.rivals) {
    const r = f.race.rivals;
    stories.push({
      kind: "rivals",
      headline: `${r.a_name} vs ${r.b_name}: the house picks sides`,
      body: `Both want ${lead}. Neither is pretending otherwise any more. Our source in the kitchen says breakfast has become "tactical".`,
      image: null,
      character_ids: [r.a, r.b],
      action: { kind: "watch", href: "/house" },
    });
  }
  if (f.race?.quote) {
    const q = f.race.quote;
    stories.push({
      kind: "quote",
      headline: `${q.name}, to camera: "${q.line.replace(/^["“]+|["”]+$/g, "")}"`,
      body: "Said out loud, on the record, with the microphone on. The context is in the episode.",
      image: null,
      character_ids: [q.id],
      action: { kind: "watch", href: `/episodes/${encodeURIComponent(q.episode_id)}` },
    });
  }
  // Everything above is the front page, in its order. What follows is the back pages, which take turns (layOut).
  const front = stories.length;
  for (const u of f.unfollows) {
    stories.push(
      u.state === "unfollowed"
        ? {
            kind: "unfollow",
            headline: `${u.from_name} unfollows ${u.to_name} on Swoon`,
            body: `It happened within the hour of their row in the house. ${u.to_name} has not commented. ${u.to_name} has, however, posted.`,
            image: null,
            character_ids: [u.from, u.to],
            action: { kind: "text", href: textHref(u.to) },
          }
        : {
            kind: "unfollow",
            headline: `${u.from_name} follows ${u.to_name} again`,
            body: "They cleared the air in the house. The follow came back before the dishes were done.",
            image: null,
            character_ids: [u.from, u.to],
            action: { kind: "text", href: textHref(u.from) },
          },
    );
  }
  if (f.blind && BLIND[f.blind.role]) {
    stories.push({ kind: "blind", headline: "Blind item", body: pick(BLIND[f.blind.role], f.day, "blind-body"), image: null, character_ids: [], action: { kind: "watch", href: "/house" } });
  }
  // The producer's leak (lib/producer-leak.ts): what's next on the calendar, never who or how.
  if (f.leak) stories.push(leakStory(f.leak.coming, f.day, f.leak.contact));
  if (f.crossover) {
    stories.push({
      kind: "crossover",
      headline: `${f.crossover.name} seen buying sunscreen. In winter.`,
      body: "Our sources say a familiar face is packing for Bot Island. Nobody on the island has been told.",
      image: null,
      character_ids: [f.crossover.id],
      action: { kind: "text", href: textHref(f.crossover.id) },
    });
  }
  if (f.town) {
    stories.push({
      kind: "town",
      headline: `Seen in ${f.town.neighbourhood}: ${f.town.name}`,
      body: `Life after the show: ${f.town.name} ${f.town.line}. Locals say they still get asked about it daily.`,
      image: null,
      character_ids: [f.town.id],
      action: { kind: "text", href: textHref(f.town.id) },
    });
  }
  if (f.family) {
    stories.push({
      kind: "family",
      headline: `${f.family.name}'s ${f.family.person} speaks! (Sort of.)`,
      body: `We tracked down ${f.family.person}, ${f.family.who.replace(/\.$/, "")}. They had one thing to say: "Ask ${f.family.name}."`,
      image: null,
      character_ids: [f.family.id],
      action: { kind: "text", href: textHref(f.family.id) },
    });
  }
  // From the back pages: late in the issue, so it fills a quiet day and a busy one's cut drops it first. Not the date
  // the anniversary story is already about.
  if (f.throwback && f.throwback.episode_id !== f.anniversary?.episode_id) {
    const t = f.throwback;
    const at = throwbackPlace(t.venue);
    stories.push({
      kind: "on-this-day",
      headline: `${agoWords(t.months)} today: ${shortName(t.a_name)} and ${shortName(t.b_name)}${at ? ` at ${at}` : ""}`,
      body: pick(THROWBACK_BODIES, f.day, t.episode_id, "then"),
      image: datePhotoPath(t.episode_id),
      character_ids: [t.a, t.b],
      action: { kind: "watch", href: `/episodes/${encodeURIComponent(t.episode_id)}` },
    });
  }
  if (f.title) {
    stories.push({
      kind: "title",
      headline: `${f.title.name} leads ${f.title.label}`,
      body: `${f.title.count === 1 ? "One vote" : `${f.title.count} votes`} and counting. The Heartsease Awards never close, so it's anyone's.`,
      image: null,
      character_ids: [f.title.id],
      action: { kind: "vote", href: `/characters/${encodeURIComponent(f.title.id)}` },
    });
  }
  return { day: f.day, stories: layOut(stories.slice(0, front), stories.slice(front), f.day) };
}

/**
 * A full paper's cut (pure). With room for everything, everything prints in its order, as before. Past
 * TABLOID_MAX_STORIES the front pages keep their order and the back pages take turns: at least TABLOID_BACK_SLOTS of
 * them print (more when the front is short), a different run of them each day, moving on by that many a day so each
 * gets its turn. The ones picked print in their usual order.
 */
export function layOut(front: readonly TabloidStory[], back: readonly TabloidStory[], day: string): TabloidStory[] {
  if (front.length + back.length <= TABLOID_MAX_STORIES) return [...front, ...back];
  const slots = Math.min(back.length, Math.max(TABLOID_BACK_SLOTS, TABLOID_MAX_STORIES - front.length));
  const dayNumber = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
  const start = (((dayNumber * slots) % back.length) + back.length) % back.length;
  const turn = new Set(Array.from({ length: slots }, (_, i) => (start + i) % back.length));
  return [...front.slice(0, TABLOID_MAX_STORIES - slots), ...back.filter((_, i) => turn.has(i))];
}

/** Words that would say how a date ended: no story may carry one (tests/heartsease-world.test.ts holds every template to it). */
export const ENDING_WORDS = /\b(second date|parted as friends|just friends|disaster|went badly|rejected|dumped|sent home|rose)\b/i;

export type TabloidWritten = { day: string; stories: number } | { day: string; skipped: "off" | "already" | "empty" };

/** The hourly lobby job's part: writes today's issue once (claims the row first). */
export async function ensureTabloidIssue(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<TabloidWritten> {
  const day = now.toISOString().slice(0, 10);
  if (!pierPressureOn(env)) return { day, skipped: "off" };
  const claimed = await db.query(`insert into tabloid_issues (day, stories, source) values ($1, '[]'::jsonb, 'pending') on conflict (day) do nothing returning day`, [day]);
  if (!claimed.rows.length) return { day, skipped: "already" };
  const issue = buildIssue(await tabloidFacts(db, now));
  const stories = issue.stories.filter((s) => !ENDING_WORDS.test(`${s.headline} ${s.body}`));
  await db.query(`update tabloid_issues set stories = $2::jsonb, source = $3, written_at = now() where day = $1`, [day, JSON.stringify(stories), stories.length ? "template" : "empty"]);
  // A resident the issue printed: their owner hears (lib/paper-residents.ts). The issue is claimed once, so once.
  const printed = stories.find((s) => s.kind === "resident");
  if (printed) await tellResidentOwner(db, day, printed).catch(soft("tabloid: resident's owner", false));
  return stories.length ? { day, stories: stories.length } : { day, skipped: "empty" };
}

/** An issue written before the article fix reads right too: "at the a corner café" becomes "at a corner café". */
const tidy = (s: TabloidStory): TabloidStory => ({ ...s, headline: s.headline.replace(/\bthe (a|an|the) /gi, "$1 ") });

/** One day's issue, or null when none was written. */
export async function tabloidIssue(db: Db, day: string): Promise<TabloidIssue | null> {
  const row = (await db.query<{ day: string; stories: TabloidStory[] }>(`select day, stories from tabloid_issues where day = $1 and source = 'template'`, [day])).rows[0];
  return row && row.stories.length ? { day: row.day, stories: row.stories.map(tidy) } : null;
}

/** The newest issue from the last TABLOID_SHOWN_DAYS, or null. */
export async function latestTabloidIssue(db: Db, now: Date = new Date()): Promise<TabloidIssue | null> {
  const since = new Date(now.getTime() - TABLOID_SHOWN_DAYS * DAY_MS).toISOString().slice(0, 10);
  const row = (
    await db.query<{ day: string; stories: TabloidStory[] }>(
      `select day, stories from tabloid_issues where source = 'template' and jsonb_array_length(stories) > 0 and day >= $1 and day <= $2 order by day desc limit 1`,
      [since, now.toISOString().slice(0, 10)],
    )
  ).rows[0];
  return row ? { day: row.day, stories: row.stories.map(tidy) } : null;
}

/** The days with an issue, newest first, for the archive list. */
export async function tabloidDays(db: Db, now: Date = new Date(), limit = 30): Promise<string[]> {
  const rows = await db.query<{ day: string }>(
    `select day from tabloid_issues where source = 'template' and jsonb_array_length(stories) > 0 and day <= $1 order by day desc limit $2`,
    [now.toISOString().slice(0, 10), limit],
  );
  return rows.rows.map((r) => r.day);
}

/** How many headlines the front page's share card shows, and how long each may run before it is cut. */
export const FRONT_PAGE_HEADLINES = 3;
export const FRONT_PAGE_LEAD_MAX = 86;
export const FRONT_PAGE_LINE_MAX = 64;

/** An issue's front page, for its share card (app/api/og/pier-pressure): the first few headlines, each cut to fit, the lead with more room (pure). */
export function frontPage(issue: TabloidIssue): string[] {
  const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\s,;:.!?"'“”]+$/, "")}…`);
  return issue.stories.slice(0, FRONT_PAGE_HEADLINES).map((s, i) => cut(s.headline, i === 0 ? FRONT_PAGE_LEAD_MAX : FRONT_PAGE_LINE_MAX));
}

/** Whether an issue's day is old enough to keep out of search. */
export const tabloidStale = (day: string, now: Date = new Date()): boolean => now.getTime() - new Date(`${day}T00:00:00Z`).getTime() > TABLOID_FRESH_DAYS * DAY_MS;
