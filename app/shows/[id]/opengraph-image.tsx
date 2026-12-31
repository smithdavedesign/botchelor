import { notFound } from "next/navigation";
import { showSwitchedOn } from "@/lib/bot-island-config";
import { getDb } from "@/lib/db";
import { POSTER_FORMATS } from "@/app/seasons/season-poster";
import { SHOW_POSTER_ALT, showPoster } from "@/app/shows/show-poster";

export const alt = SHOW_POSTER_ALT;
export const size = POSTER_FORMATS.og;
export const contentType = "image/jpeg";
/** Drawn again at most an hour after the last time: its clock moves every day ("Day 9 of 28 · Recoupling Saturday"). */
export const revalidate = 3600;

/** A second show's link preview: its poster (app/shows/show-poster.tsx), as a JPEG to keep it light. Off, it isn't there. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!showSwitchedOn(id)) notFound();
  return showPoster(await getDb(), id, "og", new Date(), { jpeg: true });
}
