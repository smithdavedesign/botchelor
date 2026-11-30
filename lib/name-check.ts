import type { Db } from "./db";
import { SPARE_FIRST_NAMES, suggestFreeNames } from "./names";
import { notPersonaSql } from "./step-in-shared";

/**
 * Whether a character name is already on the show, and free ones like it (#249/#477). Names compare trimmed and
 * case-blind. `exceptId` is the character being edited, which may keep its own.
 */
export async function nameCheck(db: Db, wanted: string, exceptId: string | null = null): Promise<{ twin: { id: string; name: string } | null; freeNames: () => Promise<string[]> }> {
  const name = wanted.trim();
  const twin = name
    ? ((
        await db.query<{ id: string; name: string }>(
          // A "you" on a step-in date holds no name (lib/step-in-shared.ts): a visitor called Sam doesn't take "Sam".
          `select id, name from characters where lower(trim(name)) = lower($1) and id is distinct from $2::text and ${notPersonaSql()} limit 1`,
          [name, exceptId],
        )
      ).rows[0] ?? null)
    : null;
  const freeNames = async () => {
    const taken = await takenNamesWith(db, SPARE_FIRST_NAMES, { personas: false });
    // From the name as it's on the show, so "juno MARLOWE" suggests "Perpetua Marlowe".
    return suggestFreeNames(twin?.name ?? name, taken);
  };
  return { twin, freeNames };
}

/**
 * The names on the show (lower-cased and trimmed, as `lower(trim(name))`) that hold any of `words`: all a free-name pick
 * needs to see. A spare first name is skipped when a name on the show is it or starts with it, and every such name holds
 * it, so the pick comes out the same as over every name, without reading all of them across the country (2026-11-29:
 * each name suggestion read every character's name). `personas: false` leaves out a step-in date's "you".
 */
export async function takenNamesWith(db: Db, words: readonly string[], opts: { personas: boolean }): Promise<Set<string>> {
  const wanted = [...new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean))];
  if (!wanted.length) return new Set();
  const { rows } = await db.query<{ name: string }>(
    `select distinct lower(trim(name)) as name from characters
      where exists (select 1 from unnest($1::text[]) w where strpos(lower(trim(name)), w) > 0)${opts.personas ? "" : ` and ${notPersonaSql()}`}`,
    [wanted],
  );
  return new Set(rows.map((r) => r.name));
}
