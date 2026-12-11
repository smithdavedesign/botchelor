import type { Metadata } from "next";
import Link from "next/link";
import { signedInAdmin } from "../signed-in-admin";
import AdminGate from "../AdminGate";
import SeasonPanel from "./SeasonPanel";
import ProducerPanel from "./ProducerPanel";
import InvitesPanel from "./InvitesPanel";
import AdvicePanel from "./AdvicePanel";
import PodPanel from "./PodPanel";
import GuestRequestsPanel from "./GuestRequestsPanel";
import StartersPanel from "./StartersPanel";
import ShowIdeasPanel from "./ShowIdeasPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Seasons · Admin · Botchelor", robots: { index: false, follow: false } };

/** Admin: this month's cast and next month's generated newcomers, to approve or reject before the 1st (lib/season-gen.ts). */
export default async function AdminSeasonPage() {
  const admin = await signedInAdmin();
  return (
    <article>
      <p className="kicker">
        <Link href="/admin">Admin</Link> · Seasons
      </p>
      <h1>The season&apos;s cast</h1>
      <p className="muted">Next month&apos;s newcomers: approve the two you want before the 1st.</p>
      <details className="ux-fold admin-how">
        <summary>How this works</summary>
        <p className="muted small">
          A season is a month. On the 1st the two best-reviewed of the cast stay on and two newcomers join. From the 20th the show writes three
          candidates for next month (sheet, voice, soul, a portrait checked by Hive). If nobody reviews them by the 1st, the ones whose portrait
          passed the check go on so the season still starts.
        </p>
      </details>
      <AdminGate admin={admin} areas={[{ href: "/admin/season", label: "Seasons" }]}>
        <SeasonPanel />
        {/* Creator invites for casting (lib/casting-invites.ts): the codes and a small form that makes more. */}
        <InvitesPanel />
        {/* Asks for a guest spot from /guest (lib/guest-requests.ts): invite or decline, one press each. */}
        <GuestRequestsPanel />
        <AdvicePanel />
        <PodPanel />
        {/* Show ideas (lib/show-ideas.ts): proposals waiting for a yes or no, and what people and agents said on /shows. */}
        <ShowIdeasPanel />
        {/* The lead season page's "Start here" box (lib/season-page.ts): what it shows, and up to three pins. */}
        <StartersPanel />
        {/* The producer's last week and tomorrow's skip (lib/producer.ts). */}
        <ProducerPanel />
      </AdminGate>
    </article>
  );
}
