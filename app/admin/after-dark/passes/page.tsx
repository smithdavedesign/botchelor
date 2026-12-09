import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { betaPasses, usedAtAll } from "@/lib/adult/beta-passes";
import { signedInAdmin } from "@/lib/adult/mode";
import { lockedForCookies } from "@/lib/adult/privacy";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Beta passes · Botchelor", robots: { index: false, follow: false } };

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—");

/**
 * Admin: everyone approved for an After Dark beta pass, whether they used it and how much (lib/adult/beta-passes.ts),
 * and the requests still waiting. Signed-in admins only, a 404 to everyone else, like After Dark's other admin pages;
 * counts and dates only, no one's scenes.
 */
export default async function AdminBetaPassesPage() {
  const db = await getDb();
  const store = await cookies();
  const admin = await signedInAdmin(db, authFromCookieStore(store));
  if (!admin || (await lockedForCookies(db, admin, store))) notFound();
  const { passes, pending } = await betaPasses(db);
  const used = passes.filter(usedAtAll).length;
  return (
    <article className="admin-wide">
      <p className="kicker">
        <Link href="/after-dark">After Dark</Link>
      </p>
      <h1>Beta passes</h1>
      <p className="muted">
        Everyone you approved for the free month, and what they did with it. Counts and dates only, never what anyone wrote. {passes.length} approved, {used} used
        it.
      </p>
      {passes.length === 0 ? (
        <p className="muted">Nobody approved yet.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Who</th>
                <th>Approved</th>
                <th>Pass</th>
                <th>Used it?</th>
                <th>Nights</th>
                <th>Step in</th>
                <th>Scene steps</th>
                <th>Step in replies</th>
                <th>Pictures</th>
                <th>Clips</th>
                <th>Studio</th>
              </tr>
            </thead>
            <tbody>
              {passes.map((p) => (
                <tr key={p.user_id}>
                  <td>{p.email}</td>
                  <td>{day(p.approved)}</td>
                  <td>{p.open ? `open until ${day(p.pass_ends)}` : `ended ${day(p.pass_ends)}`}</td>
                  <td>{usedAtAll(p) ? "Yes" : "Not yet"}</td>
                  <td>
                    {p.nights}
                    {p.last_night ? ` (last ${day(p.last_night)})` : ""}
                  </td>
                  <td>
                    {p.step_ins}
                    {p.last_step_in ? ` (last ${day(p.last_step_in)})` : ""}
                  </td>
                  <td>{p.scene_steps}</td>
                  <td>{p.step_in_replies}</td>
                  <td>{p.pictures}</td>
                  <td>{p.clips}</td>
                  <td>{p.studio}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Waiting for you</h2>
      {pending.length === 0 ? (
        <p className="muted">No requests waiting.</p>
      ) : (
        <ul>
          {pending.map((r) => (
            <li key={r.email}>
              {r.email}, asked {day(r.requested_at)}
              {r.source ? ` (from ${r.source})` : ""}. Approve it from the request email.
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
