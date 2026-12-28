/**
 * The rose ceremony on film (Dave, 2026-12-08: "Yes on show extras"). Once a Sunday's ceremony is held, the hourly job
 * makes its pictures and a few lines said to camera, for the week's episode (lib/season-episode.ts):
 *
 *  - **Scenes** (free, Workers AI, the show's PG check): the lead with the roses, the last two faces waiting, the last
 *    rose handed over, and each one who went home in the back of the limo.
 *  - **Clips** (paid, lib/date-film.ts talkingTake, about 12¢ each): the limo goodbyes first, then the lead's lines. Each
 *    is held against the ceremony Sunday's own ceiling (ceremonyFilmUsd, $1 for everything filmed that day) and the
 *    month's, which doesn't move. The ceremony is at 23:20 UTC, so a take made after midnight still counts to its Sunday.
 *
 * Nothing is decided here: who and what come from the held row (lib/ceremony-night.ts revealSteps). A file is served only
 * while everyone in it is public (ceremonyFilmFile). CEREMONY_FILM=0 turns it off; CEREMONY_FILM_USD=0 keeps the pictures.
 */
import { adultKeys } from "./adult/settings";
import { checkMedia, checkReady, isVerdict } from "./adult/moderation";
import { isDrawnStyle, STYLE_WORDS } from "./art-style";
import { loadCharacter, type Character } from "./character";
import { revealSteps, type RevealInput, type RevealStep } from "./ceremony-night";
import { auraVoiceFor } from "./companion-live";
import { bytesAt, ceremonyFilmUsd, dateFilmOn, holdFilmBudget, maybeBilled, FILM_ATTEMPTS, settleFilmBudget, takeHoldUsd, talkingTake } from "./date-film";
import { filmLines } from "./date-film-shared";
import type { Db } from "./db";
import { seedFrom } from "./engine";
import { shortName } from "./names";
import { keepBytes, readBytes } from "./object-store";
import { checkShowText } from "./safety";
import { heldNights, type HeldNight } from "./season-nights";
import { shotSource } from "./show-shots";
import { showSetPath } from "./show-sets";
import { pgSubject } from "./studio/pg";
import { resizedWebp } from "./thumbs";
import { drawWithWorkersAi, workersAiBudget, workersAiConfig } from "./workers-ai";

type Env = Record<string, string | undefined>;

/** A held ceremony is filmed for this long after it; a scene leaves this much of the day's free pictures for people's own. */
const FILM_HOURS = 36;
const SCENE_NEURONS = 180;
const RESERVE_NEURONS = 1000;
const LOST_S = 15 * 60;

export const ceremonyFilmOn = (env: Env = process.env): boolean => dateFilmOn(env) && env.CEREMONY_FILM?.trim() !== "0";

export type CeremonyShot = { slot: string; who: string[]; kind: "open" | "last_two" | "rose" | "limo" };
export type CeremonyClip = { slot: string; who: string; still: string; line: string };

/** The pictures and the lines to camera a held ceremony gets, the most wanted first (pure). */
export function ceremonyShotList(lead: { id: string; name: string }, night: RevealInput): { scenes: CeremonyShot[]; clips: CeremonyClip[] } {
  const steps = revealSteps(night);
  const of = <K extends RevealStep["kind"]>(kind: K) => steps.filter((s): s is Extract<RevealStep, { kind: K }> => s.kind === kind);
  const limos = of("limo");
  const two = of("last_rose")[0]?.faces ?? [];
  const last = of("goes_to")[0]?.face;
  // Only to somebody who's still there to be asked by name.
  const given = last?.id ? last : null;
  // In hand: the saved one and the date rose already have theirs.
  const roses = night.finale ? 1 : night.kept.filter((f) => f.id !== night.saved?.id && f.id !== night.date_rose?.id).length;
  const scenes: CeremonyShot[] = [
    { slot: "open", who: [lead.id], kind: "open" },
    ...limos.map((l) => ({ slot: `limo:${l.face.id}`, who: [l.face.id], kind: "limo" as const })),
    ...(two.length === 2 ? [{ slot: "last_two", who: two.map((f) => f.id), kind: "last_two" as const }] : []),
    ...(given ? [{ slot: "rose", who: [lead.id, given.id], kind: "rose" as const }] : []),
  ];
  const clips: CeremonyClip[] = [
    ...limos.map((l) => ({ slot: `limo:${l.face.id}`, who: l.face.id, still: `limo:${l.face.id}`, line: l.lines.join(" ") })),
    ...(given ? [{ slot: "rose", who: lead.id, still: "open", line: `This is the ${night.finale ? "final rose" : "last rose of the night"}. ${shortName(given.name)}, will you accept it?` }] : []),
    ...(roses < 1 ? [] : [{ slot: "open", who: lead.id, still: "open", line: roses === 1 ? "I'm holding one rose tonight. I wish I had more of them." : `I'm holding ${roses} roses tonight. I wish I had more of them.` }]),
  ];
  return { scenes, clips };
}

