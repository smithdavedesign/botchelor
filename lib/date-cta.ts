/**
 * "Date this character" at the top of a character page (mobile audit 2026-10-21: the only call to action sat ~5,000px
 * down on a phone). Who sees what:
 * - nothing on your own character, or a private one;
 * - "Not taking dates right now" when they're closed to dates (a house character off this season, someone else's
 *   character its creator hasn't opened, or one that's with a partner and wants only them);
 * - "Make a character to date …" when the viewer has no character yet (the builder, /create);
 * - "Send … on a date with …" otherwise, one of theirs picked. Each of the viewer's characters can book straight away (the house
 *   cast; a couple that has dated or matched both ways; anyone open to dates with the swipe gate off) or has to match
 *   first behind the swipe gate (lib/swipe-gate.ts), which sends it to the swipe deck. The booking itself is
 *   POST /api/episodes, which checks everything again.
 */
import type { Db } from "./db";
import { english, type T } from "./i18n/translate";
import { takenWith } from "./partners";
import { agreedMatchSql } from "./swipes";
import { isFanCast } from "./season-cast";
import { datedSql, swipeGateOn } from "./swipe-gate";

/** `taken`: with someone else and wanting only them (lib/partners.ts), so it can't go: that partner's name. */
export type CtaMine = { id: string; name: string; mode: "book" | "match"; taken?: string | null };

export type DateCta =
  | { kind: "none" }
  | { kind: "closed"; reason: string }
  | { kind: "make"; label: string; href: string }
  | { kind: "send"; mine: CtaMine[] };

export function dateCta(i: {
  first: string;
  /** The character's id: the builder brings the viewer back to its page once theirs exists. */
  id?: string;
  isOwner: boolean;
  isPrivate: boolean;
  /** Open to dates: on this season's cast (or premium), or opened by its creator. */
  available: boolean;
  /** With a partner and wanting only them: that partner's first name. */
  takenBy?: string | null;
  mine: CtaMine[];
}, t: T = english): DateCta {
  if (i.isOwner || i.isPrivate) return { kind: "none" };
  if (i.takenBy) return { kind: "closed", reason: t("Not taking dates right now: {first} is with {partner}.", { first: i.first, partner: i.takenBy }) };
  if (!i.available) return { kind: "closed", reason: t("Not taking dates right now.") };
  if (!i.mine.length) return { kind: "make", label: t("Make a character to date {first}", { first: i.first }), href: i.id ? `/create?next=${encodeURIComponent(`/characters/${i.id}`)}` : "/create" };

  return { kind: "send", mine: i.mine };
}

/** The viewer's characters, and whether each can book a date with `targetId` now or has to match first. */
export async function ctaMine(db: Db, viewerId: string | null, target: { id: string; house: boolean }): Promise<CtaMine[]> {
  if (!viewerId) return [];
  // A fan pick on this month's cast (lib/auditions.ts) books by name like the house cast: no match needed.
  const gated = !target.house && !isFanCast(target.id) && swipeGateOn();
  const { rows } = await db.query<{ id: string; name: string; ready: boolean }>(
    `select c.id, c.name, (not $3::boolean or ${datedSql("c", "$2")} or ${agreedMatchSql("c", "$2")}) as ready
       from characters c
      where c.owner_id = $1 and not c.is_house and c.id <> $2
      order by c.created_at desc, c.id
      limit 30`,
    [viewerId, target.id, gated],
  );
  // Theirs that are with someone else and want only them can't go (the booking refuses them): marked, not hidden. With
  // this very character is fine: a couple can always date each other.
  const taken = await takenWith(db, rows.map((r) => r.id));
  return rows.map((r) => {
    const with_ = taken.get(r.id) ?? [];
    const elsewhere = with_.length > 0 && !with_.some((p) => p.id === target.id) ? with_[0].name : null;
    return { id: r.id, name: r.name, mode: r.ready ? "book" : "match", taken: elsewhere };
  });
}
