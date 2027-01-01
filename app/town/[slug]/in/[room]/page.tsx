import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CrisisResources } from "@/app/Notices";
import { CRISIS_RESOURCES, CRISIS_RESOURCES_AGAIN } from "@/lib/crisis";
import { getDb } from "@/lib/db";
import { getMetaT, getT } from "@/lib/i18n/server";
import { soft } from "@/lib/soft";
import { isTownPhase, townOn } from "@/lib/town-map";
import { sharedTownFacts, type TownWorldView } from "@/lib/town-now";
import { townRoom } from "@/lib/town-room";
import { ROOM_IDS, buildRoom, type RoomId } from "@/lib/town-rooms";
import TownStreet, { type TownMe } from "../../../TownStreet";
import { townVisitor } from "../../../visitor";

export const dynamic = "force-dynamic";
// The whole window, under a phone's notch and home bar too, as on a street (app/town/[slug]/page.tsx).
export const viewport: Viewport = { viewportFit: "cover" };

type Props = { params: Promise<{ slug: string; room: string }>; searchParams: Promise<{ t?: string | string[] }> };

/** The room an address names, if it is one of this street's. */
const roomOf = (slug: string, room: string): RoomId | null => ROOM_IDS.find((id) => id === room && buildRoom(id).slug === slug) ?? null;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getMetaT();
  const { slug, room } = await params;
  const id = roomOf(slug, room);
  const title = id === "villa" ? t("Inside the villa · Heartsease-on-Sea") : id === "jazz" ? t("Inside the jazz bar · Heartsease-on-Sea") : t("Inside, on Neon Mile · Heartsease-on-Sea");

  // A room is a step off its street: the street is the page to be found by, so a room is left out of search.
  return { title, robots: { index: false, follow: true } };
}

/**
 * A room you walk into (the town-art lab's SPEC-F): the arcade, the late-night diner or the dive bar off Neon Mile,
 * the jazz bar under Old Town, or Bot Island's villa off the Front while that show runs (no page the rest of the year), drawn by
 * the same component as a street (TownStreet) with the room's view (lib/town-room.ts). Whoever the hour puts at that
 * place is standing in it; the mat by the door takes you back out onto the street, on its doorstep. ?t=<phase> pins
 * the hour.
 */
export default async function TownRoomPage({ params, searchParams }: Props) {
  const { slug, room: asked } = await params;
  const id = roomOf(slug, asked);

  if (!townOn() || !id) notFound();
  const sp = await searchParams;
  const pinned = typeof sp.t === "string" && isTownPhase(sp.t) ? sp.t : null;
  const now = new Date();
  let view: TownWorldView | null = null;
  let visitor: { signedIn: boolean; mine: TownMe[]; member: boolean } = { signedIn: false, mine: [], member: false };

  try {
    view = townRoom(await sharedTownFacts(await getDb(), now), id, pinned ?? "evening");
    visitor = await townVisitor(await cookies(), now);
  } catch (e) {
    soft("town: room")(e);
  }

  if (!view?.room) notFound();
  const t = await getT();
  const inside = view.figures.filter((f) => f.kind !== "local");
  const street = view.map.districts[0].name;

  const about = (
    <div className="town-about">
      <p className="kicker">
        <Link href="/town">{t("Heartsease-on-Sea")}</Link>
      </p>
      <p>
        <Link href={`/town/${slug}?at=${view.room.venue}`}>{t("Back out onto {street}", { street })}</Link>
      </p>
      <h3 id="town-who">{t("In here right now")}</h3>
      {inside.length ? (
        <ul className="town-who">
          {inside.map((f) => (
            <li key={f.id}>
              <Link href={f.href}>{f.name}</Link> <span className="muted small">{f.doing}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{t("Nobody from the cast is in here right now. Try another hour.")}</p>
      )}
      <CrisisResources t={t} />
    </div>
  );

  return <TownStreet initial={view} pinned={pinned !== null} mine={visitor.mine} member={visitor.member} signedIn={visitor.signedIn} find={null} help={CRISIS_RESOURCES} helpAgain={CRISIS_RESOURCES_AGAIN} about={about} />;
}
