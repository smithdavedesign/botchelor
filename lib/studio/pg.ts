/**
 * The PG Studio (plan PR 3, ~/.claude/plans/allow-studio-for-after-memoized-bird.md; David, 2026-10-25: "a Studio for
 * regular characters too … safe mode"): photo shoots of an owner's own character for the show, at /characters/[id]/studio.
 * It reuses nothing of After Dark's menus or models, and keeps nothing explicit:
 *
 *  - **Who:** the character's owner (signed in), and the show's own for anyone signed in: the house cast and the
 *    Botchelor originals (David, 2026-12-01: "Why are the new characters the originals not available in the sfw
 *    studio?"; before, an admin only, and the house cast only). Never another person's character. What anyone makes is
 *    their own (studio_pg_pictures.owner_id); what changes the character itself (its profile picture, its Photos, its
 *    date photos, texts) stays the owner's (`own`). Open to everyone since its live test (2026-10-25);
 *    `studio.pg.open_to: "admins"` closes it to all but admins again (lib/adult/studio-config.ts).
 *  - **A shoot:** the menus' picks (lib/studio/pg-catalog.ts) and their own words, checked by checkPgPictureText first;
 *    `shoot_size` pictures drawn in Venice's safe mode, from their portrait (the face kept) when they have one, else from
 *    their look's words.
 *  - **The check:** every picture through checkRating (one Venice vision call: clothing and age). Only `pg` and
 *    `suggestive` are kept, each with that rating; nudity, sex, anyone not clearly an adult, or no verdict: discarded.
 *  - **Price:** `price` tokens a shoot, taken first and given back whole when nothing came through; the first shoot of
 *    each character free (while the site's `free_per_day` lasts); admins free. Each person's pictures a month are capped.
 *  - **Where it's kept:** studio_pg_pictures, bytes in the bucket under studio-pg/; only the owner (or an admin) sees them
 *    (app/api/studio/pictures/[id]).
 *  - **Identity pack (the creator suite):** eight views of them from their portrait (lib/studio/identity-views.ts), each
 *    checked like a shoot's pictures, for `identity_price` (fewer, a redraw, for their share of it).
 *  - **Native sizes and carousels (the creator suite):** a shoot in the shape it's posted in (lib/studio/formats.ts), and
 *    one picture's moment from six angles for `carousel_price`.
 */
import { postsOf } from "../showcase";
import { createHash } from "node:crypto";
import { isAdmin } from "../admins";
import { originalSql } from "../house-bots";
import { episodeAllowance, refundBoughtTokens, spendBoughtTokens } from "../allowance";
import { loadCharacter, type Character } from "../character";
import { ALL_HOUSE_CHARACTERS } from "../house";
import { withoutLooksNoun } from "../looks";
import type { Db } from "../db";
import { keepBytes } from "../object-store";
import { characterPortrait, showStyleOf } from "../portraits";
import { portraitPathSql } from "../portrait-sql";
import { checkPgPictureText } from "../safety";
import { checkRating } from "../adult/moderation";
import { adultKeys, getAdultSettings } from "../adult/settings";
import { PG_CAROUSEL_ANGLES, PG_GROUPS, PG_NEGATIVE, pgCarouselPrompt, pgShootPrompt, pgTagsOf, planPgShoot, planWords, type PgChoices, type PgSubject, type PgTag } from "./pg-catalog";
import { veniceSize } from "../adult/media";
import { fitRatio } from "../media-tools/image";
import { readBytes } from "../object-store";
import { askRatio, ratioOf, ratiosFor, sizeFor, type FormatId } from "./formats";
import { getLibrary, type MyPlace, type MyPrompt } from "./library";
import { identityPackOf, keepIdentityView, type IdentityPack } from "./identity-pack";
import { photoPartners, pinnedOf, unpinPhoto } from "./profile-photos";
import { IDENTITY_VIEW_IDS, identityPrice, identityViewPrompt, type IdentityViewId } from "./identity-views";
import { assertGenerating } from "../compute";
import { GENERATE_TIMEOUT_MS, readCapped, TooLargeError, timeoutSignal } from "../fetch-limits";

export type PgFail = { ok: false; status: number; error: string; message: string };
const fail = (status: number, error: string, message: string): PgFail => ({ ok: false, status, error, message });

export type PgConfig = Awaited<ReturnType<typeof getAdultSettings>>["studio"]["pg"];
/** `own`: the viewer's own character, whose profile, Photos and texts their pictures may go to. */
export type PgAccess = { ok: true; character: Character; admin: boolean; config: PgConfig; own: boolean } | PgFail;

/**
 * SQL on `alias` (a characters row): one of the show's own, whose Studio is open to everyone: the house cast, or a public
 * Botchelor original (lib/house-bots.ts originalSql: made by the show's own cast script).
 */
export const pgShowsOwnSql = (alias: string): string =>
  `(${alias}.is_house or (${alias}.created_via = 'mcp' and ${alias}.visibility = 'public' and coalesce(${originalSql(`${alias}.owner_id`)}, false)))`;

/** Whether this character is one of the show's own (pgShowsOwnSql). */
async function isPgShowsOwn(db: Db, characterId: string): Promise<boolean> {
  return (await db.query(`select 1 from characters c where c.id = $1 and ${pgShowsOwnSql("c")}`, [characterId])).rows.length > 0;
}

