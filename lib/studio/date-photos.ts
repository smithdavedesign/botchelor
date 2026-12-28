/**
 * Date photos (the PG Studio plan's "Together PG" and "date memory", one feature; 2026-10-30): after a finished date, a
 * photo of the two of them there, a selfie together, a photo-booth strip, a slow dance or the two of them at the place,
 * drawn from both faces in the PG Studio's safe mode and held to its strict check (lib/adult/moderation.ts checkRating).
 *
 * The rules (the plan's, for someone else's character in a picture):
 *  - only the owner of one of the two can make one, and only of a date that's ready;
 *  - it is never kept in their Studio gallery, so it can't be pinned to a profile or posted on the showcase with the other
 *    one's face in it. It lives with the date, and the newest approved one is the date's photo in the pair's texts
 *    (lib/text-chain.ts: one of the two sends it right after the date, in the composed snapshot's place). It is seen by
 *    whoever may see that date there: the owners, and once the date has aired publicly between two public characters,
 *    anyone on the couple's page (David, 2026-11-16: his two photos of a house couple's date showed in no thread);
 *  - when the maker's own character was on the date and they turned its texts on, that character sends it to them
 *    once (`realPhotoText`: postFromCharacter, tagged `date_photo:<episode id>`); a snapshot already in that thread
 *    for the date shows the real one from then on (lib/companion.ts getThread);
 *  - both faces are already public (a house portrait, or the newest approved pg portrait), and a pg rating only;
 *  - shown full size on the date and on both characters' pages (`episodeDatePhotos`, `characterDatePhotos`, 2026-11-29,
 *    Dave: "Need to surface it and use those date created asset better") to the same people who see it in the texts:
 *    anyone once the date aired publicly between two public characters, else only the two characters' owners.
 *
 * Priced like a shoot (`studio.pg.price`), refunded when nothing passes; free for admins. Open to whoever the PG Studio
 * is open to (`studio.pg.open_to`).
 */
import { isAdmin } from "../admins";
import { refundBoughtTokens, spendBoughtTokens } from "../allowance";
import { recordAsset, reviewAsset } from "../assets";
import { insertText } from "../between-dates";
import { loadCharacter, type Character } from "../character";
import { postFromCharacter } from "../companion";
import { datePhotoPath, datePhotoTexts } from "../companion-shared";
import { datePhotoAlt, datePhotoInChain, realPhotoLines } from "../date-photo";
import { mayOpenDateSql } from "../date-access";
import { publicDateSql } from "../date-number";
import { filmedSql, knownToSql } from "../brought";
import type { Db } from "../db";
import { notify } from "../notifications";
import { pairKey } from "../relationships";
import { checkPgPictureText } from "../safety";
import { checkRating } from "../adult/moderation";
import { adultKeys, getAdultSettings } from "../adult/settings";
import { drawPg, faceReference, pgAccessFor, pgSubject, type PgConfig, type PgFail } from "./pg";
import { PG_TAIL } from "./pg-catalog";

export const DATE_PHOTO_STYLES = [
  { id: "selfie", label: "🤳 A selfie together", words: "an arm's-length selfie of the two of them together, cheek to cheek, both smiling at the phone" },
  { id: "booth", label: "🎞 Photo-booth strip", words: "a photo-booth strip of four frames of the two of them: pulling faces, laughing, a kiss on the cheek, a smile" },
  { id: "dance", label: "💃 A slow dance", words: "the two of them slow dancing, close, both laughing, caught candidly by a friend" },
  { id: "there", label: "📍 The two of them there", words: "a candid photograph of the two of them sitting together, turned toward each other mid-conversation" },
] as const;
export type DatePhotoStyle = (typeof DATE_PHOTO_STYLES)[number]["id"];
export const DATE_PHOTO_STYLE_IDS = DATE_PHOTO_STYLES.map((s) => s.id) as [DatePhotoStyle, ...DatePhotoStyle[]];

