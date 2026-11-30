import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { baseAgeWaiting } from "@/lib/adult/base-age";
import { signedInAdmin } from "@/lib/adult/mode";
import { lockedForCookies } from "@/lib/adult/privacy";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { siteUrl } from "@/lib/site";
import Decide from "./Decide";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Over-18 approvals · Botchelor", robots: { index: false, follow: false } };

/**
 * Admin: characters whose base image hasn't passed the over-18 check (lib/adult/base-age.ts), with Accept and Refuse.
 * Accepting lets them into After Dark (and lifts the GPU catalog's hold); refusing keeps them out everywhere. Each call is
 * recorded with who and when. Signed-in admins only, a 404 to everyone else, like After Dark's other admin pages.
 */
export default async function AdminBaseAgePage() {
  const db = await getDb();
  const store = await cookies();
  const admin = await signedInAdmin(db, authFromCookieStore(store));
  if (!admin || (await lockedForCookies(db, admin, store))) notFound();
  const waiting = await baseAgeWaiting(db);
  return (
    <article className="admin-wide">
      <p className="kicker">
        <Link href="/after-dark">After Dark</Link>
      </p>
      <h1>Over-18 approvals</h1>
      <p className="muted">
        Characters whose portrait hasn&apos;t passed the over-18 check. Nobody goes into After Dark without a pass: accept the ones who clearly look like
        adults, refuse anyone who could be under 18. {waiting.length} waiting.
      </p>
      {/* Their profile on the show: After Dark's own host has no character pages for someone who isn't in After Dark yet (David, 2026-11-30: "I can't see this person"). */}
      <Decide waiting={waiting} show={siteUrl().replace(/\/+$/, "")} />
    </article>
  );
}