/** Where one of the show's own sits in the PG Studio's picker (app/studio/page.tsx): the house cast, or an original. */
export type PgShowCastMember = { id: string; name: string; hue: number | null; portrait: string | null; house: boolean; group: "cast" | "originals" };

/** Everyone whose PG Studio is open to anyone (pgShowsOwnSql): a name and a face each, the house cast then the originals, A to Z. */
export async function pgShowCast(db: Db): Promise<PgShowCastMember[]> {
  const { rows } = await db.query<{ id: string; name: string; hue: number | null; portrait: string | null; is_house: boolean }>(
    `select c.id, c.name, c.avatar_hue as hue, ${portraitPathSql("c")} as portrait, c.is_house from characters c where ${pgShowsOwnSql("c")} order by c.name`,
  );
  return rows.map((r) => ({ id: r.id, name: r.name, hue: r.hue, portrait: r.portrait, house: r.is_house, group: r.is_house ? "cast" : "originals" }));
}

/** Whether this viewer may open the PG Studio for this character: their own, or one of the show's own. */
export async function pgAccess(db: Db, viewer: string | null, characterId: string): Promise<PgAccess> {
  if (!viewer) return fail(401, "sign_in", "Sign in to use the Studio.");
  // All at once (2026-11-04 performance audit): the character is read even when the Studio turns out closed.
  const [settings, admin, c, shows] = await Promise.all([getAdultSettings(db), isAdmin(db, viewer), loadCharacter(db, characterId, viewer), isPgShowsOwn(db, characterId)]);
  return pgAccessFor(viewer, settings.studio.pg, admin, c, shows);
}

/**
 * pgAccess's rules, for a caller that has already read the settings, the viewer's admin flag and the character.
 * `showsOwn`: the character is one of the show's own (pgShowsOwnSql), which opens its Studio to everyone. Left out, only
 * the owner's (and an admin's house cast): date photos (lib/studio/date-photos.ts) go to the character's own page and
 * texts, so they stay the owner's.
 */
export function pgAccessFor(viewer: string, config: PgConfig, admin: boolean, c: Character | null, showsOwn = false): PgAccess {
  if (config.open_to === "admins" && !admin) return fail(404, "not_found", "The Studio isn't open yet.");
  const own = c?.ownerId === viewer;
  if (!c || (c.offShow && !own)) return fail(404, "not_found", "No character with that id.");
  if (!own && !(admin && c.house) && !showsOwn) return fail(404, "not_found", "The Studio is for your own characters and the show's.");
  return { ok: true, character: c, admin, config, own };
}

/** He, she or a person, from their pronouns. */
const nounOf = (c: Pick<Character, "pronouns">): PgSubject["noun"] => (c.pronouns?.startsWith("she") ? "woman" : c.pronouns?.startsWith("he") ? "man" : "person");

/** Who the picture shows: the house cast's own look line, else their sheet's appearance; dropped if it isn't PG words. */
export function pgSubject(c: Character): PgSubject {
  const raw = (ALL_HOUSE_CHARACTERS.find((h) => h.id === c.id)?.look ?? c.look.physical ?? c.look.appearance ?? "").trim().replace(/[.\s]+$/, "");
  // "a 30-year-old woman, Black, …": the prompt names the person, so the looks line's "Black woman" loses its noun.
  const look = withoutLooksNoun(raw.replace(/^an?\s+((?:[\w-]+\s+)?)(?:man|woman|person)\b\s*/i, "$1").replace(/^,\s*/, "")).slice(0, 300);
  return { noun: nounOf(c), age: c.age, look: look && checkPgPictureText({ look }).ok ? look : "", style: showStyleOf(c) };
}

/** Their face for the edit: the house cast's reviewed portrait (a link), else their newest approved pg portrait's bytes. */
export async function faceReference(db: Db, c: Character, baseUrl: string): Promise<string | null> {
  const house = characterPortrait(c.id);
  if (house) return new URL(house, baseUrl).toString();
  const r = await db
    .query<{ url: string | null }>(
      `select url from character_assets where character_id = $1 and kind = 'portrait' and review_status = 'approved' and content_rating = 'pg' and url is not null
        order by created_at desc limit 1`,
      [c.id],
    )
    .catch(() => null);
  const url = r?.rows[0]?.url ?? null;
  if (!url) return null;
  if (url.startsWith("data:image/")) return url;
  return url.startsWith("/cast/") ? new URL(url, baseUrl).toString() : null;
}

/* ------------------------------------------------- drawing ------------------------------------------------- */

const VENICE = "https://api.venice.ai/api/v1";
const MAX_BYTES = 20 * 1024 * 1024;
type Fetch = typeof fetch;
let testFetch: Fetch | null = null;
/** Tests stub the picture model's calls. */
export function setPgStudioFetchForTests(f: Fetch | null): void {
  testFetch = f;
}
const doFetch: Fetch = (...a) => (testFetch ?? fetch)(...a);

/**
 * One picture in Venice's safe mode, in the shape asked (native sizes): an edit of `images` (their face first) when
 * there are any, else a new picture from words. A new picture's size the way its model takes one (veniceSize: Qwen
 * Image 3 refuses a width and height, 400 "Use aspect_ratio", so a shoot of someone with no portrait drew nothing).
 */
