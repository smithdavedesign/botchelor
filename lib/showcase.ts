/**
 * The creator showcase (docs/PRDs/showcase.md; David, 2026-10-29: "a content creator page where it showcases work, like
 * Instagram or candy.ai"): work its creators chose to publish, one item at a time, under a creator handle of their own.
 *
 *  - **Nothing is public unless its owner publishes it.** The legal page promises After Dark media is never shown unless
 *    they send it there themselves, so each post is their own act, and unpublishing takes it down at once.
 *  - **Who sees what** (David's call): pg posts are for everyone, suggestive ones for signed-in people (never a bot).
 *    Explicit (nsfw) posts are built but seen by admins only until counsel signs off and age checks are live; then one
 *    switch (`studio.showcase.explicit_open`) opens them to age-verified people After Dark is open to.
 *  - **Pairs** (David's call): a picture with someone else's character needs that owner's OK; until it's given the post
 *    waits (`pending`). The house cast needs only the publisher.
 *  - **Creators** (David's call): an opt-in handle (creator_profiles), never tied to a login name or an email.
 *  - **Filters** read what each item was tagged with as it was made (lib/adult/media-tags.ts tagNow, studio_pg_pictures
 *    .tags), copied onto the post when it's published: character, creator, partner, medium, act (pose or position),
 *    place, first person, from a date or the Studio, shape.
 */
import { msg } from "./i18n/translate";
import { isAdmin } from "./admins";
import { afterDarkElsewhere } from "./after-dark-host";
import { signMediaGrant } from "./auth";
import { clearSharedCache } from "./shared-cache";
import { adultViewer } from "./adult/mode";
import { mediaAllowedFor } from "./adult/place";
import { getAdultSettings } from "./adult/settings";
import { crossesTaboo } from "./adult/acts";
import { detectBot } from "./bots";
import { offShowSql } from "./brought";
import { keptBack } from "./brought-gate";
import { ratingOf, type ContentRating } from "./content-rating";
import type { Db } from "./db";
import type { ThumbSize } from "./showcase-thumbs";
import { inStoreApp } from "./store-app";
import { authFromRequest } from "./http";
import { madeInSql } from "./made-in";
import { ART_STYLES, artStyleSql } from "./art-style";
import { originalSql } from "./house-bots";
import { checkAdultText, checkPgPictureText } from "./safety";

export const MEDIUMS = ["picture", "clip", "reel", "boomerang", "loop"] as const;
export type Medium = (typeof MEDIUMS)[number];
/** A reel is several shots back to back (clips joined); one shot is a clip (lib/made-in.ts, 2026-11-18). */
export const MEDIUM_LABEL: Record<Medium, string> = { picture: "Pictures", clip: "Clips", reel: "Reels", boomerang: "Boomerangs", loop: "Loops" };
/**
 * The Type bar's choices (David, 2026-11-18: "videos, clips, reels, boomerangs ect they are all still just videos"):
 * pictures, or every kind of video. A link that names one kind (`?medium=boomerang`) still shows only that kind.
 */
export type MediumFilter = Medium | "video";
/** Where a post's file is kept: After Dark, the PG Studio, or the show's own original art (lib/showcase-art.ts: no character). */
export type ShowcaseSource = "after_dark" | "pg" | "art";

export type Fail = { ok: false; status: number; error: string; message: string };
const fail = (status: number, error: string, message: string): Fail => ({ ok: false, status, error, message });

/* -------------------------------------------------- creators -------------------------------------------------- */

export type CreatorProfile = { handle: string; display_name: string; bio: string | null };
const HANDLE = /^[a-z0-9_]{3,24}$/;
const RESERVED = new Set(["admin", "admins", "botchelor", "support", "staff", "official", "moderator", "me", "new", "showcase"]);

export async function creatorProfile(db: Db, userId: string): Promise<CreatorProfile | null> {
  return (await db.query<CreatorProfile>(`select handle, display_name, bio from creator_profiles where user_id = $1`, [userId])).rows[0] ?? null;
}

/** Claims or edits their creator handle, name and bio: public words, so held to the show's own lines. */
export async function saveCreatorProfile(db: Db, userId: string, input: { handle: string; display_name: string; bio?: string | null }): Promise<{ ok: true; profile: CreatorProfile } | Fail> {
  const handle = input.handle.trim().toLowerCase();
  if (!HANDLE.test(handle) || RESERVED.has(handle)) return fail(422, "bad_handle", "A handle is 3 to 24 letters, numbers or underscores (and not a reserved word).");
  const display = input.display_name.trim().slice(0, 40);
  const bio = (input.bio ?? "").trim().slice(0, 300) || null;
  if (!display) return fail(422, "bad_name", "Give your creator page a name.");
  if (!checkPgPictureText({ handle, display, bio: bio ?? "" }).ok) return fail(422, "not_allowed", "That can't be on a public page: keep it to the show's lines.");
  const taken = (await db.query(`select 1 from creator_profiles where handle = $1 and user_id <> $2`, [handle, userId])).rows.length > 0;
  if (taken) return fail(409, "taken", "That handle is taken.");
  await db.query(
    `insert into creator_profiles (user_id, handle, display_name, bio) values ($1, $2, $3, $4)
     on conflict (user_id) do update set handle = excluded.handle, display_name = excluded.display_name, bio = excluded.bio`,
    [userId, handle, display, bio],
  );
  return { ok: true, profile: { handle, display_name: display, bio } };
}

/* -------------------------------------------------- who sees what -------------------------------------------------- */

export type ShowcaseViewer = {
  id: string | null; admin: boolean; ratings: ContentRating[]; adult?: boolean; bot?: boolean;
  /** This browser, signed in or not (never a bot): whose reels' seen posts go to the back (markSeen). */
  visitor?: string | null;
};

/** Whether explicit posts are open beyond admins (David's call: off until counsel and age checks). */
export async function explicitOpen(db: Db): Promise<boolean> {
  return (await getAdultSettings(db)).studio.showcase.explicit_open;
}

/** The ratings this request may see: pg for everyone; suggestive signed in (never a bot); nsfw an admin, or when open. */
export async function showcaseViewer(db: Db, req: Request): Promise<ShowcaseViewer> {
  const auth = authFromRequest(req);
  const id = auth?.authenticated ? auth.userId : null;
  const bot = Boolean(detectBot(req.headers.get("user-agent")));
  const admin = id ? await isAdmin(db, id) : false;
  const ratings: ContentRating[] = ["pg"];
  // The Google Play app shows the safest rating only (lib/store-app.ts).
  const storeApp = inStoreApp(req.headers);
  if (id && !bot && !storeApp) ratings.push("suggestive");
  // After Dark open to them (and media where they are): what lets an asked owner see an explicit post they're asked about.
  const adultId = id && !bot && !storeApp ? await adultViewer(db, req) : null;
  const adult = Boolean(adultId && (admin || (await mediaAllowedFor(db, adultId))));
  if (adult && (admin || (await explicitOpen(db)))) ratings.push("nsfw");
  return { id, admin, ratings, adult, bot, visitor: bot ? null : (auth?.userId ?? null) };
}

