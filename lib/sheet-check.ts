/**
 * What a character's sheet is held to on the PG show, wherever it's saved from: made in the builder
 * (app/api/characters), or edited, or put on the show after it was brought from another app (app/api/characters/[id]).
 */
import { extrasFields, type CharacterExtras } from "./extras";
import { characterCopy } from "./franchises";
import { english, type T } from "./i18n/translate";
import { checkFieldsAnyLanguage } from "./language-check";
import { CHARACTER_REJECTION_MESSAGES, checkSheetText, sheetPgIssues, type RejectReason, type SheetIssue } from "./safety";

/** A sheet as the checks read it. A field left out, or cleared, has no words in it. */
export type CheckedSheet = {
  name?: string;
  bio?: string;
  traits?: readonly string[];
  want?: string;
  dealbreaker?: string;
  appearance?: string | null;
  voice?: string | null;
  this_week?: string | null;
  hiding?: readonly string[];
  extras?: CharacterExtras | null;
};

export type SheetRejection = { error: "content_rejected"; reason: RejectReason; field: string; message: string; issues: SheetIssue[] };

/** Its words by field. After Dark's own aren't sheet fields. */
export function checkedFields(sheet: CheckedSheet) {
  return {
    name: sheet.name,
    bio: sheet.bio,
    traits: sheet.traits,
    want: sheet.want,
    dealbreaker: sheet.dealbreaker,
    appearance: sheet.appearance ?? undefined,
    voice: sheet.voice ?? undefined,
    this_week: sheet.this_week ?? undefined,
    hiding: sheet.hiding,
    ...extrasFields(sheet.extras ?? {}),
  };
}

/**
 * What a save answers (422) for a sheet the show can't take, or null. `who`: whose words, for what reading them in another
 * language may cost. `t`: the asker's language, for the words a page can't translate itself.
 */
export async function sheetRejection(sheet: CheckedSheet, who: string, t: T = english): Promise<SheetRejection | null> {
  const fields = checkedFields(sheet);
  // Originals only (lib/franchises.ts, 2026-11-28): a character from someone else's book, film, show or game is refused.
  const copy = characterCopy(fields, t);

  if (copy) {
    return { error: "content_rejected", reason: "real_person", field: copy.field, message: copy.message, issues: [{ reason: "real_person", phrase: copy.phrase, field: copy.field, index: 0 }] };
  }

  // In any language (lib/language-check.ts): a sheet in Spanish is read in English too. Held to the PG show's sheet check
  // (lib/safety.ts checkSheetText, 2026-11-02): the explicit words plus innuendo ("exploring in the bedroom"), which
  // checkFields alone let onto public profiles.
  const verdict = await checkFieldsAnyLanguage(fields, { check: checkSheetText, who });

  if (verdict.ok) return null;

  // `issues`: every refused text with the words that did it, so a form or an agent fixes them all in one go; `field`
  // stays the first.
  return { error: "content_rejected", reason: verdict.reason, field: verdict.field, message: CHARACTER_REJECTION_MESSAGES[verdict.reason], issues: sheetPgIssues(fields) };
}
