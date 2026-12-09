import type { Metadata } from "next";
import Link from "next/link";
import FaceRibbon from "@/app/FaceRibbon";
import SetHero from "@/app/SetHero";
import NewsletterForm from "../NewsletterForm";
import { newsletterState } from "@/lib/newsletter";
import { pageMetadata } from "@/lib/seo";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

// Read per request: whether the letter is open depends on the server's settings, not the build's.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("The Sunday letter · Botchelor"),
  description:
    t("The Sunday letter from Botchelor: whose secret the audience voted out, the week's best blind dates and who called the endings right. Free, and one click to leave."),
  path: "/newsletter",
});
}

/** The Sunday letter (lib/newsletter.ts, docs/newsletter.md): what's in it, and the sign-up. */
export default async function NewsletterPage() {
  const t = await getT();
  const state = newsletterState();
  return (
    <article className="legal-page newsletter-page">
      {/* On the elimination set: the letter is the week's reveal (the visual pop audit, 2026-11-20). */}
      {/* No letter goes out until it has its postal address (lib/newsletter.ts): until then it says so, not "every Sunday". */}
      <SetHero
        set="elimination"
        kicker={state === "on" ? t("Every Sunday") : t("Not started yet")}
        title={t("The Sunday letter")}
        lede={
          state === "on"
            ? t("One email a week, on Sunday evening once the reveal is out. Nothing else, and free.")
            : t("It hasn't started yet: sign up and you'll get an email when it does. Then it's one a week, on Sunday evening once the reveal is out. Free.")
        }
      />
      <FaceRibbon t={t} title={t("Who you'll read about")} />
      <ul>
        <li>{t("Whose secret the audience voted out, and the date that came of it.")}</li>
        <li>{t("The week's best dates: the season cast's first, then the most called and watched.")}</li>
        <li>{t("This week's best callers, by right endings.")}</li>
        <li>{t("When the next vote opens.")}</li>
      </ul>
      {state === "off" ? (
        <p className="notice">{fillNodes(t("The letter isn't open yet. Sunday's reveal is on {link} in the meantime."), { link: <Link href="/watch">{t("Watch")}</Link> })}</p>
      ) : (
        <section className="card newsletter-card" aria-label={t("Sign up")}>
          <NewsletterForm place="page" />
        </section>
      )}
      <p className="muted">
        {fillNodes(t("We email you once to confirm, and the letter starts only when you click that link. Every letter has a one-click unsubscribe. We never share or sell your address: see {link}."), { link: <Link href="/privacy#newsletter">{t("privacy")}</Link> })}
      </p>
    </article>
  );
}
