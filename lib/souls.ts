/**
 * The private soul: owner-only personal data (PRD "Soul vs. Persona" guardrail). It drives the engine
 * (via lib/engine.ts deriveSoulSignals) and is given to the model as behaviour guidance, but is never
 * returned to spectators and can be deleted by its owner. Built from the owner themselves or from an
 * OC either way; it still goes through the same content filter as a character sheet.
 */
import { z } from "zod";
import type { ImageSignals } from "./avatar";
import type { Db } from "./db";
import type { SoulProfile } from "./engine";
import { ApiError } from "./http";
import { clientMsg, english, type T } from "./i18n/translate";
import { checkFieldsAnyLanguage } from "./language-check";
import { REJECTION_MESSAGES } from "./people";

export const SOUL_FIELDS = ["values", "insecurities", "humor", "boundaries", "romantic", "communication"] as const;
export type SoulField = (typeof SOUL_FIELDS)[number];
const SOUL_FIELD_MAX = 300;

const soulField = (max: number) => z.string().trim().max(max);

/** Every field optional; an omitted field is stored as empty. Short, because it is guidance, not prose. */
export const SoulInput = z.object({
  values: soulField(SOUL_FIELD_MAX).optional(),
  insecurities: soulField(SOUL_FIELD_MAX).optional(),
  humor: soulField(SOUL_FIELD_MAX).optional(),
  boundaries: soulField(SOUL_FIELD_MAX).optional(),
  romantic: soulField(SOUL_FIELD_MAX).optional(),
  communication: soulField(SOUL_FIELD_MAX).optional(),
  /**
   * Keep this soul off the model entirely (ChatGPT's PRD review: the soul is the most damaging thing to
   * leak). When true it drives the deterministic engine via signals, but its text is never sent to any
   * model, even a paid one. Default false: the text is given to the model as private behaviour guidance.
   */
  local_only: z.boolean().optional(),
});
export type SoulInputType = z.infer<typeof SoulInput>;

/**
 * #1188 (an agent sent soul { secret, wound, private_belief }, heard soul_changed: true, and its dates had no soul): the
 * keys of a soul as sent that SoulInput would quietly drop. `refusal` is set when none of the soul's keys is a field, so
 * nothing in it would be kept; otherwise the unknown keys are reported beside what was saved (ignored_soul_keys).
 */
export function unknownSoulKeys(raw: unknown): { unknown: string[]; refusal: string | null } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { unknown: [], refusal: null };
  const known = new Set<string>([...SOUL_FIELDS, "local_only"]);
  const keys = Object.keys(raw);
  const unknown = keys.filter((k) => !known.has(k));
  if (!unknown.length) return { unknown, refusal: null };
  const fields = `${SOUL_FIELDS.join(", ")} (text, up to ${SOUL_FIELD_MAX} characters each), plus local_only`;
  const refusal = keys.some((k) => (SOUL_FIELDS as readonly string[]).includes(k))
    ? null
    : `soul doesn't take ${unknown.map((k) => `"${k}"`).join(", ")}, so nothing in it would be saved. Its fields: ${fields}.`;
  return { unknown, refusal };
}

/** A soul as stored: the content, whether it is kept off the model, and any image-trained signals. */
export type StoredSoul = SoulProfile & { local_only: boolean; signals: ImageSignals | null };

const EMPTY: SoulProfile = { values: "", insecurities: "", humor: "", boundaries: "", romantic: "", communication: "" };

/** Fills in empty strings for omitted fields, so a soul row is always complete. */
export function normaliseSoul(input: SoulInputType): SoulProfile {
  return { ...EMPTY, ...Object.fromEntries(SOUL_FIELDS.map((f) => [f, (input[f] ?? "").trim()])) };
}

/** True when nothing was written: no point storing an empty soul. */
export const isEmptySoul = (s: SoulProfile): boolean => SOUL_FIELDS.every((f) => s[f] === "");

/**
 * Runs the soul through the character-sheet content filter; throws a 422 naming the field on a reject. The field's own
 * name is English (app/request.ts describeError), so in another language the message says which step it's on.
 */
