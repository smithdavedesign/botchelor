import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { authFromCookieStore, userIdFromCookieStore } from "@/lib/http";
import { companionAllowed, companionEligible, companionOpen } from "@/lib/companion";
import { COMPANION_TRIAL_DAYS } from "@/lib/companion-shared";
import { planLink } from "@/lib/paid-plans";
import type { RoomState } from "@/lib/watch";
import { SHARE_IMAGE, ogLocale } from "@/lib/seo";
import { getRoomState } from "@/lib/watch";
import type { Db } from "@/lib/db";
import WatchRoom from "./WatchRoom";
import { getMetaT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams?: Promise<{ start?: string | string[] }> };

/** The room as this viewer sees it: read once a request, for the title and the page alike (React's cache). */
const roomFor = cache(async (id: string, viewerId: string | null) => getRoomState(await getDb(), id, viewerId));

/**
 * Who on this date the viewer can text once it ends, as the episode page's (app/episodes/[id] talkable): the live room is
 * where most people watch, and it ended on "read the episode" with no way to the companions (2026-12-09 site audit,
 * item 3). Never fails the room: a read that throws offers no one.
 */
async function talkableIn(db: Db, state: RoomState, auth: { userId: string; authenticated: boolean } | null): Promise<{ id: string; name: string }[]> {
  try {
    if (auth?.authenticated ? !(await companionAllowed(db, auth)) : !companionOpen()) return [];
    const out: { id: string; name: string }[] = [];
    for (const c of state.characters) if (await companionEligible(db, auth?.userId ?? "", c.id)) out.push({ id: c.id, name: c.name });
    return out;
  } catch {
    return [];
  }
}

/**
 * A room replays one episode, so search engines are pointed at the episode page as the canonical copy (one
 * indexable URL per date, no duplicate content); the room itself stays out of the index but its links count.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { id } = await params;
  const state = await roomFor(id, userIdFromCookieStore(await cookies())).catch(() => null);
  if (!state) return { title: t("Date room not found · Botchelor"), robots: { index: false, follow: false } };
  const [a, b] = state.characters;
  const title = `Watch ${a.name} × ${b.name} live · Botchelor`;
  const description = `A blind date between two original characters, playing live: ${state.setting} React, chat and predict how it ends.`.slice(0, 200);
  return {
    title,
    description,
    alternates: { canonical: `/episodes/${state.episode_id}` },
    robots: { index: false, follow: true },
    // Setting openGraph replaces the root layout's, share card included, so the card is named here (lib/seo.ts).
    openGraph: { title, description, type: "video.episode", siteName: "Botchelor", locale: ogLocale(), images: [SHARE_IMAGE] },
  };
}

/** A synchronized "date room": the pre-generated date plays on one shared clock, with live reactions,
 * chat and audience polls. The audience reacts and predicts; it never steers the characters. */
export default async function WatchRoomPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = (await searchParams) ?? {};
  const store = await cookies();
  const viewerId = userIdFromCookieStore(store);
  const db = await getDb();
  const [state, engaged] = await Promise.all([
    roomFor(id, viewerId),
    // A viewer with characters of their own (the nav's own test, app/layout.tsx) came for the show, not by accident.
    viewerId ? db.query(`select 1 from characters where owner_id = $1 and not is_house limit 1`, [viewerId]).then((r) => r.rows.length > 0, () => false) : false,
  ]);
  if (!state) notFound();
  const talk = await talkableIn(db, state, authFromCookieStore(store));
  // The plan's offer under the Text buttons: on sale, with its free trial (the episode page's, "Talk without a limit").
  const planTrial = talk.length > 0 && planLink("companion") !== null && COMPANION_TRIAL_DAYS > 0 ? COMPANION_TRIAL_DAYS : 0;
  // A waiting open room starts on arrival only for someone who meant it: the lobby's Start button (?start=1) or a
  // viewer with characters; anyone else gets a Start button (the audit, 2026-11-11, 2.7: page loads were starting dates).
  const autoStart = state.clock.started || sp.start === "1" || engaged;
  return <WatchRoom initial={state} autoStart={autoStart} talk={talk} planTrial={planTrial} />;
}
