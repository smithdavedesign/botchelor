/**
 * The other shows' row on /watch (docs/shows-plan.md step 4): each second show with a season on now or to come, and its
 * switch on (lib/bot-island-config.ts). One small query a show, and nothing at all while Botchelor is the only one.
 */
import { showSwitchedOn } from "./bot-island-config";
import { offShowDateSql } from "./brought";
import type { Db } from "./db";
import { portraitPathSql } from "./portrait-sql";
import { seasonFormat, SEASON_FORMAT_SLUGS, type SeasonFormatSlug } from "./season-format";
import { SHOW_ID } from "./show-id";
import { showRun } from "./show-run";
import { showStory, type ShowStory } from "./show-story";

type Env = Record<string, string | undefined>;
export type ShowFace = { id: string; name: string; hue: number | null; portrait: string | null };
export type ShowRow = {
  id: string;
  title: string;
  emoji: string;
  pitch: string;
  /** Its season's format (classic when the row has none), for what follows from it: its recoupling nights. */
  format: SeasonFormatSlug;
  state: "now" | "next";
  season: { number: number | null; starts_at: string; ends_at: string };
  cast: ShowFace[];
  /** Its latest date's room, once it has one. */
  room: string | null;
  story: ShowStory | null;
};

const isSlug = (s: string | null): s is SeasonFormatSlug => s !== null && (SEASON_FORMAT_SLUGS as readonly string[]).includes(s);

/** The shows to list beside Botchelor at `now`, soonest-running first. */
export async function showRows(db: Db, now: Date = new Date(), env: Env = process.env): Promise<ShowRow[]> {
  const { rows } = await db.query<{ show_id: string; title: string; season_id: string; number: number | null; starts_at: string; ends_at: string; format: string | null }>(
    `select distinct on (s.show_id) s.show_id, w.title, s.id as season_id, s.number, s.starts_at, s.ends_at, s.format
       from show_seasons s join shows w on w.id = s.show_id
      where s.show_id <> $1 and w.status = 'on_air' and s.ends_at > $2
      order by s.show_id, s.starts_at`,
    [SHOW_ID, now.toISOString()],
  );
  const on = rows.filter((r) => showSwitchedOn(r.show_id, env));
  const out = await Promise.all(
    on.map(async (r): Promise<ShowRow> => {
      const state = Date.parse(r.starts_at) <= now.getTime() ? "now" : "next";
      const format: SeasonFormatSlug = isSlug(r.format) ? r.format : "classic";
      const def = seasonFormat(format);
      const [cast, room, run] = await Promise.all([
        db.query<ShowFace>(
          `select c.id, c.name, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait
             from season_casts s join characters c on c.id = s.character_id
            where s.season_id = $1 and s.withdrawn_at is null and c.visibility = 'public' and c.owner_id is distinct from 'deleted'
            order by s.slot limit 12`,
          [r.season_id],
        ),
        state === "now"
          ? db.query<{ id: string }>(
              `select w.id from watch_parties w join episodes e on e.id = w.episode_id
                where e.made_for = $1 and w.created_at >= $2 and not ${offShowDateSql("e")} order by w.created_at desc limit 1`,
              [r.show_id, r.starts_at],
            )
          : null,
        state === "now" ? showRun(db, r.show_id, now) : null,
      ]);
      return {
        id: r.show_id,
        title: r.title,
        emoji: def.emoji,
        pitch: def.pitch,
        format,
        state,
        season: { number: r.number, starts_at: r.starts_at, ends_at: r.ends_at },
        cast: cast.rows,
        room: room?.rows[0] ? `/watch/${room.rows[0].id}` : null,
        story: run ? await showStory(db, run, now) : null,
      };
    }),
  );
  return out.sort((a, b) => Date.parse(a.season.starts_at) - Date.parse(b.season.starts_at));
}

/** "3 Jan" for a season's first or last day (UTC), the way the row and the show's page say it. */
export const showDay = (iso: string, locale = "en-US"): string => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
/** The season's last day: the day before it ends (a season ends at midnight UTC after its final night). */
export const showLastDay = (endsIso: string, locale = "en-US"): string => showDay(new Date(Date.parse(endsIso) - 86_400_000).toISOString(), locale);