export async function drawPg(key: string, config: PgConfig, prompt: string, images: string[], ratio = "3:4"): Promise<{ bytes: Buffer; mime: string }> {
  const size = sizeFor(ratio);
  assertGenerating(); // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5)
  const res = images.length
    ? await doFetch(`${VENICE}/image/multi-edit`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ modelId: config.edit_model, prompt, images, safe_mode: true, aspect_ratio: askRatio(ratio, ratiosFor("venice", config.edit_model)), output_format: "png" }),
        signal: timeoutSignal(GENERATE_TIMEOUT_MS),
      })
    : await doFetch(`${VENICE}/image/generate`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ model: config.new_model, prompt, negative_prompt: PG_NEGATIVE, ...veniceSize(config.new_model, size.width, size.height, ratio), format: "png", safe_mode: true, hide_watermark: true }),
        signal: timeoutSignal(GENERATE_TIMEOUT_MS),
      });
  if (!res.ok) throw new Error(`Venice ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}`);
  // Venice's safe mode blurs what it judges adult and says so: never kept.
  if (res.headers.get("x-venice-is-blurred") === "true" || res.headers.get("x-venice-is-content-violation") === "true") throw new Error("Venice's safe mode flagged it");
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  let bytes: Buffer;
  let mime = "image/png";
  if (type.startsWith("image/")) {
    // Counted as it streams in: over MAX_BYTES it is refused below as no usable picture.
    bytes = await readCapped(res, MAX_BYTES).catch((err: unknown) => (err instanceof TooLargeError ? Buffer.alloc(0) : Promise.reject(err)));
    mime = type;
  } else {
    const b64 = ((await res.json().catch(() => ({}))) as { images?: string[] }).images?.[0];
    if (!b64) throw new Error("Venice returned no picture");
    bytes = Buffer.from(b64.replace(/^data:[^,]*,/, ""), "base64");
  }
  if (!bytes.length || bytes.length > MAX_BYTES) throw new Error("Venice returned no usable picture");
  return fitRatio({ bytes, mime }, ratio);
}

const REFUSED = fail(422, "refused", "That picture didn't pass the check, so it wasn't kept.");

/** What the PG Studio's pictures need: its settings, and whether Venice's key is saved (nothing is drawn without it). */
export async function pgSetUp(db: Db): Promise<{ config: PgConfig; ready: boolean }> {
  const [settings, keys] = await Promise.all([getAdultSettings(db), adultKeys(db)]);
  return { config: settings.studio.pg, ready: Boolean(keys.venice) };
}

export type PgDrawn = { ok: true; bytes: Buffer; mime: string; model: string; usd: number } | (PgFail & { /** What it cost us anyway: Venice was asked and drew it. */ usd: number });

/**
 * One PG picture for the show outside the Studio's own pages (the companion's picture of the moment,
 * lib/companion-picture.ts): `prompt` checked with the Studio's word check first, drawn in Venice's safe mode as a
 * shoot's are (an edit of `images`, their face first, when there are any), then held to the Studio's check
 * (checkRating) and kept only when it's rated `pg`: a picture someone didn't compose themselves goes nowhere
 * suggestive. Nothing is kept here; `usd` is what it cost us (`studio.pg.usd`) once Venice drew it, kept or not.
 */
export async function drawCheckedPg(db: Db, input: { prompt: string; images: string[]; ratio?: string }): Promise<PgDrawn> {
  const none = (f: PgFail, usd = 0) => ({ ...f, usd });
  if (!checkPgPictureText({ prompt: input.prompt }).ok) return none(fail(422, "not_allowed", "That moment can't be pictured here: the show keeps its pictures for everyone."));
  const [settings, keys] = await Promise.all([getAdultSettings(db), adultKeys(db)]);
  if (!keys.venice) return none(fail(409, "not_set_up", "Pictures aren't available right now."));
  const config = settings.studio.pg;
  const model = input.images.length ? config.edit_model : config.new_model;
  let file: { bytes: Buffer; mime: string };
  try {
    file = await drawPg(keys.venice, config, input.prompt, input.images, input.ratio ?? "3:4");
  } catch (err) {
    const why = err instanceof Error ? err.message.slice(0, 200) : "error";
    // Venice's safe mode flagging it is a refusal; anything else, a failure to try again.
    // Safe mode flagging it is a refusal (drawn, so paid for); anything else, a failure to try again.
    return /safe mode flagged/i.test(why) ? none(REFUSED, config.usd) : none(fail(502, "failed", `The picture didn't come (${why}).`));
  }
  const v = await checkRating(db, { base64: file.bytes.toString("base64"), mime: file.mime });
  if (!v.ok) return none(v.checked ? REFUSED : fail(503, "unchecked", "The picture couldn't be checked just now, so it wasn't kept."), config.usd);
  if (v.rating !== "pg") return none(REFUSED, config.usd);
  return { ok: true, bytes: file.bytes, mime: file.mime, model, usd: config.usd };
}

/* ------------------------------------------------- state ------------------------------------------------- */

