import { recordAsset, reviewAsset } from "@/lib/assets";
import { jobUsability, keyStoppedLine, recordJobFailure, recordJobSpend } from "@/lib/connections";
import { PORTRAIT_ESTIMATE_USD } from "@/lib/connections-shared";
import { getDb } from "@/lib/db";
import { handle, json, readJson, session, userIdFromRequest } from "@/lib/http";
import { askedT } from "@/lib/i18n/server";
import { DEFAULT_PORTRAIT_STYLE, imageModelFor, isPortraitStyle, PROMPT_VERSION, generatePortrait } from "@/lib/image";
import { IMAGE_PROVIDERS, userImageKey } from "@/lib/keys";
import { checkPausedLine, ownKeyPortraitCheck } from "@/lib/looks-draw";
import { withPortraits } from "@/lib/portrait-sql";
import { ownsCharacter } from "@/lib/souls";

type Ctx = { params: Promise<{ id: string }> };
type Row = { name: string; age: number; bio: string; traits: string[]; appearance: string | null; pronouns: string | null };

/**
 * The owner asks whether their character's face is ready: its newest approved portrait's served path, or null. The
 * first-date card (app/create/CreateWizard.tsx SendPhase) asks for a little while after a save, because every new
 * character's headshot is drawn after the response (lib/default-portraits.ts; 2026-11-21: half arrive within 13 s).
 * Owner-only, so a private character's face is never told to anyone else; a read, so it writes nothing.
 */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const userId = userIdFromRequest(req);
  const db = await getDb();
  if (!userId || !(await ownsCharacter(db, id, userId))) return json({ error: "character_not_found" }, 404);
  const [row] = await withPortraits(db, [{ id }], { private: true });
  return json({ character_id: id, portrait: row?.portrait ?? null });
});

/**
 * Generate a portrait for your own character on your own image key (BYOK, M16). Owner-only. Needs a saved
 * image key for a provider that generates (OpenAI). The provider moderates the image, and the prompt is built
 * only from the character's already content-filtered sheet. The picture then gets the same check as the show's
 * own pictures (lib/looks-draw.ts ownKeyPortraitCheck) before it's approved: refused, or with no verdict (the check
 * down), it isn't kept, and with the check paused nothing is drawn on the person's key at all. An approved one
 * renders as the character's avatar and stays reportable like everything else. The user pays, so it costs us nothing.
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const t = askedT(req);
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);

  // At the month's cap (Connections M3), portraits wait: there's no free model to stand in for them.
  const usable = await jobUsability(db, sess.userId, "image");
  if (usable.state === "over_cap" || usable.state === "failing") {
    return json({ error: usable.state === "over_cap" ? "over_cap" : "key_paused", message: keyStoppedLine(usable.message, t), connect: "/account/keys#portraits" }, 409, sess);
  }
  const key = await userImageKey(db, sess.userId);
  const generates = key && key.provider in IMAGE_PROVIDERS && IMAGE_PROVIDERS[key.provider as keyof typeof IMAGE_PROVIDERS].generates;
  if (!key || !generates) {
    return json(
      { error: "no_image_key", message: "Connect an OpenAI key for Portraits first (Account → Connections), then generate a portrait.", connect: "/account/keys#portraits" },
      400,
      sess,
    );
  }

  // The picture check is paused or not set up: nothing is drawn on their key, since nothing unchecked is kept.
  const gate = await ownKeyPortraitCheck.gate(db);
  if (!gate.ok) return json({ error: "check_paused", message: checkPausedLine(gate.message, t) }, 503, sess);

  const character = (await db.query<Row>(`select name, age, bio, traits, appearance, pronouns from characters where id = $1`, [id])).rows[0];
  if (!character) return json({ error: "character_not_found" }, 404, sess);

  // Optional { style } body: anime, semi_real, photoreal or illustrated (default). Unknown values fall back to
  // the default so a bad client input is a soft miss, not a 400. GET has no body, so a bare POST still works.
  const body = (await readJson(req).catch(() => null)) as { style?: unknown } | null;
  const style = isPortraitStyle(body?.style) ? body.style : DEFAULT_PORTRAIT_STYLE;

  let portrait;
  try {
    portrait = await generatePortrait(key.apiKey, character, imageModelFor(key.model), undefined, style);
  } catch (err) {
    const message = err instanceof Error ? err.message : "The image couldn't be generated.";
    await recordJobFailure(db, sess.userId, "image", key.provider, message);
    return json({ error: "generation_failed", message }, 502, sess);
  }
  await recordJobSpend(db, sess.userId, "image", key.provider, PORTRAIT_ESTIMATE_USD);

  const screened = await ownKeyPortraitCheck.screen(db, portrait.dataUrl);
  if ("refused" in screened) return json({ error: "portrait_refused", message: t("The picture didn't pass our check, so it wasn't kept. Try again, or change their look.") }, 422, sess);
  if ("unchecked" in screened) return json({ error: "check_unavailable", message: t("The picture couldn't be checked right now, so it wasn't kept. Try again in a bit.") }, 503, sess);

  const assetId = await recordAsset(db, {
    character_id: id,
    kind: "portrait",
    source_type: "generated",
    source_model: `openai:${portrait.model}`,
    prompt: portrait.prompt,
    prompt_version: PROMPT_VERSION,
    url: portrait.dataUrl,
    // OpenAI's own moderation refuses explicit pictures.
    content_rating: "pg",
  });
  // Provider-moderated generation from already-filtered text, passed by the show's picture check: approved. Reportable as ever.
  await reviewAsset(db, assetId, "approved", "byok: provider-moderated generation from filtered sheet text, PG-checked");
  return json({ asset_id: assetId, portrait_path: `/api/assets/${assetId}` }, 201, sess);
});
