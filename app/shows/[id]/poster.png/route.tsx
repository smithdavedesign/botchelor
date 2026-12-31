import { showSwitchedOn } from "@/lib/bot-island-config";
import { getDb } from "@/lib/db";
import { posterFormatOf } from "@/app/seasons/season-poster";
import { showPoster } from "@/app/shows/show-poster";

export const dynamic = "force-dynamic";

/**
 * A second show's poster as a file to post (app/shows/show-poster.tsx): ?format=og (1200×630, the default), ph
 * (1270×760) or story (1080×1920, a phone story). Public, like the link preview; off, the show isn't there.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!showSwitchedOn(id)) return new Response("Not a show", { status: 404 });
  return showPoster(await getDb(), id, posterFormatOf(new URL(req.url).searchParams.get("format")));
}