export type PgPicture = {
  id: string;
  rating: "pg" | "suggestive";
  created_at: string;
  shoot_id: string | null;
  aspect?: string | null;
  post?: { id: string; status: string } | null;
  /** What made it and where (the gallery's filters, lib/media-filter.ts). */
  tags?: PgTag[];
  /** On the character's profile (lib/studio/profile-photos.ts). */
  pinned?: boolean;
};
export type PgShoot = { id: string; status: string; asked: number; made: number; tokens: number; free: boolean; error: string | null; created_at: string };
export type PgState = {
  /** `private`: only its owner sees the character, so its pictures aren't offered for the showcase. */
  /** `own`: theirs, so a picture can be its profile picture, go in its Photos or its texts; else one of the show's own. */
  character: { id: string; name: string; house: boolean; face: boolean; private: boolean; own: boolean };
  groups: typeof PG_GROUPS;
  pictures: PgPicture[];
  shoots: PgShoot[];
  price: number;
  /** This shoot would be free: the character's first, the site's free shoots not used up, or an admin. */
  free: boolean;
  shoot_size: number;
  tokens: number;
  left_this_month: number;
  admin: boolean;
  /** Their own safe venues and prompts (lib/studio/library.ts), for the Where menu and the words box. */
  library: { places: MyPlace[]; prompts: MyPrompt[] };
  /** Their identity pack's views (the creator suite), and what all eight cost. */
  identity_pack: IdentityPack;
  identity_price: number;
  /** A carousel's price (one picture's moment from six angles). */
  carousel_price: number;
  /** Who a photo can be sent to in their texts: the characters this one has dated, of other people's. */
  partners: { character_id: string; name: string }[];
};

/**
 * Which face a view was drawn from, as kept with it: the portrait's path (the same on every host), or a hash of the
 * picture itself. A new portrait, and the old views say so.
 */
export function faceKey(face: string): string {
  if (face.startsWith("data:")) return createHash("sha256").update(face).digest("hex").slice(0, 24);
  try {
    return new URL(face).pathname;
  } catch {
    return face.slice(0, 200);
  }
}

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
};

async function picturesThisMonth(db: Db, viewer: string): Promise<number> {
  return (await db.query<{ n: number }>(`select count(*)::int as n from studio_pg_pictures where owner_id = $1 and created_at >= $2`, [viewer, monthStart()])).rows[0]?.n ?? 0;
}

/** Whether the next shoot of this character is the free first one (and today's free shoots aren't used up). */
async function firstShootFree(db: Db, viewer: string, characterId: string, config: PgConfig): Promise<boolean> {
  if (!config.free_first_shoot) return false;
  const r = (
    await db.query<{ mine: number; today: number }>(
      `select count(*) filter (where owner_id = $1 and character_id = $2 and kind = 'shoot' and (made > 0 or status = 'making'))::int as mine,
              count(*) filter (where free and created_at > now() - interval '1 day')::int as today
         from studio_pg_shoots`,
      [viewer, characterId],
    )
  ).rows[0];
  return (r?.mine ?? 0) === 0 && (r?.today ?? 0) < config.free_per_day;
}

export async function pgState(db: Db, viewer: string | null, characterId: string, baseUrl: string): Promise<{ ok: true; state: PgState } | PgFail> {
  const access = await pgAccess(db, viewer, characterId);
  if (!access.ok) return access;
  const { character: c, config, admin, own } = access;
  const [pictures, shoots, allowance, used, free, face, library, hidden] = await Promise.all([
    db.query<{ id: string; content_rating: "pg" | "suggestive"; created_at: Date; shoot_id: string | null; aspect: string | null; tags: PgTag[] | null }>(
      `select id, content_rating, created_at, shoot_id, aspect, tags from studio_pg_pictures where owner_id = $1 and character_id = $2 order by created_at desc limit 120`,
      [viewer, c.id],
    ),
    db.query<{ id: string; status: string; asked: number; made: number; tokens: number; free: boolean; error: string | null; created_at: Date }>(
      `select id, status, asked, made, tokens, free, error, created_at from studio_pg_shoots where owner_id = $1 and character_id = $2 order by created_at desc limit 20`,
      [viewer, c.id],
    ),
    episodeAllowance(db, viewer!),
    picturesThisMonth(db, viewer!),
    firstShootFree(db, viewer!, c.id, config),
    faceReference(db, c, baseUrl),
    getLibrary(db, viewer!, { safeOnly: true }).catch(() => ({ places: [], prompts: [], roleplays: [] })),
    db.query<{ private: boolean }>(`select visibility = 'private' as private from characters where id = $1`, [c.id]),
  ]);
  // Which are on the showcase (lib/showcase.ts), for each tile's 📣.
  const [posts, pinned, partners] = await Promise.all([
    postsOf(db, viewer!, "pg", pictures.rows.map((p) => p.id)),
    pinnedOf(db, viewer!, pictures.rows.map((p) => p.id)),
    // Texts are the owner's: nobody sends a picture as one of the show's own (lib/studio/profile-photos.ts).
    own ? photoPartners(db, viewer!, c.id).catch(() => []) : [],
  ]);
  return {
    ok: true,
    state: {
      character: { id: c.id, name: c.name, house: c.house, face: Boolean(face), private: hidden.rows[0]?.private === true, own },
      groups: PG_GROUPS,
      pictures: pictures.rows.map((p) => ({ id: p.id, rating: p.content_rating, created_at: new Date(p.created_at).toISOString(), shoot_id: p.shoot_id, aspect: p.aspect, post: posts[p.id] ?? null, pinned: pinned.has(p.id), tags: (Array.isArray(p.tags) ? p.tags : []).filter((t) => t.kind === "made" || t.kind === "place") })),
      shoots: shoots.rows.map((s) => ({ ...s, created_at: new Date(s.created_at).toISOString() })),
      price: config.price,
      free: admin || free,
      shoot_size: config.shoot_size,
      tokens: allowance.pack_left,
      left_this_month: Math.max(0, config.monthly_cap - used),
      admin,
      library: { places: library.places, prompts: library.prompts },
      identity_pack: await identityPackOf(db, viewer!, c.id, "pg", face ? faceKey(face) : null),
      identity_price: config.identity_price,
      carousel_price: config.carousel_price,
      partners,
    },
  };
}

