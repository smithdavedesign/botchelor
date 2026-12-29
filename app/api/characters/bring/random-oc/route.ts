import { z } from "zod";
import { bringOn } from "@/lib/bring";
import { stopWords } from "@/lib/bring-words";
import { getDb } from "@/lib/db";
import type { CharacterExtras } from "@/lib/extras";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { newCharacterLanguage } from "@/lib/i18n/locales";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";
import { openSentence } from "@/lib/i18n/words";
import { declaredMinor } from "@/lib/minor-flags";
import { OC_NAME_KINDS } from "@/lib/oc-names";
import { RANDOM_OC_GENRE_INFO, RANDOM_OC_GENRES, RANDOM_OC_MAX_BATCH, RANDOM_OCS_SHOWN, randomOcs, roleLine, tellOc } from "@/lib/random-oc";
import { companionRefusal } from "../../../companion/access";
import { keepBrought } from "../keep";

/** Which character of which page: the page's address, and its place there. */
const Which = z.object({
  genre: z.enum(RANDOM_OC_GENRES).nullable(),
  kind: z.enum(OC_NAME_KINDS),
  batch: z.number().int().min(1).max(RANDOM_OC_MAX_BATCH),
  n: z.number().int().min(0).max(RANDOM_OCS_SHOWN - 1),
});

/**
 * "Have them text me" under a character on the free tools' page (app/tools/random-oc-generator): saves that one, private
 * and theirs alone, with the chat it texts them in (lib/bring.ts). The page says only which of its characters it is, and
 * the same address always deals the same six (lib/random-oc.ts), so nobody's words come in and there's nothing to check.
 * It's told in the page's language, and texts in it.
 *
 * 201 (200 when they had this one already) `{ character_id, thread_id }`. Refused as opening any chat is
 * (app/api/companion/access.ts), and with `sign_in` past what somebody without an account may try.
 */
export const POST = handle(async (req: Request) => {
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);

  if (refused) return refused;
  const t = await getMetaT();

  if (!bringOn()) return json({ error: "closed", message: stopWords(t, "closed") }, 404, sess);

  if (await declaredMinor(db, sess.userId)) return json({ error: "adults_only", message: stopWords(t, "adults_only") }, 403, sess);
  const { genre, kind, batch, n } = parseBody(Which, await readJson(req), "invalid_request");
  const oc = randomOcs({ genre, kind, batch })[n];

  if (!oc) return json({ error: "not_found", message: "Not found." }, 404, sess);
  const locale = await getMetaLocale();
  const words = { t, locale };
  const told = tellOc(oc, words);
  const { label, world } = RANDOM_OC_GENRE_INFO[oc.genre];
  const language = newCharacterLanguage(locale);
  const extras: CharacterExtras = {};

  if (oc.genre !== "modern") extras.world = t("{label}: {world}.", { label: t(label), world: t(world) });

  if (language) extras.language = language;

  const kept = await keepBrought(db, req, sess, {
    key: `random-oc:${sess.userId}:${genre ?? "mixed"}:${kind}:${batch}:${n}`,
    name: oc.name,
    age: oc.age,
    who: t("{line}.", { line: openSentence(roleLine(told, words)) }),
    pronouns: oc.pronouns,
    from: "tool",
    sheet: { traits: told.traits, want: told.want, dealbreaker: told.dealbreaker, extras, secret: openSentence(told.secret) },
    left: [],
    about: [],
    lang: locale,
  });

  if (kept === "limited") return json({ error: "rate_limited", message: t("That's a lot of new conversations for now. Come back in a bit.") }, 429, sess);

  if (kept === "replies" || kept === "characters") return json({ error: "sign_in", message: stopWords(t, kept) }, 401, sess);

  return json({ character_id: kept.characterId, thread_id: kept.threadId }, kept.fresh ? 201 : 200, sess);
});
