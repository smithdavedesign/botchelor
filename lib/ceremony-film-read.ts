/**
 * Reading the rose ceremony's film (lib/ceremony-film.ts makes it), for the week's episode and the files' route: apart
 * from the making, so a page doesn't load the picture and model code. Only while everyone in an item is public.
 */
import type { Db } from "./db";
import { dataColumn, readBytes } from "./object-store";

const PUBLIC = `not exists (
  select 1 from jsonb_array_elements_text(f.who) w left join characters c on c.id = w
   where c.id is null or c.visibility <> 'public' or c.owner_id = 'deleted')`;

/** Each slot's files: its picture, its clip and the words said. */
export type NightFilm = Record<string, { scene?: string; clip?: string; line?: string }>;

export async function ceremonyFilm(db: Db, heldOn: string): Promise<NightFilm> {
  const { rows } = await db.query<{ id: string; kind: "scene" | "clip"; slot: string; line: string | null }>(`select f.id, f.kind, f.slot, f.line from ceremony_film f where f.held_on = $1 and f.status = 'ready' and ${PUBLIC}`, [heldOn]);
  const out: NightFilm = {};
  for (const r of rows) {
    const at = (out[r.slot] ??= {});
    if (r.kind === "scene") at.scene = `/api/ceremony-film/${r.id}/scene.webp`;
    else Object.assign(at, { clip: `/api/ceremony-film/${r.id}/clip.mp4`, line: r.line ?? undefined });
  }
  return out;
}

/** One file, for its route: the store's key when it's there, else the bytes. Null when it isn't ready or public. */
export async function ceremonyFilmFile(db: Db, id: string, which: "scene" | "clip"): Promise<{ key: string | null; bytes: Buffer | null; mime: "video/mp4" | "image/webp" } | null> {
  const row = (
    await db.query<{ object_key: string | null; data: Buffer | null }>(`select f.object_key, ${dataColumn("f")} from ceremony_film f where f.id = $1 and f.kind = $2 and f.status = 'ready' and ${PUBLIC}`, [id, which])
  ).rows[0];
  if (!row) return null;
  const mime = which === "scene" ? "image/webp" : "video/mp4";
  if (row.object_key) return { key: row.object_key, bytes: null, mime };
  const bytes = await readBytes(row);
  return bytes ? { key: null, bytes, mime } : null;
}
