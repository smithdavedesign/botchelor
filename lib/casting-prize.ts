/**
 * Open casting's prize (David, 2026-11-29: "build the clip and open casting, $10 prize, start small").
 *
 * A season can carry a small cash prize for the audition with the most viewer votes among those whose owner filmed an
 * audition tape (lib/audition-tape.ts) and posted it publicly, pasting the post's link on the audition. Posting is what
 * brings voters: every contest that grew this way made entering mean posting (docs/audits/2026-11-28-field-research.md).
 *
 * The rules, in words, are /casting/rules (app/casting/rules/page.tsx reads this file). In short:
 *  - **In the running:** an audition the producers shortlisted, with a tape that came through and a post link, of a
 *    character still public and still its owner's.
 *  - **Which votes count:** only signed-in accounts', and one an address a season (audition_votes.visitor_key, the
 *    hashed address: the first account to vote from it). Guests can vote, and their votes help pick the cast, but a
 *    fresh cookie costs nothing to make, so they never decide the prize.
 *  - **Who wins:** the most of those votes when voting closes (the season's start); on a tie, the audition entered first.
 *  - **Decided once,** when the season's cast is picked (lib/season-cast.ts ensureSeasonCast), and kept in
 *    `casting_prizes`, held: an admin looks at the votes (POST /api/admin/casting-prize "confirm") before the owner is
 *    told. The owner then hears by notification and claims it by email; an admin marks it paid.
 *  - Entering is free, a purchase changes nothing (tokens buy takes, never votes), and "nobody can buy the outcome" holds:
 *    the prize follows the votes that count, an admin looks at them before anyone is told, and the votes never change a date.
 *
 * A post made to enter a contest has to say so (the FTC's endorsement guides), so the caption the tape panel hands out
 * carries #contest (lib/audition-tape-read.ts tapeCaption).
 */
import type { Db } from "./db";
import { notify } from "./notifications";
import { msg, told, type Told } from "./i18n/translate";
import { seasonLabel } from "./season-window";

/** The seasons with a prize, by season id (the month's first day), and what it is in dollars. */
export const CASTING_PRIZES: Readonly<Record<string, { usd: number }>> = { "2027-01-01": { usd: 10 } };

/** A season's prize, or null when it has none. */
export const castingPrize = (season: string): { usd: number } | null => CASTING_PRIZES[season] ?? null;

/** The tags a post carries: which contest, and that it is one. */
export const CASTING_TAGS = "#BotchelorCasting #contest";
/** How long the winner has to claim it, in days. */
export const PRIZE_CLAIM_DAYS = 30;

/** Where a tape can be posted for it to count: public places with a link to one post. */
const POST_HOSTS = ["tiktok.com", "instagram.com", "youtube.com", "youtu.be", "x.com", "twitter.com", "reddit.com", "threads.net", "threads.com", "bsky.app", "facebook.com", "tumblr.com", "twitch.tv", "discord.com", "pinterest.com"];
const POST_SITES = "TikTok, Instagram, YouTube, X, Reddit, Threads, Bluesky, Facebook, Tumblr, Twitch, Pinterest";
export const POST_PLACES = `${POST_SITES} or a public Discord channel`;

/** A pasted post link, tidied; or why it can't stand as the post. */
export function postUrlOf(raw: string): { ok: true; url: string } | ({ ok: false } & Told) {
  const text = raw.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, message: msg("That doesn't look like a link. Paste the address of your post.") };
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|mobile|old|vm|vt)\./, "");
  if (url.protocol !== "https:" || !POST_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return { ok: false, ...told({ of: msg("Paste the link to your post on {places} or a public Discord channel."), with: { places: POST_SITES } }) };
  }
  if (url.pathname.length < 2) return { ok: false, message: msg("That's the site's front page. Paste the link to the post itself.") };
  url.hash = "";
  url.username = "";
  url.password = "";
  const out = url.toString();
  return out.length <= 500 ? { ok: true, url: out } : { ok: false, message: msg("That link is too long. Paste the post's own short address.") };
}

export type PrizeStanding = {
  character_id: string;
  name: string;
  /** The votes that count for the prize: signed-in accounts', one an address. */
  votes: number;
  /** Every vote it has, guests' included (what the casting page shows, and what picks the cast). */
  all_votes: number;
  /** How many of all_votes are guests'. */
  guest_votes: number;
  shortlisted: boolean;
  has_tape: boolean;
  post_url: string | null;
  /** Shortlisted, with a tape and a post: this one can win. */
  eligible: boolean;
};

/** A season's auditions as the prize sees them, the ones that can win first, then by votes, then by who entered first. */
export async function prizeStandings(db: Db, season: string): Promise<PrizeStanding[]> {
  // One vote an address: of the accounts' votes from one address, the one cast first stands (wherever it points now).
  const { rows } = await db.query<Omit<PrizeStanding, "eligible">>(
    `with prize_votes as (
       select distinct on (coalesce(v.visitor_key, 'voter:' || v.voter_id)) v.character_id
         from audition_votes v
        where v.season_id = $1 and v.account
        order by coalesce(v.visitor_key, 'voter:' || v.voter_id), v.created_at, v.voter_id
     )
     select a.character_id, c.name,
            (select count(*)::int from prize_votes p where p.character_id = a.character_id) as votes,
            (select count(*)::int from audition_votes v where v.season_id = a.season_id and v.character_id = a.character_id) as all_votes,
            (select count(*)::int from audition_votes v where v.season_id = a.season_id and v.character_id = a.character_id and not v.account) as guest_votes,
            a.status = 'approved' as shortlisted,
            exists (select 1 from audition_tapes t where t.character_id = a.character_id and t.status = 'ready') as has_tape,
            a.post_url
       from cast_auditions a join characters c on c.id = a.character_id
      where a.season_id = $1 and a.status in ('open', 'approved') and c.visibility = 'public' and c.owner_id = a.owner_id
      order by a.created_at, a.character_id`,
    [season],
  );
  const all = rows.map((r) => ({ ...r, eligible: r.shortlisted && r.has_tape && Boolean(r.post_url) }));
  // A stable sort keeps the order they entered in among equals: that is the tie-break.
  return all.sort((x, y) => Number(y.eligible) - Number(x.eligible) || y.votes - x.votes);
}