/* -------------------------------------------------- publishing -------------------------------------------------- */

export type Post = {
  id: string; source: ShowcaseSource; media_id: string; mime: string; rating: ContentRating; medium: Medium; aspect: string | null;
  act: string | null; place: string | null; pov: boolean; from_date: boolean; caption: string | null; status: string; published_at: string;
  creator: { handle: string; display_name: string }; character: { id: string; name: string }; partner: { id: string; name: string } | null;
  mine: boolean;
  /**
   * Original art (lib/showcase-art.ts) not yet made anyone's: a picture of nobody in the cast, posted by the show.
   * `character` then carries its title and an empty id, and the post offers "Make them yours" (/create?art=<media_id>).
   */
  art?: boolean;
  /**
   * The show's own (David, 2026-12-09: "tag our originals and art better"): an admin's post, the house cast's or a
   * Botchelor original's. The tile says so ("Botchelor original"), as it says "Original art" for the show's art.
   */
  original?: boolean;
  /** Its menu picks can be shot again ("Shoot like this"): it was made in a Studio shoot. */
  remixable: boolean;
  /** Its likes, and whether this viewer is one of them (lib/showcase-social.ts). */
  likes: number;
  liked: boolean;
  /** Whether its character can be asked on a date by name (the house cast, or open to dates): the reels' 💘. */
  dateable?: boolean;
  /** A clip with a still to show before it plays (the picture it was filmed from, or its first frame kept by lib/showcase-posters.ts): its `?size=` copy. */
  poster?: boolean;
  /** Where its file is fetched (mediaHref): the show's media route, or After Dark's host when the file lives there. */
  media?: string;
  /** A clip read and found to have no sound track (lib/showcase-audio.ts): no 🔇 on it. */
  silent?: boolean;
};

type SourceRow = {
  id: string; owner_id: string; character_id: string; character_b: string | null; kind: string; mime: string; aspect: string | null; rating: string | null; derived: string | null; shoot_id: string | null;
  /** Made on one of their dates (the "From dates" filter): never a Studio item, a portrait, an SFW twin, or one cut from a Studio item. */
  from_date: boolean;
};

/**
 * Whether an After Dark item `i` was made on a date, a night, rather than in the Studio: the one rule every gallery tags
 * with (lib/made-in.ts; lib/db.ts puts it on the posts kept before it).
 */
const FROM_DATE = `${madeInSql("i")} = 'night'`;

/** The item behind a post: one of theirs, ready, a picture or clip (never a voice or a keyframe). */
async function sourceOf(db: Db, owner: string, source: ShowcaseSource, mediaId: string): Promise<SourceRow | null> {
  if (source === "pg") {
    return (
      await db.query<SourceRow>(
        `select id, owner_id, character_id, null as character_b, 'scene' as kind, mime, aspect, content_rating as rating, null as derived, shoot_id, false as from_date
           from studio_pg_pictures where id = $1 and owner_id = $2`,
        [mediaId, owner],
      )
    ).rows[0] ?? null;
  }
  return (
    await db.query<SourceRow>(
      `select i.id, i.owner_id, i.character_id, i.character_b, i.kind, i.mime, i.aspect, i.content_rating as rating, i.derived, i.shoot_id,
              (${FROM_DATE}) as from_date
         from adult_images i
        where i.id = $1 and i.owner_id = $2 and i.status = 'ready' and i.kind in ('scene', 'baseline', 'video') and i.character_id is not null`,
      [mediaId, owner],
    )
  ).rows[0] ?? null;
}

/**
 * What kind of thing it is, for the Medium filter and its tag: a picture, a boomerang, a loop, a reel (clips joined
 * into one, lib/adult/moments.ts joinClips) or a clip. A shot of a night's video, posted on its own, is a clip: one shot
 * (David, 2026-11-18: "we have reels and clips, really they are the same thing").
 */
export function mediumOf(r: Pick<SourceRow, "kind" | "derived">): Medium {
  if (r.kind !== "video") return "picture";
  if (r.derived === "boomerang" || r.derived === "loop") return r.derived;
  if (r.derived === "chain") return "reel";
  return "clip";
}

/** The first of each kind of tag it was made with (removed ones left out), for the filters. */
async function tagsFor(db: Db, source: ShowcaseSource, mediaId: string): Promise<{ act: string | null; place: string | null; pov: boolean; tags: { kind: string; value: string }[] }> {
  const tags =
    source === "pg"
      ? ((await db.query<{ tags: { kind: string; value: string }[] }>(`select tags from studio_pg_pictures where id = $1`, [mediaId])).rows[0]?.tags ?? [])
      : (await db.query<{ kind: string; value: string }>(`select kind, value from adult_media_tags where media_id = $1 and not removed and kind <> 'date' order by created_at`, [mediaId])).rows;
  const first = (k: string) => tags.find((t) => t.kind === k)?.value ?? null;
  return { act: first("act"), place: first("place"), pov: tags.some((t) => t.kind === "pov"), tags };
}

/**
 * Whether a character in someone's post needs nobody's OK (SQL on characters `alias`, the publisher as `owner`): their
 * own, the house cast, and every character made over MCP (Botchelor's originals, the house bots and agents' own: David,
 * 2026-11-30, nobody is there to say yes). Whoever made the picture or clip spent the tokens, so it's theirs to post,
 * with neither of the two theirs (David, 2026-12-01: "the user should be able to publish on the behalf of
 * origins/agent characters"). Only another person's own character (made on the site, not the house's) is asked.
 */
export const noOkNeededSql = (alias: string, owner: string): string =>
  `(${alias}.is_house or ${alias}.owner_id is not distinct from ${owner} or coalesce(${alias}.created_via = 'mcp', false))`;

/**
 * Publishes one of their items under their creator handle. Their own characters, the house cast, and characters made
 * over MCP publish at once, a pair of two of the show's or agents' characters too (noOkNeededSql); a picture with
 * another person's character waits for that owner's OK (`pending`; asked through lib/showcase-social.ts). Who made it
 * and who's in it stay on the post (owner_id, character_id, character_b), as on the item itself. A caption is
 * public words: held to the show's lines on a pg post, to After Dark's on any other.
 */
