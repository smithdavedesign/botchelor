/**
 * An aired date bought as a film (docs/next-moves/prds/episodes-and-paid-extras/01-b1-buy-the-episode.md; David,
 * 2026-12-31: "start on buying an episode, $3 is good"): the date as a vertical film of about a minute with their voices,
 * made after somebody buys it, to watch, download and share.
 *
 * - **Who owns one** is a paid order with the date's id (lib/payments.ts, orders.episode_id): nothing else records it, so a
 *   visitor's purchase, a sign-in that brings it along, a refund and a dispute work as they do for a pack.
 * - **What can be bought:** a date that has aired, that anyone may see, whose story holds, and whose two characters are
 *   each the show's own (a house character, or one the show's own accounts made) or the buyer's own. The terms let the
 *   show play and promote what other people make here; they don't say it may sell it, so everybody else's characters
 *   wait for the creators' share.
 * - **Who makes it:** the owner's Mac (scripts/clips/bought-films.mjs, every ten minutes), which asks for the next one
 *   (claimNext), cuts it the way the daily clip is cut and sends it back (saveFilm). One film a date, whoever buys it: the
 *   second buyer has it at once. A paid film that isn't made in LATE_HOURS is told to the house (tellLateFilms).
 * - **Who can open it:** somebody who paid for it, for as long as the date isn't hidden by reports; and anyone with its
 *   share link, while the date is public.
 * - **On sale** only while its Payment Link is set (STRIPE_LINK_EPISODE_FILM), never on After Dark's host. With no link the
 *   button isn't there, and what was bought stays.
 */
import { randomUUID } from "node:crypto";
import { afterDarkOnly } from "./after-dark-host";
import { EPISODE_FILM } from "./catalog";
import type { Db } from "./db";
import { STILL_PUBLIC } from "./home-clip";
import { notifyAll } from "./notifications";
import { keepBytes, readBytes } from "./object-store";
import { loadHouseIds } from "./our-traffic";
import { alertPayment } from "./payment-alerts";
import { createPendingOrder } from "./payments";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import { siteUrl } from "./site";
import { featurableSql } from "./story-check-gate";
import { paymentLinkFromEnv } from "./stripe";

type Env = Record<string, string | undefined>;

/** The fewest lines a date needs to make a film worth paying for (the daily clip asks the same). */
export const FILM_MIN_LINES = 8;
/** The most a film may weigh (a minute at 1080×1920 is 10 to 18 MB) and run, and its poster. */
export const FILM_MAX_BYTES = 45_000_000;
export const FILM_MAX_SECONDS = 180;
export const FILM_POSTER_MAX_BYTES = 600_000;
/** How long the Mac has to make one before another try may start, and how much longer each failed try waits. */
const LEASE_MINUTES = 40;
const RETRY_MINUTES = 20;
/** Past this many tries a film waits for a person: each try costs about a cent of voices. */
export const FILM_TRIES = 12;
/** The page promises a day. The house hears at half of it, while there's time to put it right. */
export const LATE_HOURS = 12;

export const filmsOnSale = (env: Env = process.env): boolean => !afterDarkOnly(env) && paymentLinkFromEnv(env, EPISODE_FILM.sku) !== null;

const FROM_DATE = `join characters a on a.id = e.character_a
         join characters b on b.id = e.character_b`;
const PAID = (episode: string) => `o.episode_id = ${episode} and o.kind = 'episode_film' and o.status = 'paid'`;

/** What a date's page needs: whether this reader has its film already, and whether they can buy it. */
export type FilmOffer = { owned: boolean; ready: boolean; for_sale: boolean };

export async function filmOffer(db: Db, episodeId: string, userId: string | null, env: Env = process.env): Promise<FilmOffer> {
  const ours = (x: string) => `(${x}.is_house or ${x}.owner_id = any($4::text[]) or ${x}.owner_id = $3)`;
  const row = (
    await db.query<{ sellable: boolean; owned: boolean; ready: boolean }>(
      `select (${STILL_PUBLIC} and ${featurableSql("e")} and jsonb_array_length(e.transcript) >= $5::int and ${ours("a")} and ${ours("b")}) is true as sellable,
              exists (select 1 from orders o where ${PAID("e.id")} and o.user_id = $3) as owned,
              exists (select 1 from episode_films f where f.episode_id = e.id and f.made_at is not null) as ready
         from episodes e
         ${FROM_DATE}
        where e.id = $2`,
      [REPORT_HIDE_THRESHOLD, episodeId, userId ?? "", await loadHouseIds(db), FILM_MIN_LINES],
    )
  ).rows[0];

  return { owned: row?.owned === true, ready: row?.ready === true, for_sale: row?.sellable === true && !row.owned && filmsOnSale(env) };
}