/* ------------------------------------------------- a shoot ------------------------------------------------- */

export type PgShootResult = { ok: true; shoot: PgShoot; pictures: PgPicture[]; refunded: boolean; message: string | null; misses?: number } | PgFail;

let pauses = true;
/** Tests skip the pause between checks. */
export function setPgStudioPausesForTests(on: boolean): void {
  pauses = on;
}
const CHECK_GAP_MS = 800;

export async function pgShoot(db: Db, viewer: string | null, characterId: string, choices: PgChoices, baseUrl: string, opts: { format?: FormatId } = {}): Promise<PgShootResult> {
  const access = await pgAccess(db, viewer, characterId);
  if (!access.ok) return access;
  const { character: c, config, admin } = access;
  const owner = viewer!;
  const planned = planPgShoot(choices);
  if (!planned.ok) return fail(422, planned.error, planned.message);
  const { plan } = planned;
  // The owner's words and every pick's words: the strict PG word check first (nothing spent on a refusal).
  const words = checkPgPictureText({ words: planWords(plan) });
  if (!words.ok) {
    const why = words.reason === "real_person" ? "no real or famous people" : words.reason === "minor" ? "everyone shown is an adult" : "the Studio keeps pictures for everyone (no underwear, nudity or anything sexual)";
    return fail(422, "not_allowed", `That can't be shot here: ${why}.`);
  }
  const keys = await adultKeys(db);
  if (!keys.venice) return fail(409, "not_set_up", "The Studio needs a Venice key in the settings.");
  const asked = config.shoot_size;
  const used = await picturesThisMonth(db, owner);
  if (!admin && used + asked > config.monthly_cap) return fail(429, "over_cap", `That's ${asked} and ${Math.max(0, config.monthly_cap - used)} are left this month. They reset on the 1st.`);
  const free = !admin && (await firstShootFree(db, owner, c.id, config));
  const tokens = admin || free ? 0 : config.price;
  if (tokens > 0 && !(await spendBoughtTokens(db, owner, tokens))) return fail(402, "needs_tokens", `A shoot is ${tokens} token${tokens === 1 ? "" : "s"}. Get more on the shop page.`);
  const face = await faceReference(db, c, baseUrl);
  const prompt = pgShootPrompt(plan, pgSubject(c), Boolean(face));
  const ratio = ratioOf(opts.format);
  const id = crypto.randomUUID();
  await db.query(
    `insert into studio_pg_shoots (id, owner_id, character_id, choices, model, tokens, free, asked, status) values ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, 'making')`,
    [id, owner, c.id, JSON.stringify(opts.format && opts.format !== "portrait" ? { ...choices, format: opts.format } : choices), face ? config.edit_model : config.new_model, tokens, free, asked],
  );
  const drawn = await Promise.all(
    Array.from({ length: asked }, () => drawPg(keys.venice!, config, prompt, face ? [face] : [], ratio).then((file) => ({ file }), (err: unknown) => ({ error: err instanceof Error ? err.message.slice(0, 200) : "error" }))),
  );
  const kept: PgPicture[] = [];
  let lastError: string | null = null;
  let checked = 0;
  for (const d of drawn) {
    if ("error" in d) {
      lastError = d.error;
      continue;
    }
    if (checked++ && pauses) await new Promise((r) => setTimeout(r, CHECK_GAP_MS));
    const v = await checkRating(db, { base64: d.file.bytes.toString("base64"), mime: d.file.mime }, { beach: plan.beach });
    if (!v.ok) {
      lastError = v.reason;
      continue;
    }
    const pid = crypto.randomUUID();
    const store = await keepBytes("studio-pg", pid, d.file.bytes, d.file.mime);
    await db.query(
      `insert into studio_pg_pictures (id, owner_id, character_id, shoot_id, prompt, mime, data, object_key, content_rating, clothing, model, aspect, tags)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)`,
      [pid, owner, c.id, id, prompt.slice(0, 2000), d.file.mime, store.data, store.object_key, v.rating, v.clothing, face ? config.edit_model : config.new_model, ratio, JSON.stringify(pgTagsOf(choices, "shoot"))],
    );
    kept.push({ id: pid, rating: v.rating, created_at: new Date().toISOString(), shoot_id: id, aspect: ratio });
  }
  const made = kept.length;
  const refunded = made === 0 && tokens > 0;
  if (refunded) await refundBoughtTokens(db, owner, tokens);
  const status = made === 0 ? "failed" : made < asked ? "partial" : "ready";
  await db.query(`update studio_pg_shoots set made = $2, status = $3, error = $4, tokens = $5 where id = $1`, [id, made, status, lastError, refunded ? 0 : tokens]);
  const message =
    made === 0
      ? `Nothing came through${lastError ? ` (${lastError})` : ""}.${refunded ? " Your tokens are back." : free ? " Your free shoot is still there." : ""}`
      : made < asked
        ? `${made} of ${asked} came through; the rest didn't pass the Studio's check or failed to draw.`
        : null;
  return {
    ok: true,
    shoot: { id, status, asked, made, tokens: refunded ? 0 : tokens, free, error: lastError, created_at: new Date().toISOString() },
    pictures: kept,
    refunded,
    message,
  };
}