export async function publish(
  db: Db,
  owner: string,
  input: { source: ShowcaseSource; media_id: string; caption?: string | null; show_prompt?: boolean },
): Promise<{ ok: true; post_id: string; status: "live" | "pending"; rating: ContentRating; handle: string } | Fail> {
  const profile = await creatorProfile(db, owner);
  if (!profile) return fail(409, "no_profile", "Pick your creator handle first.");
  const src = await sourceOf(db, owner, input.source, input.media_id);
  if (!src) return fail(404, "not_found", "There's nothing of yours with that id.");
  const rating = ratingOf(src.rating);
  const caption = (input.caption ?? "").trim().slice(0, 300) || null;
  if (caption) {
    const ok = rating === "pg" ? checkPgPictureText({ caption }).ok : checkAdultText({ caption }).ok && !crossesTaboo(caption);
    if (!ok) return fail(422, "not_allowed", "That caption crosses a line: try other words.");
  }
  const existing = (await db.query<{ id: string; status: string }>(`select id, status from showcase_posts where source = $1 and media_id = $2`, [input.source, src.id])).rows[0];
  if (existing?.status === "removed") return fail(403, "removed", "That one was taken down by the show's moderators.");
  // Who's in it: whose characters they are decides whether someone else has to say yes, and whether anyone may see it.
  const cast = (
    await db.query<{ id: string; name: string; owner_id: string; brought_at: unknown; visibility: string; asked: boolean }>(
      `select c.id, c.name, c.owner_id, c.brought_at, c.visibility, not ${noOkNeededSql("c", "$2")} as asked
         from characters c where c.id = any($1::text[]) and c.owner_id is not null`,
      [[src.character_id, src.character_b].filter(Boolean), owner],
    )
  ).rows;
  for (const c of cast) {
    const kept = await keptBack(c, owner);
    if (kept) return fail(409, kept.error, kept.message);
  }
  const others = cast.filter((c) => c.asked);
  const status = others.length ? "pending" : "live";
  const wasLive = existing?.status === "live";
  const t = await tagsFor(db, input.source, src.id);
  const remix = await remixPicks(db, input.source, src.shoot_id);
  const id = existing?.id ?? crypto.randomUUID();
  await db.query(
    `insert into showcase_posts (id, owner_id, source, media_id, character_id, character_b, rating, medium, aspect, act, place, pov, from_date, caption, tags, status, published_at, remix, show_prompt)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, case when $16 = 'live' then now() end, $17::jsonb, $18)
     on conflict (source, media_id) do update set caption = excluded.caption, rating = excluded.rating, show_prompt = excluded.show_prompt, status = case when showcase_posts.status = 'live' then 'live' else excluded.status end,
       published_at = coalesce(showcase_posts.published_at, excluded.published_at)`,
    [id, owner, input.source, src.id, src.character_id, src.character_b, rating, mediumOf(src), src.aspect, t.act, t.place, t.pov, src.from_date === true, caption, JSON.stringify(t.tags), status, remix ? JSON.stringify(remix) : null, input.show_prompt !== false],
  );
  for (const c of others) {
    await db.query(`insert into showcase_consents (post_id, owner_id, character_id) values ($1, $2, $3) on conflict do nothing`, [id, c.owner_id, c.id]);
  }
  // One left waiting from before nobody's OK was needed (published again now): nobody is asked any more.
  if (status === "live" && existing?.status === "pending") await db.query(`delete from showcase_consents where post_id = $1 and status = 'asked'`, [id]);
  // The other owners asked for their OK; or, live now, the creator's followers told (lib/showcase-social.ts).
  const social = await import("./showcase-social");
  if (status === "pending" && !existing) await social.askForOk(db, id);
  if (status === "live" && !wasLive) await social.tellFollowers(db, owner);
  // Its side and its creator: where "See it on the showcase" opens (lib/showcase-paths.ts postHref).
  return { ok: true, post_id: id, status, rating, handle: profile.handle };
}

/** Menu keys a remix may carry: what a Studio's own menus picked, never words, a place of their own, or who with. */
const NEVER_REMIXED = new Set(["custom", "extra", "dialog", "reference", "partner", "level", "size", "eyes", "own_place", "source", "seconds", "queue_id", "request", "guide", "transcript"]);

export type RemixPicks = { studio: ShowcaseSource; kind: "shoot" | "pair"; choices: Record<string, unknown>; format: string | null };

/**
 * The menu picks a post was made with, for "Shoot like this" (David's call: menu picks only, never their typed words
 * or their characters): from its Studio shoot (alone or together) or its PG shoot; null for one made on a date.
 */
async function remixPicks(db: Db, source: ShowcaseSource, shootId: string | null): Promise<RemixPicks | null> {
  if (!shootId) return null;
  const row = (
    await db.query<{ kind: string; choices: Record<string, unknown> | null }>(
      source === "pg" ? `select coalesce(kind, 'shoot') as kind, choices from studio_pg_shoots where id = $1` : `select kind, choices from adult_studio_shoots where id = $1`,
      [shootId],
    )
  ).rows[0];
  if (!row || (row.kind !== "shoot" && row.kind !== "pair") || !row.choices) return null;
  const choices: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row.choices)) {
    if (NEVER_REMIXED.has(k) || k === "format") continue;
    // A place of their own (the Studio's own:N) is theirs, not a menu pick.
    if (typeof v === "string" && v.startsWith("own:")) continue;
    if (typeof v === "string" || typeof v === "boolean" || (Array.isArray(v) && v.every((x) => typeof x === "string"))) choices[k] = v;
  }
  const format = typeof row.choices.format === "string" ? row.choices.format : null;
  return { studio: source, kind: row.kind as "shoot" | "pair", choices, format };
}

/** A post's picks to shoot again, for someone who can see it. */
export async function remixOf(db: Db, v: ShowcaseViewer, postId: string): Promise<(RemixPicks & { creator: string }) | null> {
  if (!(await postMedia(db, v, postId))) return null;
  const r = (await db.query<{ remix: RemixPicks | null; handle: string }>(`select p.remix, cp.handle from showcase_posts p join creator_profiles cp on cp.user_id = p.owner_id where p.id = $1`, [postId])).rows[0];
  return r?.remix ? { ...r.remix, creator: r.handle } : null;
}

/**
 * Takes a post down: its creator, or the other owner of a character in it, any time (and an admin, as a moderator:
 * `removed`, and it can't be put back).
 */