/** One scene's prompt: the people first (image 0, image 1), then the stage when the scene is on it (pure). */
export function ceremonyPrompt(kind: CeremonyShot["kind"], people: readonly Character[]): string {
  const subject = (i: number) => {
    const s = pgSubject(people[i]);
    return `the ${s.noun} from image ${i}${s.look ? ` (${s.look})` : ""}`;
  };
  const style = pgSubject(people[0]).style ?? "realistic";
  const { noun, short } = STYLE_WORDS[style];
  const drawn = isDrawnStyle(style);
  const what = {
    open: () => `${subject(0)} standing alone on the dating-show stage in image 1 beside a small table of red roses, waist up, looking into the camera, solemn`,
    last_two: () => `${subject(0)} and ${subject(1)} standing side by side on the dating-show stage in image 2, waist up, nervous, waiting to hear a name`,
    rose: () => `${subject(0)} holding out one red rose to ${subject(1)} on the dating-show stage in image 2, both waist up, both faces showing`,
    limo: () => `${subject(0)} alone in the back seat of a limousine at night, city lights through the window behind, waist up, facing the camera, sad but composed`,
  }[kind]();
  return `${drawn ? `A ${noun}` : "A photograph"}: ${what}. Keep every face, the hair and the age exactly as in their pictures${drawn ? ", in the same drawn style" : ""}. Elegant evening clothes. Nobody else in the picture. ${short} Clearly grown adults, fully clothed. No text, no captions, no logo, no watermark, no border.`;
}

const TALKING = "A person talks straight to the camera on a reality show: lips moving with the words, small natural head movements, blinking. The camera is locked off. The place, the clothes and the face stay exactly as in the picture. No on-screen text.";

async function claim(db: Db, n: HeldNight, kind: "scene" | "clip", slot: string, who: string[], line: string | null): Promise<{ id: string; attempts: number } | null> {
  const { rows } = await db.query<{ id: string; attempts: number }>(
    `insert into ceremony_film (id, season_id, held_on, kind, slot, status, who, line, attempts) values ($1, $2, $3, $4, $5, 'making', $6::jsonb, $7, 1)
     on conflict (held_on, kind, slot) do update set status = 'making', error = null, attempts = ceremony_film.attempts + 1, updated_at = now()
      where (ceremony_film.status = 'failed' or (ceremony_film.status = 'making' and ceremony_film.updated_at < now() - make_interval(secs => $8::int)))
        and ceremony_film.attempts < $9::int
     returning id, attempts`,
    [crypto.randomUUID(), n.season_id, n.held_on, kind, slot, JSON.stringify(who), line, LOST_S, FILM_ATTEMPTS],
  );
  return rows[0] ?? null;
}

const fail = (db: Db, id: string, status: "failed" | "refused", error: string) => db.query(`update ceremony_film set status = $2, error = $3, updated_at = now() where id = $1`, [id, status, error.slice(0, 300)]);
const keep = async (db: Db, id: string, bytes: Buffer, mime: string, seconds: number | null, usd: number) => {
  const kept = await keepBytes("clips", `ceremony-${id}`, bytes, mime);
  await db.query(`update ceremony_film set status = 'ready', error = null, mime = $2, data = $3, object_key = $4, seconds = $5, cost_usd = $6, updated_at = now() where id = $1`, [id, mime, kept.data, kept.object_key, seconds, usd]);
};

export type CeremonyFilmRun = { held_on: string; scenes: number; clips: number; failed: number; spent_usd: number; note: string | null };
type Opts = { env?: Env; now?: Date; baseUrl?: string; fetchImpl?: typeof fetch };

/** The hourly step: what the last held ceremony is still missing. Null when none was held lately, or it's off. */
export async function filmCeremonyDue(db: Db, o: Opts = {}): Promise<CeremonyFilmRun | null> {
  const env = o.env ?? process.env;
  const now = o.now ?? new Date();
  if (!ceremonyFilmOn(env)) return null;
  const last = (
    await db.query<{ season_id: string; week: number }>(`select season_id, week from ceremonies where held_at > $1 and held_at <= $2 and lines is not null order by held_at desc limit 1`, [
      new Date(now.getTime() - FILM_HOURS * 3_600_000).toISOString(),
      now.toISOString(),
    ])
  ).rows[0];
  const night = last ? (await heldNights(db, last.season_id)).find((n) => n.week === last.week) : null;
  return night ? filmCeremony(db, night, { ...o, env, now }) : null;
}

