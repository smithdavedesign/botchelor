/**
 * After Dark's room of the shared memory (lib/character-memories.ts, "one mind, walled rooms"; 2026-12-01: "the more
 * context in companion, after dark, and dates the better"). The SFW room is the character's life on the show, read by
 * every SFW prompt; this is the other side of the wall: what a night in After Dark left behind for the one viewer who
 * ran it, in After Dark's own words. Its rows are `room = 'adult'`, `visibility = 'self'` and carry the viewer
 * (`viewer_id`), so:
 *  - nothing of the show reads it: every SFW reader selects `room = 'sfw'` in its own SQL, and nothing here is imported
 *    by show code;
 *  - one viewer never reads another's: every read here is by viewer, in the SQL;
 *  - it goes with the viewer's account (lib/account.ts AFTER_DARK_OWNED) and with the chapters it came from (a rewound
 *    chapter close takes its words back).
 *
 * Writers: a night's chapters, when one is filed or a filing rewound (lib/adult/scenes.ts, syncNights): one row per side
 * and night, its running recap, about the other. Readers: the viewer's next nights with either character
 * (sceneMemories), and Step in with that character (lib/adult/step-in.ts drawContext), so a character they've watched
 * through a night isn't a stranger to it the next time.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "../db";
import { checkAdultText } from "../safety";
import { soft } from "../soft";
import { groupNights, type NightKey } from "./nights";

/** What one row may hold, as the SFW room's (lib/character-memories.ts EPISODE_MAX). */
export const ADULT_EPISODE_MAX = 400;
/** How many a night's prompt carries for each side, and Step in's for its character. */
export const ADULT_RECALL = 2;
/** The one source this room has so far: a night (all its chapters so far). */
export const NIGHT_SOURCE = "night";
/** How many of a pair's latest saved chapters a sync reads: enough for the latest whole nights. */
const SYNC_CHAPTERS = 40;

const tidy = (s: string): string => s.replace(/\s+/g, " ").trim().slice(0, ADULT_EPISODE_MAX);

/**
 * Brings what this viewer's nights with the pair left each side in step with their saved chapters (adult_nights): one
 * row per side and night (keyed by the night's first chapter, lib/adult/nights.ts groupNights), holding the night's
 * running recap as of its latest chapter, about the other. Called after a chapter is filed or a filing rewound, so a
 * rewound chapter takes its words back and a rewound first chapter its whole row. Each recap is held to the lines that
 * never move (checkAdultText) first. Never throws.
 */
export async function syncNights(db: Db, viewerId: string, a: { id: string; name: string } | null, b: { id: string; name: string } | null): Promise<void> {
  if (!a || !b) return;
  try {
    const { rows } = await db.query<NightKey & { recap: string | null }>(
      `select id, chapter, created_at, recap from adult_nights
        where owner_id = $1 and ((character_a = $2 and character_b = $3) or (character_a = $3 and character_b = $2))
        order by created_at desc, id desc limit $4`,
      [viewerId, a.id, b.id, SYNC_CHAPTERS],
    );
    const nights = groupNights([...rows].reverse(), null);
    // The oldest group may have lost its first chapters to the limit: only whole nights are written.
    const whole = nights.filter((_, i) => i > 0 || rows.length < SYNC_CHAPTERS);
    for (const [self, other] of [
      [a, b],
      [b, a],
    ] as const) {
      // What no saved chapter backs any more (a rewound first chapter) goes.
      await db.query(
        `delete from character_episodes e where e.room = 'adult' and e.viewer_id = $1 and e.source = $2 and e.character_id = $3 and e.about_id = $4
            and not exists (select 1 from adult_nights n where n.id = e.source_ref and n.owner_id = $1)`,
        [viewerId, NIGHT_SOURCE, self.id, other.id],
      );
      for (const night of whole.slice(-ADULT_RECALL)) {
        const recap = tidy(night.rows.at(-1)?.recap ?? "");
        if (recap.length < 20 || !checkAdultText({ recap }).ok) continue;
        await db.query(
          `insert into character_episodes (id, character_id, room, source, source_ref, about_id, visibility, text, importance, viewer_id, created_at)
           values ($1, $2, 'adult', $3, $4, $5, 'self', $6, 4, $7, $8)
           on conflict (character_id, source, source_ref) do update set text = excluded.text, created_at = excluded.created_at`,
          [randomUUID(), self.id, NIGHT_SOURCE, night.id, other.id, tidy(`A night with ${other.name}: ${recap}`), viewerId, night.until.toISOString()],
        );
      }
    }
  } catch (err) {
    soft("after-dark: sync the nights", undefined)(err);
  }
}

/**
 * The night this viewer's scene with the pair is on, when it's mid-night (a chapter closed and the night ran on): its
 * first chapter's id, so a prompt that carries tonight's own recap leaves its row out. Null otherwise, or on a failure.
 */
export async function runningNight(db: Db, viewerId: string, aId: string, bId: string): Promise<string | null> {
  try {
    const chapter = (
      await db.query<{ chapter: number | null }>(
        `select chapter from adult_scenes where owner_id = $1 and ((character_a = $2 and character_b = $3) or (character_a = $3 and character_b = $2))`,
        [viewerId, aId, bId],
      )
    ).rows[0]?.chapter;
    if (!chapter || chapter <= 1) return null;
    const { rows } = await db.query<NightKey>(
      `select id, chapter, created_at from adult_nights
        where owner_id = $1 and ((character_a = $2 and character_b = $3) or (character_a = $3 and character_b = $2))
        order by created_at desc, id desc limit $4`,
      [viewerId, aId, bId, SYNC_CHAPTERS],
    );
    const latest = groupNights([...rows].reverse(), { chapter }).at(-1);
    return latest && !latest.complete ? latest.id : null;
  } catch (err) {
    return soft("after-dark: the running night", null)(err);
  }
}

/**
 * What a character remembers of this viewer's nights, newest first: the ones about `aboutId` first when one is given,
 * leaving out `skipNights` (nights a prompt already carries its own way). Only ever this viewer's rows, from After
 * Dark's room. [] on any failure.
 */
export async function recallAdult(
  db: Db,
  characterId: string,
  viewerId: string,
  opts: { aboutId?: string | null; skipNights?: readonly string[]; limit?: number } = {},
): Promise<string[]> {
  const { rows } = await db
    .query<{ text: string }>(
      `select text from character_episodes
        where character_id = $1 and room = 'adult' and viewer_id = $2 and source = $3 and not (source_ref = any($4::text[]))
        order by (about_id is not distinct from $5) desc, created_at desc limit $6`,
      [characterId, viewerId, NIGHT_SOURCE, [...(opts.skipNights ?? [])], opts.aboutId ?? null, opts.limit ?? ADULT_RECALL],
    )
    .catch(soft("after-dark: recall the nights", { rows: [] as { text: string }[] }));
  return rows.map((r) => r.text);
}