/**
 * The order a Buy starts: the one this person started before and didn't pay, else a new one. The same order twice means a
 * second payment on Stripe's page is seen as one (lib/payments.ts `paid_twice`) and refunded.
 */
export async function filmOrder(db: Db, userId: string, episodeId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `select id from orders where user_id = $1 and episode_id = $2 and kind = 'episode_film' and status = 'pending' order by created_at desc limit 1`,
    [userId, episodeId],
  );

  return rows[0]?.id ?? createPendingOrder(db, userId, EPISODE_FILM, episodeId);
}

/** `late`: past the day the page promised. `gone`: it was never made, and the date can't be made into one any more. */
export type FilmState = "ready" | "making" | "late" | "gone";
export type BoughtFilm = {
  episode_id: string;
  /** Null once the date itself is gone. */
  names: [string, string] | null;
  title: string | null;
  state: FilmState;
  film: FilmFiles | null;
};
export type FilmFiles = { id: string; seconds: number; src: string; poster_src: string; download_src: string; share_path: string };

const filesOf = (id: string, seconds: string | number): FilmFiles => ({
  id,
  seconds: Number(seconds),
  src: `/api/films/${id}/film.mp4`,
  poster_src: `/api/films/${id}/poster.jpg`,
  download_src: `/api/films/${id}/film.mp4?download=1`,
  share_path: `/films/${id}`,
});

/** Every film somebody has paid for, the newest first. */
export async function filmsOf(db: Db, userId: string | null): Promise<BoughtFilm[]> {
  if (!userId) return [];

  const { rows } = await db.query<{ episode_id: string; a_name: string | null; b_name: string | null; title: string | null; id: string | null; seconds: string | null; open: boolean; makeable: boolean; late: boolean }>(
    `select p.episode_id, a.name as a_name, b.name as b_name, e.title, f.id, f.seconds,
            (select count(*) from reports r where r.episode_id = e.id) < $1::int as open,
            (${STILL_PUBLIC}) is true as makeable,
            p.paid_at < now() - interval '24 hours' as late
       from (select o.episode_id, min(o.paid_at) as paid_at from orders o
              where o.user_id = $2 and o.kind = 'episode_film' and o.status = 'paid' and o.episode_id is not null group by o.episode_id) p
       left join episodes e on e.id = p.episode_id
       left join characters a on a.id = e.character_a
       left join characters b on b.id = e.character_b
       left join episode_films f on f.episode_id = p.episode_id and f.made_at is not null
      order by p.paid_at desc`,
    [REPORT_HIDE_THRESHOLD, userId],
  );

  return rows.map((r) => {
    const film = r.id && r.seconds && r.open ? filesOf(r.id, r.seconds) : null;

    return {
      episode_id: r.episode_id,
      names: r.a_name && r.b_name ? [r.a_name, r.b_name] : null,
      title: r.title,
      state: film ? "ready" : !r.makeable ? "gone" : r.late ? "late" : "making",
      film,
    };
  });
}

/** A film behind its share link, while its date is public and somebody's purchase of it stands. */
export async function sharedFilm(db: Db, id: string): Promise<(FilmFiles & { episode_id: string; names: [string, string]; title: string | null }) | null> {
  const row = (
    await db.query<{ id: string; seconds: string; episode_id: string; a_name: string; b_name: string; title: string | null }>(
      `select f.id, f.seconds, f.episode_id, a.name as a_name, b.name as b_name, e.title
         from episode_films f
         join episodes e on e.id = f.episode_id
         ${FROM_DATE}
        where f.id = $2 and f.made_at is not null and ${STILL_PUBLIC} and exists (select 1 from orders o where ${PAID("e.id")})`,
      [REPORT_HIDE_THRESHOLD, id],
    )
  ).rows[0];

  return row ? { ...filesOf(row.id, row.seconds), episode_id: row.episode_id, names: [row.a_name, row.b_name], title: row.title } : null;
}

