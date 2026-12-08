/** A house character's id is `house-<first name>` (lib/house.ts): its short address drops the prefix. */
const HOUSE_PREFIX = "house-";

/** The short address's tail for a character id (pure): "house-teo" → "teo"; any other id as it is. */
export function textSlug(id: string): string {
  return id.startsWith(HOUSE_PREFIX) ? id.slice(HOUSE_PREFIX.length) : id;
}

/**
 * The short "Text them" address for a character id (pure): "/text/teo" (app/text/[who]/route.ts). Plain, so a client
 * component can build it (lib/clip-text.ts reads the database).
 */
export const textPath = (id: string): string => `/text/${encodeURIComponent(textSlug(id))}`;
