import { z } from "zod";
import { afterAnswer } from "@/lib/after-answer";
import { detectBot } from "@/lib/bots";
import { getThread } from "@/lib/companion";
import { companionAllowance } from "@/lib/companion-plan";
import { wayBackOn } from "@/lib/companion-shared";
import { getDb } from "@/lib/db";
import { LINK_PEOPLE_ONLY } from "@/lib/email-links";
import { handle, isMcpCall, json, parseBody, readJson, session } from "@/lib/http";
import { getMetaLocale, getMetaT } from "@/lib/i18n/server";
import { visitorKey } from "@/lib/limits";
import { askForText } from "@/lib/text-me";
import { askAccountEmail, askWayBack } from "@/lib/way-back";
import { companionRefusal } from "../../access";

type Ctx = { params: Promise<{ id: string }> };

const Input = z.object({
  /** Where the character should text them. Left out by somebody signed in: at their account's own address. */
  email: z.string().trim().max(254).optional(),
  /** Once more, to the address the last one went to: after a reload the page only has it masked. */
  again: z.literal(true).optional(),
  /** This device's: tomorrow evening's text is judged in it. */
  time_zone: z.string().max(64).optional(),
});

/**
 * "Where should it reach you?" (docs/companions.md, "The way back"). A guest's address gets one email with a link that
 * opens this chat on any device (lib/way-back.ts), and they get a few more replies at once; somebody signed in turns
 * their account's email on. Saying where is saying yes: tomorrow evening's text is set (lib/text-me.ts), unless one is
 * coming to this chat already or this only sends the same link again. People only, from a chat of their own. The answer
 * never says whether the address is on an account or has our email turned off, and neither does how long it takes: the
 * email goes after it.
 */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;

  if (isMcpCall(req) || detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) {
    return json(LINK_PEOPLE_ONLY, 403);
  }

  const sess = session(req);
  const db = await getDb();
  const refused = await companionRefusal(db, req, sess, id);

  if (refused) return refused;

  if (!wayBackOn()) return json({ error: "not_found", message: (await getMetaT())("Not found.") }, 404, sess);
  const input = parseBody(Input, await readJson(req), "invalid_request");
  const guest = !sess.authenticated;
  const ask = { userId: sess.userId, threadId: id, email: input.again ? null : (input.email ?? null), locale: await getMetaLocale() };

  const r = guest
    ? await askWayBack(db, { ...ask, email: input.again ? null : (input.email ?? ""), visitor: visitorKey(req.headers) })
    : await askAccountEmail(db, { ...ask, again: input.again === true });

  if (!r.ok) return json({ error: r.error, message: r.message }, r.status, sess);

  // An evening that can't be had (their quiet hours, another character's text) is no reason to refuse the address.
  if (!input.again) await askForText(db, { ...ask, time_zone: input.time_zone });
  const [thread, allowance] = await Promise.all([getThread(db, sess.userId, id), companionAllowance(db, sess.userId, new Date(), process.env, { guest })]);
  const view = thread.ok ? thread.view : undefined;

  if ("send" in r) {
    // A text set for this chat: the email says so when it's tomorrow evening's, and that one more may come with it.
    const coming = view?.text_me?.state === "set";
    const evening = coming && view?.text_me?.evening === "tomorrow";

    // Whether it went is for the tests to know: the page was answered already.
    await afterAnswer("way back: the email", async () => {
      await r.send({ evening, coming });
    });
  }

  return json({ ok: true, status: "status" in r ? r.status : "sent", sent_to: r.sent_to, view, allowance }, 200, sess);
});
