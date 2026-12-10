import { detectBot } from "@/lib/bots";
import { isEdgePage } from "@/lib/edge-cache";
import { readJsonOr, handle } from "@/lib/http";
import { track } from "@/lib/analytics";
import { landingOf } from "@/lib/landing";
import { countLanding } from "@/lib/landing-counts";
import { requestHost } from "@/lib/site";

export const dynamic = "force-dynamic";

const noContent = () => new Response(null, { status: 204 });

/**
 * The landing count for a page kept at Cloudflare's edge (lib/edge-cache.ts): a cached hit never reaches the proxy,
 * which counts every other landing (lib/landing.ts), so the page's browser says where it came from instead
 * (app/EdgeLanding.tsx). The same rule as the proxy's: only a visit another site sent counts, on a page that may be
 * kept, never a bot's. No cookie, id or address is read or kept; always 204.
 */
export const POST = handle(async (req: Request) => {
  if (detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) return noContent();
  const body = (await readJsonOr(req, 2_000, null)) as { path?: unknown; referrer?: unknown } | null;
  const path = typeof body?.path === "string" ? body.path.slice(0, 300) : "";
  const referrer = typeof body?.referrer === "string" ? body.referrer.slice(0, 500) : "";
  if (!path.startsWith("/") || !isEdgePage(path) || !referrer) return noContent();
  const headers = new Headers();
  headers.set("referer", referrer);
  const landed = landingOf({ pathname: path, search: new URLSearchParams(), headers, host: requestHost(req) });
  if (landed) {
    track("landing", landed);
    countLanding(landed);
  }
  return noContent();
});
