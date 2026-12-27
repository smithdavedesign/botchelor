/**
 * After Dark's regional rules applied to a viewer (lib/jurisdiction.ts, docs/after-dark-legal-review.md). Every After
 * Dark API and page asks through adultViewer (lib/adult/mode.ts), which reads the place here: blocked places get the
 * same not-found as a stranger, text-only places get the scenes but every picture, video and voiced line is refused
 * (mediaRefusal), and admins, the operator, are open wherever they are.
 *
 * The mode is remembered per person (adult_viewer_places: a country and a US state, never an address or an IP), so work
 * that runs without a request, such as a chapter's automatic picture, asks mediaAllowedFor and draws nothing for someone
 * last seen in a text-only or blocked place.
 */
import { isAdmin } from "../admins";
import type { Db } from "../db";
import { json } from "../http";
import { declaredMinor, UNDER_18_MESSAGE } from "../minor-flags";
import { adminAccess, afterDarkAccess, mediaAllowed, verifyOpens, withAgePass, type Access, type AfterDarkMode, type Place } from "../jurisdiction";
import { requestPlace } from "../place";
import { inStoreApp } from "../store-app";
import { hasAgePass } from "./age-check";
import { canAfterDark, openEverywhere, REVIEWER_PROVIDER, type Entitlement } from "./entitlement";
import { isTasting } from "./taste";

/** How often an unchanged place is written again (it's read by background work, so a stale row would mislead it). */
const REWRITE_AFTER_MS = 10 * 60 * 1000;
const written = new Map<string, { key: string; at: number }>();

/** What After Dark may be for this person, from this place (`agePass`: they hold a current age check, lib/adult/age-check.ts). */
export const accessFor = (where: Place, everywhere: boolean, agePass = false): Access =>
  everywhere ? adminAccess(where) : withAgePass(afterDarkAccess(where), agePass);

/** accessFor for a signed-in person: their age pass is read only where one would open more (lib/jurisdiction.ts VERIFY_OPENS). */
async function openTo(db: Db, userId: string | null, where: Place, everywhere: boolean): Promise<Access> {
  if (everywhere) return adminAccess(where);
  const pass = Boolean(userId) && verifyOpens(where) && (await hasAgePass(db, userId!));
  return accessFor(where, false, pass);
}

/** Closed to somebody who has said they're under 18 (lib/minor-flags.ts), wherever they are and whatever they hold. */
const closedToMinor = (where: Place): Access => ({ mode: "blocked", place: where, reason: UNDER_18_MESSAGE });

/** What After Dark may be for this person here, before they're in: what subscribing, a taste, tokens and an invite ask. */
export async function accessForUser(db: Db, userId: string, where: Place, everywhere: boolean): Promise<Access> {
  return (await declaredMinor(db, userId)) ? closedToMinor(where) : openTo(db, userId, where, everywhere);
}

/** After Dark in the Google Play app (lib/store-app.ts): not offered to anyone, an admin included. */
const notInApp = (where: Place): Access => ({ mode: "blocked", place: where, reason: "After Dark isn't in the app." });

/** Remembers the person's mode and place, when it changed or the last write is old. Best effort: a failed write is logged. */
export async function rememberAccess(db: Db, userId: string, access: Access, now = Date.now()): Promise<void> {
  const key = `${access.mode}|${access.place.country ?? ""}|${access.place.region ?? ""}`;
  const last = written.get(userId);
  if (last && last.key === key && now - last.at < REWRITE_AFTER_MS) return;
  written.set(userId, { key, at: now });
  await db
    .query(
      `insert into adult_viewer_places (user_id, mode, country, region, seen_at) values ($1, $2, $3, $4, now())
       on conflict (user_id) do update set mode = excluded.mode, country = excluded.country, region = excluded.region, seen_at = now()`,
      [userId, access.mode, access.place.country, access.place.region],
    )
    .catch((err: unknown) => {
      written.delete(userId);
      console.error("[after-dark] could not remember where a viewer is:", err instanceof Error ? err.message : "unknown");
    });
}

