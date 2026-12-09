import Link from "next/link";
import { newsletterOpen, newsletterState } from "@/lib/newsletter";
import NewsletterForm from "./NewsletterForm";
import NotOnNewsletterPages from "./NotOnNewsletterPages";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

/**
 * The Sunday letter in the site footer (lib/newsletter.ts, docs/newsletter.md), only where it's open: email is set up
 * and this is the show's own host (app/layout.tsx leaves it out on After Dark's), and not on the letter's own pages
 * (app/NotOnNewsletterPages.tsx). No database: it's on every page. Until the first letter can go out (it waits for
 * NEWSLETTER_POSTAL_ADDRESS, lib/newsletter.ts), it says so instead of promising a weekly email (2026-11-22 audit).
 * Its link isn't prefetched, as none in the footer are (app/layout.tsx).
 */
export default function NewsletterSignup({ t = english }: { t?: T } = {}) {
  if (!newsletterOpen()) return null;
  const started = newsletterState() === "on";
  return (
    <NotOnNewsletterPages>
      <section className="footer-newsletter" aria-label={t("The Sunday letter")}>
        <p className="footer-newsletter-lede">
          {started ? (
            <>
              {fillNodes(t("{b} One email a week, after Sunday's reveal: whose secret came out, and the week's best dates."), { b: <strong>{t("The Sunday letter.")}</strong> })}
            </>
          ) : (
            <>
              {fillNodes(t("{b} It hasn't started yet: sign up to get an email when it does, with whose secret came out and the week's best dates."), { b: <strong>{t("The Sunday letter.")}</strong> })}
            </>
          )}{" "}
          <Link href="/newsletter" prefetch={false}>{t("What's in it")}</Link>
        </p>
        <NewsletterForm place="footer" />
      </section>
    </NotOnNewsletterPages>
  );
}
