/**
 * A text the app writes for a character (back from a date, the morning after a ceremony: lib/companion.ts writeText) in
 * the language its person's chat is in: the companions' writer says it once more, with the same facts (docs/companions.md,
 * "In your language"). Null when it couldn't, and whoever asked sends the English or something else.
 */
import { z } from "zod";
import { languageRule } from "./chat-language";
import { jsonOf } from "./companion-prompt";
import type { LanguageCode } from "./language";
import type { Model } from "./model";
import { soft } from "./soft";

/** Longer than this and the English goes out: some of these answer a button somebody just pressed. */
export const SAID_ABROAD_MS = 8_000;

/** What these words mean here: without it "out of dates" is out of the fruit, and "sent home" is a lift in a car. */
const ON_THE_SHOW = `You're on Botchelor, a dating show: a date is an evening with somebody, being sent home is being out of the show, a rose keeps you in it, the cast is who's on it, and the shop sells more dates.`;

const PROMPT = (who: string, lang: LanguageCode, n: number): string =>
  `You are ${who}, texting somebody you're getting to know. ${ON_THE_SHOW} You've written ${n === 1 ? "a text" : `${n} texts`} to them in English: say the same to them again. ${languageRule(lang, false)} The same facts and nothing more, each about as long as it is. "before" is what you texted them last, if anything: talk to them the same way, as close and as casual.
Answer only JSON: {"texts":["..."]}, with exactly ${n}, in the same order.`;

/** `before`: the character's own last texts in that language, for how the two talk. */
export async function saidAbroad(lines: readonly string[], lang: LanguageCode, who: { name: string; pronouns?: string | null }, writer: Model, before: readonly string[] = []): Promise<string[] | null> {
  const asked = [
    { role: "system" as const, content: PROMPT(who.pronouns ? `${who.name} (${who.pronouns})` : who.name, lang, lines.length) },
    { role: "user" as const, content: JSON.stringify({ before, texts: lines }) },
  ];

  const raw = await writer.complete(asked, { temperature: 0.4, maxTokens: 600 }).catch(soft("companion: a text in their language", null));

  return raw === null ? null : (z.object({ texts: z.array(z.string().trim().min(1)).length(lines.length) }).safeParse(jsonOf(raw)).data?.texts ?? null);
}
