import type { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import { planState } from "@/lib/paid-plans";
import { portraitPathSql } from "@/lib/portrait-sql";
import { soft } from "@/lib/soft";
import { lookFor } from "@/lib/town-looks";
import { lookSql, type LookRow } from "@/lib/town-now";
import type { TownMe } from "./TownStreet";

/**
 * Who is walking the town, for a street's page and a room's (app/town/[slug]): whether they are signed in, the public
 * characters they can walk as (the PRD's step 4), and whether they are on the companion plan, so the locals greet the
 * character they walk as by name. Only a yes or no about the plan leaves the server, never anything about the account.
 */
export async function townVisitor(store: Awaited<ReturnType<typeof cookies>>, now: Date): Promise<{ signedIn: boolean; mine: TownMe[]; member: boolean }> {
  const auth = authFromCookieStore(store);

  if (!auth?.authenticated) return { signedIn: false, mine: [], member: false };
  const db = await getDb();
  const { rows } = await db
    .query<Omit<TownMe, "look"> & LookRow>(
      `select c.id, c.name, ${portraitPathSql("c")} as portrait, c.avatar_hue as hue, ${lookSql("c")} from characters c where c.owner_id = $1 and c.visibility = 'public' order by c.created_at desc limit 6`,
      [auth.userId],
    )
    .catch(soft("town: my characters", { rows: [] as (Omit<TownMe, "look"> & LookRow)[] }));
  const mine = rows.map((c) => ({ id: c.id, name: c.name, portrait: c.portrait, hue: c.hue, look: lookFor(c) }));
  const member = mine.length ? await planState(db, auth.userId, "companion", now).then((p) => p.active, soft("town: plan", false)) : false;

  return { signedIn: true, mine, member };
}
