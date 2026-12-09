/**
 * What happened on the show since your last visit (docs/ideas.md "Bringing viewers back", idea 12; David 2026-11-01).
 * lib/since.ts (2026-11-01 audit J4) tells someone with characters what happened to THEM; this is the show's half, for
 * everyone who comes back, characters or not: how many dates aired, the couples who moved (the ones you follow first),
 * dates by couples you follow, how your calls did and your run, the situation the viewers picked, and the newest diary
 * cam take (lib/game.ts EpisodeJson.diary: a house character's, or a shared one, from a date that has aired), and the
 * week's biggest chemistry shift (lib/chemistry-shifts.ts). Home puts it in
 * the "Since you were here" card for an owner and in a card of its own for a spectator; /watch opens with it.
 *
 *  - "Your last visit" is owner_activity.prev_seen: the visit before this one, kept by lib/activity.ts touchOwner when
 *    someone comes back after RETURN_GAP_HOURS, so it holds still while they look around. On the very first page of a
 *    return the touch may not have landed yet, so a last_seen that's already that old is the last visit itself.
 *  - $0: counts and names from rows the show already has, no model call, nothing generated or stored.
 *  - Only the show (David, 2026-12-08; lib/on-show.ts): in a season with a lead, the dates, moves, shifts and takes are the
 *    lead's, and the house, the chat and the secrets are the lead's and the suitors'. What is the viewer's own stays: their
 *    calls, their cast pick and the couples they follow.
 *  - Public only, like the graph's public layer: public dates, public stage moves between public characters.
 *  - Looks back at most LOOKBACK_DAYS, and shows nothing when nothing happened.
 *  - A season that closed since (lib/season-ref.ts): its finale, /seasons/<month-year>.
 */
import { backingSince, type BackingSince } from "./backing";
import { latestCastChat } from "./cast-chat";
import { isOnShow, onShowWith } from "./on-show";
import { storyToday } from "./producer";
import { leadAndSuitors } from "./season-cast";
import { houseLine, latestHouseScene, scenePath } from "./house-scenes";
import { newestOwnSlip, newestSecretOut, type SecretOut } from "./cast-secrets";
import type { Db } from "./db";
import { RETURN_GAP_HOURS } from "./activity";
import { eventStageSql, STAGE_LABELS, type Stage } from "./relationships";
import { DATE_ROLEPLAYS } from "./roleplays";
import { twistOf, twistWeekStart } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { seasonClosedSince, type SeasonRef } from "./season-ref";
import { callRecord } from "./streaks";
import { chemistryShifts, type ChemistryShift } from "./chemistry-shifts";
import { clipBody } from "./notifications";
import { overnightMarks } from "./overnight";
import { overnightDatesOn } from "./overnight-shared";
import { REPORT_HIDE_THRESHOLD } from "./rules";

/** The furthest back the card counts from. */
export const LOOKBACK_DAYS = 30;
/** How much of a diary cam take the card quotes (the episode has the whole of it). */
export const DIARY_SHOWN_MAX = 160;
/** How many couples' moves it names. */
export const MOVES_SHOWN = 4;
/** How many overnight dates it names. */
export const OVERNIGHTS_SHOWN = 2;

export type SinceMove = { lo: string; hi: string; a: string; b: string; label: string; following: boolean };