export async function filmCeremony(db: Db, night: HeldNight, o: Opts & { env: Env }): Promise<CeremonyFilmRun> {
  const { env } = o;
  const doFetch = o.fetchImpl ?? fetch;
  const base = o.baseUrl ?? env.SITE_URL ?? "https://botchelor.com";
  const run: CeremonyFilmRun = { held_on: night.held_on, scenes: 0, clips: 0, failed: 0, spent_usd: 0, note: null };
  const list = ceremonyShotList(night.lead, night.reveal);
  // Public characters only: someone taken private since the ceremony is left out of its film.
  const people = new Map<string, Character>();
  for (const id of new Set(list.scenes.flatMap((s) => s.who))) {
    const c = night.hidden.has(id) ? null : await loadCharacter(db, id);
    if (c) people.set(id, c);
  }

  const drawable = Boolean(workersAiConfig(env)) && (await checkReady(db, { pg: true }));
  if (!drawable) run.note = "the free pictures aren't set up";
  else {
    const stage = await bytesAt(new URL(showSetPath("stage"), base).toString(), doFetch);
    const faces = new Map<string, Buffer>();
    for (const id of people.keys()) {
      const src = await shotSource(db, id, base);
      const face = src ? await bytesAt(src.url, doFetch) : null;
      if (face) faces.set(id, face);
    }
    for (const s of list.scenes) {
      const cast = s.who.flatMap((id) => people.get(id) ?? []);
      const refs = s.who.flatMap((id) => faces.get(id) ?? []);
      if (cast.length < s.who.length || refs.length < s.who.length || (s.kind !== "limo" && !stage)) continue;
      const budget = await workersAiBudget({ env, fetchImpl: doFetch });
      if (!budget || budget.left - SCENE_NEURONS < RESERVE_NEURONS) {
        run.note = "the day's free pictures are nearly used up";
        break;
      }
      const row = await claim(db, night, "scene", s.slot, s.who, null);
      if (!row) continue;
      const drawn = await drawWithWorkersAi(
        { prompt: ceremonyPrompt(s.kind, cast), width: 896, height: 1120, refs: s.kind === "limo" || !stage ? refs : [...refs, stage], seed: seedFrom("ceremony-film", night.held_on, s.slot, String(row.attempts)) },
        { env, fetchImpl: doFetch },
      );
      const verdict = drawn.ok ? await checkMedia(db, { base64: drawn.base64, mime: drawn.mime }, "pg_image", { unfiltered: true }) : null;
      const small = drawn.ok && verdict?.ok ? await resizedWebp(drawn.bytes, 896) : null;
      if (small) {
        await keep(db, row.id, small, "image/webp", null, 0);
        run.scenes += 1;
      } else {
        const refused = verdict && !verdict.ok && isVerdict(verdict);
        await fail(db, row.id, refused ? "refused" : "failed", !drawn.ok ? drawn.detail : verdict && !verdict.ok ? verdict.reason : "the picture could not be resized");
        run.failed += 1;
      }
    }
  }

  const cap = ceremonyFilmUsd(env);
  const token = cap > 0 ? ((await adultKeys(db, env))?.replicate ?? null) : null;
  if (!token || !env.DEEPGRAM_API_KEY?.trim()) return { ...run, note: run.note ?? (cap > 0 ? "no talking model or voice key" : "no paid clips (the ceiling is 0)") };
  for (const c of list.clips) {
    const who = people.get(c.who);
    const cuts = filmLines(c.line).filter((cut) => checkShowText({ line: cut }).ok);
    // The scene it's said in: drawn, checked and ready.
    const still = (await db.query<{ data: Buffer | null; object_key: string | null }>(`select data, object_key from ceremony_film where held_on = $1 and kind = 'scene' and slot = $2 and status = 'ready'`, [night.held_on, c.still])).rows[0];
    const bytes = still ? await readBytes(still) : null;
    if (!who || !cuts.length || !bytes) continue;
    const row = await claim(db, night, "clip", c.slot, [c.who], cuts[0]);
    if (!row) continue;
    // Counted to the ceremony's own Sunday, whichever side of midnight it's made on.
    const hold = await holdFilmBudget(db, takeHoldUsd(cuts), new Date(`${night.held_on}T12:00:00Z`), env, { dayCap: cap });
    if (!hold) {
      await db.query(`delete from ceremony_film where id = $1`, [row.id]);
      run.note = "the ceremony's or the month's film budget is spent";
      break;
    }
    let spent = 0;
    try {
      const take = await talkingTake(bytes, cuts, auraVoiceFor(who), token, env, (usd) => (spent += usd), TALKING);
      await db.query(`update ceremony_film set line = $2 where id = $1`, [row.id, take.words]);
      await keep(db, row.id, take.file.bytes, "video/mp4", take.seconds, spent);
      await settleFilmBudget(db, hold, spent);
      run.clips += 1;
    } catch (err) {
      const why = err instanceof Error ? err.message : "the clip couldn't be made";
      await fail(db, row.id, "failed", why);
      if (maybeBilled(why)) spent = hold.held;
      else await settleFilmBudget(db, hold, spent);
      run.failed += 1;
      run.note = why.slice(0, 200);
    }
    run.spent_usd += spent;
  }
  return run;
}