/**
 * The identity pack in the PG Studio (the creator suite, 2026-10-26; lib/studio/identity-views.ts): eight views of them,
 * each an edit of their portrait in Venice's safe mode, four at a time, each checked as a shoot's are and kept as a
 * picture of theirs (a view that doesn't pass isn't kept). All eight for `identity_price`, or the ones asked for (a
 * redraw) for their share of it; admins free; given back whole when nothing came through. They count against the
 * month's pictures, and never use up the free first shoot.
 */
export async function pgIdentityPack(db: Db, viewer: string | null, characterId: string, input: { views?: IdentityViewId[] }, baseUrl: string): Promise<PgShootResult> {
  const access = await pgAccess(db, viewer, characterId);
  if (!access.ok) return access;
  const { character: c, config, admin } = access;
  const owner = viewer!;
  const views = input.views?.length ? IDENTITY_VIEW_IDS.filter((v) => input.views!.includes(v)) : [...IDENTITY_VIEW_IDS];
  if (!views.length) return fail(422, "unknown_view", "Pick the views to draw.");
  const face = await faceReference(db, c, baseUrl);
  if (!face) return fail(409, "no_face", "Give them a portrait first: the pack is drawn from their face.");
  const keys = await adultKeys(db);
  if (!keys.venice) return fail(409, "not_set_up", "The Studio needs a Venice key in the settings.");
  const asked = views.length;
  const used = await picturesThisMonth(db, owner);
  if (!admin && used + asked > config.monthly_cap) return fail(429, "over_cap", `That's ${asked} and ${Math.max(0, config.monthly_cap - used)} are left this month. They reset on the 1st.`);
  const tokens = admin ? 0 : identityPrice(config.identity_price, asked);
  if (tokens > 0 && !(await spendBoughtTokens(db, owner, tokens))) return fail(402, "needs_tokens", `That's ${tokens} token${tokens === 1 ? "" : "s"}. Get more on the shop page.`);
  return drawIdentityViews(db, { owner, c, config, venice: keys.venice, face, views, tokens });
}

/**
 * The show's own identity views of an agent-made character (the recast, 2026-11-02: every recast character gets a
 * full-body reference): the pack's drawing and check exactly, kept as its owner's pictures, but the show pays (no tokens,
 * no monthly cap, whatever the Studio's opening). `outfit`: what they wear in it (their costume), in the show's PG words.
 * The caller (an admin route) decides who may ask.
 */
export async function showIdentityViews(
  db: Db,
  characterId: string,
  views: IdentityViewId[],
  baseUrl: string,
  outfit: string | null = null,
  opts: { accept?: IdentityAccept; keepOnMiss?: boolean } = {},
): Promise<PgShootResult> {
  const c = await loadCharacter(db, characterId);
  if (!c || c.house || !c.ownerId) return fail(404, "not_found", "No owned character with that id.");
  const wanted = IDENTITY_VIEW_IDS.filter((v) => views.includes(v));
  if (!wanted.length) return fail(422, "unknown_view", "Pick the views to draw.");
  const worn = outfit?.trim() || null;
  if (worn && !checkPgPictureText({ outfit: worn }).ok) return fail(422, "content_rejected", "The outfit's words don't pass the show's PG check.");
  const face = await faceReference(db, c, baseUrl);
  if (!face) return fail(409, "no_face", "Give them a portrait first: the pack is drawn from their face.");
  const keys = await adultKeys(db);
  if (!keys.venice) return fail(409, "not_set_up", "The Studio needs a Venice key in the settings.");
  const config = (await getAdultSettings(db)).studio.pg;
  return drawIdentityViews(db, { owner: c.ownerId, c, config, venice: keys.venice, face, views: wanted, tokens: 0, outfit: worn, pgOnly: true, ...opts });
}

/**
 * A further test a view must pass to be kept (the recast's "does it read as them?"): true passes, false misses, null
 * couldn't tell (kept). `keepOnMiss` keeps a miss anyway and only counts it (the last try, flagged for review).
 */
export type IdentityAccept = (file: { bytes: Buffer; mime: string }) => Promise<boolean | null>;

