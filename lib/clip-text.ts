import type { Db } from "./db";
import { textPath, textSlug } from "./clip-text-path";
import { companionEligibleSql, companionOpen } from "./companion-shared";
import { DELETED_OWNER } from "./rules";
import { shortName } from "./names";
import { ceremonyRunsAt, ceremonyVoteOpensAt, ceremonyWeek } from "./ceremony";
import { recouplingBoard } from "./recoupling";
import { nextCeremonySunday } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { leadAndSuitors, seasonIdAt, showCastIds } from "./season-cast";

/*
 * "Text them yourself" from the show's short videos (2026-12-08, Dave: use the show as bait for the Companion). A clip
 * of a date ends on the person it's about and a link anyone can type off a phone screen: botchelor.com/text/teo. That
 * short address (app/text/[who]/route.ts) lands on the character's page, where Text is the first thing offered, and
 * tags the visit (utm_source=clip) so admin analytics can say what the clips bring in. scripts/clips/text-link.mjs is the
 * clip side of the same address, kept in plain JS for the Mac's scripts.
 */


export { textPath, textSlug };

const HOUSE_PREFIX = "house-";

/** A short address's tail as typed: letters, digits and dashes, any case, at most 64. Null for anything else. */
export function cleanWho(raw: string): string | null {
  let who: string;
  try {
    who = decodeURIComponent(raw).trim().toLowerCase();
  } catch {
    return null;
  }
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(who) ? who : null;
}

/** Which character ids a tail may name (pure): a house character's first, then the id itself. */
export const whoCandidates = (who: string): string[] => (who.startsWith(HOUSE_PREFIX) ? [who] : [`${HOUSE_PREFIX}${who}`, who]);

/** The visit's source tag: a known channel from `?s=` (the caption can say which), else "clip". */
const SOURCES = new Set(["tiktok", "youtube", "instagram", "reels", "shorts", "x", "bluesky", "threads", "discord", "reddit"]);
export function clipSource(s: string | null | undefined): string {
  const v = String(s ?? "").trim().toLowerCase();
  return SOURCES.has(v) ? v : "clip";
}

/**
 * Where a short address lands (pure): the character's page with the visit's tags, or the cast when nobody matched.
 * `content` tags the visit in place of the tail (the /meet front door's plain page: utm_content=meet-text).
 */
export function textLanding(id: string | null, { who, source, season, content }: { who: string | null; source: string; season: string; content?: string }): string {
  const q = new URLSearchParams({ utm_source: source, utm_medium: "video", utm_campaign: `season-${season}` });
  const tag = content ?? who;
  if (tag) q.set("utm_content", tag);
  // ?text=1: their page opens on the text they've already sent (lib/companion-preview.ts firstTextLines).
  if (id) q.set("text", "1");
  return `${id ? `/characters/${encodeURIComponent(id)}` : "/characters"}?${q.toString()}`;
}

/** The SQL both short addresses resolve a tail with: $1 the candidate ids, $2 the deleted owner. */
const TARGET_SQL = `from characters c where c.id = any($1::text[]) and c.visibility = 'public' and c.owner_id is distinct from $2
      order by array_position($1::text[], c.id) limit 1`;

/**
 * The public character a short address names, or null: a house character by first name, or any public character by id.
 * Private and deleted characters never resolve, so the address can't be used to find one.
 */
export async function resolveTextTarget(db: Db, who: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(`select c.id ${TARGET_SQL}`, [whoCandidates(who), DELETED_OWNER]);
  return rows[0]?.id ?? null;
}

/** Who a /meet/<who> address names, and whether a stranger can text them right now (as clipLead says it). */
export type MeetTarget = { id: string; textable: boolean };

/**
 * The character a /meet/<who> address names (resolveTextTarget's rule, in the same one query) and whether a stranger can
 * text them now: the Companion is open (COMPANION_OPEN) and they are anyone's to text (companionEligibleSql). Only
 * someone textable can be dealt a door: the plain door is their texts, the town door walks up to talk to them.
 */
export async function resolveMeetTarget(db: Db, who: string, env: Record<string, string | undefined> = process.env): Promise<MeetTarget | null> {
  const { rows } = await db.query<{ id: string; eligible: boolean }>(`select c.id, ${companionEligibleSql("c", "$3", "$2")} as eligible ${TARGET_SQL}`, [
    whoCandidates(who),
    DELETED_OWNER,
    "",
  ]);
  const row = rows[0];
  return row ? { id: row.id, textable: companionOpen(env) && row.eligible === true } : null;
}

