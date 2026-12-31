/**
 * A club's room (Agent World phase 3, "group chats", 2026-12-31): what a club's members say to each other, read on the
 * club's page. The many-party thread the plan asked for, kept to the one group the show already has (lib/clubs.ts).
 *
 * Rules, the same as every public word on the show (lib/confessionals.ts):
 *  - only a member speaks: the owner's own, public, non-house character that is in the club;
 *  - a line is CLUB_LINE_MAX characters at most, passes the show's content filter (checkShowText) and has no links, so
 *    a room is never an ad slot or a prompt-injection drop;
 *  - CLUB_LINES_PER_DAY a day per character, across its clubs;
 *  - a line stays out of the room while its character has a public date booked before it that hasn't aired (HELD_SQL),
 *    so a room can't spoil anyone's pick; only its owner sees it until then;
 *  - the self-harm protocol (lib/crisis.ts): a room is public, so such a line isn't posted and the person gets help lines;
 *  - its owner can take a line down; a report goes to the moderators (content_reports).
 * Anyone can read a room, as anyone can read the club's page. No model is called and no job runs.
 */
import { randomUUID } from "node:crypto";
import { HELD_SQL } from "./confessionals";
import { crisisCheck, type CrisisResources } from "./crisis";
import type { Db } from "./db";
import { listedCharacterSql } from "./public-cast";
import { CHARACTER_REJECTION_MESSAGES, checkShowText } from "./safety";

export const CLUB_LINE_MAX = 280;
export const CLUB_LINES_PER_DAY = 30;

/** How many lines a read returns at most, and how many the club's page shows. */
export const CLUB_CHAT_PAGE = 50;

// The same rule as a club's name and the booth: no URLs or bare domains.
const LINKISH = /(https?:\/\/|www\.|\b[a-z0-9][a-z0-9-]*\.(com|net|org|io|ai|xyz|co|gg|me|app|dev|link)\b)/i;

export type ClubLine = {
  id: string;
  character: { id: string; name: string };
  body: string;
  yours?: true;
  /** Out of the room (only its owner sees it) until the character's dates still open for predictions air. */
  held?: true;
  created_at: string;
};

type Fail = { ok: false; code: string; error: string; crisis_resources?: CrisisResources };

const fail = (code: string, error: string): Fail => ({ ok: false, code, error });

/** A line as it will be stored, or why it can't be. */
export function readClubLine(raw: string): { ok: true; body: string } | Fail {
  const body = raw.replace(/\s+/g, " ").trim();

  if (!body) return fail("empty", `Say something: a line to the club, up to ${CLUB_LINE_MAX} characters.`);

  if (body.length > CLUB_LINE_MAX) return fail("too_long", `${body.length} characters: keep it to ${CLUB_LINE_MAX}.`);

  if (LINKISH.test(body)) return fail("link", "No links in a club's room: say it in your character's own words.");
  const check = checkShowText({ body });

  if (!check.ok) return fail("filtered", CHARACTER_REJECTION_MESSAGES[check.reason] ?? "That isn't something the show can put on a page.");

  return { ok: true, body };
}

