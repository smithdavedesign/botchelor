import { knownToSql } from "./brought";
import type { Db } from "./db";
import { suggestFreeNames, type FreeNameOptions, type NamesInUse } from "./free-names";
import { notPersonaSql } from "./step-in-shared";

/**
 * Whether a character name is already on the show, and free ones like it (#249/#477). Names compare trimmed and
 * case-blind. `exceptId` is the character being edited, which may keep its own. `asker` is whoever wants the name: a
 * character somebody else keeps off the show (lib/brought.ts) takes no name from them, and its id isn't handed out.
 */
export async function nameCheck(
  db: Db,
  wanted: string,
  { asker = null, exceptId = null }: { asker?: string | null; exceptId?: string | null } = {},
): Promise<{ twin: { id: string; name: string } | null; freeNames: (opts?: FreeNameOptions) => Promise<string[]> }> {
  const name = wanted.trim();
  const twin = name
    ? ((
        await db.query<{ id: string; name: string }>(
          // A "you" on a step-in date holds no name (lib/step-in-shared.ts): a visitor called Sam doesn't take "Sam".
          `select id, name from characters c
            where lower(trim(name)) = lower($1) and id is distinct from $2::text and ${notPersonaSql()} and ${knownToSql("c", "$3::text")} limit 1`,
          [name, exceptId, asker],
        )
      ).rows[0] ?? null)
    : null;
  // From the name as it's on the show, so "juno MARLOWE" suggests "Juno Ashcombe" and "Isolde Marlowe".
  const freeNames = async (opts: FreeNameOptions = {}) => suggestFreeNames(twin?.name ?? name, await namesInUse(db, twin?.name ?? name, asker), opts);
  return { twin, freeNames };
}

/** What a save answers (409) for a name already on the show, with free ones like it, or null. `orElse`: what else the asker can do about it. */
export async function nameTaken(
  db: Db,
  wanted: string,
  who: { asker: string; exceptId?: string; pronouns?: string | null },
  orElse = "",
): Promise<{ error: "name_taken"; message: string; free_names: string[] } | null> {
  const { twin, freeNames } = await nameCheck(db, wanted, who);

  if (!twin) return null;
  const free = await freeNames({ keepFirst: true, pronouns: who.pronouns });

  return {
    error: "name_taken",
    message: `There's already a ${twin.name} on the show. Pick another name${free.length ? ` (free right now: ${free.join(", ")})` : ""}${orElse}.`,
    free_names: free,
  };
}

/**
 * What a free-name pick reads (lib/free-names.ts): each first name on the show once, and the whole names that share
 * the wanted one's. A step-in date's "you" counts for neither; `asker` is nameCheck's.
 */
export async function namesInUse(db: Db, wanted: string, asker: string | null = null): Promise<NamesInUse> {
  const first = wanted.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const { rows } = await db.query<{ first: string; sharing: string[] | null }>(
    `select split_part(lower(trim(name)), ' ', 1) as first,
            case when split_part(lower(trim(name)), ' ', 1) = $1 then array_agg(distinct lower(trim(name))) end as sharing
       from characters c where ${notPersonaSql()} and ${knownToSql("c", "$2::text")} group by 1`,
    [first, asker],
  );
  return { firsts: new Set(rows.map((r) => r.first).filter(Boolean)), sharing: new Set(rows.flatMap((r) => r.sharing ?? [])) };
}