/** How many a date photo draws (the passing ones are kept). */
const DRAWS = 2;

const fail = (status: number, error: string, message: string): PgFail => ({ ok: false, status, error, message });

export type DatePhoto = { asset_id: string; url: string; style: DatePhotoStyle; created_at: string };
/** Where the newest photo shows in the pair's texts, for this viewer: the link, and who else sees it there. */
export type DatePhotoThread = {
  /** The thread (an owner's phone) or the couple's page (anyone else who may see it there); null when this viewer has nowhere to see it. */
  href: string | null;
  /** The date aired publicly between two public characters: anyone sees the photo on the couple's page. */
  public: boolean;
};
export type DatePhotoState = {
  mine: string;
  partner: string;
  price: number;
  free: boolean;
  tokens_note: string;
  photos: DatePhoto[];
  /** The date aired publicly between two public characters: its photos show on the date and on both their pages. */
  public: boolean;
  /** Null with DATE_PHOTO_IN_CHAIN=0. */
  thread: DatePhotoThread | null;
};

type Pair = { episode: { id: string; setting: string; venue: string | null; created_at: Date | string; public: boolean }; mine: Character; partner: Character };

/** The date and which of its two is the viewer's (one they can open the PG Studio for); or why not. */
async function pairOf(db: Db, viewer: string | null, episodeId: string): Promise<{ ok: true; pair: Pair; config: PgConfig; admin: boolean } | PgFail> {
  if (!viewer) return fail(401, "sign_in", "Sign in first.");
  const ep = (
    await db.query<{ id: string; setting: string; character_a: string; character_b: string; status: string; venue: string | null; created_at: Date | string; public: boolean }>(
      `select e.id, e.setting, e.character_a, e.character_b, e.status, e.setup->>'venue' as venue, e.created_at,
              (${publicDateSql("e")} and not exists (select 1 from characters c where c.id in (e.character_a, e.character_b) and c.visibility <> 'public')) as public
         from episodes e where e.id = $1 and (${mayOpenDateSql("e", "$2::text")} or exists (select 1 from admins where user_id = $2::text))`,
      [episodeId, viewer],
    )
  ).rows[0];
  if (!ep || ep.status !== "ready") return fail(404, "not_found", "No finished date with that id.");
  // Both sides and the access rules in one go (pgAccessFor), not pgAccess for each side then the partner in turn.
  const [settings, admin, ca, cb] = await Promise.all([getAdultSettings(db), isAdmin(db, viewer), loadCharacter(db, ep.character_a), loadCharacter(db, ep.character_b)]);
  for (const [mine, partner] of [
    [ca, cb],
    [cb, ca],
  ]) {
    const access = pgAccessFor(viewer, settings.studio.pg, admin, mine);
    if (!access.ok) continue;
    if (!partner) break;
    // The photo lands in both owners' texts, so neither may be one the other's owner can't know of (lib/brought.ts).
    if ((access.character.offShow || partner.offShow) && !partner.house && partner.ownerId !== viewer) break;
    return { ok: true, pair: { episode: ep, mine: access.character, partner }, config: access.config, admin: access.admin };
  }
  return fail(404, "not_found", "Date photos are for the people whose characters were on the date.");
}

/** What the date page shows its owner: the photos made of it, and what another costs. Null when it isn't theirs. */
export async function datePhotoState(db: Db, viewer: string | null, episodeId: string): Promise<DatePhotoState | null> {
  const p = await pairOf(db, viewer, episodeId);
  if (!p.ok) return null;
  const { rows } = await db.query<{ asset_id: string; style: DatePhotoStyle; created_at: Date }>(
    `select d.asset_id, d.style, d.created_at from date_photos d join character_assets a on a.id = d.asset_id and a.review_status = 'approved'
      where d.episode_id = $1 order by d.created_at`,
    [episodeId],
  );
  return {
    mine: p.pair.mine.name,
    partner: p.pair.partner.name,
    price: p.admin ? 0 : p.config.price,
    free: p.admin,
    tokens_note: p.admin ? "free for admins" : `${p.config.price} token${p.config.price === 1 ? "" : "s"}`,
    photos: rows.map((r) => ({ asset_id: r.asset_id, url: `/api/assets/${r.asset_id}`, style: r.style, created_at: new Date(r.created_at).toISOString() })),
    public: p.pair.episode.public,
    thread: threadOf(viewer!, p.pair),
  };
}