export type PrizeResult = {
  season_id: string;
  usd: number;
  character_id: string | null;
  name: string | null;
  votes: number;
  decided_at: string;
  /** When an admin released the result (and the winner was told); null while it's held for that look. */
  confirmed_at: string | null;
  paid_at: string | null;
};

/** A season's prize as it was decided, or null when it hasn't been (or the season has none). */
export async function prizeResult(db: Db, season: string): Promise<PrizeResult | null> {
  const r = (
    await db.query<{ season_id: string; usd: number; character_id: string | null; name: string | null; votes: number; decided_at: Date; confirmed_at: Date | null; paid_at: Date | null }>(
      `select p.season_id, p.usd, p.character_id, c.name, p.votes, p.decided_at, p.confirmed_at, p.paid_at from casting_prizes p left join characters c on c.id = p.character_id where p.season_id = $1`,
      [season],
    )
  ).rows[0];
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
  return r ? { ...r, usd: Number(r.usd), decided_at: new Date(r.decided_at).toISOString(), confirmed_at: iso(r.confirmed_at), paid_at: iso(r.paid_at) } : null;
}

/**
 * Decides a season's prize, once: the audition that can win with the most votes that count (nobody, when none can). The
 * result is held: nobody is told until an admin confirms it (confirmCastingPrize). Called when the season's cast is
 * picked, so voting has closed; calling it again changes nothing. Null when the season has no prize.
 */
export async function settleCastingPrize(db: Db, season: string, env: Record<string, string | undefined> = process.env): Promise<PrizeResult | null> {
  const prize = castingPrize(season);
  if (!prize) return null;
  const winner = (await prizeStandings(db, season)).find((s) => s.eligible) ?? null;
  const first = await db.query(`insert into casting_prizes (season_id, character_id, votes, usd) values ($1, $2, $3, $4) on conflict (season_id) do nothing returning season_id`, [
    season,
    winner?.character_id ?? null,
    winner?.votes ?? 0,
    prize.usd,
  ]);
  // The house hears there's a result waiting for its look (best effort; the admin route lists it either way).
  if (first.rows.length && winner) {
    const { postHouseAlert } = await import("./content-reports");
    await postHouseAlert(`Casting prize for ${seasonLabel(season)} decided, held for a look: ${winner.name}, ${winner.votes} counted votes. Confirm it with POST /api/admin/casting-prize.`, env).catch(() => false);
  }
  return prizeResult(db, season);
}

export type ConfirmResult = { ok: true; result: PrizeResult } | { ok: false; error: "not_decided" | "already_confirmed" | "not_eligible" };

/**
 * An admin releases a held prize after looking at its votes (GET /api/admin/casting-prize: each audition's counted, all
 * and guest votes). `characterId` names a different winner when the look found votes that shouldn't stand; it has to be
 * an audition that can win. The winner's owner is told how to claim it, once.
 */
export async function confirmCastingPrize(
  db: Db,
  season: string,
  characterId: string | null = null,
  env: Record<string, string | undefined> = process.env,
): Promise<ConfirmResult> {
  const held = await prizeResult(db, season);
  if (!held) return { ok: false, error: "not_decided" };
  if (held.confirmed_at) return { ok: false, error: "already_confirmed" };
  let pick: { character_id: string | null; votes: number } = { character_id: held.character_id, votes: held.votes };
  if (characterId && characterId !== held.character_id) {
    const s = (await prizeStandings(db, season)).find((x) => x.character_id === characterId && x.eligible);
    if (!s) return { ok: false, error: "not_eligible" };
    pick = { character_id: s.character_id, votes: s.votes };
  }
  const released = await db.query(`update casting_prizes set confirmed_at = now(), character_id = $2, votes = $3 where season_id = $1 and confirmed_at is null returning season_id`, [
    season,
    pick.character_id,
    pick.votes,
  ]);
  if (!released.rows.length) return { ok: false, error: "already_confirmed" };
  const result = (await prizeResult(db, season))!;
  if (result.character_id) {
    const owner = (await db.query<{ owner_id: string | null }>(`select owner_id from characters where id = $1`, [result.character_id])).rows[0]?.owner_id;
    const contact = env.CONTACT_EMAIL?.trim() || "the address on the contact page";
    await notify(db, owner, {
      kind: "audition",
      title: `🏆 ${result.name} won the ${seasonLabel(season)} casting prize`,
      body: `$${result.usd} for the most-voted audition tape. To claim it, write to ${contact} from your account's email within ${PRIZE_CLAIM_DAYS} days.`,
      link: "/casting/rules",
    });
  }
  return { ok: true, result };
}

/** An admin marks a season's prize paid (once it's confirmed, and its winner has claimed it and been sent it). False when there is none to mark. */
export async function markPrizePaid(db: Db, season: string): Promise<boolean> {
  return (
    await db.query(`update casting_prizes set paid_at = now() where season_id = $1 and character_id is not null and confirmed_at is not null and paid_at is null returning season_id`, [season])
  ).rows.length > 0;
}
