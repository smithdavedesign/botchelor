import { getDb } from "@/lib/db";
import { confirmEmail } from "@/lib/email";
import { handle, json } from "@/lib/http";

const to = (location: string) => new Response(null, { status: 303, headers: { location, "cache-control": "no-store" } });

/**
 * A confirmation email sent before 2026-12-29 links here, and opening it used to turn email on. It changes nothing
 * now: it goes on to the page with the button (app/email/confirm), where the same token still works.
 */
export const GET = handle(async (req: Request) => {
  const token = new URL(req.url).searchParams.get("t");

  return to(token ? `/email/confirm?t=${encodeURIComponent(token)}` : "/email/confirm?invalid=1");
});

/**
 * Confirms an address for an account's notifications (lib/email.ts): the confirmation page's button posts here with the
 * link's token, and is sent back to say how it went. A button, never the link itself, so a mail scanner opening links
 * confirms nothing.
 */
export const POST = handle(async (req: Request) => {
  const ok = await confirmEmail(await getDb(), new URL(req.url).searchParams.get("t"));

  if ((req.headers.get("accept") ?? "").includes("text/html")) return to(`/email/confirm?${ok ? "done=1" : "invalid=1"}`);

  return json({ result: ok ? "confirmed" : "invalid" }, ok ? 200 : 400);
});
