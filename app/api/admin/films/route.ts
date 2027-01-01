import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { claimNext, FILM_MAX_BYTES, FILM_MAX_SECONDS, FILM_POSTER_MAX_BYTES, filmFailed, filmQueue, saveFilm } from "@/lib/bought-films";
import { getDb } from "@/lib/db";
import { looksLikeJpeg, looksLikeMp4 } from "@/lib/home-clip";
import { ApiError, handle, json, readForm, readJsonOr } from "@/lib/http";

export const dynamic = "force-dynamic";

/** The whole form: the film and its poster at their largest, plus the fields and the form's own framing. */
const FORM_MAX_BYTES = FILM_MAX_BYTES + FILM_POSTER_MAX_BYTES + 64 * 1024;
const ID = /^[\w-]{1,64}$/;

/**
 * The films people bought (lib/bought-films.ts), for the Mac that makes them (scripts/clips/bought-films.mjs). Owner-only:
 * a signed-in admin account, or the admin key x-frontier-key (lib/admin-auth.ts).
 *
 * GET: how many wait, how many are made, and the ones whose last try failed.
 */
export const GET = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);

  return json({ ok: true, ...(await filmQueue(await getDb())) });
});

/**
 * POST JSON { action: "claim" }: the next film to make, { film: { id, episode_id, attempt } } or { film: null }, held for
 * 40 minutes. POST JSON { action: "failed", id, error }: this try didn't work, another may start later.
 * POST multipart `id`, `film` (MP4), `poster` (JPEG), `seconds`: the film, made. Everyone who paid for it is told.
 */
export const POST = handle(
  async (req: Request) => {
    if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
    if (!(req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) return command(req);

    let form: FormData;

    try {
      form = await readForm(req, FORM_MAX_BYTES);
    } catch (err) {
      if (err instanceof ApiError) throw err; // over FORM_MAX_BYTES: 413
      return json({ error: "invalid_form", message: "Send a multipart form." }, 400);
    }

    const id = String(form.get("id") ?? "").trim();
    const filmFile = form.get("film");
    const posterFile = form.get("poster");
    const seconds = Number(form.get("seconds"));

    if (!ID.test(id)) return json({ error: "invalid_id", message: "id: the film's id, from a claim." }, 400);
    if (!(filmFile instanceof Blob) || !(posterFile instanceof Blob)) return json({ error: "missing_files", message: "film (MP4) and poster (JPEG) are both needed." }, 400);
    if (filmFile.size > FILM_MAX_BYTES || posterFile.size > FILM_POSTER_MAX_BYTES) return json({ error: "too_large", message: `The film is at most ${FILM_MAX_BYTES} bytes and the poster ${FILM_POSTER_MAX_BYTES}.` }, 413);
    if (!(seconds > 0 && seconds <= FILM_MAX_SECONDS)) return json({ error: "invalid_size", message: `seconds (up to ${FILM_MAX_SECONDS}) is needed.` }, 400);

    const film = Buffer.from(await filmFile.arrayBuffer());
    const poster = Buffer.from(await posterFile.arrayBuffer());

    if (!looksLikeMp4(film) || !looksLikeJpeg(poster)) return json({ error: "invalid_files", message: "film must be an MP4 and poster a JPEG." }, 400);

    const outcome = await saveFilm(await getDb(), { id, film, poster, seconds: Math.round(seconds * 100) / 100 });

    return outcome === "unknown" ? json({ error: "unknown_film", message: "No such film: its date is gone." }, 404) : json({ ok: true, outcome });
  },
  { maxBodyBytes: FORM_MAX_BYTES },
);

async function command(req: Request) {
  const body = (await readJsonOr(req, 4096, {})) as { action?: unknown; id?: unknown; error?: unknown };
  const db = await getDb();

  if (body.action === "claim") return json({ ok: true, film: await claimNext(db) });
  if (body.action === "failed" && typeof body.id === "string" && ID.test(body.id)) {
    return json({ ok: await filmFailed(db, body.id, typeof body.error === "string" ? body.error : "no reason given") });
  }

  return json({ error: "invalid_action", message: `action: "claim", or "failed" with the film's id.` }, 400);
}
