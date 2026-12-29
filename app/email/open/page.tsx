import type { Metadata } from "next";
import { getMetaT } from "@/lib/i18n/server";
import OpenLink from "./OpenLink";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getMetaT();

  return { title: t("Open your chat · Botchelor"), robots: { index: false, follow: false } };
}

/**
 * The page an email's link opens (lib/email-links.ts): a way back to a chat (lib/way-back.ts), or "Email me a link" from
 * the sign-in card (lib/link-sign-in.ts). The link's secret comes after the # (/email/open#t=…), so it never reaches a
 * server log, a Referer header or analytics, and the page takes it out of the address bar. Opening the page changes
 * nothing: it says what the button will do, and only the button does it, so a mail scanner that opens every link uses
 * nothing up. Not behind the 18+ gate (proxy.ts lets /email/ through): the chat's button is that answer too, and says so.
 * In the reader's language, since whoever opens it may be on another device than the one that asked.
 */
export default function OpenLinkPage() {
  return (
    <article className="legal-page email-open">
      <OpenLink />
    </article>
  );
}
