/**
 * The show kit's shots (docs/PRDs/styles-and-storylines.md, phase 3): six expressions and three moments per contestant
 * (lib/show-shots-shared.ts says which, and which face a line shows). Each is drawn free on Workers AI (lib/workers-ai.ts)
 * from the character's own portrait, the only reference picture the show uses, in their art style (lib/art-style.ts).
 *
 * - **Checked like every free picture:** the show's PG check with the explicit question (`unfiltered`: Workers AI has no
 *   checker of its own). A refused shot isn't drawn again from the same portrait. Neither is one that keeps failing.
 * - **Kept per portrait:** a shot belongs to the portrait and the style it was drawn from (portrait_key, style). Pages
 *   read only the shots of the portrait a character has now, so a new portrait or style never shows old faces. The
 *   batch draws the new set and clears the old.
 * - **When:** a batch in the hourly job from 20:00 UTC, taking what's left of the day's free budget and leaving
 *   SHOTS_RESERVE_NEURONS for people's own pictures (the PRD's risk note). An admin can draw one character's at any time
 *   (/api/admin/show-shots). Never a paid fallback: past the budget, it waits for tomorrow.
 * - **Who first:** the house cast, then whoever aired the most dates in the last two weeks.
 *
 * Served by /api/shots/<id>.webp (public, PG, never changes once ready), marked AI-generated like every drawn picture.
 */
import { artStyleFrom, isDrawnStyle, STYLE_WORDS, type ArtStyle } from "./art-style";
import { showStyleSql } from "./portrait-sql";
import { checkMedia, checkReady, isVerdict, samePerson } from "./adult/moderation";
import { offShowSql } from "./brought";
import type { Db } from "./db";
import { keptForSql, type KeptFile, type Opens } from "./kept-files";
import { dataColumn, keepBytes, readBytes } from "./object-store";
import { characterPortrait, HOUSE_PORTRAIT_IDS } from "./portraits";
import { EXPRESSIONS, MOMENTS, SHOTS, type Expression, type Shot } from "./show-shots-shared";
import { nextSeasonStart, seasonIdOf } from "./season-window";
import { resizedWebp } from "./thumbs";
import { drawWithWorkersAi, workersAiBudget, workersAiConfig } from "./workers-ai";

export const SHOT_MODEL = "workers-ai/flux-2-klein-4b";
/** The batch starts at this UTC hour: the day's free budget is people's first. */
export const SHOTS_FROM_HOUR = 20;
/** What a batch leaves of the day's budget: about fourteen pictures for people's own portraits and tiles. */
export const SHOTS_RESERVE_NEURONS = 1500;
/** What one shot costs, about (FLUX.2 klein is billed as at least 1024², plus the reference picture). */
export const SHOT_NEURONS = 110;
/** A shot that failed (not refused) is tried again this many times, at most. */
export const SHOT_ATTEMPTS = 3;
/**
 * The moments (lib/show-shots-shared.ts) are drawn as a new scene ("the same person as image 0" rather than an edit of the
 * portrait), so they can come back as somebody else: each is checked against the portrait before it's shown (2026-12-09:
 * Teo's rose shot on /watch was a woman in a red top). The expressions are edits of the portrait itself and keep its face.
 */
const isMoment = (shot: Shot): boolean => (MOMENTS as readonly Shot[]).includes(shot);
/** Ready moment shots drawn before the check, checked in one batch at most. */
const RECHECKS_PER_RUN = 30;
/** A shot "making" this long was lost with its request. */
const LOST_MS = 10 * 60 * 1000;

/** Each shot's frame: drawn at about a megapixel (the smallest Workers AI bills for), kept small. */
const FRAME: Record<Shot, { width: number; height: number; keep: number }> = {
  ...(Object.fromEntries(EXPRESSIONS.map((e) => [e, { width: 1024, height: 1024, keep: 512 }])) as Record<Expression, { width: number; height: number; keep: number }>),
  reveal: { width: 832, height: 1248, keep: 512 },
  rose: { width: 896, height: 1120, keep: 512 },
  confessional: { width: 896, height: 1120, keep: 512 },
  glam: { width: 832, height: 1248, keep: 640 },
};

