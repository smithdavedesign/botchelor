import { offShow } from "@/lib/brought";
import { cardDisposition, cardLink, charaCardV2 } from "@/lib/chara-card";
import { getDb } from "@/lib/db";
import { publicExtras, type CharacterExtras } from "@/lib/extras";
import { handle, json, session } from "@/lib/http";
import { siteUrl } from "@/lib/site";
import { ownsCharacter } from "@/lib/souls";

type Ctx = { params: Promise<{ id: string }> };
type Row = { name: string; age: number; bio: string; traits: string[]; want: string; dealbreaker: string; appearance: string | null; pronouns: string | null; voice: string | null; extras: CharacterExtras | null; visibility: string; brought_at: Date | null };

/**
 * Your own character as a SillyTavern chara_card_v2 file (the download on its page; MCP export_character with
 * format "chara_card_v2" hands agents the same card). Owner only, a private one too, and 404 to anyone else, as
 * the other owner routes answer. The PG sheet only: the details go through publicExtras, the same view every
 * non-owner reader gets, so After Dark looks, private facts and Go deeper's private two never leave in a file
 * that may be passed around. creator_notes links back to the character's page.
 */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const db = await getDb();
  if (!(await ownsCharacter(db, id, sess.userId))) return json({ error: "character_not_found" }, 404, sess);
  const c = (
    await db.query<Row>(`select name, age, bio, traits, want, dealbreaker, appearance, pronouns, voice, extras, visibility, brought_at from characters where id = $1`, [id])
  ).rows[0];
  if (!c) return json({ error: "character_not_found" }, 404, sess);
  const card = charaCardV2({ ...c, extras: publicExtras(c.extras), offShow: offShow(c) }, cardLink(id, siteUrl()));
  return new Response(JSON.stringify(card, null, 2), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "content-disposition": cardDisposition(c.name),
    },
  });
});
