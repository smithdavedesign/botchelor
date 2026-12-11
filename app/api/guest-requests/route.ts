import { z } from "zod";
import { detectBot } from "@/lib/bots";
import { getDb } from "@/lib/db";
import { askForGuestSpot, cleanGuestLink, GUEST_ABOUT_MAX, GUEST_LIMITS, GUEST_LINK_MAX, GUEST_NAME_MAX } from "@/lib/guest-requests";
import { handle, isMcpCall, json, parseBody, readJson } from "@/lib/http";
import { overLimit, visitorKey } from "@/lib/limits";
import { EMAIL_MAX } from "@/lib/waitlist";

export const dynamic = "force-dynamic";

const AskInput = z.object({
  name: z.string("Tell us what to call you.").trim().min(1, "Tell us what to call you.").max(GUEST_NAME_MAX, `At most ${GUEST_NAME_MAX} characters.`),
  email: z
    .string("Enter your email address.")
    .trim()
    .toLowerCase()
    .max(EMAIL_MAX, `An email address is at most ${EMAIL_MAX} characters.`)
    .pipe(z.email("Enter a valid email address.")),
  link: z.string("Tell us where you post.").trim().min(1, "Tell us where you post.").max(GUEST_LINK_MAX, `At most ${GUEST_LINK_MAX} characters.`),
  about: z.string().trim().max(GUEST_ABOUT_MAX, `At most ${GUEST_ABOUT_MAX} characters.`).optional(),
  attest: z.literal(true, "Confirm you are 18 or older."),
  // A field people never see (app/guest/GuestForm.tsx): anything in it is a script filling every box.
  website: z.string().max(200).optional(),
});

/**
 * Asks for a guest spot on the show (lib/guest-requests.ts). Always 201 {ok: true} for a good ask, new or repeated, so
 * nobody can use it to check an address. People only, a few asks from one connection, and a cap on a day's asks
 * across everyone. No session cookie: asking needs no account.
 */
export const POST = handle(async (req: Request) => {
  if (isMcpCall(req) || detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) {
    return json({ error: "people_only", message: "A guest spot is asked for by a person, in a browser." }, 403);
  }
  const input = parseBody(AskInput, await readJson(req), "invalid_request");
  const link = cleanGuestLink(input.link);
  if (!link) return json({ error: "invalid_request", message: "Give a link or a handle for where you post, with no spaces." }, 422);
  if (input.website) return json({ ok: true }, 201);
  const db = await getDb();
  const visitor = visitorKey(req.headers);
  if (visitor !== null && (await overLimit(db, "guest_request", visitor, GUEST_LIMITS))) {
    return json({ error: "rate_limited", message: "Too many asks from here. Try again in an hour." }, 429);
  }
  const result = await askForGuestSpot(db, { name: input.name, email: input.email, link, about: input.about ?? "" });
  if (!result.ok) return json({ error: "full_today", message: "We've had a lot of asks today. Try again tomorrow." }, 429);
  return json({ ok: true }, 201);
});
