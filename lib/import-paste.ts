/**
 * What somebody pastes at the top of /import (app/import/PasteFirst.tsx): a character card or labelled fields, a
 * description, or a whole chat. It is read on the page into the short form's boxes (app/import/BringForm.tsx), and
 * nothing is sent until that form's button. A card and a description say who the character is; a chat says where the
 * two of them left off, and who was speaking.
 *
 * Until 2027-01-02 the only paste box was folded under the form and led to the whole builder. David: "Lead with it."
 */
import { LEFT_OFF_MAX } from "./brought";
import type { ImportHandoff } from "./cai-export";
import { readSource } from "./import-character";

type PasteKind = "card" | "description" | "chat";

/** A chat's turn: who is speaking, in a few words, then what they said. */
const TURN = /^([^\s:][^:]{0,29}):\s+\S/;

/** What the person writing is called in a chat copied out of the apps people come from. */
const ME = /^(you|me|i|user|\{\{user\}\})$/i;

/** The fewest turns that make a paste a chat. */
const TURNS_MIN = 4;

/**
 * A pasted chat: the name of whoever the person was talking to (the one who speaks most, themselves aside; "" when it
 * can't be told) and where the chat stopped: its last lines, whole, as many as the form's box holds.
 */
function chatOf(text: string): { name: string; leftOff: string } | null {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const said = lines.flatMap((line) => TURN.exec(line)?.[1].trim() ?? []);
  const voices = new Set(said.map((who) => who.toLowerCase())).size;

  // Four turns or more, at least half the lines, and the same few people taking them: a list of a character's details
  // ("Hair: black", "Likes: tea") has a new word before every colon, and is a description.
  if (said.length < TURNS_MIN || said.length * 2 < lines.length || voices < 2 || voices * 2 > said.length) return null;

  const spoke = new Map<string, number>();

  for (const who of said) if (!ME.test(who)) spoke.set(who, (spoke.get(who) ?? 0) + 1);

  const name = [...spoke].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  const end: string[] = [];

  for (const line of lines.toReversed()) {
    if ([line, ...end].join("\n").length > LEFT_OFF_MAX) break;

    end.unshift(line);
  }

  // One last line longer than the box: its end, which is where they stopped.
  return { name, leftOff: end.length ? end.join("\n") : `…${(lines.at(-1) ?? "").slice(1 - LEFT_OFF_MAX)}` };
}

/**
 * A paste as the short form takes it: what kind it is, and the handoff its boxes are filled from (the same one the
 * Character.AI export reader leaves, lib/cai-export.ts). Null when there is nothing in it.
 */
export function readPaste(raw: string): { kind: PasteKind; handoff: ImportHandoff } | null {
  const read = readSource(raw);

  if (!read) return null;

  if (read.format !== "free_text") return { kind: "card", handoff: { text: raw, history: "", leftOff: "", pasted: true } };

  const text = read.freeText ?? "";
  const chat = chatOf(text);

  if (chat) return { kind: "chat", handoff: { text: chat.name && `Name: ${chat.name}`, history: "", leftOff: chat.leftOff, pasted: true } };

  return { kind: "description", handoff: { text, history: "", leftOff: "", pasted: true } };
}