/** How each expression looks: the pilot's words (2026-11-17), which held the face across all six. */
export const EXPRESSION_LOOKS: Record<Expression, string> = {
  smitten: "smitten: a soft dreamy smile, warm slightly dazed eyes, cheeks a little flushed",
  laughing: "laughing: a big open laugh, eyes crinkled",
  flustered: "flustered: blushing, eyes wide, an embarrassed half-smile",
  smug: "smug: a knowing smirk, one eyebrow raised, chin up",
  unimpressed: "unimpressed: a flat mouth, half-lidded eyes, one eyebrow lowered",
  heartbroken: "heartbroken: glassy eyes on the edge of tears, lips pressed together, brows drawn up",
};

/**
 * The adult cue every shot ends on. The drawn styles carry the full one (lib/art-style.ts: drawing drifts young). A
 * photograph keeps its own age from the portrait: "mature features" aged it instead (a 35-year-old's rose shot read
 * nearer sixty, 2026-11-17), and every shot still passes the age check.
 */
const ADULT_DRAWN = "A clearly grown adult with mature features and adult proportions, fully clothed.";
const ADULT_PHOTO = "A grown adult, as old as in image 0 and no older, fully clothed.";
const CLEAN = "No text, no logo, no watermark.";

/**
 * What every expression keeps from the portrait. A strong expression (smug, unimpressed, heartbroken) carved lines into
 * the face and aged it some twenty years (Nell, 35, read nearer 55; 2026-11-18); this sentence kept the face its own age.
 */
export const KEEP_AGE = "Keep their skin as smooth and their age exactly as in image 0: the expression adds no lines, wrinkles or creases.";

/** One shot's prompt, in their style: image 0 is their portrait. */
export function shotPrompt(shot: Shot, style: ArtStyle): string {
  const drawn = isDrawnStyle(style);
  const who = drawn ? "character" : "person";
  const { noun, short } = STYLE_WORDS[style];
  const same = `the same face, skin tone, hair, age and outfit`;
  const end = `${short} ${drawn ? ADULT_DRAWN : ADULT_PHOTO} ${CLEAN}`;
  if ((EXPRESSIONS as readonly string[]).includes(shot)) {
    return (
      `Edit image 0: the same ${who}, ${same}, the same background and the same ${drawn ? `${noun} style` : "photographic look"}. ` +
      `Change only the expression to ${EXPRESSION_LOOKS[shot as Expression]}. ${KEEP_AGE} Head and shoulders, centred for a square crop. ${end}`
    );
  }
  if (shot === "reveal") {
    return (
      `A full-length ${noun} of the same ${who} as image 0: ${same}. They step out through a parting red velvet curtain onto a glossy ` +
      `dating-show stage under warm spotlights, one hand raised in a confident wave, the whole figure in frame from head to shoes. ${end}`
    );
  }
  if (shot === "glam") {
    // The daily clips' opening picture (2026-12-11): reality-TV hot, always fully dressed, checked PG like every shot.
    return (
      `A three-quarter-length ${noun} of the same ${who} as image 0: the same face, skin tone, hair and age, now dressed to kill for ` +
      `a night out in a fitted, glamorous going-out outfit that suits them. They lean against a bar at a glittering villa party at ` +
      `night, string lights and a glowing pool behind them, one eyebrow raised, a confident, flirtatious, smouldering look straight ` +
      `into the camera. Fully clothed. ${end}`
    );
  }
  if (shot === "rose") {
    // A warm, soft spotlight: a hard one carved lines into the face and aged it.
    return (
      `A waist-up ${noun} of the same ${who} as image 0: ${same}. They hold out a single red rose toward the viewer with a nervous, ` +
      `hopeful smile, in a warm, soft spotlight on a dark stage. ${end}`
    );
  }
  return (
    `A waist-up ${noun} of the same ${who} as image 0: ${same}. They sit alone in a cosy reality-show confessional, in a plush ` +
    `armchair with warm lamps and a soft rose-coloured wall behind them, leaning toward the camera with a candid, ` +
    `conspiratorial look, as if telling a secret. ${end}`
  );
}

/**
 * A steady seed per portrait, shot and take, so drawing again draws the same picture. An admin's redo of one shot that
 * drifted from their face is the next take (app/api/admin/show-shots), so it's drawn from another seed.
 */