export type ShowSince = {
  /** When their last visit was (ISO): the card counts from here (or LOOKBACK_DAYS ago, whichever is later). */
  since: string;
  /** Public dates that aired since. */
  aired: number;
  /** Couples whose stage changed since, on the public record: the ones you follow first, then the latest. */
  moves: SinceMove[];
  /** Your calls on dates that aired since: how many, how many right, and your run now. */
  calls: { called: number; right: number; streak: number } | null;
  /** Dates by couples you follow that aired since. */
  followed: number;
  /** The newest date the viewers picked the situation for (lib/situations.ts), made since. */
  situation: { title: string; icon: string; room_path: string } | null;
  /** The newest diary cam take from a public date that aired since: who said it, about whom, and the episode. */
  diary: { name: string; partner: string; line: string; episode_path: string } | null;
  /** The week's biggest chemistry shift either way (lib/chemistry-shifts.ts), when there's one. */
  shift: ChemistryShift | null;
  /** The newest secret to come out since: a cast member's, or a creator's own that slipped on a date you may see (lib/cast-secrets.ts). */
  secret: SecretOut | null;
  /** The cast member you're backing this month (lib/backing.ts): their dates that aired since. */
  backing: BackingSince | null;
  /** A season that closed since: its finale page. */
  season: SeasonRef | null;
  /** The twist week that began since their last visit (lib/season-format.ts): "This week on Botchelor". */
  twist: { label: string; tease: string } | null;
  /** The cast group chat leaked since (lib/cast-chat.ts): its first message, and how many more on /watch. */
  chat: { code: string | null; name: string; text: string; more: number } | null;
  /** Today's story from the producer (lib/producer.ts): what happened and what is coming. Rides along; never summons the card. */
  story: { previously: string; tonight: string; vote: boolean } | null;
  /** The newest scene in the show's house written since (lib/house-scenes.ts): who was talking, its first line, and where to read it. */
  house: { who: string; name: string; text: string; path: string } | null;
  /** Overnight dates that aired since and ended in the two leaving together (lib/overnight.ts), public ones only. */
  overnights: { lo: string; hi: string; a: string; b: string; episode_path: string }[];
};

/** When this person's last visit was, or null for a first visit (or one too recent to count as a return). */
export async function lastVisit(db: Db, userId: string, now: Date = new Date()): Promise<Date | null> {
  const row = (
    await db.query<{ last_seen: Date | string; prev_seen: Date | string | null }>(`select last_seen, prev_seen from owner_activity where user_id = $1`, [userId])
  ).rows[0];
  if (!row) return null;
  const last = new Date(row.last_seen);
  if (now.getTime() - last.getTime() >= RETURN_GAP_HOURS * 60 * 60 * 1000) return last;
  return row.prev_seen ? new Date(row.prev_seen) : null;
}

