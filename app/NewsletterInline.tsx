import Link from "next/link";
import { english, type T } from "@/lib/i18n/translate";
import { newsletterOpen, newsletterState } from "@/lib/newsletter";
import NewsletterForm, { type NewsletterPlace } from "./NewsletterForm";

/**
 * The Sunday letter asked for in the page itself, where a visit from a launch post or a date that just ended finishes:
 * the end of /making-of and /costs, and under a date's ending. Until then the only ask was the footer's, below the fold
 * of every page. The same form as the footer's, with its button outlined, so the page's own loud button stays the only
 * one. Only where the letter is open (lib/newsletter.ts), and it says so while the first letter waits. The page passes
 * its translator (lib/i18n/server.ts getT); the form translates itself.
 */
export default function NewsletterInline({ place, t = english }: { place: Exclude<NewsletterPlace, "footer" | "page">; t?: T }) {
  if (!newsletterOpen()) return null;
  const started = newsletterState() === "on";
  const heading = `newsletter-inline-${place}`;
  return (
    <section className="card newsletter-inline" aria-labelledby={heading} data-newsletter-inline={place}>
      <h2 id={heading}>{t("Get the Sunday letter")}</h2>
      <p className="muted">
        {started
          ? t("One email a week, after Sunday's reveal: whose secret came out, and the week's best dates.")
          : t("It hasn't started yet: sign up to get an email when it does, with whose secret came out and the week's best dates.")}{" "}
        <Link href="/newsletter" prefetch={false}>
          {t("What's in it")}
        </Link>
      </p>
      <NewsletterForm place={place} />
    </section>
  );
}
