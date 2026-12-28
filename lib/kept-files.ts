/**
 * The files of a character off the show (lib/brought.ts): its pictures, clips, show shots, intro and moving face. Every
 * route that serves one asks mayOpen first (lib/asset-gate.ts): they open for its owner alone. Whoever fetches one for
 * its owner without their session (a picture checker, a video model, Discord) is sent there with handedOut.
 */
import { offShowSql } from "./brought";
import { signatureHolds, signedQuery } from "./signed-link";

/** SQL: who alone may open the files of this character (an id expression): its owner while it's off the show, else null. */
export const keptForSql = (id: string): string => `(select coalesce(kept.owner_id, '') from characters kept where kept.id = ${id} and ${offShowSql("kept")})`;

/** Whether whoever is asking may have a file that's kept for this person: asked before its bytes are read. */
export type Opens = (keptFor: string | null) => boolean;

/** A file's bytes, with who alone may have them. */
export type KeptFile = { bytes: Buffer; mime: string; kept_for: string | null };

const HOUR_MS = 60 * 60 * 1000;

/** Discord fetches a face again when its message is read later. */
export const FACE_LINK_MS = 30 * 24 * HOUR_MS;

const nameOf = (path: string): string => `kept-file:${path}`;

/**
 * A file's path for somebody without its owner's session: as it is, or while the character is off the show signed for `ms`
 * at least. The same address all that while, since a renderer keeps what it fetched by address.
 */
export function handedOut(path: string, offShow: boolean, ms = HOUR_MS, now = Date.now()): string {
  if (!offShow) return path;
  const start = Math.floor(now / ms) * ms;

  return `${path}${path.includes("?") ? "&" : "?"}${signedQuery(nameOf(path.split("?")[0]), 2 * ms, start)}`;
}

/** Whether this address was handed out for the file it names, and still holds. */
export const wasHandedOut = ({ pathname, searchParams }: URL): boolean =>
  signatureHolds(nameOf(pathname), searchParams.get("until"), searchParams.get("sig"), 2 * FACE_LINK_MS);