/** The show's news for one viewer, or null: a first visit, or nothing happened since their last one. */
export async function showSince(db: Db, viewerId: string | null, now: Date = new Date()): Promise<ShowSince | null> {
  if (!viewerId) return null;
  const visit = await lastVisit(db, viewerId, now);
  if (!visit) return null;
  const floor = new Date(now.getTime() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const since = visit > floor ? visit : floor;
  const at = since.toISOString();
  const lead = onShowWith(now);
  // The stage a pair moved to, in the reading the switch shows (lib/relationship-stages.ts).
  const moved = eventStageSql("r");
  const [aired, moves, calls, followed, night, diaryRows, shifts] = await Promise.all([
    db.query<{ n: number }>(`select count(*)::int as n from episodes where revealed_at > $1 and visibility = 'public' and ($2::text is null or $2 in (character_a, character_b))`, [at, lead]),
    db.query<{ lo: string; hi: string; a: string; b: string; to_stage: string; following: boolean }>(
      `select * from (
         select distinct on (r.character_a, r.character_b) r.character_a as lo, r.character_b as hi, ca.name as a, cb.name as b, ${moved.to} as to_stage,
                exists (select 1 from couple_follows f where f.user_id = $2 and f.character_lo = r.character_a and f.character_hi = r.character_b) as following,
                r.at
           from relationship_events r
           join characters ca on ca.id = r.character_a
           join characters cb on cb.id = r.character_b
          where r.layer = 'public' and r.kind is null and r.at > $1 and ${moved.to} is not null and ${moved.from} is distinct from ${moved.to}
            and ca.visibility = 'public' and cb.visibility = 'public'
          order by r.character_a, r.character_b, r.at desc
       ) x where following or $4::text is null or $4 in (lo, hi) order by following desc, at desc limit $3`,
      [at, viewerId, MOVES_SHOWN, lead],
    ),
    db.query<{ called: number; hits: number }>(
      `select count(*)::int as called, count(*) filter (where p.pick = e.ending)::int as hits
         from predictions p join episodes e on e.id = p.episode_id
        where p.user_id = $2 and e.revealed_at > $1 and e.visibility = 'public' and e.ending is not null`,
      [at, viewerId],
    ),
    db.query<{ n: number }>(
      `select count(*)::int as n from episodes e
         join couple_follows f on f.user_id = $2
          and f.character_lo = least(e.character_a, e.character_b) and f.character_hi = greatest(e.character_a, e.character_b)
        where e.revealed_at > $1 and e.visibility = 'public'`,
      [at, viewerId],
    ),
    db.query<{ pick: string; party_id: string; title: string | null; icon: string | null }>(
      `select pick, party_id, title, icon from situation_nights where party_id is not null and created_at > $1 order by day desc limit 1`,
      [at],
    ),
    // The diary cam's rule (lib/game.ts): a house character's take, or either side's when the host shared them. Never a
    // reported-away date.
    db.query<{ id: string; a: string; b: string; a_ok: boolean; b_ok: boolean; lines: [string, string] }>(
      `select e.id, ca.name as a, cb.name as b, (ca.is_house or e.confessionals_shared) as a_ok, (cb.is_house or e.confessionals_shared) as b_ok,
              e.confessionals as lines
         from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
        where e.revealed_at > $1 and e.visibility = 'public' and e.confessionals is not null
          and (ca.is_house or cb.is_house or e.confessionals_shared)
          and (select count(*) from reports r where r.episode_id = e.id) < $2
          and ($3::text is null or $3 in (e.character_a, e.character_b))
        order by e.revealed_at desc limit 1`,
      [at, REPORT_HIDE_THRESHOLD, lead],
    ),
    chemistryShifts(db, now).catch(() => ({ up: [], down: [] })),
  ]);
  // The newest secret out: a cast member's on the schedule or a slip, or a creator's own that slipped on a date this
  // viewer may see (lib/cast-secrets.ts newestOwnSlip). Whichever came out last.
  const [castSecret, ownSlip, backing] = await Promise.all([
    newestSecretOut(db, since, now).catch(() => null),
    newestOwnSlip(db, since, viewerId, now).catch(() => null),
    backingSince(db, viewerId, at, now).catch(() => null),
  ]);
  const newest = castSecret && ownSlip ? (ownSlip.at > castSecret.at ? ownSlip : castSecret) : (castSecret ?? ownSlip);
  const secret = newest && onTheShow(now, [newest.character_id]) ? newest : null;
  const d = diaryRows.rows[0];
  const side = d ? ([0, 1] as const).find((i) => (i === 0 ? d.a_ok : d.b_ok) && d.lines?.[i]?.trim()) : undefined;
  const c = calls.rows[0];
  const n = night.rows[0];
  // A roleplay by its id, or a producer's twist by the title the night kept (lib/producer.ts).
  const def = n ? (DATE_ROLEPLAYS.find((r) => r.id === n.pick) ?? (n.title ? { title: n.title, icon: n.icon ?? "🎬" } : undefined)) : undefined;
  // The three that ride along (the week's twist, the cast chat, the house scene): side by side, not one after another.
  const [twist, chat, house] = await Promise.all([twistSince(db, since, now), chatSince(db, since, now), houseSince(db, since, now)]);
  const card: ShowSince = {
    since: visit.toISOString(),
    aired: aired.rows[0]?.n ?? 0,
    moves: moves.rows
      .filter((m) => m.to_stage in STAGE_LABELS)
      .map((m) => ({ lo: m.lo, hi: m.hi, a: m.a, b: m.b, label: STAGE_LABELS[m.to_stage as Stage], following: m.following })),
    calls: c && c.called > 0 ? { called: c.called, right: c.hits, streak: (await callRecord(db, viewerId)).streak } : null,
    followed: followed.rows[0]?.n ?? 0,
    situation: n && def ? { title: def.title, icon: def.icon, room_path: `/watch/${n.party_id}` } : null,
    diary:
      d && side !== undefined
        ? { name: side === 0 ? d.a : d.b, partner: side === 0 ? d.b : d.a, line: clipBody(d.lines[side].trim(), DIARY_SHOWN_MAX), episode_path: `/episodes/${d.id}` }
        : null,
    shift: [...shifts.up, ...shifts.down].filter((s) => isOnShow([{ id: s.lo }, { id: s.hi }], lead)).sort((x, y) => Math.abs(y.shift) - Math.abs(x.shift))[0] ?? null,
    secret,
    backing,
    season: seasonClosedSince(since, now),
    twist,
    chat,
    house,
    story: await storyToday(db, now)
      .then((x) => (x ? { previously: x.previously, tonight: x.tonight, vote: x.vote } : null))
      .catch(() => null),
    overnights: overnightDatesOn()
      ? (await overnightMarks(db, { since: at }, null, lead ? 50 : OVERNIGHTS_SHOWN).catch(() => [])).filter((m) => isOnShow([{ id: m.lo }, { id: m.hi }], lead)).slice(0, OVERNIGHTS_SHOWN).map((m) => ({ lo: m.lo, hi: m.hi, a: m.names[0], b: m.names[1], episode_path: `/episodes/${m.episode_id}` }))
      : [],
  };
  // The week's shift alone isn't news since a visit (it can predate it), so it never shows the card by itself.
  // Nor is the week's twist: most weeks have one, so it rides along but never summons the card. The cast chat is daily
  // too (and only ever about dates that aired, which already count above), so it rides along the same way, and so does the
  // day's house scene.
  // An overnight date is one of the dates that aired (counted above), so it rides along too.
  const anything = card.aired || card.moves.length || card.calls || card.followed || card.situation || card.diary || card.secret || card.backing || card.season;
  return anything ? card : null;
}

/** Whether everyone named is the show's: in a season with a lead, the lead or a suitor. */
function onTheShow(now: Date, ids: readonly string[]): boolean {
  const s = leadAndSuitors(now);
  return !s || ids.every((id) => id === s.lead || s.suitors.includes(id));
}

/** This week's twist ("This week on Botchelor"), when its week began after their last visit; otherwise null. */
async function twistSince(db: Db, since: Date, now: Date): Promise<{ label: string; tease: string } | null> {
  const def = await seasonFormatNow(db, now).catch(() => null);
  if (!def) return null;
  if (twistWeekStart(def, now) <= since) return null;
  const twist = twistOf(def, now);
  return { label: twist.label, tease: twist.tease };
}

/** The newest house scene, when it was written after their last visit; otherwise null. Daily, so it rides along like the chat. */
async function houseSince(db: Db, since: Date, now: Date): Promise<ShowSince["house"]> {
  const scene = await latestHouseScene(db, now).catch(() => null);
  if (!scene || new Date(scene.written_at) <= since) return null;
  if (!onTheShow(now, scene.lines.map((l) => l.id))) return null;
  const first = scene.lines[0];
  return { who: houseLine(scene), name: first.name, text: first.text, path: scenePath(scene.id) };
}

/** The newest cast group chat, when it was written after their last visit; otherwise null. */
async function chatSince(db: Db, since: Date, now: Date): Promise<ShowSince["chat"]> {
  const chat = await latestCastChat(db, now).catch(() => null);
  if (!chat || new Date(chat.written_at) <= since) return null;
  if (!onTheShow(now, chat.lines.map((l) => l.character_id))) return null;
  const first = chat.lines[0];
  return { code: chat.code, name: first.name, text: first.text, more: chat.lines.length - 1 };
}
