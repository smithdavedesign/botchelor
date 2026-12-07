import type { Metadata } from "next";
import Link from "next/link";
import { signedInAdmin } from "../../signed-in-admin";
import AdminGate from "../../AdminGate";
import ArtPanel from "./ArtPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Original art · Admin · Botchelor", robots: { index: false, follow: false } };

/**
 * Admin: the showcase's original art (lib/showcase-art.ts): the GPU catalog's pictures waiting for their day, to strike
 * any before they go up (or after), and the ones the PG check refused.
 */
export default async function AdminShowcaseArtPage() {
  const admin = await signedInAdmin();
  return (
    <article className="admin-wide">
      <p className="kicker">
        <Link href="/admin">Admin</Link> · <Link href="/admin/showcase">Showcase</Link> · Original art
      </p>
      <h1>Original art</h1>
      <AdminGate admin={admin} areas={[{ href: "/admin/showcase/art", label: "Original art" }]}>
        <ArtPanel />
      </AdminGate>
    </article>
  );
}
