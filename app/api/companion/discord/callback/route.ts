import { getDb } from "@/lib/db";
import { discordAppOn, finishDiscordLink } from "@/lib/discord-app";
import { handle, json, session } from "@/lib/http";

export const dynamic = "force-dynamic";

const go = (path: string) => new Response(null, { status: 302, headers: { location: path, "cache-control": "no-store" } });

/**
 * GET /api/companion/discord/callback: where Discord's page sends a person back (lib/discord-app.ts finishDiscordLink).
 * The link is finished only for the account signed in here, the one that started it: a link sent to someone else would
 * otherwise tie their Discord to the sender's account. Then back to the thread, which says how it went.
 */
export const GET = handle(async (req: Request) => {
  if (!discordAppOn()) return json({ error: "not_found" }, 404);
  const sess = session(req);

  if (!sess.authenticated) return go("/account?next=%2Fcompanion");
  const q = new URL(req.url).searchParams;
  const { end, threadId } = await finishDiscordLink(await getDb(), sess.userId, { state: q.get("state"), code: q.get("code") });

  return go(threadId ? `/companion/${encodeURIComponent(threadId)}?discord=${end}` : "/companion");
});
