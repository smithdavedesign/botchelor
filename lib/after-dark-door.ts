import { cookies, headers } from "next/headers";
import { accessHere } from "./adult/place";
import { detectBot } from "./bots";
import type { Db } from "./db";
import { authFromCookieStore } from "./http";

/**
 * After Dark's small door: only to a person, never a bot (search engines index the show, not After Dark), and nowhere
 * it isn't offered (lib/jurisdiction.ts): there, not even that it exists. The same rule as app/AfterDarkTeaser.tsx.
 */
export async function afterDarkDoor(db: Db): Promise<boolean> {
  const h = await headers();
  if (detectBot(h.get("user-agent"), h.get("signature-agent"))) return false;
  const here = await accessHere(db, authFromCookieStore(await cookies()), h).catch(() => null);
  return here !== null && here.mode !== "blocked";
}
