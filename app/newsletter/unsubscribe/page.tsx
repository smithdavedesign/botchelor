import type { Metadata } from "next";
import Link from "next/link";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Unsubscribe from the Sunday letter · Botchelor"), robots: { index: false, follow: false } };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The unsubscribe link in every Sunday letter (lib/newsletter.ts). A button, not an unsubscribe on opening, so mail
 * scanners can't unsubscribe anyone by accident; mail apps' own unsubscribe button skips this page (RFC 8058). Not behind
 * the 18+ gate (proxy.ts): leaving must never take a hurdle.
 */
export default async function LeaveNewsletterPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const p = await searchParams;
  const token = typeof p.t === "string" ? p.t : null;
  return (
    <article className="legal-page newsletter-page">
      <h1>{t("The Sunday letter")}</h1>
      {p.done ? (
        <p className="notice">{t("You're unsubscribed: no more letters to this address. You can sign up again any time.")}</p>
      ) : p.invalid || !token ? (
        <p className="notice">
          {fillNodes(t("That link doesn't work. Use the unsubscribe link at the bottom of any letter, or {link} and we'll take you off."), { link: <Link href="/privacy#contact">{t("write to us")}</Link> })}
        </p>
      ) : (
        <form method="post" action={`/api/newsletter/optout?t=${encodeURIComponent(token)}`}>
          <p>{t("Stop the Sunday letter to this address?")}</p>
          <button type="submit" className="primary">
            {t("Unsubscribe")}
          </button>
        </form>
      )}
    </article>
  );
}
