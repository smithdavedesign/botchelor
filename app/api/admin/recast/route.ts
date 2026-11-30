import { z } from "zod";
import { DELETE as deleteCharacterRoute, PATCH as patchCharacter } from "@/app/api/characters/[id]/route";
import { adminAuthorized, NOT_AUTHORIZED } from "@/lib/admin-auth";
import { findMatches } from "@/lib/dating";
import { getDb } from "@/lib/db";
import { franchiseHits, franchiseRefusal } from "@/lib/franchises";
import { handle, json, parseBody, readJson, sessionCookies } from "@/lib/http";
import { drawRecastBody, drawRecastPortrait, PROPS_MAX, RECAST_LOOK_MAX, recastOwner, ROLE_MAX, SCENE_MAX, KIND_MAX, type RecastRole } from "@/lib/recast";
import { changesFilmedName, firstNameOf } from "@/lib/filmed-as";
import { DELETED_OWNER } from "@/lib/rules";
import { keepCatalogPortrait, PORTRAIT_MAX_BYTES } from "@/lib/catalog-import";
import { answerMatch, swipe } from "@/lib/swipes";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const id = z.string().min(1).max(64);
/** A catalog picture as base64: 3 MB of bytes is about 4.2 million characters. */
const CATALOG_IMAGE_MAX_CHARS = Math.ceil((PORTRAIT_MAX_BYTES * 4) / 3) + 4;
const roleFields = {
  role: z.string().trim().min(1).max(ROLE_MAX).optional(),
  props: z.string().trim().max(PROPS_MAX).optional(),
  scene: z.string().trim().max(SCENE_MAX).optional(),
  kind: z.string().trim().max(KIND_MAX).optional(),
};
const Input = z.discriminatedUnion("action", [
  // The owner's own edit, as the owner (the PATCH body: every check of an ordinary edit applies).
  // merge_extras: the patch's extras are laid over the saved ones key by key (as update_character does), so a backfill
  // can add a field without sending, or losing, the private ones (baggage, private facts, After Dark looks).
  z.object({ action: z.literal("update"), character_id: id, patch: z.record(z.string(), z.unknown()), merge_extras: z.boolean().optional() }),
  // Their portrait from their look (saved first when given), showing who they are (role, props, setting).
  z.object({ action: z.literal("portrait"), character_id: id, look: z.string().trim().max(RECAST_LOOK_MAX).optional(), ...roleFields }),
  // Their full-body reference from that portrait, in what they wear and hold.
  z.object({ action: z.literal("body"), character_id: id, outfit: z.string().trim().max(200).optional(), ...roleFields }),
  // Who suits them, by the deck's own ranking (as their owner sees it).
  z.object({ action: z.literal("rank"), character_id: id, limit: z.number().int().min(1).max(200).optional() }),
  // A like, as their owner swipes it.
  z.object({ action: z.literal("like"), character_id: id, target_id: id }),
  // Their answer to a match, as their owner's agent gives it.
  z.object({ action: z.literal("answer"), character_id: id, with_id: id, yes: z.boolean() }),
  // A like TO a recast character from any owned one (a person's included), as its owner swipes it (David, 2026-11-03:
  // "have my characters ... like all of the new agent characters"). Likes only: never a pass or an answer, and a
  // person's character still answers a match for itself (lib/swipes.ts personAnswers).
  z.object({ action: z.literal("owner_like"), character_id: id, target_id: id }),
  // Taken down, as its owner deletes it (the owner's own delete: kept as a tombstone if it already aired). For an
  // agent-made character that shouldn't be on the show at all (David, 2026-11-18: one whose portrait read as a minor).
  z.object({ action: z.literal("remove"), character_id: id }),
  // The GPU catalog's own picture as their portrait (lib/catalog-import.ts): PG show only, held out of After Dark until
  // the age check passes. image: base64 WebP, PNG or JPEG; source: the catalog file's name.
  z.object({ action: z.literal("catalog_portrait"), character_id: id, image: z.string().min(16).max(CATALOG_IMAGE_MAX_CHARS), source: z.string().trim().min(1).max(120) }),
]);

/**
 * Admin only (the admin password or a signed-in admin): the recast of the show's own agent-made characters (lib/recast.ts).
 * Each action acts on one agent-made character (owner_like: a like to one, from any owned character), as its owner, through the same code an owner's edit, swipe or answer
 * runs; never a person's character, a house one, or one kept only for its old dates. Pictures given a `role` must read as
 * it (lib/recast.ts: one pushed redraw at most, then flagged with role_ok false).
 */
const roleOf = (i: { role?: string; props?: string; scene?: string; kind?: string }): RecastRole | null =>
  i.role ? { role: i.role, props: i.props ?? null, scene: i.scene ?? null, kind: i.kind ?? null } : null;

