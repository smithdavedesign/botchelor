import type { Metadata } from "next";
import Link from "next/link";
import RoseSeal from "@/app/RoseSeal";
import { getT, getMetaT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return {
  title: t("Not found · Botchelor"),
  // Next adds a noindex of its own to a 404. Without this, the root layout's "index, follow" (and Google's copy of it)
  // came along too, so a missing character or date told search engines both (2026-11-22).
  robots: { index: false, follow: true },
};
}

/**
 * A page that called notFound() (a character, date or couple that's private or gone). Inside the site's layout, so the
 * nav is there (2026-10-31 UX audit: it was Next's bare white page, no way back). A wrong address, which no route
 * matches, gets app/global-not-found.tsx instead: the same words on a page built once (2026-11-22 load audit).
 */
export default async function NotFound() {
  const t = await getT();
  return (
    <article className="not-found">
      <RoseSeal size="lg" />
      <p className="kicker">404</p>
      <h1>{t("This page isn't on the show")}</h1>
      <p className="muted">{t("The link may be old, or what it pointed to is private or gone.")}</p>
      <p className="cta-row">
        <Link className="button" href="/">
          {t("Back to the show")}
        </Link>
        <Link className="button secondary" href="/characters">
          {t("See the characters")}
        </Link>
      </p>
    </article>
  );
}
