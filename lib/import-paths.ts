/**
 * Where the importer lives and where it leaves a draft for the builder (lib/import-character.ts is the reader itself).
 * Apart so /create (app/create/CreateWizard.tsx) can link /import and pick up its draft without the reader's checks and
 * the content filter's word lists in the browser (2026-11-22 audit).
 */
export const IMPORT_PATH = "/import";
/** The landing page for people moving their characters from a chat app (app/alternatives/character-ai). */
export const CHARACTER_AI_ALTERNATIVE_PATH = "/alternatives/character-ai";
/**
 * The Character.AI rescue door (2026-11-14): /import opened from the home hero, the landing page or a post, with the
 * three steps to copy a Character.AI character above the box. The same page and parser; only the copy changes.
 */
export const CAI_SOURCE = "cai";
export const IMPORT_CAI_PATH = `${IMPORT_PATH}?from=${CAI_SOURCE}`;
/**
 * The doors for somebody who needs a whole character, made in the builder: whoever is already there (/create), whoever
 * has an invite to the show's casting, and whoever a page for people switching apps told to paste one (/alternatives;
 * Character.AI's has its own). They get the paste box, never the short form, which ends in a chat.
 */
export const IMPORT_BUILDER_PATH = `${IMPORT_PATH}?from=builder`;
export const IMPORT_CASTING_PATH = `${IMPORT_PATH}?from=casting`;
export const IMPORT_SWITCHING_PATH = `${IMPORT_PATH}?from=switching`;
export const IMPORT_CAI_PASTE_PATH = `${IMPORT_PATH}?from=cai-paste`;
export const BUILDER_SOURCES: ReadonlySet<string | null> = new Set(["builder", "casting", "switching", "cai-paste"]);

/** The doors that say how to copy one from Character.AI, or to open an export of theirs. */
export const CAI_DOORS: ReadonlySet<string | null> = new Set([CAI_SOURCE, "cai-paste"]);

/**
 * The paste box folded under the short form (app/import/PasteInstead.tsx), by the name the line at the top of the page
 * links to: /import#paste opens it.
 */
export const IMPORT_PASTE_ID = "paste";
/** Where /import leaves the draft for /create?imported=1 (this browser only; read once, then removed). */
export const IMPORT_STORAGE_KEY = "botchelor:import:v1";
/** Where the export reader (/tools/character-ai-export) leaves a character for /import: this tab only, read once, then removed. */
export const IMPORT_HANDOFF_KEY = "bz_import_handoff";
/** The short form there (app/import/BringForm.tsx): how much of who they are, and of what they call the person, it takes. */
export const WHO_MIN = 3;
export const WHO_MAX = 300;
export const CALL_YOU_MAX = 30;
/** Opens a Character.AI data export in the browser (app/tools/character-ai-export). */
export const CAI_EXPORT_TOOL_PATH = "/tools/character-ai-export";
/** "How to save your Character.AI characters and chats" (app/guides/save-character-ai; its facts are lib/cai-guide.ts). */
export const CAI_GUIDE_PATH = "/guides/save-character-ai";
