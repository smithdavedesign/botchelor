import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adCast } from "@/lib/adult/character-list";
import { afterDarkTitle } from "@/lib/adult/discreet";
import { canAfterDark } from "@/lib/adult/entitlement";
import { adultAvailable } from "@/lib/adult/mode";
import { lockedForCookies } from "@/lib/adult/privacy";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { townAfterHoursOn } from "@/lib/town-map";
import { sharedTownFacts, townOverview } from "@/lib/town-now";
import { currentView } from "../view";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: afterDarkTitle((await currentView()).neutralTitle, "After hours in Heartsease · After Dark · Botchelor"), robots: { index: false, follow: false } };
}

/**
 * After hours (docs/PRDs/walkable-heartsease.md, step 6; TOWN_AFTER_HOURS=1): the town late at night, behind After
 * Dark's own door. It shows no pictures and writes nothing of its own: it is who is still out, street by street, each a
 * link to that person's After Dark page, where After Dark's own rules, checks and limits apply. Only people After Dark
 * already offers this viewer are listed (lib/adult/character-list.ts); the public town never links here.
 */
export default async function AfterHoursTownPage() {
  if (!townAfterHoursOn()) notFound();
  const db = await getDb();
  const store = await cookies();
  const auth = authFromCookieStore(store);
  const entitled = await canAfterDark(db, auth);
  if (!entitled.ok) notFound();
  if (await lockedForCookies(db, auth!.userId, store)) notFound();
  if (!(await adultAvailable(db)) && entitled.why !== "admin") notFound();
  const [cast, facts] = await Promise.all([adCast(db, auth!.userId), sharedTownFacts(db)]);
  const open = new Set(cast.map((c) => c.id));
  const streets = townOverview(facts, "late")
    .map((s) => ({ ...s, people: s.people.filter((p) => open.has(p.id)) }))
    .filter((s) => s.people.length > 0);
  return (
    <article className="page-wide">
      <header>
        <p className="kicker">Heartsease-on-Sea</p>
        <h1>After hours</h1>
        <p className="lede">The town after eleven. Who is still out, and where to find them.</p>
      </header>
      {streets.length ? (
        <div className="town-streets">
          {streets.map((s) => (
            <section key={s.slug} className="card town-street-card">
              <h2>{s.name}</h2>
              <ul>
                {s.people.map((p) => (
                  <li key={p.id}>
                    <Link href={`/after-dark/characters/${p.id}`}>{p.name}</Link> <span className="muted small">{p.doing}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="muted">Everyone has gone home. Try again tomorrow night.</p>
      )}
      <p>
        <Link href="/after-dark/characters">Everyone in After Dark</Link>
      </p>
    </article>
  );
}