/** The season's lead for the clips: who, and whether a stranger can text them right now. */
export type ClipLead = { id: string; name: string; textable: boolean; path: string };

/**
 * This season's lead (lib/season-cast.ts leadAndSuitors, loaded by getDb) for GET /api/story, so the daily clip can
 * prefer the lead's dates and end on "Text <lead>". Null on a month with no lead, or when the lead isn't public.
 * `textable`: the Companion is open (COMPANION_OPEN) and a stranger may text them (companionEligibleSql).
 */
export async function clipLead(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<ClipLead | null> {
  const lead = leadAndSuitors(now)?.lead;
  if (!lead) return null;
  const { rows } = await db.query<{ id: string; name: string; eligible: boolean }>(
    `select c.id, c.name, ${companionEligibleSql("c", "$2", "$3")} as eligible from characters c where c.id = $1 and c.visibility = 'public'`,
    [lead, "", DELETED_OWNER],
  );
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, name: row.name, textable: companionOpen(env) && row.eligible === true, path: textPath(row.id) };
}

export const clipSeason = (now: Date = new Date()): string => seasonIdAt(now);

/**
 * An audience vote that's open now, for the clips to push (pure data): what it asks, where to vote, when it closes.
 * Any format with a vote the audience decides can add its own here; today the lead season's "who goes home" ballot
 * (lib/ceremony.ts: Thursday until the Sunday ceremony, none on the finale) and the other formats' recoupling vote.
 */
export type ClipVote = { kind: "ceremony" | "recoupling"; question: string; path: string; closes_at: string };

/**
 * What the daily clip needs to know about the month's show, whatever its format (2026-12-08, Dave: "make sure this is
 * scalable with a different type of show"): the format, who to feature (a lead season's lead; any other format's house
 * cast, the characters the show is about), each with whether a stranger can text them, and an open audience vote.
 * The clip prefers dates with a featured character, ends on "Text <them>", and pushes the vote while it's open.
 */
export type ClipShow = { format: string | null; title: string | null; featured: ClipLead[]; vote: ClipVote | null };

export async function clipShow(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<ClipShow> {
  const def = await seasonFormatNow(db, now);
  const lead = leadAndSuitors(now)?.lead ?? null;
  const ids = lead ? [lead] : showCastIds(now);
  const { rows } = ids.length
    ? await db.query<{ id: string; name: string; eligible: boolean }>(
        `select c.id, c.name, ${companionEligibleSql("c", "$2", "$3")} as eligible from characters c where c.id = any($1::text[]) and c.visibility = 'public'`,
        [ids, "", DELETED_OWNER],
      )
    : { rows: [] as { id: string; name: string; eligible: boolean }[] };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const open = companionOpen(env);
  const featured = ids.flatMap((id) => {
    const r = byId.get(id);
    return r ? [{ id: r.id, name: r.name, textable: open && r.eligible === true, path: textPath(r.id) }] : [];
  });
  let vote: ClipVote | null = null;
  if (def?.lead) {
    const heldOn = nextCeremonySunday(def, now);
    if (heldOn && now >= ceremonyVoteOpensAt(heldOn) && now < ceremonyRunsAt(heldOn, env) && !ceremonyWeek(def, heldOn, now).finale) {
      // A save since 2026-12-08 (lib/ceremony.ts ceremonyPlan): the lead's dates send suitors home, the vote keeps one.
      const lead = featured[0]?.name ? shortName(featured[0].name) : "the lead";
      vote = { kind: "ceremony", question: `Who should ${lead} keep Sunday?`, path: "/watch#rose-ceremony", closes_at: ceremonyRunsAt(heldOn, env).toISOString() };
    }
  }
  if (def && !def.lead) {
    const r = await recouplingBoard(db, null, now);
    if (r && r.choices.length >= 2 && Date.parse(r.runs_at) > now.getTime()) vote = { kind: "recoupling", question: r.ask, path: "/watch#recoupling", closes_at: r.runs_at };
  }
  return { format: def?.slug ?? null, title: def?.title ?? null, featured, vote };
}

