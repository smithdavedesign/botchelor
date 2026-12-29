import { z } from "zod";
import { getDb } from "@/lib/db";
import { discordAppOn, discordLinkState, endDiscordLink, startDiscordLink } from "@/lib/discord-app";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { getLocale } from "@/lib/i18n/server";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { msg } from "@/lib/i18n/translate";
import { refuse } from "../../refusal";
import { companionRefusal } from "../access";

export const dynamic = "force-dynamic";

const Input = z.discriminatedUnion("action", [z.object({ action: z.literal("link"), thread_id: z.string().min(1).max(80) }), z.object({ action: z.literal("unlink") })]);

const NEEDS_ACCOUNT = msg("Texts on Discord come with a free account. Sign in first.");

/**
 * GET /api/companion/discord?thread=<id>: whether the person has linked Discord and whether it talks with this thread
 * (lib/discord-app.ts). Accounts only, past the same door as the companion itself. 404 while the app isn't set up.
 */
export const GET = handle(async (req: Request) => {
  if (!discordAppOn()) return json({ error: "not_found" }, 404);
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);

  if (refused) return refused;

  if (!sess.authenticated) return refuse(sess, 401, "sign_in", NEEDS_ACCOUNT);

  return json(await discordLinkState(db, sess.userId, new URL(req.url).searchParams.get("thread") ?? ""), 200, sess);
});

/**
 * POST /api/companion/discord: `link` from a thread of theirs (the address of Discord's page to go to, or, once linked,
 * Discord talks with this thread from now on), or `unlink`.
 */
export const POST = handle(async (req: Request) => {
  if (!discordAppOn()) return json({ error: "not_found" }, 404);
  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess);

  if (refused) return refused;

  if (!sess.authenticated) return refuse(sess, 401, "sign_in", NEEDS_ACCOUNT);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const thread = input.action === "link" ? input.thread_id : "";

  if (input.action === "unlink") await endDiscordLink(db, sess.userId, "site");
  const started = input.action === "link" ? await startDiscordLink(db, sess.userId, thread, { locale: await readersLocale() }) : null;

  if (started && !started.ok) return refuse(sess, started.status, started.error, started.message);

  return json({ ok: true, url: started && !started.linked ? started.url : null, state: await discordLinkState(db, sess.userId, thread) }, 200, sess);
});

/** The language they read the site in, which the app then writes in. */
async function readersLocale(): Promise<Locale> {
  try {
    return await getLocale();
  } catch {
    return DEFAULT_LOCALE;
  }
}
