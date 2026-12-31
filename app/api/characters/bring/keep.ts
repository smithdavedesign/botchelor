import { BRING_ALL_LIMITS, BRING_LIMITS, broughtBefore, saveBrought, type Bringing, type Brought } from "@/lib/bring";
import { guestOpening } from "@/lib/companion";
import { companionAllowance, guestLeft } from "@/lib/companion-plan";
import type { Db } from "@/lib/db";
import type { Session } from "@/lib/http";
import { atLimit, countHit, overPersonLimit } from "@/lib/limits";
import { inFlight } from "@/lib/shared-cache";

/** What somebody without an account has run out of, so that they'd need one to bring anybody else. */
export async function ranOut(db: Db, sess: Session): Promise<"replies" | "characters" | null> {
  if (sess.authenticated) return null;
  const allowance = await companionAllowance(db, sess.userId, new Date(), process.env, { guest: true });

  return (await guestOpening(db, sess.userId, "", guestLeft(allowance))).out;
}

/**
 * The save behind both ways to bring a character here to text with: the form on /import (./route.ts) and one off the free
 * tools' page (./random-oc). Once a key, within what somebody without an account may try, and within the counts on
 * everybody's. `saved` runs once, after the press that did save it.
 */
export function keepBrought(db: Db, req: Request, sess: Session, b: Omit<Bringing, "userId">, saved?: () => Promise<void>): Promise<Brought | "replies" | "characters" | "limited"> {
  const { userId } = sess;

  // Two presses at the same moment are one: the second gets what the first got.
  return inFlight(db, `bring:${userId}:${b.key}`, async () => {
    // Another press may have saved it by now, and used up what was left.
    const already = await broughtBefore(db, userId, b.key);

    if (already) return already;
    const out = await ranOut(db, sess);

    if (out) return out;

    // Everybody's is only looked at, so it comes first: a press that saves nothing uses up none of the person's own.
    if ((await atLimit(db, "bring_all", "all", BRING_ALL_LIMITS)) || (await overPersonLimit(db, "bring", userId, req.headers, BRING_LIMITS))) return "limited";
    const brought = await saveBrought(db, { ...b, userId });

    if (brought.fresh) {
      await countHit(db, "bring_all", "all");
      await saved?.();
    }

    return brought;
  });
}