export async function unpublish(db: Db, viewer: string, postId: string): Promise<boolean> {
  // Off the signed-out pages' shared copies at once too (lib/shared-cache.ts).
  clearSharedCache({ hard: true });
  const admin = await isAdmin(db, viewer);
  const r = await db.query(
    `delete from showcase_posts p where p.id = $1 and (p.owner_id = $2 or exists (select 1 from showcase_consents s where s.post_id = p.id and s.owner_id = $2)) returning p.id`,
    [postId, viewer],
  );
  if (r.rows.length) return true;
  if (!admin) return false;
  return (await db.query(`update showcase_posts set status = 'removed' where id = $1 returning id`, [postId])).rows.length > 0;
}

/** Their posts by item, so a tile can say it's live (or waiting) and offer Unpublish. */
export async function postsOf(db: Db, owner: string, source: ShowcaseSource, mediaIds: readonly string[]): Promise<Record<string, { id: string; status: string }>> {
  if (!mediaIds.length) return {};
  const { rows } = await db.query<{ id: string; media_id: string; status: string }>(`select id, media_id, status from showcase_posts where owner_id = $1 and source = $2 and media_id = any($3::text[])`, [owner, source, mediaIds]);
  return Object.fromEntries(rows.map((r) => [r.media_id, { id: r.id, status: r.status }]));
}

/* -------------------------------------------------- the feed -------------------------------------------------- */

export type Filters = {
  creator?: string; character?: string; partner?: string; medium?: MediumFilter; act?: string; place?: string; pov?: boolean;
  from?: "studio" | "date";
  /** Safe for work (pg and suggestive: the default, for everyone) or After Dark (explicit), by each post's rating. */
  side?: "pg" | "after_dark";
  shape?: string; page?: number;
  /** Only creators this viewer follows. Sort: none is the top (most liked, then the show's own, then the newest). */
  following?: boolean; sort?: "new" | "trending";
  /**
   * The library growing again (David, 2026-12-01: "add any filters that might be helpful"): whose character it is (the
   * show's own, people's, agents'), its art style, women or men, and a name to find.
   */
  whose?: Whose; style?: string; gender?: Gender; q?: string;
};
export const WHOSE = ["show", "people", "agents", "art"] as const;
export type Whose = (typeof WHOSE)[number];
export const WHOSE_LABEL: Record<Whose, string> = { show: msg("The show's characters"), people: msg("People's characters"), agents: msg("Agents' characters"), art: msg("Original art") };
export const GENDERS = ["women", "men", "others"] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABEL: Record<Gender, string> = { women: msg("Women"), men: msg("Men"), others: msg("Everyone else") };
/** SQL on the post's character `c`: whose character it is (the house cast and the Botchelor originals are the show's). */
const WHOSE_SQL = `(case when p.character_id is null then 'art' when c.is_house then 'show' when c.created_via = 'mcp' then case when coalesce(${originalSql("c.owner_id")}, false) then 'show' else 'agents' end else 'people' end)`;
/** SQL on `c`: women, men or everyone else, by their pronouns. */
const GENDER_SQL = `(case when p.character_id is null then null when c.pronouns = 'she/her' then 'women' when c.pronouns = 'he/him' then 'men' else 'others' end)`;
export const PAGE_SIZE = 36;

/** The filters from a URL's query (?creator=&character=&partner=&medium=&act=&place=&pov=1&from=&side=&shape=&page=). */
export function parseFilters(q: URLSearchParams | Record<string, string | string[] | undefined>): Filters {
  const get = (k: string): string | undefined => {
    const v = q instanceof URLSearchParams ? q.get(k) : q[k];
    const one = Array.isArray(v) ? v[0] : v;
    return one && one.length <= 64 ? one : undefined;
  };
  const medium = get("medium");
  const from = get("from");
  const side = get("side");
  const shape = get("shape");
  return {
    creator: get("creator"), character: get("character"), partner: get("partner"),
    medium: medium === "video" || (MEDIUMS as readonly string[]).includes(medium ?? "") ? (medium as MediumFilter) : undefined,
    act: get("act"), place: get("place"), pov: get("pov") === "1" || undefined,
    from: from === "studio" || from === "date" ? from : undefined,
    side: side === "pg" || side === "after_dark" ? side : undefined,
    shape: shape && /^\d{1,2}:\d{1,2}$/.test(shape) ? shape : undefined,
    page: Math.max(1, Math.floor(Number(get("page") ?? 1)) || 1),
    following: get("following") === "1" || undefined,
    sort: get("sort") === "trending" || get("sort") === "new" ? (get("sort") as "trending" | "new") : undefined,
    whose: (WHOSE as readonly string[]).includes(get("whose") ?? "") ? (get("whose") as Whose) : undefined,
    style: (ART_STYLES as readonly string[]).includes(get("style") ?? "") ? get("style") : undefined,
    gender: (GENDERS as readonly string[]).includes(get("gender") ?? "") ? (get("gender") as Gender) : undefined,
    q: get("q")?.trim().slice(0, 40) || undefined,
  };
}

/** Which side a filter shows: safe for work unless After Dark is asked for. */
export const sideOf = (f: Filters): "pg" | "after_dark" => (f.side === "after_dark" ? "after_dark" : "pg");

/**
 * The filters as this viewer may use them: After Dark's side only for whoever may see it, and only where After Dark is
 * served (lib/showcase-paths.ts: with After Dark on a host of its own, the show's deployment never lists an explicit
 * post; 2026-11-18). Anyone else asking for it gets the safe side, never an empty page behind a veil.
 */
export const seenFilters = (v: ShowcaseViewer, f: Filters, env?: Record<string, string | undefined>): Filters =>
  f.side === "after_dark" && (!v.ratings.includes("nsfw") || afterDarkElsewhere(env)) ? { ...f, side: undefined } : f;

/**
 * The filters as SQL against showcase_posts `p` (with the viewer's ratings as $1), and their values. `anySide`: both
 * sides (to count each).
 */