export function shotSeed(portraitKey: string, shot: Shot, take = 0): number {
  let h = 2166136261 >>> 0;
  for (const ch of take ? `${portraitKey}:${shot}:${take}` : `${portraitKey}:${shot}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Reading them for a page lives apart, so the pages don't load the checker or the image code.
export { shotsFor, shotsJsonSql, shotUrl, shotUrlsOf } from "./show-shots-sql";

/** The portrait a character's shots come from: their newest approved PG portrait, else a house character's file. */
export async function shotSource(db: Db, characterId: string, baseUrl: string): Promise<{ portraitKey: string; url: string; style: ArtStyle } | null> {
  const { rows } = await db.query<{ asset_id: string | null; asset_url: string | null; style: string }>(
    `select a.id as asset_id, a.url as asset_url, ${showStyleSql("c")} as style
       from characters c
       left join lateral (
         select id, url from character_assets
          where character_id = c.id and kind = 'portrait' and review_status = 'approved' and content_rating = 'pg' and url is not null
          order by created_at desc limit 1
       ) a on true
      where c.id = $1`,
    [characterId],
  );
  const r = rows[0];
  if (!r) return null;
  const style = artStyleFrom(r.style);
  if (r.asset_id && r.asset_url) return { portraitKey: r.asset_id, url: new URL(r.asset_url.startsWith("/") ? r.asset_url : `/api/assets/${r.asset_id}`, baseUrl).toString(), style };
  const house = characterPortrait(characterId);
  return house ? { portraitKey: `static:${house}`, url: new URL(house, baseUrl).toString(), style } : null;
}

/** A ready shot's file, for whoever `opens` lets have it: the show's own jobs read any. */
export async function shotFile(db: Db, id: string, opens: Opens = () => true): Promise<KeptFile | null> {
  const { rows } = await db.query<{ mime: string; data: Buffer | null; object_key: string | null; kept_for: string | null }>(
    `select mime, ${dataColumn()}, object_key, ${keptForSql("show_shots.character_id")} as kept_for from show_shots where id = $1 and status = 'ready'`,
    [id],
  );
  const r = rows[0];
  if (!r || !opens(r.kept_for)) return null;
  const bytes = await readBytes(r);
  return bytes ? { bytes, mime: r.mime || "image/webp", kept_for: r.kept_for } : null;
}

type Row = { id: string; shot: Shot; status: "making" | "ready" | "refused" | "failed"; attempts: number; take: number; updated_at: Date | string; same_checked?: boolean };

/** Why a shot was thrown away: it showed somebody other than its portrait. */
export const NOT_THEM = "not the same person as their portrait";

export type ShotsRun = {
  drawn: number;
  refused: number;
  failed: number;
  characters: number;
  /** Moment shots drawn before the check, checked against the portrait this run, and those that weren't them. */
  rechecked: number;
  not_them: number;
  /** Why it stopped: done, off (no Worker), hour (before SHOTS_FROM_HOUR), budget, or no_checker. */
  stopped: "done" | "off" | "hour" | "budget" | "no_checker";
};

type RunOpts = {
  /** At most this many shots drawn. */
  max?: number;
  /** Only this character's (an admin's ask): any hour, as long as the budget lasts. */
  characterId?: string;
  baseUrl?: string;
  now?: Date;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
};

/**
 * Who a lead season puts on screen, this month's and next month's: the lead (the stored cast's, else the
 * admin's pick), the stored suitors, and the top six of casting's board for the next one. The show kit's batch draws these
 * first after the house cast, so the rose card and the poster have their shots before the season.
 */
async function leadSeasonCastIds(db: Db, now: Date = new Date()): Promise<string[]> {
  const thisSeason = seasonIdOf(now);
  const nextSeason = seasonIdOf(nextSeasonStart(now));
  const { rows } = await db.query<{ id: string }>(
    `select character_id as id from (
       select s.character_id, 0 as rank, s.slot as ord from season_casts s where s.season_id = any($1::text[]) and s.source in ('lead', 'suitor') and s.withdrawn_at is null
       union all
       select l.character_id, 0, -1 from season_leads l where l.season_id = any($1::text[])
       union all
       select * from (
         select a.character_id, 1 as rank, -(select count(*) from audition_votes v where v.season_id = a.season_id and v.character_id = a.character_id)::int as ord
           from cast_auditions a where a.season_id = $2 and a.status in ('open', 'approved')
          order by 3, a.created_at limit 6
       ) top
     ) x
     order by rank, ord
     limit 24`,
    [[thisSeason, nextSeason], nextSeason],
  );
  return [...new Set(rows.map((r) => r.id))];
}

/** Who gets shots first: the house cast, then a lead season's cast (this month's and next's), then whoever aired the most
 * dates in the last two weeks (with a portrait). */
async function queue(db: Db, limit: number, now: Date): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `select c.id
       from characters c
       join episodes e on (e.character_a = c.id or e.character_b = c.id)
      where e.status = 'ready' and e.created_at > now() - interval '14 days' and not ${offShowSql("c")}
        and exists (select 1 from character_assets a where a.character_id = c.id and a.kind = 'portrait' and a.review_status = 'approved' and a.content_rating = 'pg' and a.url is not null)
      group by c.id
      order by count(*) desc, c.id
      limit $1`,
    [limit],
  );
  const season = await leadSeasonCastIds(db, now).catch(() => [] as string[]);
  return [...new Set([...HOUSE_PORTRAIT_IDS, ...season, ...rows.map((r) => r.id)])];
}

/**
 * Draws the shots that are missing, free, a character at a time. Stops at `max`, at the reserve of the day's budget, or
 * when the Worker says the budget's spent. Never throws for one bad shot: it's marked and the batch goes on.
 */
export async function drawShowShots(db: Db, opts: RunOpts = {}): Promise<ShotsRun> {
  const run: ShotsRun = { drawn: 0, refused: 0, failed: 0, characters: 0, rechecked: 0, not_them: 0, stopped: "done" };
  const env = opts.env ?? process.env;
  const now = opts.now ?? new Date();
  const max = opts.max ?? 12;
  const doFetch = opts.fetchImpl ?? fetch;
  if (!workersAiConfig(env)) return { ...run, stopped: "off" };
  if (!opts.characterId && now.getUTCHours() < SHOTS_FROM_HOUR) return { ...run, stopped: "hour" };
  if (!(await checkReady(db, { pg: true }))) return { ...run, stopped: "no_checker" };
  const baseUrl = opts.baseUrl ?? env.SITE_URL ?? "https://botchelor.com";

  const roomFor = async (): Promise<boolean> => {
    if (opts.characterId) return true;
    const b = await workersAiBudget({ env, fetchImpl: doFetch });
    return Boolean(b && b.left - SHOT_NEURONS >= SHOTS_RESERVE_NEURONS);
  };

  const ids = opts.characterId ? [opts.characterId] : await queue(db, 40, now);
  let checkerDown = false;
  for (const characterId of ids) {
    if (run.drawn + run.refused + run.failed >= max) break;
    const source = await shotSource(db, characterId, baseUrl);
    if (!source) continue;
    // A new portrait or style: the old shots go, and the new ones are drawn.
    await db.query(`delete from show_shots where character_id = $1 and (portrait_key <> $2 or style <> $3)`, [characterId, source.portraitKey, source.style]);
    const { rows } = await db.query<Row>(`select id, shot, status, attempts, take, updated_at, same_checked from show_shots where character_id = $1`, [characterId]);
    const had = new Map(rows.map((r) => [r.shot, r]));
    const unchecked = rows.filter((r) => r.status === "ready" && !r.same_checked && isMoment(r.shot)).sort((a, b) => (MOMENTS as readonly Shot[]).indexOf(a.shot) - (MOMENTS as readonly Shot[]).indexOf(b.shot));
    const due = (): Shot[] =>
      SHOTS.filter((shot) => {
        const r = had.get(shot);
        if (!r) return true;
        if (r.status === "making") return now.getTime() - new Date(r.updated_at).getTime() > LOST_MS;
        return r.status === "failed" && r.attempts < SHOT_ATTEMPTS;
      });
    if (!due().length && !(unchecked.length && !checkerDown && run.rechecked < RECHECKS_PER_RUN)) continue;

    let portrait: Buffer;
    let portraitMime: string;
    try {
      const res = await doFetch(source.url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) continue;
      portrait = Buffer.from(await res.arrayBuffer());
      portraitMime = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/webp";
    } catch {
      continue;
    }
    const reference = { base64: portrait.toString("base64"), mime: portraitMime };

    // A moment shot drawn before the check: shown only while it's still them. One that isn't is drawn again as its next
    // take (another seed) under a new address, as an admin's redo does, and the page shows the portrait meanwhile.
    for (const r of unchecked) {
      if (checkerDown || run.rechecked >= RECHECKS_PER_RUN) break;
      const file = await shotFile(db, r.id);
      if (!file) continue;
      const same = await samePerson(db, reference, { base64: file.bytes.toString("base64"), mime: file.mime });
      if (same === null) {
        // The vision model couldn't answer: the rest wait for a run where it can, without fetching more portraits.
        checkerDown = true;
        break;
      }
      run.rechecked += 1;
      if (same) {
        await db.query(`update show_shots set same_checked = true where id = $1`, [r.id]);
        continue;
      }
      const id = crypto.randomUUID();
      await db.query(
        `update show_shots set id = $2, status = 'failed', attempts = 0, take = take + 1, error = $3, same_checked = false, updated_at = now() where id = $1`,
        [r.id, id, NOT_THEM],
      );
      had.set(r.shot, { ...r, id, status: "failed", attempts: 0, take: r.take + 1 });
      run.not_them += 1;
    }
    const todo = due();
    if (!todo.length) continue;
    run.characters += 1;

    for (const shot of todo) {
      if (run.drawn + run.refused + run.failed >= max) break;
      if (!(await roomFor())) return { ...run, stopped: "budget" };
      const id = had.get(shot)?.id ?? crypto.randomUUID();
      await db.query(
        `insert into show_shots (id, character_id, portrait_key, style, shot, status, model, attempts)
         values ($1, $2, $3, $4, $5, 'making', $6, 1)
         on conflict (id) do update set status = 'making', error = null, attempts = show_shots.attempts + 1, updated_at = now()`,
        [id, characterId, source.portraitKey, source.style, shot, SHOT_MODEL],
      );
      const frame = FRAME[shot];
      const drawn = await drawWithWorkersAi(
        { prompt: shotPrompt(shot, source.style), width: frame.width, height: frame.height, refs: [portrait], seed: shotSeed(source.portraitKey, shot, had.get(shot)?.take ?? 0) },
        { env, fetchImpl: doFetch },
      );
      if (!drawn.ok) {
        if (drawn.reason === "budget") {
          await db.query(`update show_shots set status = 'failed', error = $2, attempts = greatest(attempts - 1, 0), updated_at = now() where id = $1`, [id, drawn.detail.slice(0, 300)]);
          return { ...run, stopped: "budget" };
        }
        await db.query(`update show_shots set status = 'failed', error = $2, updated_at = now() where id = $1`, [id, drawn.detail.slice(0, 300)]);
        run.failed += 1;
        continue;
      }
      const v = await checkMedia(db, { base64: drawn.base64, mime: drawn.mime }, "pg_image", { unfiltered: true });
      if (!v.ok) {
        // No verdict (a checker down) is a reason to try again, not a refusal.
        const unchecked = !isVerdict(v);
        await db.query(`update show_shots set status = $2, error = $3, updated_at = now() where id = $1`, [id, unchecked ? "failed" : "refused", v.reason.slice(0, 300)]);
        if (unchecked) run.failed += 1;
        else run.refused += 1;
        continue;
      }
      // A new scene can come back as somebody else: checked against the portrait, and drawn again from the next seed if so.
      const same = isMoment(shot) ? await samePerson(db, reference, { base64: drawn.base64, mime: drawn.mime }) : null;
      if (same === false) {
        await db.query(`update show_shots set status = 'failed', error = $2, take = take + 1, updated_at = now() where id = $1`, [id, NOT_THEM]);
        run.failed += 1;
        run.not_them += 1;
        continue;
      }
      const small = await resizedWebp(drawn.bytes, frame.keep);
      if (!small) {
        await db.query(`update show_shots set status = 'failed', error = 'the picture could not be resized', updated_at = now() where id = $1`, [id]);
        run.failed += 1;
        continue;
      }
      const kept = await keepBytes("looks", id, small, "image/webp");
      await db.query(
        `update show_shots set status = 'ready', error = null, mime = 'image/webp', data = $2, object_key = $3, same_checked = $4, updated_at = now() where id = $1`,
        [id, kept.data, kept.object_key, same === true],
      );
      run.drawn += 1;
    }
  }
  return run;
}