/** The access of a viewer who's in (canAfterDark) from this request's place, remembered for background work. */
export async function viewerAccess(db: Db, userId: string, admin: boolean, headers: Headers): Promise<Access> {
  // Never remembered: the app closes it for this visit, not for the person (their background work goes by the place).
  if (inStoreApp(headers)) return notInApp(requestPlace(headers));
  const access = await openTo(db, userId, requestPlace(headers), admin);
  await rememberAccess(db, userId, access);
  return access;
}

/**
 * Whether pictures, video and voiced lines may be made for this person: an admin, a reviewer, or last seen in an open
 * place, and not on a free taste (lib/adult/taste.ts: a taste is the scenes only).
 */
export async function mediaAllowedFor(db: Db, userId: string): Promise<boolean> {
  if (await declaredMinor(db, userId)) return false;
  if (await isAdmin(db, userId)) return true;
  if (await isReviewer(db, userId)) return true;
  if (await isTasting(db, userId)) return false;
  const row = (await db.query<{ mode: AfterDarkMode; country: string | null; region: string | null }>(
    `select mode, country, region from adult_viewer_places where user_id = $1`,
    [userId],
  )).rows[0];
  if (!row || !mediaAllowed(row)) return false;
  // Open there only because of an age pass: the pass must still be current (it lasts a year, lib/adult/age-check.ts).
  if (afterDarkAccess(row).mode !== "open" && verifyOpens(row)) return hasAgePass(db, userId);
  return true;
}

/** Whether this person holds a reviewer pass still running (lib/adult/entitlement.ts). */
async function isReviewer(db: Db, userId: string): Promise<boolean> {
  const r = await db.query(
    `select 1 from adult_entitlements where user_id = $1 and provider = $2 and subscription_status = 'active' and (period_end is null or period_end > now())`,
    [userId, REVIEWER_PROVIDER],
  );
  return r.rows.length > 0;
}

/** The refusal a media API gives in a text-only (or blocked) place, or on a free taste; null when media is allowed. */
export async function mediaRefusal(db: Db, userId: string): Promise<Response | null> {
  if (await mediaAllowedFor(db, userId)) return null;
  if (await isTasting(db, userId)) {
    return json(
      {
        error: "media_needs_subscription",
        message: "Your free taste is the scenes. Pictures, video and voiced lines come with the subscription.",
      },
      402,
    );
  }
  return json(
    {
      error: "media_not_available_here",
      message: "Pictures, video and voiced lines aren't available where you're connecting from, because of the law there. The scenes are.",
    },
    451,
  );
}

/** The request's headers on a server page or route, or none outside one (a test calling a helper directly). */
export async function pageHeaders(): Promise<Headers> {
  try {
    const { headers } = await import("next/headers");
    return new Headers(await headers());
  } catch {
    return new Headers();
  }
}

export type Here = Access & { entitled: Entitlement; admin: boolean; userId?: string | null };

/**
 * After Dark for this visitor, here: their entitlement and what the place allows (admins open everywhere). For the
 * surfaces that show or link to it (the nav, the account card, teasers, the looks builder's After Dark tab), which must
 * say nothing of it where it isn't offered.
 */
export async function accessHere(db: Db, auth: { userId: string; authenticated: boolean } | null, headers?: Headers): Promise<Here> {
  const entitled = await canAfterDark(db, auth);
  const admin = entitled.ok && entitled.why === "admin";
  const userId = auth?.authenticated ? auth.userId : null;
  const from = headers ?? (await pageHeaders());
  const where = requestPlace(from);
  const access = inStoreApp(from) ? notInApp(where) : entitled.why === "under_18" ? closedToMinor(where) : await openTo(db, userId, where, openEverywhere(entitled));
  return { ...access, entitled, admin, userId };
}

/** Tests: forget what was remembered in memory (the table is reset with the database). */
export function forgetRememberedPlacesForTests(): void {
  written.clear();
}
