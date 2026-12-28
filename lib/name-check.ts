import { knownToSql } from "./brought";
import type { Db } from "./db";
import { SPARE_FIRST_NAMES, suggestFreeNames } from "./names";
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
): Promise<{ twin: { id: string; name: string } | null; freeNames: () => Promise<string[]> }> {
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
  const freeNames = async () => {
    const taken = await takenNamesWith(db, SPARE_FIRST_NAMES, { personas: false, asker });
    // From the name as it's on the show, so "juno MARLOWE" suggests "Perpetua Marlowe".
    return suggestFreeNames(twin?.name ?? name, taken);
  };
  return { twin, freeNames };
}

/** What a save answers (409) for a name already on the show, with free ones like it, or null. `orElse`: what else the asker can do about it. */
export async function nameTaken(
  db: Db,
  wanted: string,
  who: { asker: string; exceptId?: string },
  orElse = "",
): Promise<{ error: "name_taken"; message: string; free_names: string[] } | null> {
  const { twin, freeNames } = await nameCheck(db, wanted, who);

  if (!twin) return null;
  const free = await freeNames();

  return {
    error: "name_taken",
    message: `There's already a ${twin.name} on the show. Pick another name${free.length ? ` (free right now: ${free.join(", ")})` : ""}${orElse}.`,
    free_names: free,
  };
}

/**
 * The names on the show (lower-cased and trimmed, as `lower(trim(name))`) that hold any of `words`: all a free-name pick
 * needs to see. A spare first name is skipped when a name on the show is it or starts with it, and every such name holds
 * it, so the pick comes out the same as over every name, without reading all of them across the country (2026-11-29:
 * each name suggestion read every character's name). `personas: false` leaves out a step-in date's "you"; `asker` is
 * nameCheck's.
 */
export async function takenNamesWith(db: Db, words: readonly string[], opts: { personas: boolean; asker?: string | null }): Promise<Set<string>> {
  const wanted = [...new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean))];
  if (!wanted.length) return new Set();
  const counted = `${knownToSql("c", "$2::text")}${opts.personas ? "" : ` and ${notPersonaSql()}`}`;
  const asker = opts.asker ?? null;
  const { rows } = await db.query<{ name: string }>(
    `select distinct lower(trim(name)) as name from characters c
      where exists (select 1 from unnest($1::text[]) w where strpos(lower(trim(name)), w) > 0) and ${counted}`,
    [wanted, asker],
  );
  const out = new Set(rows.map((r) => r.name));
  // #2909: first names a letter or two off a spare ("winnifred" for Winifred) rule it out too, so their first words
  // come along (one word each, read by initial and length; suggestFreeNames treats each as a first name on the show).
  const initials = [...new Set(wanted.map((w) => w[0]))];
  const { rows: firsts } = await db.query<{ first: string }>(
    `select distinct split_part(lower(trim(name)), ' ', 1) as first from characters c
      where left(lower(trim(name)), 1) = any($1::text[]) and length(split_part(lower(trim(name)), ' ', 1)) between 4 and 14 and ${counted}`,
    [initials, asker],
  );
  for (const r of firsts) if (r.first && !out.has(r.first)) out.add(r.first);
  return out;
}
