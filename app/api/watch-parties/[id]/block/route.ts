import { z } from "zod";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { blockChatter, unblockChatters } from "@/lib/watch";

const Input = z.object({ message_id: z.string().min(1).max(64) });

/** Blocks whoever wrote a chat message, for this viewer (lib/watch.ts blockChatter). They aren't told. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const sess = session(req);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const result = await blockChatter(await getDb(), id, input.message_id, sess.userId);
  if (!result.ok) return json({ error: result.error }, result.status, sess);
  return json({ blocked: true }, 201, sess);
});

/** Unblocks everyone this viewer has blocked in a chat. */
export const DELETE = handle(async (req: Request) => {
  const sess = session(req);
  await unblockChatters(await getDb(), sess.userId);
  return json({ blocked: false }, 200, sess);
});