export type FilmFile = { key: string | null; bytes: Buffer | null; mime: "video/mp4" | "image/jpeg"; name: string; owned: boolean };

/** One of a film's files for `userId`, or null when they may not have it (this file's header says who may). */
export async function filmFile(db: Db, id: string, which: "film" | "poster", userId: string | null): Promise<FilmFile | null> {
  const row = (
    await db.query<{ object_key: string | null; data: Buffer | Uint8Array | null; a_name: string; b_name: string; owned: boolean }>(
      `select x.* from (
         select f.${which}_key as object_key, f.${which}_data as data, a.name as a_name, b.name as b_name,
                exists (select 1 from orders o where ${PAID("e.id")} and o.user_id = $3) as owned,
                exists (select 1 from orders o where ${PAID("e.id")}) and (${STILL_PUBLIC}) is true as shared,
                (select count(*) from reports r where r.episode_id = e.id) < $1::int as open
           from episode_films f
           join episodes e on e.id = f.episode_id
           ${FROM_DATE}
          where f.id = $2 and f.made_at is not null) x
        where x.shared or (x.owned and x.open)`,
      [REPORT_HIDE_THRESHOLD, id, userId ?? ""],
    )
  ).rows[0];

  if (!row) return null;

  const file = { mime: which === "film" ? ("video/mp4" as const) : ("image/jpeg" as const), name: fileName(row.a_name, row.b_name), owned: row.owned };

  if (row.object_key) return { ...file, key: row.object_key, bytes: null };

  const bytes = await readBytes(row);

  return bytes ? { ...file, key: null, bytes } : null;
}

/** The name a download is saved under: "botchelor-teo-and-mara.mp4". Letters a file name can't be sure of are left out. */
export function fileName(a: string, b: string): string {
  const plain = (s: string) => s.normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 40);

  return `${["botchelor", [plain(a), plain(b)].filter(Boolean).join("-and-")].filter(Boolean).join("-")}.mp4`;
}

/**
 * The next film to make, held for LEASE_MINUTES, or null: a paid order whose date has no film yet, the longest-waiting
 * first. Only a date that is still public: the Mac reads it as anyone does.
 */
export async function claimNext(db: Db): Promise<{ id: string; episode_id: string; attempt: number } | null> {
  const { rows: waiting } = await db.query<{ episode_id: string }>(
    `select distinct o.episode_id from orders o join episodes e on e.id = o.episode_id
      where o.kind = 'episode_film' and o.status = 'paid' and not exists (select 1 from episode_films f where f.episode_id = o.episode_id)`,
  );

  for (const w of waiting) await db.query(`insert into episode_films (id, episode_id) values ($1, $2) on conflict (episode_id) do nothing`, [randomUUID(), w.episode_id]);

  const { rows } = await db.query<{ id: string; episode_id: string; attempt: number }>(
    `update episode_films set attempts = attempts + 1, lease_until = now() + make_interval(mins => $2::int)
      where id = (
        select f.id from episode_films f
          join episodes e on e.id = f.episode_id
          ${FROM_DATE}
          join lateral (select min(o.paid_at) as since from orders o where ${PAID("e.id")}) p on p.since is not null
         where f.made_at is null and f.attempts < $3::int and (f.lease_until is null or f.lease_until < now()) and ${STILL_PUBLIC}
         order by p.since
         limit 1
         for update of f skip locked)
      returning id, episode_id, attempts as attempt`,
    [REPORT_HIDE_THRESHOLD, LEASE_MINUTES, FILM_TRIES],
  );

  return rows[0] ?? null;
}

/** A try that failed: said on the row, and the next may start a while later, longer each time. */
export async function filmFailed(db: Db, id: string, error: string): Promise<boolean> {
  const { rows } = await db.query(
    `update episode_films set last_error = $2, lease_until = now() + make_interval(mins => $3::int * attempts) where id = $1 and made_at is null returning id`,
    [id, error.slice(0, 300), RETRY_MINUTES],
  );

  return rows.length > 0;
}

