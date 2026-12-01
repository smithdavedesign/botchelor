#!/usr/bin/env node
/**
 * Finds the portraits that are blurs and not pictures, and (with --apply) takes them down so the show draws real ones.
 *
 * Venice's safe mode answers a prompt it reads as unsafe with a blurred picture, and the PG check passed those as PG, so
 * the show kept them as faces (2026-11-30: 53 in the ledger, the face of a handful of live characters, and the "blurry"
 * pictures on the over-18 approvals page). New ones can't be kept any more (lib/adult/media.ts venicePicture,
 * lib/picture-blur.ts); this is the one-off for the ones already there. A blur is found the way lib/picture-blur.ts
 * finds one: sharp's sharpness under BLUR_SHARPNESS (blurs read under 0.1, real portraits 0.5 and up).
 *
 *   node scripts/retire-blurred-portraits.mjs            # lists them and what taking them down would leave; writes nothing
 *   node scripts/retire-blurred-portraits.mjs --apply    # rejects them, in one transaction
 *
 * --apply does what lib/assets.ts reviewAsset does for each: the asset is rejected with a note, and when it was the
 * picture a character's over-18 flag was given for, the flag goes back to unchecked (an admin's refusal stays), they're
 * switched out of everyone's After Dark and the agent cast's portrait check is asked again (lib/adult/base-age.ts
 * baseImageChanged). A character left with no portrait is drawn one by the hourly sweep (lib/default-portraits.ts).
 *
 * Reads DATABASE_URL from the environment and prints no secrets. Only the small PNG data URLs are read (a blur
 * compresses to under 600 KB and so is never re-encoded to JPEG, lib/compact-image.ts), so it reads about 20 MB.
 */
import pg from "pg";
import sharp from "sharp";

/** Mirrors lib/picture-blur.ts. */
const BLUR_SHARPNESS = 0.2;
const MIN_SIDE = 128;
/** A data URL this long or shorter (base64 of ~900 KB): every blur, and no full-size PNG. */
const MAX_URL_BYTES = 1_200_000;
const NOTE = "A blur, not a picture: Venice's safe mode blurred it and the PG check passed it (2026-11-30). Taken down so the show draws a real one.";

async function blurred(b64) {
  try {
    const bytes = Buffer.from(b64, "base64");
    const meta = await sharp(bytes, { failOn: "error" }).metadata();
    if (!meta.width || !meta.height || meta.width < MIN_SIDE || meta.height < MIN_SIDE) return null;
    return (await sharp(bytes, { failOn: "error" }).stats()).sharpness;
  } catch (err) {
    console.error(`[soft] retire-blurred-portraits: unreadable picture: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

async function main() {
  const apply = process.argv.includes("--apply");
  const unknown = process.argv.slice(2).filter((a) => a !== "--apply");
  if (unknown.length) throw new Error(`unknown argument: ${unknown.join(" ")}`);
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query(
      `select a.id, a.character_id, c.name, c.is_house, c.owner_id = 'deleted' as gone, substr(a.url, strpos(a.url, ',') + 1) as b64
         from character_assets a join characters c on c.id = a.character_id
        where a.kind = 'portrait' and a.review_status = 'approved' and a.url like 'data:image/png;base64,%'
          and octet_length(a.url) <= $1`,
      [MAX_URL_BYTES],
    );
    const found = [];
    for (const r of rows) {
      const s = await blurred(r.b64);
      if (s !== null && s < BLUR_SHARPNESS) found.push({ id: r.id, character_id: r.character_id, name: r.name, house: r.is_house, gone: r.gone, sharpness: s });
    }
    const ids = found.map((f) => f.id);
    // Who'd be left with no portrait at all once these go (the sweep draws them), and whose face changes to an older one.
    const left = ids.length
      ? (
          await client.query(
            `select c.id, c.name from characters c
              where c.id = any($1::text[]) and c.owner_id is distinct from 'deleted' and not c.is_house
                and not exists (select 1 from character_assets a where a.character_id = c.id and a.kind = 'portrait'
                                  and a.review_status <> 'rejected' and not (a.id = any($2::text[])))`,
            [[...new Set(found.map((f) => f.character_id))], ids],
          )
        ).rows
      : [];
    const faces = ids.length
      ? (
          await client.query(
            `select c.name from characters c
              where c.owner_id is distinct from 'deleted'
                and (select pa.id from character_assets pa where pa.character_id = c.id and pa.kind = 'portrait' and pa.review_status = 'approved'
                       and pa.url is not null and pa.content_rating = 'pg' order by pa.created_at desc limit 1) = any($1::text[])`,
            [ids],
          )
        ).rows
      : [];
    console.log(`read ${rows.length} small PNG portraits; ${found.length} are blurs (${found.filter((f) => f.gone).length} of characters taken off the show)`);
    for (const f of found) console.log(`  ${f.id}  ${f.sharpness.toFixed(3)}  ${f.name}${f.house ? " (house)" : ""}${f.gone ? " (taken off the show)" : ""}`);
    console.log(`the face now of ${faces.length} live characters: ${faces.map((r) => r.name).join(", ") || "none"}`);
    console.log(`left with no portrait, for the hourly sweep to draw: ${left.length}: ${left.map((r) => r.name).join(", ") || "none"}`);
    if (!apply) {
      console.log("dry run: nothing written (--apply takes them down)");
      return;
    }
    if (!ids.length) return;
    await client.query("begin");
    try {
      await client.query(`update character_assets set review_status = 'rejected', reviewed_at = now(), reviewed_note = $2 where id = any($1::text[])`, [ids, NOTE]);
      // lib/adult/base-age.ts baseImageChanged, for each character whose flag was given for one of these pictures.
      const changed = (
        await client.query(
          `update characters set base_age_ok = case when base_age_ok = false and base_age_source like 'admin:%' then false else null end,
                  base_age_source = case when base_age_ok = false and base_age_source like 'admin:%' then base_age_source else null end,
                  base_age_at = now(), base_age_asset_id = case when base_age_ok = false and base_age_source like 'admin:%' then base_age_asset_id else null end
            where base_age_asset_id = any($1::text[]) and not is_house returning id`,
          [ids],
        )
      ).rows.map((r) => r.id);
      if (changed.length) {
        await client.query(`delete from adult_switches where character_id = any($1::text[])`, [changed]);
        await client.query(`update adult_cast_checks set portrait_ok = null, portrait_reason = null, portrait_checked_at = null where character_id = any($1::text[])`, [changed]);
      }
      await client.query("commit");
      console.log(`took down ${ids.length}; ${changed.length} characters' over-18 flag goes back to unchecked`);
    } catch (err) {
      await client.query("rollback");
      throw err;
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
