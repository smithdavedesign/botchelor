import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/app/Avatar";
import Icon from "@/app/Icon";
import { listSwitchable, studioCast } from "@/lib/adult/characters";
import { afterDarkTitle } from "@/lib/adult/discreet";
import { studioDoorLabel } from "@/lib/adult/door-links";
import { afterDarkDoors } from "@/lib/adult/doors";
import { canAfterDark } from "@/lib/adult/entitlement";
import { adultAvailable } from "@/lib/adult/mode";
import { lockedForCookies } from "@/lib/adult/privacy";
import { readinessOf } from "@/lib/adult/readiness";
import { getDb } from "@/lib/db";
import { authFromCookieStore } from "@/lib/http";
import LockedPreview from "../LockedPreview";
import Switches from "../Switches";
import StudioCastPicker from "./StudioCastPicker";
import { currentView } from "../view";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return { title: afterDarkTitle((await currentView()).neutralTitle, "Studio · After Dark · Botchelor"), robots: { index: false, follow: false } };
}

/**
 * After Dark's Studio door (David, 2026-11-15: "shouldn't we have an easier way to get to the studio?"): every character
 * whose Studio is theirs to use (lib/adult/studio.ts studioAccess): their own that are in as cards, then the show's
 * cast, the originals and the agent cast, in a picker with a search (2026-11-30), then who's in (a switch each: the house cast is always in, their own
 * start Out). It was the Characters page too until 2026-11-20, when Characters became its own door (everyone they can
 * have a night with, a page each: app/after-dark/characters). Where the Studio isn't open to them yet, only the
 * switches, and the door says "Who's in". Someone After
 * Dark isn't open to gets the locked preview instead (app/after-dark/LockedPreview.tsx; David, 2026-11-16, also the PG
 * Studio's way here, ?source=pg-studio): blurred tiles and the way in, never a picture.
 */
export default async function AfterDarkStudioPage({ searchParams }: { searchParams?: Promise<{ source?: string }> } = {}) {
  const db = await getDb();
  const store = await cookies();
  const auth = authFromCookieStore(store);
  const entitled = await canAfterDark(db, auth);
  if (!entitled.ok) return <LockedPreview kind="studio" source={(await searchParams)?.source} next="/after-dark/studio" />;
  if (await lockedForCookies(db, auth!.userId, store)) notFound();
  const admin = entitled.why === "admin";
  if (!(await adultAvailable(db)) && !admin) notFound();
  const owner = auth!.userId;
  const [switchable, doors] = await Promise.all([listSwitchable(db, owner), afterDarkDoors(db, owner)]);
  // Whose Studio is theirs to use (2026-11-30): their own that are in, the originals (the house cast) and the agent
  // cast After Dark opened, for everyone the Studio is open to; never another creator's (lib/adult/characters.ts).
  const cast = doors.studio ? await studioCast(db, owner) : [];
  // Their own as cards (each says whether it's ready to shoot); everyone else in the picker under them.
  const studio = cast.filter((c) => c.group === "yours");
  const ready = new Map((await Promise.all(studio.map((c) => readinessOf(db, owner, c.id)))).filter((r) => r).map((r) => [r!.id, r!]));
  // Switches keeps what it was given, so the list remounts with the new state after a switch.
  const onKey = switchable.filter((c) => c.on).map((c) => c.id).join(",");
  const yours = switchable.filter((c) => !c.house);
  const yoursOut = yours.filter((c) => !c.on).length;
  const title = studioDoorLabel(doors);
  return (
    <div className="after-dark-mode">
      <article className="after-dark ad-studio-index">
        <p className="kicker">
          <Icon name="moon" /> After Dark · private
        </p>
        <h1>{title}</h1>
        {doors.studio ? (
          <p className="muted">
            A private photo shoot of one of them: the face and body every picture keeps, pictures you compose from menus, and clips that move. What
            you make lands in your <Link href="/after-dark/gallery">Gallery</Link>.
          </p>
        ) : (
          <p className="muted">
            Who&apos;s in your After Dark. Your own characters aren&apos;t in it until you add them: nothing of theirs comes here before that, and you
            can take them out again any time.
          </p>
        )}
        {doors.studio &&
          (studio.length > 0 ? (
            <ul className="ad-studio-cards" data-studio-list>
              {studio.map((c) => {
                const r = ready.get(c.id);
                const note = r && !r.ready ? (!r.face ? "Pick their face first" : "Set their body reference first") : "Ready to shoot";
                return (
                  <li key={c.id} className="card" data-studio-card={c.id}>
                    <Link href={`/after-dark/studio/${c.id}`} className="ad-studio-card-link">
                      <Avatar seed={c.id} name={c.name} house={c.house} portraitSrc={c.portrait} size={72} decorative />
                      <span className="ad-studio-card-name">{c.name}</span>
                      <span className="muted small">{note}</span>
                    </Link>
                    {/* The card above opens it too, so this is a quiet button: five loud ones read as five equal choices. */}
                    <Link href={`/after-dark/studio/${c.id}`} className="button-ghost small" aria-label={`Open the Studio for ${c.name}`}>
                      🎨 Open the Studio
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="card muted" data-studio-empty>
              {yours.length
                ? "Add one of yours below and their Studio opens here."
                : "Once you've made a character of your own on the show and added them below, their Studio opens here too."}
            </p>
          ))}
        {doors.studio && cast.some((c) => c.group !== "yours") && (
          <section aria-labelledby="ad-studio-cast" data-studio-cast-list>
            <h2 id="ad-studio-cast">The show&apos;s cast</h2>
            <p className="muted small">
              The originals and the agent cast have a Studio for you too. What you make of them is yours alone: your own face and body for them, and
              your gallery.
            </p>
            <StudioCastPicker cast={cast.filter((c) => c.group !== "yours")} inline />
          </section>
        )}
        {/* One "Who's in" heading: the switches' own card holds it (and the anchor the pair page links to). */}
        {switchable.length ? (
          <div data-whos-in>
            <Switches key={onKey} initial={switchable} headingId="ad-whos-in">
              {doors.studio && (
                <p className="muted small">
                  Your own characters aren&apos;t in After Dark until you add them: nothing of theirs comes here before that, and you can take them out
                  again any time.
                  {yoursOut > 0 ? ` ${yoursOut} of yours ${yoursOut === 1 ? "isn't" : "aren't"} in yet.` : ""}
                </p>
              )}
            </Switches>
          </div>
        ) : (
          <section aria-labelledby="ad-whos-in">
            <h2 id="ad-whos-in">Who&apos;s in</h2>
            <p className="card muted" data-whos-in-empty>
              Nobody to switch yet. This season&apos;s cast is in by itself; a character of your own shows up here once you&apos;ve{" "}
              <Link prefetch={false} href="/create">
                made one on the show
              </Link>
              .
            </p>
          </section>
        )}
        <p className="muted small">
          To start a night with any of them, <Link href="/after-dark">pick a pair on Scenes</Link>.
        </p>
      </article>
    </div>
  );
}
