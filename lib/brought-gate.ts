/**
 * What a character can't do until its person has done their part, for every path that books, swipes, writes to other
 * people's characters or shows one to everyone. One brought here (lib/brought.ts) arrives with half a sheet and off the
 * show; nobody else's ever meets either. Each answer is the same shape: a sentence in the reader's language, and the
 * page that settles it.
 */
import { offShow, offShowSql, unsaidOf, type Unsaid } from "./brought";
import type { Db } from "./db";
import { ApiError } from "./http";
import { getMetaLocale, getMetaT } from "./i18n/server";
import { listIn } from "./i18n/words";
import { shortName } from "./names";

export type BroughtRefusal = { error: "unfinished" | "off_show"; message: string; missing?: Unsaid[]; href?: string; link?: string };

/** When the reader's own character is what's in the way: the page that settles it, and that link's words. */
type OwnRefusal = BroughtRefusal & { href: string; link: string };

type Named = { id: string; name: string };

type Sheet = Named & Parameters<typeof unsaidOf>[0];

type Shown = Named & Parameters<typeof offShow>[0];

export type GateRow = Sheet & Shown & { owner_id: string | null };

/** One of the two on a date, as every booking path loads it. */
export type Dater = GateRow & { is_house: boolean; open_to_dates: boolean; pronouns: string | null };

/** SQL: what the checks below read, of the character in `alias`. */
export const gateColumns = (alias: string): string =>
  ["id", "name", "owner_id", "bio", "traits", "want", "dealbreaker", "brought_at", "visibility"].map((column) => `${alias}.${column}`).join(", ");

export async function loadDaters(db: Db, ids: readonly (string | null)[]): Promise<Map<string, Dater>> {
  const { rows } = await db.query<Dater>(`select ${gateColumns("c")}, c.is_house, c.open_to_dates, c.pronouns from characters c where c.id = any($1)`, [ids]);

  return new Map(rows.map((c) => [c.id, c]));
}

/** Answers 409 with the refusal, from a route or from a library an agent's tool calls (lib/mcp/dispatcher.ts). */
export function refuseIf(refusal: BroughtRefusal | null): void {
  if (refusal) throw new ApiError(409, refusal);
}

/** A date is played from its bio, its traits, its want and its dealbreaker: which are still missing, or null when none is. */
export async function unfinished(c: Sheet): Promise<OwnRefusal | null> {
  const missing = unsaidOf(c);

  if (!missing.length) return null;
  const t = await getMetaT();
  const name = shortName(c.name);
  const words: Record<Unsaid, string> = { bio: t("a bio"), traits: t("three traits"), want: t("something to want"), dealbreaker: t("a dealbreaker") };

  return {
    error: "unfinished",
    message: t("Give {name} {things} first.", { name, things: listIn(await getMetaLocale(), missing.map((m) => words[m])) }),
    href: `/characters/${c.id}/edit`,
    link: t("Finish {name}'s profile", { name }),
    missing,
  };
}

/** Off the show, it meets the house cast and its owner's own characters, and nothing of it is public: anybody else would have to see it. */
export async function keptToOwner(c: Shown): Promise<OwnRefusal | null> {
  if (!offShow(c)) return null;
  const t = await getMetaT();
  const name = shortName(c.name);

  return {
    error: "off_show",
    // By the name of the button that does it (app/characters/[id]/OwnerControls.tsx).
    message: t("Only you can see {name}. Press “{button}” on their page first.", { name, button: t("Make public") }),
    href: `/characters/${c.id}#manage`,
    link: t("{name}'s page", { name }),
  };
}

/** Why it can't meet anybody else's character yet (a swipe, a match, a night with other people), or null. */
export const cantMeet = async (mine: GateRow): Promise<OwnRefusal | null> => (await unfinished(mine)) ?? keptToOwner(mine);

/** Why `mine` can't go on a date with `them` yet, or null: the house cast, another of the same person's, or somebody else's. */
export async function cantDate(mine: GateRow, them: GateRow & { is_house: boolean }): Promise<OwnRefusal | null> {
  if (them.is_house) return unfinished(mine);

  return them.owner_id === mine.owner_id ? ((await unfinished(mine)) ?? unfinished(them)) : cantMeet(mine);
}

/**
 * Why something `c` is in can't be shown to everyone: it's off the show. Somebody else's isn't named: it was on the show
 * when it met theirs, and has left it since.
 */
export async function keptBack(c: Shown & { owner_id: string | null }, viewer: string): Promise<BroughtRefusal | null> {
  if (!offShow(c) || c.owner_id === viewer) return keptToOwner(c);
  const t = await getMetaT();

  return { error: "off_show", message: t("One of the two isn't on the show any more, so this can't be shown to everyone.") };
}

/** Why a date can't be shown to everyone, or null: one of its two is off the show. */
export async function dateKeptToOwner(db: Db, episodeId: string, viewer: string): Promise<BroughtRefusal | null> {
  const c = (
    await db.query<Shown & { owner_id: string | null }>(
      `select c.id, c.name, c.owner_id, c.brought_at, c.visibility from episodes e join characters c on c.id in (e.character_a, e.character_b)
        where e.id = $1 and ${offShowSql("c")} order by (c.owner_id = $2) desc limit 1`,
      [episodeId, viewer],
    )
  ).rows[0];

  return c ? keptBack(c, viewer) : null;
}
