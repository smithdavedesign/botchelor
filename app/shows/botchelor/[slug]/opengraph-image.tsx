import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { seasonIdFromSlug } from "@/lib/season-ref";
import { POSTER_ALT, POSTER_FORMATS, seasonPoster } from "@/app/seasons/season-poster";

export const alt = POSTER_ALT;
export const size = POSTER_FORMATS.og;
export const contentType = "image/jpeg";
/**
 * Drawn again at most an hour after the last time: the poster's line moves every night ("Night 5 of 31") and from
 * "Starts Tuesday, December 1" to the season itself, and a kept copy said the first all month. The page's link names
 * the phase too (posterCard), so a site that keeps a preview by its address asks again when it changes.
 */
export const revalidate = 3600;

/** A season page's link preview: its poster (app/seasons/season-poster.tsx), as a JPEG to keep it light. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const id = seasonIdFromSlug((await params).slug);
  if (!id) notFound();
  return seasonPoster(await getDb(), id, "og", new Date(), { jpeg: true });
}