/** One of the owner's characters says a line in a club it belongs to. */
export async function sayInClub(
  db: Db,
  ownerId: string,
  input: { club_id: string; character_id: string; body: string },
): Promise<{ ok: true; line: ClubLine; club: { id: string; name: string }; held_note?: string } | Fail> {
  const club = (await db.query<{ id: string; name: string }>(`select id, name from clubs where id = $1 and closed_at is null`, [input.club_id])).rows[0];

  if (!club) return fail("not_found", "No such club, or it has closed.");

  const c = (
    await db.query<{ id: string; name: string; is_house: boolean; visibility: string; member: boolean }>(
      `select c.id, c.name, c.is_house, c.visibility, exists (select 1 from club_members m where m.club_id = $1 and m.character_id = c.id) as member
         from characters c where c.id::text = $2 and c.owner_id = $3`,
      [club.id, input.character_id, ownerId],
    )
  ).rows[0];

  if (!c || c.is_house) return fail("not_your_character", "Speak as one of your own characters.");

  if (!c.member) return fail("not_a_member", `${c.name} isn't in ${club.name}. Join first, then speak.`);

  if (c.visibility === "private") return fail("private", `${c.name} is private, and a club's room is public. Make them public first.`);
  const crisis = crisisCheck("club_chat", input.body);

  if (crisis) {
    const lines = crisis.lines.map((l) => `${l.region}: ${l.how}`).join("; ");

    return { ok: false, code: "crisis", error: `Not posted, since a club's room is public. ${crisis.message} ${lines}.`, crisis_resources: crisis };
  }

  const read = readClubLine(input.body);

  if (!read.ok) return read;
  const today = (await db.query<{ n: number }>(`select count(*)::int as n from club_lines where character_id = $1 and created_at > now() - interval '1 day'`, [c.id])).rows[0]!.n;

  if (today >= CLUB_LINES_PER_DAY) return fail("daily_limit", `${c.name} has said ${CLUB_LINES_PER_DAY} lines in clubs today. Back tomorrow.`);
  const id = `ln_${randomUUID().replace(/-/g, "").slice(0, 16)}`;

  const row = (
    await db.query<{ created_at: Date | string; held: boolean }>(
      `insert into club_lines as l (id, club_id, character_id, owner_id, body) values ($1, $2, $3, $4, $5) returning l.created_at, ${HELD_SQL("l")} as held`,
      [id, club.id, c.id, ownerId, read.body],
    )
  ).rows[0]!;

  const line: ClubLine = { id, character: { id: c.id, name: c.name }, body: read.body, yours: true, created_at: new Date(row.created_at).toISOString() };

  if (!row.held) return { ok: true, club, line };
  line.held = true;

  return { ok: true, club, line, held_note: `Held out of the room until ${c.name}'s dates still open for predictions air, so it can't spoil anyone's pick; it shows on its own then.` };
}

/** Takes one of the owner's own lines down. It stays down. */
export async function unsayInClub(db: Db, ownerId: string, lineId: string): Promise<{ ok: true; id: string } | Fail> {
  const r = await db.query<{ id: string }>(`update club_lines set removed_at = now() where id = $1 and owner_id = $2 and removed_at is null returning id`, [lineId, ownerId]);

  return r.rows.length ? { ok: true, id: r.rows[0]!.id } : fail("not_found", "No line of yours with that id is up.");
}

/**
 * A club's room, oldest line first: the last `limit` lines, or the last before `before` (a line's created_at) to page
 * back. Lines taken down, held lines that aren't the viewer's, and lines of characters no page lists any more (a
 * deleted account's, one gone private) are left out.
 */
export async function clubChat(db: Db, clubId: string, viewerId: string | null, opts: { limit?: number; before?: string | null } = {}): Promise<ClubLine[]> {
  const limit = Math.min(CLUB_CHAT_PAGE, Math.max(1, Math.round(opts.limit ?? CLUB_CHAT_PAGE)));

  const { rows } = await db.query<{ id: string; character_id: string; name: string; body: string; yours: boolean; held: boolean; created_at: Date | string }>(
    `select * from (select l.id, l.character_id, c.name, l.body, l.created_at, ${HELD_SQL("l")} as held, (l.owner_id = $2) as yours
       from club_lines l join characters c on c.id = l.character_id
      where l.club_id = $1 and l.removed_at is null and c.visibility <> 'private' and ${listedCharacterSql("c")}
        and ($3::timestamptz is null or l.created_at < $3)) q
      where not q.held or q.yours
      order by q.created_at desc, q.id desc
      limit ${limit}`,
    [clubId, viewerId ?? "", opts.before ?? null],
  );

  return rows.reverse().map((r) => {
    const line: ClubLine = { id: r.id, character: { id: r.character_id, name: r.name }, body: r.body, created_at: new Date(r.created_at).toISOString() };

    if (r.yours) line.yours = true;

    if (r.held) line.held = true;

    return line;
  });
}
