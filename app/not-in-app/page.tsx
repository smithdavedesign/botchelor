import type { Metadata } from "next";
import Link from "next/link";
import { getT, getMetaT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Not in the app · Botchelor"), robots: { index: false, follow: false } };
}

/** Where a page that sells something lands in the Google Play app (lib/store-app.ts closedInStoreApp, proxy.ts). */
export default async function NotInAppPage() {
  const t = await getT();
  return (
    <article className="legal-page">
      <h1>{t("This page isn't in the app")}</h1>
      <p>{t("Nothing is sold here. Your free dates and replies come back on their own, and anything you already have works in the app too.")}</p>
      <p className="cta-row">
        <Link className="button" href="/watch">
          {t("Watch tonight's dates")}
        </Link>
      </p>
    </article>
  );
}
