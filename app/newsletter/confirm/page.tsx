import type { Metadata } from "next";
import Link from "next/link";
import { newsletterState } from "@/lib/newsletter";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return { title: t("Confirm the Sunday letter · Botchelor"), robots: { index: false, follow: false } };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The link in the Sunday letter's confirmation email (lib/newsletter.ts). A button, not a confirmation on opening, so mail
 * scanners that open links can't sign anyone up. Not behind the 18+ gate (proxy.ts): the sign-up already asked.
 */
export default async function ConfirmNewsletterPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const p = await searchParams;
  const token = typeof p.t === "string" ? p.t : null;
  return (
    <article className="legal-page newsletter-page">
      <h1>{t("The Sunday letter")}</h1>
      {p.done ? (
        <p className="notice notice-ok">
          {/* Until NEWSLETTER_POSTAL_ADDRESS is set no letter goes out (lib/newsletter.ts), so don't promise this Sunday's. */}
          {fillNodes((newsletterState() === "on" ? t("You're on the list. The next letter comes on Sunday evening, after the reveal. Every one has a one-click unsubscribe at the bottom.") : t("You're on the list. The letter starts soon, on a Sunday evening after the reveal. Every one has a one-click unsubscribe at the bottom.")), {  })}
        </p>
      ) : p.invalid || !token ? (
        <p className="notice">
          {fillNodes(t("That link doesn't work any more: they last a week. You can {link}."), { link: <Link href="/newsletter">{t("sign up again")}</Link> })}
        </p>
      ) : (
        <form method="post" action={`/api/newsletter/confirm?t=${encodeURIComponent(token)}`}>
          <p>
            {newsletterState() === "on"
              ? t("Start the Sunday letter at this address? One email a week, after Sunday's reveal.")
              : t("Start the Sunday letter at this address? It hasn't started yet: the first one comes when it does, on a Sunday evening after the reveal.")}
          </p>
          <button type="submit" className="primary">
            {t("Yes, send me the letter")}
          </button>
        </form>
      )}
    </article>
  );
}