/**
 * Where this viewer sees the date's photo in the pair's texts (lib/text-chain.ts): an owner of either character on the
 * thread's phone; anyone else (an admin making one of a house couple's date) on the couple's page, once the date has
 * aired publicly between two public characters. Null with DATE_PHOTO_IN_CHAIN=0.
 */
function threadOf(viewer: string, pair: Pair, env: Record<string, string | undefined> = process.env): DatePhotoThread | null {
  if (!datePhotoInChain(env)) return null;
  const [lo, hi] = pairKey(pair.mine.id, pair.partner.id);
  const owns = pair.mine.ownerId === viewer || pair.partner.ownerId === viewer;
  return { href: owns ? `/messages/${lo}/${hi}` : pair.episode.public ? `/couples/${lo}/${hi}#texts` : null, public: pair.episode.public };
}

/**
 * The maker's own character sends them the real photo, once (see the header). Only where they turned that
 * character's texts on (a thread with it, `muted_proactive` false, not paused): making a photo is not an opt-in to
 * texts. Not skipped for our own accounts: the person made the photo themselves, like the "Hear from" tap
 * (lib/after-date-text.ts sendAfterDateText), unlike a job's text. The message carries the snapshot's path, which the
 * thread shows as the newest real photo (lib/companion.ts getThread). DATE_PHOTO_TEXTS=0 stops it. Returns whether it
 * was sent.
 */
