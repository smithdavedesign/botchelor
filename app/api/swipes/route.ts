import { z } from "zod";
import { getDb } from "@/lib/db";
import { parseDeckFilters } from "@/lib/deck-filters";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { askedWords } from "@/lib/i18n/server";
import { withOrigins } from "@/lib/origin";
import { DECK_PAGE, deckFor, scheduleMatchChat, swipe, type Refusal } from "@/lib/swipes";

const refused = ({ ok: _ok, status, ...why }: Refusal, sess: ReturnType<typeof session>) => json(why, status, sess);

/**
 * The swipe deck (lib/swipes.ts, docs/swipes.md): `GET ?character_id=` deals the next cards for one of your characters;
 * `POST` swipes one, for good (no undo on the web: Dave, 2026-11-28). The swipe page's filters ride along as ?made_by=&style=&kind=&type= (lib/deck-filters.ts). A like both ways (or on a house character) is a match, and its opening chat runs after the reply.
 * Dealing logs no impression: a dealt card isn't a seen one. The page reports each card as it comes on top
 * (POST /api/swipes/seen).
 */
export const GET = handle(async (req: Request) => {
  const sess = session(req);
  const params = new URL(req.url).searchParams;
  const limit = Number(params.get("limit") ?? DECK_PAGE);
  const db = await getDb();
  // ?made_by=&style=&kind=&type= (lib/deck-filters.ts): the swipe page's filters, carried by its deck's next fetch.
  const filters = parseDeckFilters((k) => params.get(k));
  const r = await deckFor(db, sess.userId, params.get("character_id")?.slice(0, 64) ?? "", Number.isFinite(limit) ? limit : DECK_PAGE, { filters, words: askedWords(req) });
  if (!r.ok) return refused(r, sess);
  return json({ for: r.for, cards: await withOrigins(db, r.cards) }, 200, sess);
});

const Input = z.object({ character_id: z.string().min(1).max(64), target_id: z.string().min(1).max(64), like: z.boolean() });

export const POST = handle(async (req: Request) => {
  const sess = session(req);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const db = await getDb();
  const r = await swipe(db, sess.userId, input.character_id, input.target_id, input.like);
  if (!r.ok) return refused(r, sess);
  if (r.match) await scheduleMatchChat(db, r.match.lo, r.match.hi);
  return json({ liked: r.liked, match: r.match }, 200, sess);
});
