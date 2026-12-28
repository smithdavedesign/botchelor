/**
 * Who the show may feature (2026-11-14 hygiene): a deleted account's characters (lib/rules.ts DELETED_OWNER; the
 * account is gone, the character stays only so aired dates keep both names) never win an award, lead a board or head
 * a list. The Reunion's "Biggest disaster" was a deleted account's test character. One fragment, used by every public
 * board, so a new one can't forget the rule.
 *
 * Nor is one somebody brought here and hasn't put on the show (lib/brought.ts). Privacy is a different rule: any other
 * private character is still named, by name only (lib/directory.ts privateAmong), so nothing here hides one. Episodes
 * have their own public test (lib/date-number.ts publicDateSql).
 */
import { offShowSql } from "./brought";
import type { Db } from "./db";
import { DELETED_OWNER } from "./rules";

/** SQL: the character in `alias` belongs to a live account (or to the house), and isn't off the show. */
export const listedCharacterSql = (alias: string) => `(${alias}.owner_id is distinct from '${DELETED_OWNER}' and not ${offShowSql(alias)})`;

/** SQL: both characters of the episode in `e` are listed (no join needed). */
export const listedDateSql = (e: string) =>
  `(select ${listedCharacterSql("la")} from characters la where la.id = ${e}.character_a)
   and (select ${listedCharacterSql("lb")} from characters lb where lb.id = ${e}.character_b)`;

/** Whether both of one episode's characters are listed (listedDateSql): a date page says noindex when not. */
export async function dateListed(db: Db, episodeId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(`select ${listedDateSql("e")} as ok from episodes e where e.id = $1`, [episodeId]);
  return rows[0]?.ok === true;
}
