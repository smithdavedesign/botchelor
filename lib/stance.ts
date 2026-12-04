/**
 * Where a couple's last date left each of them (#2667, part 1; the 2026-12-04-0830 run: a show-written third date brought
 * back a habit one character had given up on the date before, invented a sister, and had the other say "better as rivals"
 * right after two romantic dates). Each side gets its own stance from the last date between them it may bring in: how it
 * ended, its own see_again and why, and the last thing each of them said. Facts to continue from, in that side's own
 * prompt only (its see_again is its own; the other's never is). Flavour: the engine never reads it.
 */
import type { Db } from "./db";
import type { Turn } from "./conversation";
import { endingLabel, type Ending } from "./rules";
import { soft } from "./soft";

/** The longest closing line kept (a line is about this long at most; a long one is cut at a word). */
const LINE_MAX = 220;

/** The last date between them, as the stance reads it. `is_a`: whether this side was the date's character_a. */
export type StanceRow = {
  ending: Ending;
  is_a: boolean;
  transcript: Pick<Turn, "side" | "dialogue">[] | null;
  see_a: string | null;
  see_b: string | null;
  reason_a: string | null;
  reason_b: string | null;
  date_number: number | null;
};

/** What the actor is told to do with it: continue from it, and not invent a past the sheet doesn't have. */
export const STANCE_RULE =
  "This is where your last date left you two: continue from it. A change either of you made on screen (a habit given up, a feeling owned, a promise) still holds tonight unless something tonight changes it, and how you feel about them picks up where your see_again left it. Don't invent relatives or backstory your sheet and your dates don't have.";

const cut = (s: string): string => {
  const t = s.trim().replace(/\s+/g, " ");
  if (t.length <= LINE_MAX) return t;
  const head = t.slice(0, LINE_MAX);
  return `${head.slice(0, Math.max(head.lastIndexOf(" "), LINE_MAX - 40))}…`;
};

const SEE: Record<string, string> = { yes: "yes, you wanted to see them again", maybe: "maybe, you weren't sure yet", no: "no, you didn't want another date" };

/** One side's stance from the last date, or null when there's nothing to say. Pure. */
export function stanceFrom(row: StanceRow): Record<string, unknown> | null {
  const me = row.is_a ? "a" : "b";
  const lines = (row.transcript ?? []).filter((t) => t && typeof t.dialogue === "string" && t.dialogue.trim());
  const mine = lines.filter((t) => t.side === me).at(-1)?.dialogue;
  const theirs = lines.filter((t) => t.side !== me).at(-1)?.dialogue;
  const see = (row.is_a ? row.see_a : row.see_b)?.trim().toLowerCase() ?? null;
  const reason = (row.is_a ? row.reason_a : row.reason_b)?.trim() ?? "";
  const out: Record<string, unknown> = {
    last_date_ended: endingLabel(row.ending, row.date_number ?? undefined),
    ...(see && SEE[see] ? { your_see_again: `${SEE[see]}${reason ? `: “${cut(reason)}”` : ""}` } : {}),
    ...(mine ? { your_last_line: cut(mine) } : {}),
    ...(theirs ? { their_last_line: cut(theirs) } : {}),
  };
  return Object.keys(out).length > 1 ? { ...out, carry_on: STANCE_RULE } : null;
}

/**
 * This side's stance from the last date with the other that this date's creator may bring in (the public record, plus
 * the creator's own and the dates it performed, as pairMemory reads them), before `episodeId` was booked. Null without one.
 */
export async function lastStance(db: Db, selfId: string, otherId: string, creatorId: string, episodeId: string): Promise<Record<string, unknown> | null> {
  const { rows } = await db
    .query<StanceRow>(
      `select e.ending, (e.character_a = $1) as is_a, e.transcript,
              coalesce(e.inner_life->'choices'->'a'->>'see_again', e.wishes->'choices'->>'a') as see_a,
              coalesce(e.inner_life->'choices'->'b'->>'see_again', e.wishes->'choices'->>'b') as see_b,
              e.inner_life->'choices'->'a'->>'reason' as reason_a, e.inner_life->'choices'->'b'->>'reason' as reason_b,
              (e.setup->>'date_number')::int as date_number
         from episodes e
        where ((e.character_a = $1 and e.character_b = $2) or (e.character_a = $2 and e.character_b = $1))
          and e.status = 'ready' and e.ending is not null and e.varies_episode_id is null and e.id::text <> $4
          and e.created_at < coalesce((select x.created_at from episodes x where x.id::text = $4), now())
          and ((e.revealed_at is not null and e.visibility = 'public') or e.creator_id::text = $3 or e.partner_performer::text = $3)
        order by e.created_at desc, e.id desc
        limit 1`,
      [selfId, otherId, creatorId, episodeId],
    )
    .catch(soft("stance: last date", { rows: [] as StanceRow[] }));
  return rows[0] ? stanceFrom(rows[0]) : null;
}
