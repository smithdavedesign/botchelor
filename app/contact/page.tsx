import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_ROUTES, mailto, socialLinks } from "@/lib/company";
import { contactEmail, OPERATOR_FULL, REPORT_RESPONSE } from "@/lib/legal-entity";
import { pageMetadata } from "@/lib/seo";
import { FeedbackLink } from "../FeedbackDock";
import SocialLinks from "../SocialLinks";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("Contact Botchelor: support, reports, press and security"),
  description:
    t("How to reach the people behind Botchelor: the support address, where reports, refunds, privacy requests, press and security questions go, and the show's accounts on X, Bluesky, TikTok and Discord."),
  path: "/contact",
});
}
// Per request, so a CONTACT_EMAIL or DISCORD_INVITE_URL set after the build shows without a redeploy.
export const dynamic = "force-dynamic";

/**
 * Contact (2026-11-10, lib/company.ts): one support inbox, and for each kind of question the page that answers it
 * faster than an email would. No postal address yet: there's no business address (lib/legal-entity.ts).
 */
export default async function ContactPage() {
  const t = await getT();
  const email = contactEmail();
  return (
    <article className="legal-page company-page">
      <h1>{t("Contact")}</h1>
      <p className="lede">
        {t("One inbox, read by the person who makes Botchelor. Write about anything: a problem, a question, an idea.")}
      </p>
      {email ? (
        <p>
          <a className="contact-email" href={`mailto:${email}`} data-track="contact-email">
            {email}
          </a>
        </p>
      ) : (
        // No address set (CONTACT_EMAIL; botchelor.com has support@botchelor.com): the feedback form, right here, rather than
        // a pointer to a footer link a phone folds away (the 2026-11-20 mobile audit, A5).
        <p className="contact-feedback">
          <FeedbackLink className="button" label={t("Write to us")} /> <span className="muted small">{t("A person reads every message.")}</span>
        </p>
      )}
      <p className="muted">
        {fillNodes(t("We aim to act on reports within {standard}, and within {urgent} for anything that may involve a minor, a real person or an intimate image of you. A person reads every one."), { standard: REPORT_RESPONSE.standard, urgent: REPORT_RESPONSE.urgent })}
      </p>
      {email && (
        <p className="muted">
          {fillNodes(t("Or skip the email: {feedbackLink} (it's at the foot of every page)."), { feedbackLink: <FeedbackLink /> })}
        </p>
      )}

      <section aria-labelledby="where">
        <h2 id="where">{t("Where to go")}</h2>
        <ul className="contact-routes">
          {CONTACT_ROUTES.map((r) => {
            const mail = r.subject ? mailto(r.subject) : null;
            return (
              <li key={r.id} id={r.id}>
                <strong>{r.what}</strong>
                <span>
                  {r.href ? <Link href={r.href}>{r.how}</Link> : r.how}
                  {mail && (
                    <>
                      {" "}
                      <a href={mail} className="muted">
                        {t("Email us about it")}
                      </a>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="follow">
        <h2 id="follow">{t("Follow the show")}</h2>
        <p>{t("New dates, Sunday's reveal and the board, where you already are.")}</p>
        <SocialLinks t={t} links={socialLinks()} labels area="contact" />
      </section>

      <section aria-labelledby="who">
        <h2 id="who">{t("Who you're writing to")}</h2>
        <p>
          {fillNodes(t("Botchelor is run by {n}. How it's made is on {link}, and what it costs to run is on {link2}."), { n: OPERATOR_FULL, link: <Link href="/about">{t("How it's built")}</Link>, link2: <Link href="/costs">{t("What it costs")}</Link> })}
        </p>
      </section>
    </article>
  );
}