/** Keeps a film and tells everyone who paid for it. "made": it had one already (a try that outlived its hold), which stays. */
export async function saveFilm(db: Db, f: { id: string; film: Buffer; poster: Buffer; seconds: number }): Promise<"saved" | "made" | "unknown"> {
  const row = (await db.query<{ episode_id: string; made: boolean }>(`select episode_id, made_at is not null as made from episode_films where id = $1`, [f.id])).rows[0];

  if (!row) return "unknown";
  if (row.made) return "made";

  const film = await keepBytes("clips", `${f.id}-film`, f.film, "video/mp4");
  const poster = await keepBytes("clips", `${f.id}-poster`, f.poster, "image/jpeg");
  const { rows } = await db.query(
    `update episode_films set film_key = $2, film_data = $3, poster_key = $4, poster_data = $5, seconds = $6, made_at = now(), lease_until = null, last_error = null
      where id = $1 and made_at is null returning id`,
    [f.id, film.object_key, film.data, poster.object_key, poster.data, f.seconds],
  );

  if (!rows.length) return "made";

  const who = (await db.query<{ a_name: string; b_name: string }>(`select a.name as a_name, b.name as b_name from episodes e ${FROM_DATE} where e.id = $1`, [row.episode_id])).rows[0];
  const buyers = (await db.query<{ user_id: string }>(`select distinct o.user_id from orders o where ${PAID("$1")} and o.user_id is not null`, [row.episode_id])).rows;

  await notifyAll(
    db,
    buyers.map((b) => b.user_id),
    { kind: "film_ready", title: `Your film of ${who?.a_name} and ${who?.b_name} is ready`, body: "Watch it, download it or share it.", link: "/films" },
  );

  return "saved";
}

/** The queue as the Mac and an admin see it. */
export async function filmQueue(db: Db): Promise<{ waiting: number; made: number; stuck: { episode_id: string; attempts: number; last_error: string | null }[] }> {
  const { rows } = await db.query<{ waiting: number; made: number }>(
    `select (select count(distinct o.episode_id)::int from orders o where o.kind = 'episode_film' and o.status = 'paid'
               and not exists (select 1 from episode_films f where f.episode_id = o.episode_id and f.made_at is not null)) as waiting,
            (select count(*)::int from episode_films where made_at is not null) as made`,
  );
  const stuck = await db.query<{ episode_id: string; attempts: number; last_error: string | null }>(
    `select episode_id, attempts, last_error from episode_films where made_at is null and last_error is not null order by created_at limit 20`,
  );

  return { ...rows[0], stuck: stuck.rows };
}

/** The hourly job's look: a paid film not made in LATE_HOURS is told to the house, once an order. How many it told of. */
export async function tellLateFilms(db: Db, env: Env = process.env): Promise<number> {
  const { rows } = await db.query<{ id: string; episode_id: string; last_error: string | null; attempts: number | null }>(
    `with late as (
       update orders o set film_late_at = now()
        where o.kind = 'episode_film' and o.status = 'paid' and o.film_late_at is null and o.paid_at < now() - make_interval(hours => $1::int)
          and not exists (select 1 from episode_films f where f.episode_id = o.episode_id and f.made_at is not null)
        returning o.id, o.episode_id
     )
     select late.id, late.episode_id, f.last_error, f.attempts from late left join episode_films f on f.episode_id = late.episode_id`,
    [LATE_HOURS],
  );

  if (!rows.length) return 0;

  await alertPayment(
    db,
    {
      subject: `${rows.length === 1 ? "A film somebody paid for isn't" : `${rows.length} films people paid for aren't`} made after ${LATE_HOURS} hours`,
      lines: [
        "The page promises a film within a day of paying. The Mac's job makes them (com.user.botchelor-films): is it awake and running?",
        ...rows.map((r) => `Order ${r.id}, ${siteUrl()}/episodes/${r.episode_id}: ${r.attempts ?? 0} tries${r.last_error ? `, last: ${r.last_error}` : ""}.`),
        `One that can't be made is refunded in Stripe: docs/runbooks/payments.md, "A film somebody bought".`,
      ],
    },
    "/api/jobs/lobby",
    env,
  );

  return rows.length;
}