/** Draws, checks and keeps identity views (the pack's core): `tokens` were already taken, and are given back if none come through. */
async function drawIdentityViews(
  db: Db,
  args: {
    owner: string;
    c: Character;
    config: PgConfig;
    venice: string;
    face: string;
    views: IdentityViewId[];
    tokens: number;
    outfit?: string | null;
    pgOnly?: boolean;
    accept?: IdentityAccept;
    keepOnMiss?: boolean;
  },
): Promise<PgShootResult> {
  const { owner, c, config, face, views, tokens } = args;
  const keys = { venice: args.venice };
  const asked = views.length;
  const subject = pgSubject(c);
  let misses = 0;
  const from = faceKey(face);
  const id = crypto.randomUUID();
  await db.query(
    `insert into studio_pg_shoots (id, owner_id, character_id, choices, model, tokens, free, asked, status, kind) values ($1, $2, $3, $4::jsonb, $5, $6, false, $7, 'making', 'identity')`,
    [id, owner, c.id, JSON.stringify({ views }), config.edit_model, tokens, asked],
  );
  const drawn: ({ view: IdentityViewId; prompt: string } & ({ file: { bytes: Buffer; mime: string } } | { error: string }))[] = [];
  for (let i = 0; i < views.length; i += 4) {
    const batch = views.slice(i, i + 4).map((view) => {
      const prompt = identityViewPrompt(view, subject, { pg: true, outfit: args.outfit ?? null });
      return drawPg(keys.venice!, config, prompt, [face]).then(
        (file) => ({ view, prompt, file }),
        (err: unknown) => ({ view, prompt, error: err instanceof Error ? err.message.slice(0, 200) : "error" }),
      );
    });
    drawn.push(...(await Promise.all(batch)));
  }
  const kept: PgPicture[] = [];
  let lastError: string | null = null;
  let checked = 0;
  for (const d of drawn) {
    if ("error" in d) {
      lastError = d.error;
      continue;
    }
    if (checked++ && pauses) await new Promise((r) => setTimeout(r, CHECK_GAP_MS));
    const v = await checkRating(db, { base64: d.file.bytes.toString("base64"), mime: d.file.mime }, { beach: false });
    if (!v.ok) {
      lastError = v.reason;
      continue;
    }
    // The show's own views (showIdentityViews) are references for its PG pictures: clothed only.
    if (args.pgOnly && v.rating !== "pg") {
      lastError = "the PG check rated it suggestive";
      continue;
    }
    if (args.accept && (await args.accept(d.file)) === false) {
      misses += 1;
      if (!args.keepOnMiss) {
        lastError = "it doesn't read as them";
        continue;
      }
    }
    const pid = crypto.randomUUID();
    const store = await keepBytes("studio-pg", pid, d.file.bytes, d.file.mime);
    await db.query(
      `insert into studio_pg_pictures (id, owner_id, character_id, shoot_id, prompt, mime, data, object_key, content_rating, clothing, model, tags)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
      [pid, owner, c.id, id, d.prompt.slice(0, 2000), d.file.mime, store.data, store.object_key, v.rating, v.clothing, config.edit_model, JSON.stringify([{ kind: "made", value: "identity" }, { kind: "view", value: d.view }])],
    );
    await keepIdentityView(db, owner, c.id, "pg", d.view, pid, from);
    kept.push({ id: pid, rating: v.rating, created_at: new Date().toISOString(), shoot_id: id });
  }
  const made = kept.length;
  const refunded = made === 0 && tokens > 0;
  if (refunded) await refundBoughtTokens(db, owner, tokens);
  const status = made === 0 ? "failed" : made < asked ? "partial" : "ready";
  await db.query(`update studio_pg_shoots set made = $2, status = $3, error = $4, tokens = $5 where id = $1`, [id, made, status, lastError, refunded ? 0 : tokens]);
  const message =
    made === 0
      ? `Nothing came through${lastError ? ` (${lastError})` : ""}.${refunded ? " Your tokens are back." : ""}`
      : made < asked
        ? `${made} of ${asked} views came through; the rest didn't pass the Studio's check or failed to draw. Tap one to draw it again.`
        : null;
  return {
    ok: true,
    shoot: { id, status, asked, made, tokens: refunded ? 0 : tokens, free: false, error: lastError, created_at: new Date().toISOString() },
    pictures: kept,
    refunded,
    message,
    ...(args.accept ? { misses } : {}),
  };
}

/**
 * A PG carousel (the creator suite, 2026-10-26): one of their pictures, the very moment from six angles
 * (PG_CAROUSEL_ANGLES), in the feed's 4:5 unless asked otherwise. Drawn from their portrait and the picture itself (sent
 * as it is: a provider can't open our pictures' links), each checked as a shoot's are, for `carousel_price` (admins
 * free), given back whole when nothing came through, and counted against the month's pictures.
 */
export async function pgCarousel(db: Db, viewer: string | null, characterId: string, input: { picture_id: string; format?: FormatId }, baseUrl: string): Promise<PgShootResult> {
  const access = await pgAccess(db, viewer, characterId);
  if (!access.ok) return access;
  const { character: c, config, admin } = access;
  const owner = viewer!;
  const src = (
    await db.query<{ id: string; mime: string; data: Buffer | Uint8Array | null; object_key: string | null; clothing: string | null; tags: PgTag[] | null }>(
      `select id, mime, data, object_key, clothing, tags from studio_pg_pictures where id = $1 and owner_id = $2 and character_id = $3`,
      [input.picture_id, owner, c.id],
    )
  ).rows[0];
  if (!src) return fail(404, "not_found", "Pick one of your pictures of them.");
  const bytes = await readBytes(src);
  if (!bytes) return fail(404, "not_found", "That picture's file is missing.");
  // What it shows goes with each angle of it.
  const srcTags = Array.isArray(src.tags) ? src.tags : [];
  const keys = await adultKeys(db);
  if (!keys.venice) return fail(409, "not_set_up", "The Studio needs a Venice key in the settings.");
  const asked = PG_CAROUSEL_ANGLES.length;
  const used = await picturesThisMonth(db, owner);
  if (!admin && used + asked > config.monthly_cap) return fail(429, "over_cap", `That's ${asked} and ${Math.max(0, config.monthly_cap - used)} are left this month. They reset on the 1st.`);
  const tokens = admin ? 0 : config.carousel_price;
  if (tokens > 0 && !(await spendBoughtTokens(db, owner, tokens))) return fail(402, "needs_tokens", `A carousel is ${tokens} token${tokens === 1 ? "" : "s"}. Get more on the shop page.`);
  const face = await faceReference(db, c, baseUrl);
  const picture = `data:${src.mime};base64,${bytes.toString("base64")}`;
  const subject = pgSubject(c);
  const format = input.format ?? "feed";
  const ratio = ratioOf(format);
  // Swimwear in the picture: the check reads it as it would at the beach (lib/adult/moderation.ts checkRating).
  const beach = /swim/i.test(src.clothing ?? "");
  const id = crypto.randomUUID();
  await db.query(
    `insert into studio_pg_shoots (id, owner_id, character_id, choices, model, tokens, free, asked, status, kind) values ($1, $2, $3, $4::jsonb, $5, $6, false, $7, 'making', 'carousel')`,
    [id, owner, c.id, JSON.stringify({ source: src.id, format }), config.edit_model, tokens, asked],
  );
  const drawn: ({ prompt: string } & ({ file: { bytes: Buffer; mime: string } } | { error: string }))[] = [];
  for (let i = 0; i < PG_CAROUSEL_ANGLES.length; i += 3) {
    const batch = PG_CAROUSEL_ANGLES.slice(i, i + 3).map((angle) => {
      const prompt = pgCarouselPrompt(subject, Boolean(face), angle);
      return drawPg(keys.venice!, config, prompt, face ? [face, picture] : [picture], ratio).then(
        (file) => ({ prompt, file }),
        (err: unknown) => ({ prompt, error: err instanceof Error ? err.message.slice(0, 200) : "error" }),
      );
    });
    drawn.push(...(await Promise.all(batch)));
  }
  const kept: PgPicture[] = [];
  let lastError: string | null = null;
  let checked = 0;
  for (const d of drawn) {
    if ("error" in d) {
      lastError = d.error;
      continue;
    }
    if (checked++ && pauses) await new Promise((r) => setTimeout(r, CHECK_GAP_MS));
    const v = await checkRating(db, { base64: d.file.bytes.toString("base64"), mime: d.file.mime }, { beach });
    if (!v.ok) {
      lastError = v.reason;
      continue;
    }
    const pid = crypto.randomUUID();
    const store = await keepBytes("studio-pg", pid, d.file.bytes, d.file.mime);
    await db.query(
      `insert into studio_pg_pictures (id, owner_id, character_id, shoot_id, prompt, mime, data, object_key, content_rating, clothing, model, aspect, tags)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)`,
      [pid, owner, c.id, id, d.prompt.slice(0, 2000), d.file.mime, store.data, store.object_key, v.rating, v.clothing, config.edit_model, ratio, JSON.stringify([{ kind: "made", value: "carousel" }, ...srcTags.filter((t) => t.kind !== "made")])],
    );
    kept.push({ id: pid, rating: v.rating, created_at: new Date().toISOString(), shoot_id: id, aspect: ratio });
  }
  const made = kept.length;
  const refunded = made === 0 && tokens > 0;
  if (refunded) await refundBoughtTokens(db, owner, tokens);
  const status = made === 0 ? "failed" : made < asked ? "partial" : "ready";
  await db.query(`update studio_pg_shoots set made = $2, status = $3, error = $4, tokens = $5 where id = $1`, [id, made, status, lastError, refunded ? 0 : tokens]);
  const message =
    made === 0
      ? `Nothing came through${lastError ? ` (${lastError})` : ""}.${refunded ? " Your tokens are back." : ""}`
      : made < asked
        ? `${made} of ${asked} came through; the rest didn't pass the Studio's check or failed to draw.`
        : null;
  return {
    ok: true,
    shoot: { id, status, asked, made, tokens: refunded ? 0 : tokens, free: false, error: lastError, created_at: new Date().toISOString() },
    pictures: kept,
    refunded,
    message,
  };
}

/** Deletes one of the owner's pictures; its file in the store goes a week later (lib/media-deletions.ts). */
export async function deletePgPicture(db: Db, viewer: string | null, pictureId: string): Promise<boolean> {
  if (!viewer) return false;
  const r = await db.query<{ id: string }>(`delete from studio_pg_pictures where id = $1 and owner_id = $2 returning id`, [pictureId, viewer]);
  // Off their profile too: its copy's link stops working (lib/studio/profile-photos.ts).
  if (r.rows.length) await unpinPhoto(db, viewer, pictureId);
  return r.rows.length > 0;
}

/** A picture for its route: the owner's, or any for an admin. */
export async function pgPictureRef(db: Db, viewer: string | null, pictureId: string): Promise<{ mime: string; data: Buffer | null; object_key: string | null; rating: string } | null> {
  if (!viewer) return null;
  const admin = await isAdmin(db, viewer);
  const r = (
    await db.query<{ mime: string; data: Buffer | Uint8Array | null; object_key: string | null; content_rating: string }>(
      `select mime, data, object_key, content_rating from studio_pg_pictures where id = $1 and ($2::boolean or owner_id = $3)`,
      [pictureId, admin, viewer],
    )
  ).rows[0];
  return r ? { mime: r.mime, data: r.data ? Buffer.from(r.data) : null, object_key: r.object_key, rating: r.content_rating } : null;
}