export async function assertSafeSoul(soul: SoulProfile, t: T = english): Promise<void> {
  // In any language (lib/language-check.ts): a soul in Spanish is read in English too.
  const verdict = await checkFieldsAnyLanguage(soul);
  if (!verdict.ok) {
    const why = REJECTION_MESSAGES[verdict.reason];

    throw new ApiError(422, {
      error: "content_rejected",
      reason: verdict.reason,
      field: `soul.${verdict.field}`,
      message: t === english ? why : t("{place}: {message}", { place: t(clientMsg("Inner life")), message: t(why) }),
    });
  }
}

export async function loadSoul(db: Db, characterId: string): Promise<StoredSoul | null> {
  const { rows } = await db.query<StoredSoul>(
    `select ${SOUL_FIELDS.join(", ")}, local_only, signals from souls where character_id = $1`,
    [characterId],
  );
  return rows[0] ?? null;
}

/** The soul as one block of private guidance for the model, or null when there is no soul. */
export function soulText(soul: SoulProfile | null): string | null {
  if (!soul) return null;
  const labels: Record<SoulField, string> = {
    values: "Values",
    insecurities: "Insecurities",
    humor: "Humour",
    boundaries: "Boundaries",
    romantic: "Romantic preferences",
    communication: "Communication style",
  };
  const parts = SOUL_FIELDS.filter((f) => soul[f]).map((f) => `${labels[f]}: ${soul[f]}`);
  return parts.length ? parts.join(". ") : null;
}

/** Upserts a soul for a character the caller owns. The caller must have checked ownership and safety. */
export async function saveSoul(
  db: Db,
  characterId: string,
  soul: SoulProfile,
  localOnly = false,
  signals: ImageSignals | null = null,
): Promise<void> {
  await db.query(
    `insert into souls (character_id, ${SOUL_FIELDS.join(", ")}, local_only, signals, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, now())
     on conflict (character_id) do update set
       values = excluded.values, insecurities = excluded.insecurities, humor = excluded.humor,
       boundaries = excluded.boundaries, romantic = excluded.romantic, communication = excluded.communication,
       local_only = excluded.local_only,
       signals = coalesce(excluded.signals, souls.signals),
       updated_at = now()`,
    [characterId, soul.values, soul.insecurities, soul.humor, soul.boundaries, soul.romantic, soul.communication, localOnly, signals ? JSON.stringify(signals) : null],
  );
}

/**
 * Replaces just the image-trained signals (the builder re-trained the look from an image), leaving any soul
 * text as it is. Creates an engine-only row (no text, local) when the character has no soul yet.
 */
export async function saveSignals(db: Db, characterId: string, signals: ImageSignals): Promise<void> {
  await db.query(
    `insert into souls (character_id, local_only, signals, updated_at) values ($1, true, $2::jsonb, now())
     on conflict (character_id) do update set signals = excluded.signals, updated_at = now()`,
    [characterId, JSON.stringify(signals)],
  );
}

/**
 * Drops the explicit signals (a trained image or the builder's sliders), so the character plays from its soul's
 * words or its sheet again (lib/temperament.ts). A row left with no text and no signals is removed.
 */
export async function clearSignals(db: Db, characterId: string): Promise<void> {
  await db.query(`update souls set signals = null, updated_at = now() where character_id = $1`, [characterId]);
  await db.query(
    `delete from souls where character_id = $1 and signals is null
       and ${SOUL_FIELDS.map((f) => `coalesce(${f}, '') = ''`).join(" and ")}`,
    [characterId],
  );
}

export async function deleteSoul(db: Db, characterId: string): Promise<void> {
  await db.query("delete from souls where character_id = $1", [characterId]);
}

/**
 * Whether `viewer` finds no character here: it's private and not theirs, or there's none by that id. What a route that
 * shows a character's own record (its life, its reviews, its call face) answers 404 for, as the photos route does, and
 * the same for both, so the answer never says that a private one is there.
 */
export async function hiddenCharacter(db: Db, characterId: string, viewer: string | null | undefined): Promise<boolean> {
  const { rows } = await db.query(`select 1 from characters where id = $1 and (visibility <> 'private' or owner_id is not distinct from $2::text)`, [characterId, viewer ?? null]);
  return rows.length === 0;
}

/** True if the user owns this non-house character. Soul reads/writes are gated on it. */
export async function ownsCharacter(db: Db, characterId: string, userId: string): Promise<boolean> {
  const { rows } = await db.query<{ n: number }>(
    "select count(*)::int as n from characters where id = $1 and owner_id = $2 and not is_house",
    [characterId, userId],
  );
  return rows[0].n > 0;
}
