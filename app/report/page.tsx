import type { Metadata } from "next";
import Link from "next/link";
import { CONTENT_REPORT_TARGET_MAX } from "@/lib/content-reports-shared";
import { REPORT_RESPONSE } from "@/lib/legal-entity";
import { pageMetadata } from "@/lib/seo";
import { Contact, Mail, PolicyLinks } from "../legal/sections";
import ReportForm from "./ReportForm";
import { getT, getMetaT } from "@/lib/i18n/server";
import { fillNodes } from "@/app/fillNodes";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();
  return pageMetadata({
  title: t("Report a problem · Botchelor"),
  description: t("Report content on Botchelor, or ask for something to be taken down: a minor, a real person, non-consent, an intimate image, copyright."),
  path: "/report",
});
}
// Rendered per request, so a CONTACT_EMAIL added after the build shows without a redeploy.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The complaint and takedown page (lib/content-reports.ts): the form, and what we promise to do with it. */
export default async function ReportPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getT();
  const raw = (await searchParams).what;
  const what = typeof raw === "string" ? raw.slice(0, CONTENT_REPORT_TARGET_MAX) : null;
  return (
    <article className="legal-page">
      <h1>{t("Report a problem")}</h1>
      <p>
        {fillNodes(t("Tell us about anything on Botchelor that breaks our {link}, or ask us to take something down. You don't need an account."), { link: <Link href="/content-policy">{t("content policy")}</Link> })}
      </p>
      <ul>
        <li>
          {fillNodes(t("{b} for anything that may involve a minor, content about a real person, or an intimate image of you."), { b: <strong>{fillNodes(t("Within {urgent}"), { urgent: REPORT_RESPONSE.urgent })}</strong> })}
        </li>
        <li>
          {fillNodes(t("{b} for everything else, copyright included."), { b: <strong>{fillNodes(t("Within {standard}"), { standard: REPORT_RESPONSE.standard })}</strong> })}
        </li>
      </ul>
      <p className="muted small">
        {t("Those are the times we aim to act in. A person reads every report. If it breaks the rules, we take it down and, where the law requires, report it to the authorities. To report one episode quickly, you can also use the report button on it.")}
      </p>
      <ReportForm what={what} />
      <p>
        {fillNodes(t("Prefer email? Write to {mail}. For a copyright notice, include what the {link} ask for."), { mail: <Mail />, link: <Link href="/terms#copyright">{t("terms")}</Link> })}
      </p>
      <Contact />
      <PolicyLinks current="/report" />
    </article>
  );
}
