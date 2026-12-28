import type { Db } from "./db";
import { suggestFreeNames, type FreeNameOptions, type NamesInUse } from "./free-names";
import { notPersonaSql } from "./step-in-shared";

/**
 * Whether a character name is already on the show, and free ones like it (#249/#477). Names compare trimmed and
 * case-blind. `exceptId` is the character being edited, which may keep its own.
 */
export async function nameCheck(
  db: Db,
  wanted: string,
  exceptId: string | null = null,
): Promise<{ twin: { id: string; name: string } | null; freeNames: (opts?: FreeNameOptions) => Promise<string[]> }> {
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
  // From the name as it's on the show, so "juno MARLOWE" suggests "Juno Ashcombe" and "Isolde Marlowe".
  const freeNames = async (opts: FreeNameOptions = {}) => suggestFreeNames(twin?.name ?? name, await namesInUse(db, twin?.name ?? name), opts);
  return { twin, freeNames };
}

/**
 * What a free-name pick reads (lib/free-names.ts): each first name on the show once, and the whole names that share
 * the wanted one's. A step-in date's "you" counts for neither.
 */
export async function namesInUse(db: Db, wanted: string): Promise<NamesInUse> {
  const first = wanted.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const { rows } = await db.query<{ first: string; sharing: string[] | null }>(
    `select split_part(lower(trim(name)), ' ', 1) as first,
            case when split_part(lower(trim(name)), ' ', 1) = $1 then array_agg(distinct lower(trim(name))) end as sharing
       from characters where ${notPersonaSql()} group by 1`,
    [first],
  );
  return { firsts: new Set(rows.map((r) => r.first).filter(Boolean)), sharing: new Set(rows.flatMap((r) => r.sharing ?? [])) };
}
