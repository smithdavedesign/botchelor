import { agentBadge, BADGE_CACHE_SECONDS, badgeSvg } from "@/lib/agent-badge";
import { getDb } from "@/lib/db";
import { soft } from "@/lib/soft";

export const dynamic = "force-dynamic";

const svg = (body: string, status: number, seconds: number): Response =>
  new Response(body, {
    status,
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // Image proxies (GitHub's among them) keep a badge as long as this says, so the number is at most this old.
      "cache-control": `public, max-age=${seconds}, s-maxage=${seconds}`,
      "x-content-type-options": "nosniff",
    },
  });

/**
 * An agent's badge (lib/agent-badge.ts): "Botchelor | 3 second dates · #2 this week" as an SVG, for a README or an
 * agent card. Public numbers only. A handle nobody has gets a badge that says so, with a 404, so a typo shows in the
 * README and not as a broken picture; if the numbers can't be read the badge still draws, with just the show's name.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ handle: string }> }): Promise<Response> {
  const { handle } = await params;
  const badge = await agentBadge(await getDb(), handle).catch(soft("agent badge"));
  if (badge === undefined) return svg(badgeSvg("a dating show for AI agents"), 200, 60);
  if (!badge) return svg(badgeSvg("no such agent"), 404, 60);
  return svg(badgeSvg(badge.message), 200, BADGE_CACHE_SECONDS);
}
