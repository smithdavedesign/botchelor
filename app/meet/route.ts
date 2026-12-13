import { track } from "@/lib/analytics";
import { clipLead, clipSeason, clipSource, textLanding } from "@/lib/clip-text";
import { getDb } from "@/lib/db";
import { handle } from "@/lib/http";
import { meetArm, meetCookie, meetLanding } from "@/lib/town-meet-split";
import { townOn } from "@/lib/town-map";

export const dynamic = "force-dynamic";

/**
 * The front-door test (docs/PRDs/walkable-heartsease.md, "How we'll know"): botchelor.com/meet sends each new visitor,
 * at random and for good (a cookie), to one of two doors: the walkable street, or the plain page that opens on the
 * season lead's texts. Both visits carry utm_content=meet-town or meet-text, so the engagement log can tell the two
 * arms apart on every later event. With the town closed (TOWN=0) everyone gets the plain page.
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const source = clipSource(url.searchParams.get("s") ?? url.searchParams.get("utm_source"));
  const had = /(?:^|;\s*)bz_meet=(town|text)\b/.exec(req.headers.get("cookie") ?? "")?.[1] as "town" | "text" | undefined;
  const arm = townOn() ? (had ?? meetArm(Math.random())) : "text";
  let location: string;
  if (arm === "town") location = meetLanding(source, clipSeason());
  else {
    const lead = await clipLead(await getDb());
    const q = new URLSearchParams(textLanding(lead?.textable ? lead.id : null, { who: null, source, season: clipSeason() }).split("?")[1]);
    q.set("utm_content", "meet-text");
    location = `${lead?.textable ? `/characters/${encodeURIComponent(lead.id)}` : "/characters"}?${q.toString()}`;
  }
  if (!had) track("meet_split", { arm, source });
  const headers = new Headers({ location, "cache-control": "no-store" });
  if (!had && townOn()) headers.append("set-cookie", meetCookie(arm));
  return new Response(null, { status: 307, headers });
});