export const POST = handle(async (req: Request) => {
  if (!(await adminAuthorized(req))) return json(NOT_AUTHORIZED, 403);
  const input = parseBody(Input, await readJson(req, CATALOG_IMAGE_MAX_CHARS + 4096), "invalid_request");
  const db = await getDb();
  if (input.action === "owner_like") {
    if (!(await recastOwner(db, input.target_id))) return json({ error: "target_not_recast", message: "The like goes to one of the show's own agent-made characters." }, 404);
    const liker = (
      await db.query<{ owner_id: string }>(`select owner_id from characters where id = $1 and not is_house and owner_id is not null and owner_id <> $2`, [input.character_id, DELETED_OWNER])
    ).rows[0]?.owner_id;
    // The house cast has no owner to swipe for it (it likes back whoever likes it: lib/swipes.ts swipe).
    if (!liker) return json({ error: "character_not_found", message: "No owned character with that id." }, 404);
    const r = await swipe(db, liker, input.character_id, input.target_id, true);
    return json(r, r.ok ? 200 : r.status);
  }
  const owner = await recastOwner(db, input.character_id);
  if (!owner) return json({ error: "character_not_found", message: "No agent-made character on the show with that id." }, 404);
  // Originals only (lib/franchises.ts): the show's own characters take no franchise's name, costume or story.
  const words =
    input.action === "update" ? input.patch
    : input.action === "portrait" ? { look: input.look, role: input.role, props: input.props, scene: input.scene, kind: input.kind }
    : input.action === "body" ? { outfit: input.outfit, role: input.role, props: input.props, scene: input.scene, kind: input.kind }
    : {};
  const copy = franchiseRefusal(franchiseHits(words));
  if (copy) return json({ error: "franchise", message: copy }, 422);

  switch (input.action) {
    case "update": {
      // A character with dates keeps the name and pronouns its dates were filmed with (lib/filmed-as.ts; 2026-11-22
      // audit: the 2026-11-02 recast renamed characters whose aired dates still call them by the old name). A new role
      // under a new name is a new character.
      if ("name" in input.patch || "pronouns" in input.patch) {
        const now = (
          await db.query<{ name: string; pronouns: string | null; dates: number }>(
            `select c.name, c.pronouns, (select count(*)::int from episodes e where e.character_a = c.id or e.character_b = c.id) as dates
               from characters c where c.id = $1`,
            [input.character_id],
          )
        ).rows[0];
        if (now && now.dates > 0 && changesFilmedName(now, input.patch)) {
          return json(
            {
              error: "has_dates",
              message: `${now.name} has ${now.dates} ${now.dates === 1 ? "date" : "dates"} whose lines call them ${firstNameOf(now.name)}${now.pronouns ? ` (${now.pronouns})` : ""}. A character with dates keeps its first name and pronouns: make a new character for the new role.`,
            },
            409,
          );
        }
      }
      let patch = input.patch;
      if (input.merge_extras && patch.extras && typeof patch.extras === "object" && !Array.isArray(patch.extras)) {
        const saved = (await db.query<{ extras: Record<string, unknown> | null }>(`select extras from characters where id = $1`, [input.character_id])).rows[0]?.extras ?? {};
        patch = { ...patch, extras: { ...saved, ...(patch.extras as Record<string, unknown>) } };
      }
      const cookie = sessionCookies({ userId: owner, authenticated: true })[0].split(";")[0];
      const edit = new Request(new URL(`/api/characters/${input.character_id}`, req.url), {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(patch),
      });
      const res = await patchCharacter(edit, { params: Promise.resolve({ id: input.character_id }) });
      const body = await res.json().catch(() => ({}));
      return json({ updated: res.ok, status: res.status, result: body }, res.ok ? 200 : res.status);
    }
    case "remove": {
      const cookie = sessionCookies({ userId: owner, authenticated: true })[0].split(";")[0];
      const del = new Request(new URL(`/api/characters/${input.character_id}`, req.url), { method: "DELETE", headers: { cookie } });
      const res = await deleteCharacterRoute(del, { params: Promise.resolve({ id: input.character_id }) });
      const body = await res.json().catch(() => ({}));
      return json({ removed: res.ok, status: res.status, result: body }, res.ok ? 200 : res.status);
    }
    case "portrait": {
      const r = await drawRecastPortrait(db, input.character_id, input.look, roleOf(input));
      return json(r, r.ok ? 200 : r.again ? 503 : 422);
    }
    case "body": {
      const r = await drawRecastBody(db, input.character_id, req.url, input.outfit ?? null, roleOf(input));
      return json(r, r.ok ? 200 : r.status);
    }
    case "rank": {
      const r = await findMatches(db, owner, input.character_id, input.limit ?? 10, 200);
      return json({ ok: true, matches: (r?.matches ?? []).map((m) => ({ id: m.id, name: m.name, made_by: m.made_by, can_ask_out: m.can_ask_out, score: m.score, why: m.why, relationship: m.relationship ?? null })) });
    }
    case "like": {
      const r = await swipe(db, owner, input.character_id, input.target_id, true);
      return json(r, r.ok ? 200 : r.status);
    }
    case "catalog_portrait": {
      const r = await keepCatalogPortrait(db, input.character_id, Buffer.from(input.image, "base64"), input.source);
      return json(r, r.ok ? 200 : r.status);
    }
    case "answer": {
      const r = await answerMatch(db, owner, input.character_id, input.with_id, input.yes);
      return json(r, r.ok ? 200 : r.status);
    }
  }
}, { maxBodyBytes: CATALOG_IMAGE_MAX_CHARS + 4096 }); // the catalog picture: handle()'s 256 KB default refused most of them