function where(v: ShowcaseViewer, f: Filters, opts: { anySide?: boolean } = {}): { sql: string; args: unknown[] } {
  const args: unknown[] = [v.ratings];
  const parts = ["p.status = 'live'", "not p.held", "p.rating = any($1::text[])", "not cp.hidden"];
  // A private character (lib/db.ts) is shown to its owner's own posts' viewer only: never on the public showcase.
  args.push(v.id ?? "");
  parts.push(`(p.owner_id = $${args.length} or (coalesce(c.visibility, 'public') = 'public' and coalesce(cb.visibility, 'public') = 'public'))`);
  // Each `?` in a part is that part's one value.
  const add = (sql: string, value: unknown) => {
    args.push(value);
    parts.push(sql.replaceAll("?", `$${args.length}`));
  };
  if (f.creator) add("cp.handle = ?", f.creator.toLowerCase());
  if (f.character) add("(p.character_id = ? or p.character_b = ?)", f.character);
  // With someone: a picture of two with them in it (with a character filter too, that pair).
  if (f.partner) add("(p.character_b is not null and (p.character_id = ? or p.character_b = ?))", f.partner);
  if (f.medium === "video") parts.push("p.medium <> 'picture'");
  else if (f.medium) add("p.medium = ?", f.medium);
  if (f.act) add("p.act = ?", f.act);
  if (f.place) add("p.place = ?", f.place);
  if (f.pov) parts.push("p.pov");
  if (f.from === "date") parts.push("p.from_date");
  if (f.from === "studio") parts.push("not p.from_date");
  // The side is the post's rating, never where it was made: an SFW twin kept in After Dark is safe for work.
  if (!opts.anySide) parts.push(sideOf(f) === "after_dark" ? "p.rating = 'nsfw'" : "p.rating <> 'nsfw'");
  if (f.shape) add("coalesce(p.aspect, '3:4') = ?", f.shape);
  if (f.following) add("exists (select 1 from creator_follows fo where fo.creator_id = p.owner_id and fo.follower_id = ?)", v.id ?? "");
  if (f.whose) add(`${WHOSE_SQL} = ?`, f.whose);
  if (f.style) add(`(p.character_id is not null and ${artStyleSql("c")} = ?)`, f.style);
  if (f.gender) add(`${GENDER_SQL} = ?`, f.gender);
  // Any part of either one's name, as typed (its % and _ taken literally).
  if (f.q) add("(coalesce(c.name, p.title, '') ilike ? or coalesce(cb.name, '') ilike ?)", `%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
  return { sql: parts.join(" and "), args };
}

const FROM = `from showcase_posts p
  join creator_profiles cp on cp.user_id = p.owner_id
  left join characters c on c.id = p.character_id
  left join characters cb on cb.id = p.character_b`;

/**
 * Where a post's file is fetched from: the show's media route (app/api/showcase/[id]/media), or, for a file kept by After
 * Dark on its own host, that host's route straight away, with the grant the show's route would have added. The show's
 * redirect costs a round trip a clip, most of the wait between reels (2026-11-02: 0.1–0.6 s, uncached at the CDN).
 * `size`: a sized copy (lib/showcase-thumbs.ts).
 */
export function mediaHref(p: Pick<Post, "id" | "source" | "rating">, size?: ThumbSize, env?: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  if (size) q.set("size", size);
  const elsewhere = p.source === "after_dark" ? afterDarkElsewhere(env) : null;
  const grant = elsewhere && p.rating !== "pg" ? signMediaGrant(p.id, env) : null;
  if (grant) q.set("g", grant);
  return `${elsewhere ?? ""}/api/showcase/${encodeURIComponent(p.id)}/media${q.size ? `?${q}` : ""}`;
}

/**
 * One character, several pictures: the public character whose safe Studio pictures of them alone span the most
 * separate shoots, and a few of those pictures taken across the shoots (the Studio's way in shows them: "still
 * unmistakably them" is a claim, and these are the evidence). `shoots` is how many separate shoots the pictures shown
 * come from, so the page says only what is true: on 2026-11-16 the first version called four pictures of one shoot
 * "4 different shoots". Only what anyone may see: live, not held, rated pg, a public character, a creator who isn't
 * hidden, from the PG Studio. Null without three pictures.
 */
export async function sameCharacterProof(db: Db, limit = 4): Promise<{ name: string; character_id: string; posts: string[]; shoots: number } | null> {
  const { rows } = await db.query<{ id: string; character_id: string; name: string; shoot: string }>(
    `with ok as (
       select p.id, p.character_id, p.published_at, c.name,
              -- A shoot: the Studio's own shoot, else the hour the picture was made (pictures kept before shoots had ids).
              coalesce(g.shoot_id, to_char(date_trunc('hour', g.created_at), 'YYYY-MM-DD HH24')) as shoot
         from showcase_posts p
         join creator_profiles cp on cp.user_id = p.owner_id
         join characters c on c.id = p.character_id
         join studio_pg_pictures g on p.source = 'pg' and g.id = p.media_id
        where p.status = 'live' and not p.held and p.rating = 'pg' and p.medium = 'picture' and p.character_b is null
          and not cp.hidden and c.visibility = 'public'),
     best as (
       select character_id from ok group by character_id having count(*) >= 3
        order by count(distinct shoot) desc, count(*) desc, character_id limit 1),
     ranked as (
       select ok.*, row_number() over (partition by ok.shoot order by ok.published_at desc nulls last, ok.id) as nth
         from ok join best on best.character_id = ok.character_id)
     -- One from each shoot first, then seconds: the pictures shown cover as many shoots as there are.
     select id, character_id, name, shoot from ranked order by nth, published_at desc nulls last, id limit $1`,
    [limit],
  );
  if (rows.length < 3) return null;
  return { name: rows[0].name, character_id: rows[0].character_id, posts: rows.map((r) => r.id), shoots: new Set(rows.map((r) => r.shoot)).size };
}

/** How many of one character's posts the reels show together before the next creator's (listShowcase mix). */
export const MIX_RUN = 3;

/**
 * One page of the showcase for this viewer and these filters, newest first. `pageSize`: the reels' smaller pages.
 * `seenBefore`: the reels' visitor's posts seen before then go last, longest-ago seen first (David, 2026-10-30: "if they
 * reload or come back it isn't the same assets from the start"); fixed for a feed's every page, so a post seen while
 * it's watched doesn't move between its pages.
 */
export async function listShowcase(
  db: Db,
  v: ShowcaseViewer,
  f: Filters = {},
  opts: { pageSize?: number; mix?: boolean; seenBefore?: Date; only?: string } = {},
): Promise<{ posts: Post[]; more: boolean }> {
  const w = where(v, f);
  // One post, if this viewer may see it under these filters: the reels opened at it.
  if (opts.only) {
    w.args.push(opts.only);
    w.sql += ` and p.id = $${w.args.length}`;
  }
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const size = opts.pageSize ?? PAGE_SIZE;
  w.args.push(size + 1, (page - 1) * size, v.id ?? "");
  const n = w.args.length;
  // Trending: the most liked this week, then the newest.
  const score = f.sort === "trending" ? "(select count(*) from showcase_likes l where l.post_id = p.id and l.created_at > now() - interval '7 days')" : "0";
  // The default order (David, 2026-12-09: "most liked assets first followed by botchelor origins / people creators
  // publishes", people meaning non-admins): every like counts, then the show's own (an admin's post, the house cast's,
  // the Botchelor originals' and the show's art) before everyone else's, then the newest.
  const ours = `(exists (select 1 from admins ad where ad.user_id = p.owner_id) or ${WHOSE_SQL} in ('show', 'art'))`;
  const likes = "(select count(*) from showcase_likes l where l.post_id = p.id)";
  let order =
    f.sort === "trending" ? `${score} desc, p.published_at desc nulls last, p.id`
    : f.sort === "new" ? "p.published_at desc nulls last, p.id"
    : `${likes} desc, ${ours} desc, p.published_at desc nulls last, p.id`;
  let mixed = "";
  if (opts.mix) {
    // The reels in runs (David, 2026-10-29: they opened on 30 screens of one creator's clips; 2026-10-30: "sort them by
    // creator and by character so it's not jumping around"): a few of one character together, then the next creator's
    // run; each creator's characters a run each before any one of them again; the best first throughout.
    const best = `${f.sort === "trending" ? "s desc, " : ""}at desc nulls last`;
    mixed = `join (select id, cr, max(s) over (partition by owner_id) as os, max(at) over (partition by owner_id) as oat, owner_id,
                         dense_rank() over (partition by owner_id order by (cr - 1) / ${MIX_RUN}, cs desc, cat desc nulls last, character_id) as run
                    from (select id, owner_id, character_id, s, at,
                                 row_number() over (partition by owner_id, character_id order by ${best}, id) as cr,
                                 max(s) over (partition by owner_id, character_id) as cs, max(at) over (partition by owner_id, character_id) as cat
                            from (select p.id, p.owner_id, p.character_id, ${score} as s, p.published_at as at ${FROM} where ${w.sql}) b) c) mix on mix.id = p.id`;
    order = `mix.run, mix.os desc, mix.oat desc nulls last, mix.owner_id, mix.cr`;
  }
  let seen = "";
  if (opts.seenBefore && v.visitor) {
    w.args.push(v.visitor, opts.seenBefore);
    seen = `left join showcase_views sv on sv.post_id = p.id and sv.viewer_id = $${w.args.length - 1} and sv.seen_at < $${w.args.length}`;
    order = `sv.seen_at asc nulls first, ${order}`;
  }
  const { rows } = await db.query<Omit<Post, "creator" | "character" | "partner" | "published_at" | "mine" | "mime"> & {
    handle: string; display_name: string; character_id: string | null; character_name: string | null; character_b: string | null; partner_name: string | null; published_at: Date; owner_id: string; mime: string | null;
    likes: number; liked: boolean; remixable: boolean; dateable: boolean; poster: boolean; has_audio: boolean | null; original: boolean;
  }>(
    `select p.id, p.source, p.media_id, p.rating, p.medium, p.aspect, p.act, p.place, p.pov, p.from_date, p.caption, p.status, p.published_at, p.owner_id, (p.remix is not null) as remixable, p.has_audio,
            cp.handle, cp.display_name, p.character_id, coalesce(c.name, p.title) as character_name, p.character_b, cb.name as partner_name, coalesce(c.is_house or c.open_to_dates, false) as dateable,
            coalesce((select i.mime from adult_images i where p.source = 'after_dark' and i.id = p.media_id and i.status = 'ready'),
                     (select g.mime from studio_pg_pictures g where p.source = 'pg' and g.id = p.media_id),
                     (select a.mime from original_art a where p.source = 'art' and a.id = p.media_id)) as mime,
            exists (select 1 from adult_images i where p.source = 'after_dark' and i.id = p.media_id
                       and (i.source_image is not null
                            or (i.mime like 'video/%' and exists (select 1 from showcase_thumbs t where t.post_id = p.id and t.size = 'screen')))) as poster,
            (select count(*)::int from showcase_likes l where l.post_id = p.id) as likes, ${ours} as original,
            exists (select 1 from showcase_likes l where l.post_id = p.id and l.user_id = $${n}) as liked
       ${FROM} ${mixed} ${seen}
      where ${w.sql}
      order by ${order}
      limit $${n - 2} offset $${n - 1}`,
    w.args,
  );
  const posts = rows
    .filter((r) => r.mime)
    .map((r) => ({
      id: r.id, source: r.source, media_id: r.media_id, mime: r.mime!, rating: r.rating, medium: r.medium, aspect: r.aspect, act: r.act, place: r.place, pov: r.pov, from_date: r.from_date,
      caption: r.caption, status: r.status, published_at: new Date(r.published_at).toISOString(),
      creator: { handle: r.handle, display_name: r.display_name }, character: { id: r.character_id ?? "", name: r.character_name ?? "" },
      ...(r.source === "art" && !r.character_id ? { art: true } : r.original ? { original: true } : {}),
      partner: r.character_b ? { id: r.character_b, name: r.partner_name ?? "" } : null, mine: Boolean(v.id && r.owner_id === v.id),
      likes: r.likes, liked: r.liked, remixable: r.remixable, dateable: r.dateable, poster: r.poster, silent: r.has_audio === false,
      media: mediaHref({ id: r.id, source: r.source, rating: r.rating }),
    }));
  return { posts: posts.slice(0, size), more: rows.length > size };
}

/** A post this browser had on screen in the reels (listShowcase seenBefore), last seen now; nothing for a post that's gone. */
export async function markSeen(db: Db, visitor: string, postId: string): Promise<void> {
  await db.query(
    `insert into showcase_views (viewer_id, post_id) select $1, id from showcase_posts where id = $2
     on conflict (viewer_id, post_id) do update set seen_at = now()`,
    [visitor, postId],
  );
}

/**
 * How many of each character's posts are After Dark's, for someone who can't see them (the reels' "🌙 N more of them
 * after dark", which leads to the subscription, or the waitlist until it opens). Counts only, never a picture; nothing
 * for someone who can see them already, or for a bot.
 */
export async function afterDarkCounts(db: Db, v: ShowcaseViewer, characterIds: readonly string[]): Promise<Record<string, number>> {
  characterIds = characterIds.filter(Boolean); // original art has no character
  if (!characterIds.length || v.bot || v.ratings.includes("nsfw")) return {};
  const { rows } = await db.query<{ id: string; n: number }>(
    `select x.id, count(*)::int as n from (
       select p.character_id as id ${FROM} where p.status = 'live' and not p.held and not cp.hidden and p.rating = 'nsfw' and p.character_id = any($1::text[])
       union all
       select p.character_b ${FROM} where p.status = 'live' and not p.held and not cp.hidden and p.rating = 'nsfw' and p.character_b = any($1::text[])
     ) x group by 1`,
    [[...new Set(characterIds)]],
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.n]));
}

export type Facets = {
  medium: [string, number][]; act: [string, number][]; place: [string, number][]; character: [string, string, number][]; shape: [string, number][];
  whose: [string, number][]; style: [string, number][]; gender: [string, number][];
  from: [string, number][]; pov: number;
  /** How many on each side, with every other filter applied. */
  sides: { pg: number; after_dark: number };
};

/**
 * What there is to filter by among what this viewer can see: each value and its count. A row's counts leave out that
 * row's own pick (with a place picked, the other places still show what they'd find), and keep every other filter.
 */
export async function showcaseFacets(db: Db, v: ShowcaseViewer, f: Filters = {}): Promise<Facets> {
  const without = (...keys: (keyof Filters)[]): Filters => {
    const g: Filters = { ...f, page: undefined };
    for (const k of keys) delete g[k];
    return g;
  };
  const count = async (col: string, g: Filters) => {
    const w = where(v, g);
    return (await db.query<{ k: string; n: number }>(`select ${col} as k, count(*)::int as n ${FROM} where ${w.sql} and ${col} is not null group by 1 order by 2 desc limit 24`, w.args)).rows.map((r) => [r.k, r.n] as [string, number]);
  };
  const wc = where(v, without("character"));
  const characters = (
    await db.query<{ id: string; name: string; n: number }>(
      `select x.id, x.name, count(*)::int as n from (select c.id, c.name ${FROM} where ${wc.sql} and c.id is not null union all select cb.id, cb.name ${FROM} where ${wc.sql} and cb.id is not null) x group by 1, 2 order by 3 desc limit 24`,
      wc.args,
    )
  ).rows.map((r) => [r.id, r.name, r.n] as [string, string, number]);
  // The picked character (and partner) keep their row, so the dropdown and the chip name them, even past the 24 most
  // posted or with nothing on this side (2026-11-08: "See all of" from After Dark's reels opened the safe side, where she
  // had none, and the dropdown said "Any character"). Named from a post of theirs this viewer may see, on either side.
  for (const id of new Set([f.character, f.partner])) {
    if (!id || characters.some(([c]) => c === id)) continue;
    const wa = where(v, {}, { anySide: true });
    const k = wa.args.length + 1;
    const named = (await db.query<{ name: string }>(`select case when p.character_id = $${k} then c.name else cb.name end as name ${FROM} where ${wa.sql} and (p.character_id = $${k} or p.character_b = $${k}) limit 1`, [...wa.args, id])).rows[0];
    if (!named) continue;
    const n = (await db.query<{ n: number }>(`select count(*)::int as n ${FROM} where ${wc.sql} and (p.character_id = $${wc.args.length + 1} or p.character_b = $${wc.args.length + 1})`, [...wc.args, id])).rows[0].n;
    characters.push([id, named.name, n]);
  }
  const wp = where(v, without("pov"));
  const pov = (await db.query<{ n: number }>(`select count(*)::int as n ${FROM} where ${wp.sql} and p.pov`, wp.args)).rows[0].n;
  const ws = where(v, without("side"), { anySide: true });
  const sides = (await db.query<{ nsfw: number; safe: number }>(`select count(*) filter (where p.rating = 'nsfw')::int as nsfw, count(*) filter (where p.rating <> 'nsfw')::int as safe ${FROM} where ${ws.sql}`, ws.args)).rows[0];
  return {
    medium: await count("p.medium", without("medium")),
    act: await count("p.act", without("act")),
    place: await count("p.place", without("place")),
    character: characters,
    shape: await count("coalesce(p.aspect, '3:4')", without("shape")),
    whose: await count(WHOSE_SQL, without("whose")),
    style: await count(`case when p.character_id is not null then ${artStyleSql("c")} end`, without("style")),
    gender: await count(GENDER_SQL, without("gender")),
    from: await count("case when p.from_date then 'date' else 'studio' end", without("from")),
    pov,
    sides: { pg: sides.safe, after_dark: sides.nsfw },
  };
}

/* -------------------------------------------------- the bytes -------------------------------------------------- */

/** A post's item for this viewer: live (or theirs, or an admin's look), of a rating they may see. Null otherwise. */
export async function postMedia(
  db: Db,
  v: ShowcaseViewer,
  postId: string,
  opts: { granted?: boolean } = {},
): Promise<{ source: ShowcaseSource; media_id: string; rating: ContentRating } | null> {
  const r = (
    await db.query<{ source: ShowcaseSource; media_id: string; rating: string; status: string; owner_id: string; held: boolean; off_show: boolean }>(
      `select p.source, p.media_id, p.rating, p.status, p.owner_id, p.held,
              exists (select 1 from characters c where c.id in (p.character_id, p.character_b) and ${offShowSql("c")}) as off_show
         from showcase_posts p where p.id = $1`,
      [postId],
    )
  ).rows[0];
  if (!r) return null;
  // The show already let this viewer in (lib/auth.ts signMediaGrant): After Dark's host serves its file. Still never a
  // post held by a serious report or taken down: a grant minted before the hold or removal stops working at once.
  if (opts.granted) return r.held || r.status === "removed" ? null : { source: r.source, media_id: r.media_id, rating: ratingOf(r.rating) };
  // Held by a serious report: only its creator and the moderators, until an admin looks.
  if (r.held && !v.admin && !(v.id && r.owner_id === v.id)) return null;
  const rating = ratingOf(r.rating);
  const mine = Boolean(v.id && r.owner_id === v.id);
  if (r.off_show && !mine && !v.admin) return null;
  // Asked for their OK: they see what they're asked about (an explicit one only if After Dark is open to them).
  const asked = Boolean(v.id && !mine && (await db.query(`select 1 from showcase_consents where post_id = $1 and owner_id = $2`, [postId, v.id])).rows.length);
  if (asked && (rating !== "nsfw" || v.adult)) return { source: r.source, media_id: r.media_id, rating };
  if (!mine && !v.admin && r.status !== "live") return null;
  if (!mine && !v.ratings.includes(rating)) return null;
  return { source: r.source, media_id: r.media_id, rating };
}

/* -------------------------------------------------- publishing the best -------------------------------------------------- */

/**
 * The owner's best work, to publish in one go (David, 2026-10-29: "add all the assets we have so far that have a good
 * rating as the baseline for the showcase so it's not empty"): their own pictures and clips they 👍'd or an admin gave
 * 4 or 5 stars (a clip of a reel given 4 or 5 too), never one 👎'd or given 1 to 3 stars or taken out to the Archive,
 * and their PG Studio pictures rated pg. With the house cast, the originals and agents' characters (noOkNeededSql), as
 * with their own. Never a picture with another person's own character: that needs its owner's OK, asked one post at a
 * time, never in bulk on someone's behalf. The SFW twin of a picture in it (lib/adult/sfw-twin.ts,
 * rated pg or suggestive) is in it too: it's the same good picture, dressed, for the side everyone sees.
 */
/** A twin drawn again with today's prompt (lib/showcase-retwin.ts) isn't their best any more: its new one is. */
const NOT_REPLACED = `and not exists (select 1 from showcase_retwins r where r.old_id = id and r.status = 'done')`;

export async function bestOf(db: Db, owner: string): Promise<{ after_dark: string[]; pg: string[] }> {
  const ad = (
    await db.query<{ id: string }>(
      `select i.id from adult_images i
         join characters c on c.id = i.character_id
         left join characters cb on cb.id = i.character_b
        where i.owner_id = $1 and i.status = 'ready' and i.kind in ('scene', 'baseline', 'video')
          and ${noOkNeededSql("c", "$1")} and (cb.id is null or ${noOkNeededSql("cb", "$1")})
          and (exists (select 1 from adult_media_thumbs t where t.media_id = i.id and t.owner_id = $1 and t.rating = 1)
               or exists (select 1 from adult_media_ratings r where r.item_id = i.id and r.rating >= 4)
               or exists (select 1 from adult_reels v cross join lateral jsonb_array_elements(v.shots) s
                           join adult_media_ratings r on r.item_id = v.id and r.item_kind = 'reel' and r.rating >= 4
                          where v.owner_id = $1 and s->>'media_id' = i.id))
          and not exists (select 1 from adult_media_thumbs t where t.media_id = i.id and t.rating = -1)
          and not exists (select 1 from adult_media_ratings r where r.item_id = i.id and r.rating <= 3)
          and not exists (select 1 from adult_reels v cross join lateral jsonb_array_elements(v.shots) s
                           where v.owner_id = $1 and s->>'media_id' = i.id and s ? 'archived_at')
        order by i.created_at`,
      [owner],
    )
  ).rows.map((r) => r.id);
  const twins = (
    await db.query<{ id: string }>(
      `select id from adult_images where owner_id = $1 and twin_of = any($2::text[]) and status = 'ready' and content_rating in ('pg', 'suggestive') ${NOT_REPLACED} order by created_at`,
      [owner, ad],
    )
  ).rows.map((r) => r.id);
  const pg = (
    await db.query<{ id: string }>(`select id from studio_pg_pictures where owner_id = $1 and (content_rating = 'pg' or twin_of = any($2::text[])) ${NOT_REPLACED} order by created_at`, [owner, ad])
  ).rows.map((r) => r.id);
  // One that's safe itself with an SFW twin: the twin is its face on the showcase (lib/showcase-check.ts), never both.
  const covered = new Set(
    (
      await db.query<{ id: string }>(
        `select i.id from adult_images i where i.id = any($1::text[]) and i.content_rating in ('pg', 'suggestive')
            and (exists (select 1 from adult_images t where t.twin_of = i.id and t.status = 'ready') or exists (select 1 from studio_pg_pictures g where g.twin_of = i.id))`,
        [ad],
      )
    ).rows.map((r) => r.id),
  );
  return { after_dark: [...ad.filter((id) => !covered.has(id)), ...twins.filter((id) => !ad.includes(id))], pg };
}

/**
 * Their best pictures (bestOf) with no SFW twin yet, best first (most stars, then newest): what "Make SFW twins of my
 * best" works through (David, 2026-10-29, to fill the side of the showcase everyone sees). Never a twin of a twin, nor
 * a clip.
 */
export async function twinCandidates(db: Db, owner: string): Promise<string[]> {
  const best = (await bestOf(db, owner)).after_dark;
  if (!best.length) return [];
  return (
    await db.query<{ id: string }>(
      `select i.id from adult_images i
        where i.id = any($2::text[]) and i.owner_id = $1 and i.status = 'ready' and i.kind in ('scene', 'baseline') and i.mime like 'image/%' and i.twin_of is null
          and not exists (select 1 from adult_images t where t.twin_of = i.id and t.status = 'ready')
          and not exists (select 1 from studio_pg_pictures p where p.twin_of = i.id)
        order by (select max(r.rating) from adult_media_ratings r where r.item_id = i.id) desc nulls last, i.created_at desc`,
      [owner, best],
    )
  ).rows.map((r) => r.id);
}

/** How many twins are drawn at once: each is an edit of a minute or so, and a batch has to fit in one request. */
export const TWIN_BATCH = 3;

/**
 * The next few twins of their best (twinCandidates), drawn together through sfwTwin, so every rule of a twin holds:
 * safe mode, the PG check, admins free and anyone else paying for each. `skip`: ones that didn't come through
 * earlier, so a run moves on past them. Each one made is left for "Publish my best work" to post.
 */
export async function twinBest(
  db: Db,
  owner: string,
  baseUrl: string,
  skip: readonly string[] = [],
): Promise<{ ok: true; made: { original: string; id: string; where: "pg" | "after_dark" }[]; failed: { original: string; message: string }[]; left: number }> {
  const todo = (await twinCandidates(db, owner)).filter((id) => !skip.includes(id));
  const batch = todo.slice(0, TWIN_BATCH);
  const { sfwTwin } = await import("./adult/sfw-twin");
  const results = await Promise.all(batch.map((id) => sfwTwin(db, owner, id, baseUrl).catch((err: unknown) => ({ ok: false as const, status: 500, error: "error", message: err instanceof Error ? err.message.slice(0, 160) : "error" }))));
  const made: { original: string; id: string; where: "pg" | "after_dark" }[] = [];
  const failed: { original: string; message: string }[] = [];
  results.forEach((r, i) => {
    if (r.ok) made.push({ original: batch[i], id: r.picture.id, where: r.where });
    else failed.push({ original: batch[i], message: r.message });
  });
  return { ok: true, made, failed, left: todo.length - batch.length };
}

/** Publishes the owner's best (bestOf) under their handle: each as one post would be, those already up left as they are. */
export async function publishBest(db: Db, owner: string): Promise<{ ok: true; published: number; already: number; failed: number } | Fail> {
  if (!(await creatorProfile(db, owner))) return fail(409, "no_profile", "Pick your creator handle first.");
  const best = await bestOf(db, owner);
  const existing = new Set(
    (await db.query<{ media_id: string }>(`select media_id from showcase_posts where owner_id = $1`, [owner])).rows.map((r) => r.media_id),
  );
  let published = 0;
  let already = 0;
  let failed = 0;
  for (const [source, ids] of [["after_dark", best.after_dark], ["pg", best.pg]] as const) {
    for (const media_id of ids) {
      if (existing.has(media_id)) {
        already++;
        continue;
      }
      const r = await publish(db, owner, { source, media_id });
      if (r.ok) published++;
      else failed++;
    }
  }
  return { ok: true, published, already, failed };
}
