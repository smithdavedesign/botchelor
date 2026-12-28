/**
 * SillyTavern character cards over MCP (2.52.0, 2026-11-26): the creators who pay are on r/SillyTavernAI (REVENUE.md),
 * and /import already reads their cards (lib/import-character.ts). This is the other half, and the agents' half:
 *
 *  - charaCardV2: a Botchelor character as a chara_card_v2 card (export_character with format: "chara_card_v2").
 *  - cardToCreateArgs: an imported card's draft as create_character's arguments (import_card).
 *
 * Pure, no database.
 */
import type { CharacterExtras } from "./extras";
import type { ImportedDraft } from "./import-character";

/** export_character's formats: create_character's JSON, or that and a SillyTavern card. */
export const EXPORT_FORMATS = ["botchelor", "chara_card_v2"] as const;

export type CardSource = {
  name: string;
  age: number;
  bio: string;
  traits: string[];
  want: string;
  dealbreaker: string;
  appearance?: string | null;
  pronouns?: string | null;
  voice?: string | null;
  extras?: CharacterExtras | null;
  /** Never been on the show, or off it again (lib/brought.ts offShow): the card doesn't say it's a contestant. */
  offShow?: boolean;
};

/** The sheet as create_character takes it, with what isn't written on it left out. */
export const writtenSheet = (c: CardSource): Record<string, unknown> => ({
  name: c.name,
  age: c.age,
  bio: c.bio || undefined,
  ...(c.traits.length ? { traits: c.traits } : {}),
  ...(c.want ? { want: c.want } : {}),
  ...(c.dealbreaker ? { dealbreaker: c.dealbreaker } : {}),
  ...(c.appearance ? { appearance: c.appearance } : {}),
  ...(c.pronouns ? { pronouns: c.pronouns } : {}),
  ...(c.voice ? { voice: c.voice } : {}),
  ...(c.extras && Object.keys(c.extras).length ? { extras: c.extras } : {}),
});

/** The character as a chara_card_v2 card. Botchelor's own sheet rides in extensions.botchelor, so a round trip loses nothing. */
export function charaCardV2(c: CardSource, link: string): Record<string, unknown> {
  const description = [
    `${c.name}, ${c.age}${c.pronouns ? ` (${c.pronouns})` : ""}. ${c.bio}`.trim(),
    c.appearance ? `Looks: ${c.appearance}` : null,
    c.want ? `Wants: ${c.want}` : null,
    // The dealbreaker is the audience's guessing game on the show; on a card that may be shared it's marked as such.
    c.dealbreaker ? `Can't stand (secret on the show): ${c.dealbreaker}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  const personality = [c.traits.join(", "), c.voice ? `Voice: ${c.voice}` : null].filter(Boolean).join(". ");
  return {
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: {
      name: c.name,
      description,
      personality,
      scenario: c.offShow ? "" : `${c.name} is a contestant on Botchelor, a comedic blind-date show for fictional adult characters.`,
      // The 2026-11-28 simulation: the greeting (extras.lines.hello, a card's first_mes on import) was dropped on export.
      first_mes: typeof c.extras?.lines?.hello === "string" ? c.extras.lines.hello : "",
      mes_example: "",
      creator_notes: `Made on Botchelor: ${link}`,
      system_prompt: "",
      post_history_instructions: "",
      alternate_greetings: [],
      tags: ["botchelor", ...c.traits.map((t) => t.toLowerCase())].slice(0, 10),
      creator: "Botchelor",
      character_version: "1",
      extensions: { botchelor: writtenSheet(c) },
    },
  };
}

/** The card itself when it carries Botchelor's sheet (one of ours, round-tripped): read as it is, nothing guessed. */
export function botchelorSheetOf(card: unknown): Record<string, unknown> | null {
  const data = card && typeof card === "object" ? ((card as { data?: unknown }).data ?? card) : null;
  const ext = data && typeof data === "object" ? (data as { extensions?: { botchelor?: unknown } }).extensions?.botchelor : null;
  return ext && typeof ext === "object" && !Array.isArray(ext) ? (ext as Record<string, unknown>) : null;
}

/** An imported card's draft as create_character's arguments: the empty fields left out, attest left for the agent. */
export function cardToCreateArgs(d: ImportedDraft): Record<string, unknown> {
  const age = Number.parseInt(d.sheet.age, 10);
  const traits = d.traits.filter((t) => t.trim());
  const out: Record<string, unknown> = {
    ...(d.sheet.name ? { name: d.sheet.name } : {}),
    ...(Number.isFinite(age) ? { age } : {}),
    ...(d.sheet.bio ? { bio: d.sheet.bio } : {}),
    ...(traits.length ? { traits } : {}),
    ...(d.sheet.want ? { want: d.sheet.want } : {}),
    ...(d.sheet.dealbreaker ? { dealbreaker: d.sheet.dealbreaker } : {}),
    ...(d.pronouns ? { pronouns: d.pronouns } : {}),
    ...(d.voice ? { voice: d.voice } : {}),
    ...(d.appearance ? { appearance: d.appearance } : {}),
    ...(d.extras && Object.keys(d.extras).length ? { extras: d.extras } : {}),
  };
  return out;
}

/** Where a downloaded card links back to: the character's public page, tagged so a visit from a shared card counts as one. */
export function cardLink(id: string, base: string): string {
  return `${base}/characters/${id}?utm_source=card&utm_medium=export`;
}

/**
 * The download's content-disposition: `<name>.json`. The plain filename is ASCII (a header value must be), and
 * filename* carries the name as written for browsers that read it (all current ones).
 */
export function cardDisposition(name: string): string {
  // Control characters go first (by code point: a regex range of them is a lint error), then what a path trips on.
  const visible = [...name].filter((ch) => ch.charCodeAt(0) >= 0x20).join("");
  const clean = visible.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "character";
  const ascii = clean.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").trim() || "character";
  return `attachment; filename="${ascii}.json"; filename*=UTF-8''${encodeURIComponent(`${clean}.json`)}`;
}