async function realPhotoText(db: Db, owner: string, pair: Pair, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<boolean> {
  if (!datePhotoTexts(env) || pair.mine.ownerId !== owner || pair.mine.house) return false;
  const on = await db.query(`select 1 from companion_threads where user_id = $1 and character_id = $2 and muted_proactive = false and paused_at is null`, [owner, pair.mine.id]);
  if (!on.rows.length) return false;
  // The names in the date's own order don't matter to the alt text's reader: the owner's character first.
  const photo = { url: datePhotoPath(pair.episode.id), alt: datePhotoAlt({ names: [pair.mine.name, pair.partner.name], venue: pair.episode.venue, at: pair.episode.created_at }) };
  const lines = realPhotoLines({ traits: pair.mine.persona.traits, voice: pair.mine.voice });
  const posted = await postFromCharacter(db, { userId: owner, characterId: pair.mine.id, lines, now, kind: "date_photo", dedupeKey: `date_photo:${pair.episode.id}`, photo }).catch(() => null);
  return posted !== null;
}

/** Where the date was, as picture words: its setting when that's PG words, else a plain evening out. */
export function placeWordsOf(setting: string): string {
  const s = setting.trim().replace(/[.\s]+$/, "").slice(0, 160);
  return s && checkPgPictureText({ words: s }).ok ? s : "a cosy bar in the evening";
}

/** The prompt: both faces kept, by picture, the style, and where. */
export function datePhotoPrompt(style: DatePhotoStyle, mine: Character, partner: Character, setting: string): string {
  const who = (c: Character, n: number) => {
    const s = pgSubject(c);
    return `the ${s.noun} in Picture ${n} (a ${s.age}-year-old ${s.noun}${s.look ? `, ${s.look}` : ""})`;
  };
  const words = DATE_PHOTO_STYLES.find((s) => s.id === style)!.words;
  return [`A photograph of two people: ${who(mine, 1)} and ${who(partner, 2)}, keeping both faces exactly.`, `${words.charAt(0).toUpperCase()}${words.slice(1)}.`, `At ${placeWordsOf(setting)}.`, `Only the two of them in the picture. ${PG_TAIL}`].join(" ");
}

export type DatePhotoResult = { ok: true; photos: DatePhoto[]; refunded: boolean; message: string | null; /** Their own character texted it to them (realPhotoText). */ texted: boolean } | PgFail;

/**
 * Makes a date photo and keeps what passes with the date. The newest kept one becomes the date's photo in the pair's
 * texts by being there (lib/text-chain.ts reads `date_photos`), and the maker's own character sends it to them where
 * its texts are on. With DATE_PHOTO_IN_CHAIN=0 the first goes into the texts as a 📷 text, as before.
 */
export async function makeDatePhoto(db: Db, viewer: string | null, episodeId: string, style: DatePhotoStyle, baseUrl: string): Promise<DatePhotoResult> {
  const p = await pairOf(db, viewer, episodeId);
  if (!p.ok) return p;
  const { pair, admin } = p;
  const owner = viewer!;
  const [faceA, faceB] = await Promise.all([faceReference(db, pair.mine, baseUrl), faceReference(db, pair.partner, baseUrl)]);
  if (!faceA || !faceB) return fail(409, "no_face", `A date photo is drawn from both their portraits: ${!faceA ? pair.mine.name : pair.partner.name} needs one first.`);
  const keys = await adultKeys(db);
  if (!keys.venice) return fail(409, "not_set_up", "The Studio needs a Venice key in the settings.");
  const tokens = admin ? 0 : p.config.price;
  if (tokens > 0 && !(await spendBoughtTokens(db, owner, tokens))) return fail(402, "needs_tokens", `A date photo is ${tokens} token${tokens === 1 ? "" : "s"}. Get more on the shop page.`);
  const prompt = datePhotoPrompt(style, pair.mine, pair.partner, pair.episode.setting);
  const drawn = await Promise.all(
    Array.from({ length: DRAWS }, () => drawPg(keys.venice!, p.config, prompt, [faceA, faceB], style === "booth" ? "9:16" : "4:5").then((file) => ({ file }), (err: unknown) => ({ error: err instanceof Error ? err.message.slice(0, 200) : "error" }))),
  );
  const kept: DatePhoto[] = [];
  let lastError: string | null = null;
  for (const d of drawn) {
    if ("error" in d) {
      lastError = d.error;
      continue;
    }
    const v = await checkRating(db, { base64: d.file.bytes.toString("base64"), mime: d.file.mime });
    if (!v.ok) {
      lastError = v.reason;
      continue;
    }
    // A pair photo goes nowhere suggestive: pg or it isn't kept.
    if (v.rating !== "pg") {
      lastError = "the check rated it suggestive";
      continue;
    }
    const asset = await recordAsset(db, {
      character_id: pair.mine.id,
      kind: "photo",
      source_type: "generated",
      source_model: p.config.edit_model,
      prompt: prompt.slice(0, 2000),
      url: `data:${d.file.mime};base64,${d.file.bytes.toString("base64")}`,
      content_rating: "pg",
    });
    await reviewAsset(db, asset, "approved", `date photo of ${episodeId}, rated pg by the Studio's check`);
    await db.query(`insert into date_photos (asset_id, episode_id, owner_id, style) values ($1, $2, $3, $4)`, [asset, episodeId, owner, style]);
    kept.push({ asset_id: asset, url: `/api/assets/${asset}`, style, created_at: new Date().toISOString() });
  }
  const refunded = kept.length === 0 && tokens > 0;
  if (refunded) await refundBoughtTokens(db, owner, tokens);
  let texted = false;
  if (kept.length) {
    const [lo, hi] = pairKey(pair.mine.id, pair.partner.id);
    // In their texts it is the date's own photo now (the chain reads date_photos). Only with that switched off does it
    // still go in as a 📷 text from the viewer's character, which would otherwise show the same picture twice.
    if (!datePhotoInChain()) await insertText(db, lo, hi, pair.mine.id === lo ? "lo" : "hi", "📷", "photo", new Date(), kept[0].asset_id);
    texted = await realPhotoText(db, owner, pair).catch(() => false);
    const to = pair.partner.ownerId;
    if (to && to !== owner) {
      await notify(db, to, { kind: "texted", title: `📷 ${pair.mine.name} sent ${pair.partner.name} a photo from your date`.slice(0, 125), link: `/messages/${lo}/${hi}` });
    }
  }
  return {
    ok: true,
    photos: kept,
    refunded,
    texted,
    message: kept.length ? null : `Nothing came through${lastError ? ` (${lastError})` : ""}.${refunded ? " Your tokens are back." : ""}`,
  };
}

/** A date photo where it's shown away from the maker's panel: with the date it's from and who the other one was. */
export type ShownDatePhoto = DatePhoto & { episode_id: string; with_id: string; with_name: string };

/**
 * Who may see a date's photos (`e` an episodes row, `$viewer` the viewer's id or null): the people who see it in the
 * pair's texts (the header). Anyone once the date aired publicly between two public characters; else the owner of
 * either character. One made for a character that's off the show opens for its owner alone (lib/kept-files.ts), so
 * nobody else is shown it (`a` the photo's own row).
 */
const seenBy = (viewer: string) => `(
  (${publicDateSql("e")} and not exists (select 1 from characters c where c.id in (e.character_a, e.character_b) and c.visibility <> 'public'))
  or (${viewer}::text is not null and exists (select 1 from characters c where c.id in (e.character_a, e.character_b) and c.owner_id = ${viewer}::text)
    and not exists (select 1 from characters kept where kept.id = a.character_id and not ${knownToSql("kept", `${viewer}::text`)})))`;

const SHOWN_COLUMNS = `d.asset_id, d.style, d.created_at, e.id as episode_id`;
const SHOWN_JOIN = `from date_photos d
  join character_assets a on a.id = d.asset_id and a.review_status = 'approved' and a.content_rating = 'pg'
  join episodes e on e.id = d.episode_id and e.status = 'ready'`;
type ShownRow = { asset_id: string; style: DatePhotoStyle; created_at: Date | string; episode_id: string; with_id: string; with_name: string };
const shown = (r: ShownRow): ShownDatePhoto => ({
  asset_id: r.asset_id,
  url: `/api/assets/${r.asset_id}`,
  style: r.style,
  created_at: new Date(r.created_at).toISOString(),
  episode_id: r.episode_id,
  with_id: r.with_id,
  with_name: r.with_name,
});

/** A date's photos, oldest first, for whoever may see them (`seenBy`); none for anyone else. `with` is character b. */
export async function episodeDatePhotos(db: Db, episodeId: string, viewer: string | null): Promise<ShownDatePhoto[]> {
  const { rows } = await db.query<ShownRow>(
    `select ${SHOWN_COLUMNS}, e.character_b as with_id, '' as with_name ${SHOWN_JOIN}
      where d.episode_id = $1 and ${seenBy("$2")}
      order by d.created_at, d.asset_id limit 24`,
    [episodeId, viewer],
  );
  return rows.map(shown);
}

/** The photos from one character's dates, newest first, with who each was with, for whoever may see each date (`seenBy`). */
export async function characterDatePhotos(db: Db, characterId: string, viewer: string | null, limit = 12): Promise<ShownDatePhoto[]> {
  const { rows } = await db.query<ShownRow>(
    `select ${SHOWN_COLUMNS}, w.id as with_id, ${filmedSql("w", "name", "$2::text")} as with_name ${SHOWN_JOIN}
       join characters w on w.id = case when e.character_a = $1 then e.character_b else e.character_a end
      where (e.character_a = $1 or e.character_b = $1) and ${seenBy("$2")}
      order by d.created_at desc, d.asset_id desc limit $3`,
    [characterId, viewer, limit],
  );
  return rows.map(shown);
}
